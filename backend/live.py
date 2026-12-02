import asyncio
import os
import random
import secrets
import time
from datetime import datetime, timezone, timedelta

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect

from core import db, now_iso, require, user_from_token, session_ok, get_settings, clean, STAFF_ROLES, NO_ID, SCHOOL_BRIEF
from qparser import normalize_ar
from questions import record_usage, mix_for, ordered

router = APIRouter(prefix="/api")
staff_dep = require(*STAFF_ROLES)
school_dep = require("school")
LK_URL, LK_KEY, LK_SECRET = os.environ.get("LIVEKIT_URL"), os.environ.get("LIVEKIT_API_KEY"), os.environ.get("LIVEKIT_API_SECRET")
LOBBY_MINUTES = 15
HIDDEN = ("answer", "accepted", "correction", "model_answer", "criteria", "explanation", "pairs", "norm", "usage")


def ms() -> int:
    return int(time.time() * 1000)


def lk_enabled() -> bool:
    return bool(LK_URL and LK_KEY and LK_SECRET)


async def video_for(mid: str, live: dict | None = None) -> dict:
    """طريقة الفيديو الفعلية للمباراة: فيديو المنصة (LiveKit) أو رابط اجتماع جوجل ميت.
    الأولوية: تحويل المحكّم أثناء المباراة، ثم إعداد المباراة، ثم الإعداد العام.
    الرابط: رابط المباراة إن وُجد، وإلا الرابط الاحتياطي العام. والروابط محفوظة بعيداً عن الصفحات العامة."""
    doc = await db.match_video.find_one({"match_id": mid}, NO_ID) or {}
    url = doc.get("url") or (await db.settings.find_one({"id": "video_private"}, NO_ID) or {}).get("meet_url") or None
    override = (live or {}).get("video_override")
    if override in ("livekit", "meet"):
        mode = override
    elif doc.get("mode") in ("livekit", "meet"):
        mode = doc["mode"]
    else:
        mode = (await get_settings()).get("video_mode", "livekit")
    return {"mode": mode, "url": url if mode == "meet" else None, "has_link": bool(url)}


def fresh_live(m: dict) -> dict:
    return {"phase": "lobby", "ready": {"a": False, "b": False}, "order": list(m.get("questions") or []), "idx": -1,
            "q": None, "timer": {"running": False, "deadline": None, "remaining": 0}, "pause_reason": None,
            "locked": False, "revealed": False, "results": {}, "edits": {}, "muted": {"a": False, "b": False},
            "display": {"enabled": False, "key": secrets.token_urlsafe(12)}, "celebrate": None, "tiebreak": [],
            "starter": None, "draw": None, "modes": {}, "revive": {"a": 0, "b": 0, "display": 0}, "notice": None, "rev": 0}


def normalize(live: dict) -> dict:
    """يضيف الحقول الجديدة لحالة مباراة حُفظت قبل هذا التحديث، دون المساس بنقاطها وأسئلتها."""
    if "starter" not in live and live.get("phase") in ("running", "finished"):
        live["legacy"] = True  # مباراة بدأت بالطريقة القديمة: تكمل بالإجابة للمدرستين معاً
    for k, v in (("starter", None), ("draw", None), ("modes", {}), ("revive", {"a": 0, "b": 0, "display": 0}), ("notice", None), ("rev", 0)):
        live.setdefault(k, v)
    return live


class Conflict(Exception):
    pass


PROC = secrets.token_hex(4)   # معرّف هذه العملية من عمليات الخادم
PRESENCE_TTL = 15_000          # الطرف يُعد متصلاً إذا وصل نبضه خلال 15 ثانية


class Room:
    """غرفة المباراة. الحالة الحقيقية في قاعدة البيانات دائماً، لأن الخادم قد يعمل بأكثر من عملية:
    كل إجراء يقرأ آخر حالة، ويحفظ برقم مراجعة (rev) فلا تطغى عملية على أخرى."""

    def __init__(self, m: dict):
        self.mid = m["id"]
        self.m = m
        self.live = normalize(m.get("live") or fresh_live(m))
        self.socks: list[dict] = []
        self.lock = asyncio.Lock()
        self.sig = None

    async def reload(self):
        m = await db.matches.find_one({"id": self.mid}, {"_id": 0, "log": 0})
        if not m:
            raise ValueError("المباراة غير موجودة")
        names = {k: v for k, v in self.m.items() if k.startswith("_name_")}
        self.live = normalize(m.get("live") or fresh_live(m))
        self.m = {**m, **names, "live": self.live}

    async def save(self):
        rev = int(self.live.get("rev") or 0)
        new = {**self.live, "rev": rev + 1}
        flt = {"id": self.mid, "live.rev": rev} if rev else {"id": self.mid, "live.rev": {"$in": [0, None]}}
        res = await db.matches.update_one(flt, {"$set": {"live": new}})
        if not res.matched_count:
            raise Conflict()
        self.live = new
        self.m["live"] = new


ROOMS: dict[str, Room] = {}


async def get_room(mid: str) -> Room:
    m = await db.matches.find_one({"id": mid}, {"_id": 0, "log": 0})
    if not m:
        raise HTTPException(404, "المباراة غير موجودة")
    if not (m.get("school_a_id") and m.get("school_b_id")):
        raise HTTPException(400, "لم يتحدد طرفا هذه المباراة بعد: تنتظر نتائج المباريات السابقة في التصفيات")
    room = ROOMS.get(mid)
    if room is None:
        room = ROOMS[mid] = Room(m)
        if not m.get("live"):
            try:
                await room.save()
            except Conflict:
                pass
    await room.reload()
    return room


async def run_action(room: Room, fn) -> bool:
    """ينفّذ إجراءً على آخر حالة محفوظة ثم يحفظه، ويعيد المحاولة إن سبقته عملية أخرى."""
    for _ in range(4):
        async with room.lock:
            await room.reload()
            try:
                changed = await fn()
                if not changed:
                    return False
                await room.save()
                return True
            except Conflict:
                continue
    raise ValueError("تزامن عدة أوامر في اللحظة نفسها، أعد المحاولة")


def notify(live: dict, text: str, level: str = "warn", to=("judge",)):
    """تنبيه يصل لكل المتصلين أياً كانت عملية الخادم التي يتصلون بها."""
    n = ((live.get("notice") or {}).get("id") or 0) + 1
    live["notice"] = {"id": n, "text": text, "level": level, "to": list(to), "at": ms()}


# ---------- presence (مشترك بين عمليات الخادم) ----------
async def presence(mid: str) -> list:
    return await db.live_presence.find({"mid": mid, "seen": {"$gt": ms() - PRESENCE_TTL}}, NO_ID).to_list(100)


def side_online(pres: list, side: str) -> bool:
    return any(p["side"] == side for p in pres)


def side_info(pres: list, side: str) -> dict:
    rows = sorted([p for p in pres if p["side"] == side], key=lambda p: p.get("seen", 0), reverse=True)
    return rows[0] if rows else {}


def other(side: str) -> str:
    return "b" if side == "a" else "a"


# ---------- طريقة السؤال: بالدور، أو الأسبق بالضغط، أو للمدرستين معاً ----------
MODES = ("turn", "buzz", "both")
MODE_LABEL = {"turn": "بالدور", "buzz": "الأسبق بالضغط", "both": "للمدرستين معاً"}


def qmode(live: dict, qid: str) -> str:
    res = live["results"].get(qid) or {}
    if res.get("mode"):
        return res["mode"]
    if live["modes"].get(qid):
        return live["modes"][qid]
    return "both" if (qid in live["tiebreak"] or live.get("legacy")) else "turn"


def turn_owner(live: dict, idx: int) -> str:
    """صاحب الدور: يبدأ الفائز بالقرعة، ثم يتناوب الدور على أسئلة «بالدور» وحدها."""
    n = sum(1 for q in live["order"][:idx] if qmode(live, q) == "turn")
    first = live.get("starter") or "a"
    return first if n % 2 == 0 else other(first)


def planned_owner(live: dict, idx: int):
    qid = live["order"][idx]
    res = live["results"].get(qid) or {}
    if "owner" in res:
        return res["owner"]
    return turn_owner(live, idx) if qmode(live, qid) == "turn" else None


def q_done(live: dict, qid: str) -> bool:
    res = live["results"].get(qid) or {}
    if res.get("skipped"):
        return True
    if qmode(live, qid) == "both":
        return bool(res.get("a") and res.get("b"))
    return bool(res.get("owner") and res.get(res["owner"]))


async def effective_judges(m: dict) -> list:
    if m.get("judges") is not None:
        return m["judges"]
    rd = await db.rounds.find_one({"round": m["round"]}, NO_ID) or {}
    return rd.get("judges") or []


async def role_in(user: dict, m: dict):
    if user["role"] == "school":
        if user.get("school_id") == m["school_a_id"]:
            return "a"
        if user.get("school_id") == m["school_b_id"]:
            return "b"
        return None
    if user["role"] in STAFF_ROLES and (user["role"] == "super_admin" or user["id"] in await effective_judges(m)):
        return "judge"
    return None


def lobby_open(m: dict) -> bool:
    opens = datetime.fromisoformat(m["scheduled_at"]) - timedelta(minutes=LOBBY_MINUTES)
    return m["status"] == "live" or (m["status"] == "scheduled" and datetime.now(timezone.utc) >= opens)


def shuffled_rights(q: dict) -> list:
    rights = [p["right"] for p in q.get("pairs") or []]
    random.Random(q["id"]).shuffle(rights)
    return rights


def auto_grade(q: dict, value):
    t = q["type"]
    if value in (None, "", {}):
        return None
    if t == "mcq":
        return "correct" if value == q.get("answer") else "wrong"
    if t == "tf" and isinstance(value, dict) and value.get("choice") is not None:
        return "correct" if value["choice"] == q.get("answer") else "wrong"
    if t == "fill":
        acc = {normalize_ar(a) for a in q.get("accepted") or []}
        return "correct" if normalize_ar(str(value)) in acc else "wrong"
    if t == "match" and isinstance(value, dict):
        pairs = q.get("pairs") or []
        ok = all(value.get(str(i)) == p["right"] for i, p in enumerate(pairs))
        return "correct" if ok and pairs else "wrong"
    return None


async def current_question(room: Room):
    live = room.live
    if live["idx"] < 0 or live["idx"] >= len(live["order"]):
        return None
    qid = live["order"][live["idx"]]
    q = await db.questions.find_one({"id": qid}, {"_id": 0, "norm": 0, "usage": 0}) or {"id": qid, "type": "essay", "text": "سؤال محذوف"}
    return {**q, **(live["edits"].get(qid) or {})}


async def answers_for(mid: str, qid: str) -> dict:
    docs = await db.live_answers.find({"match_id": mid, "qid": qid}, NO_ID).to_list(4)
    return {d["side"]: d for d in docs}


def scores(live: dict) -> dict:
    sc = {"a": 0, "b": 0, "correct_a": 0, "correct_b": 0}
    for r in live["results"].values():
        for side in ("a", "b"):
            v = r.get(side)
            if v:
                sc[side] += v["points"]
                if v["verdict"] == "correct":
                    sc[f"correct_{side}"] += 1
    return sc


def ans_status(a: dict | None, locked: bool):
    if not a:
        return "waiting"
    if a.get("submitted"):
        return "submitted"
    return "locked" if locked else "typing"


def match_stats(m: dict) -> dict:
    out = {"questions": len(m.get("log") or [])}
    for side in ("a", "b"):
        rows = [r[side] for r in m.get("log") or []]
        secs = [r["seconds"] for r in rows if r.get("seconds") is not None]
        out[side] = {"correct": sum(1 for r in rows if r.get("verdict") == "correct"), "half": sum(1 for r in rows if r.get("verdict") == "half"),
                     "wrong": sum(1 for r in rows if r.get("verdict") == "wrong"), "points": sum(r.get("points") or 0 for r in rows),
                     "avg_seconds": round(sum(secs) / len(secs)) if secs else None}
    if m.get("started_at") and m.get("finished_at"):
        out["minutes"] = max(1, round((datetime.fromisoformat(m["finished_at"]) - datetime.fromisoformat(m["started_at"])).total_seconds() / 60))
    return out


async def snapshot(room: Room, role: str, pres: list | None = None) -> dict:
    m, live = room.m, room.live
    pres = await presence(room.mid) if pres is None else pres
    schools = {s["id"]: s for s in await db.schools.find({"id": {"$in": [m["school_a_id"], m["school_b_id"]]}}, {**SCHOOL_BRIEF, "students": 1}).to_list(2)}
    jids = await effective_judges(m)
    names = {u["id"]: u["full_name"] for u in await db.users.find({"id": {"$in": jids}}, {"_id": 0, "id": 1, "full_name": 1}).to_list(50)}
    q = await current_question(room)
    ans = await answers_for(room.mid, q["id"]) if q else {}
    qs = {x["id"]: x for x in await db.questions.find({"id": {"$in": live["order"]}}, {"_id": 0, "id": 1, "type": 1, "text": 1, "points": 1, "time": 1}).to_list(200)}
    queue = [{**qs.get(i, {"id": i, "type": "essay", "text": "سؤال محذوف"}), **(live["edits"].get(i) or {}), "tiebreak": i in live["tiebreak"],
              "mode": qmode(live, i), "owner": planned_owner(live, n), "done": q_done(live, i),
              "max": float(((live["edits"].get(i) or {}).get("points")) or (qs.get(i) or {}).get("points") or 1),
              "res": {s: {k: (live["results"].get(i) or {})[s].get(k) for k in ("verdict", "points", "by_name", "edited")}
                      for s in ("a", "b") if (live["results"].get(i) or {}).get(s)}} for n, i in enumerate(live["order"])]
    res = live["results"].get(q["id"], {}) if q else {}
    notice = live.get("notice")
    out = {
        "match": {"id": m["id"], "round": m["round"], "scheduled_at": m["scheduled_at"], "status": m["status"],
                  "school_a": schools.get(m["school_a_id"]), "school_b": schools.get(m["school_b_id"]),
                  "score_a": m.get("score_a"), "score_b": m.get("score_b"), "winner_id": m.get("winner_id")},
        "role": role, "phase": live["phase"], "ready": live["ready"], "idx": live["idx"], "total": len(live["order"]),
        "timer": live["timer"], "now": ms(), "pause_reason": live["pause_reason"], "locked": live["locked"], "revealed": live["revealed"],
        "muted": live["muted"], "celebrate": live["celebrate"], "score": scores(live),
        "online": {"a": side_online(pres, "a"), "b": side_online(pres, "b"), "judges": sorted({p["name"] for p in pres if p["side"] == "judge"}),
                   "display": sum(1 for p in pres if p["side"] == "display")},
        "judges": [names.get(j, "—") for j in jids], "lk": lk_enabled(), "video": await video_for(room.mid, live), "early": is_early(live) if live["phase"] == "running" else False,
        "stats": match_stats(m) if live["phase"] == "finished" else None, "ended_early": m.get("ended_early"),
        "results": res, "starter": live.get("starter"), "draw": live.get("draw"), "legacy": bool(live.get("legacy")),
        "qmode": qmode(live, q["id"]) if q else None, "owner": res.get("owner") if q else None,
        "revive": (live.get("revive") or {}).get(role, 0), "revive_kind": (live.get("revive_kind") or {}).get(role),
        "notice": notice if notice and role in notice.get("to", []) else None,
        "dots": [("done" if x["done"] else "now" if i == live["idx"] else "next") for i, x in enumerate(queue)],
    }
    if q:
        pub = {k: v for k, v in q.items() if k not in HIDDEN}
        if q["type"] == "match":
            pub["lefts"] = [p["left"] for p in q.get("pairs") or []]
            pub["rights"] = shuffled_rights(q)
        if live["revealed"]:
            pub.update({k: q.get(k) for k in ("answer", "accepted", "correction", "explanation", "pairs")})
        out["question"] = pub
        out["status"] = {s: ans_status(ans.get(s), live["locked"]) for s in ("a", "b")}
    if role == "judge":
        media = {s: {k: side_info(pres, s).get(k) for k in ("lk", "peers", "rtt")} for s in ("a", "b")}
        out.update({"queue": queue, "full_question": q, "quality": {s: media[s]["rtt"] for s in ("a", "b")}, "media": media, "display": live["display"],
                    "answers": {s: {"value": (ans.get(s) or {}).get("value"), "auto": auto_grade(q, (ans.get(s) or {}).get("value")) if q else None} for s in ("a", "b")},
                    "bank": {"unused": await db.questions.count_documents({"deleted": {"$ne": True}, "usage.0": {"$exists": False}}),
                             "used": await db.questions.count_documents({"deleted": {"$ne": True}, "usage.0": {"$exists": True}})}})
    if q and role in ("a", "b", "display") and qmode(live, q["id"]) != "both" and res.get("owner") and res["owner"] != role:
        # المدرسة الأخرى وشاشة العرض ترى إجابة صاحب الدور بعد أن يؤكدها، ثم حكم اللجنة
        oa = ans.get(res["owner"]) or {}
        if oa.get("submitted"):
            out["owner_answer"] = oa.get("value")
            out["owner_submitted"] = True
    if role in ("a", "b") and q:
        out["mine"] = (ans.get(role) or {}).get("value")
        if live["revealed"]:
            out["other"] = (ans.get(other(role)) or {}).get("value")
    elif role == "display" and q and live["revealed"]:
        out["answers"] = {s: (ans.get(s) or {}).get("value") for s in ("a", "b")}
    return clean(out)


async def send(sock: dict, msg: dict):
    try:
        await sock["ws"].send_json(msg)
    except Exception:
        pass


async def room_sig(room: Room, pres: list) -> tuple:
    """بصمة ما يراه المتصلون: إذا تغيّرت أُعيد البث."""
    return (room.live.get("rev"), room.m.get("ans_rev"), room.m.get("status"),
            tuple(sorted((p["side"], p["name"], p.get("lk") or "", p.get("peers") or 0, (p.get("rtt") or 0) // 150) for p in pres)))


async def broadcast(room: Room):
    pres = await presence(room.mid)
    room.sig = await room_sig(room, pres)
    cache = {}
    for s in list(room.socks):
        if s["side"] not in cache:
            cache[s["side"]] = await snapshot(room, s["side"], pres)
        await send(s, {"t": "state", "state": cache[s["side"]]})


def pause(live: dict, reason: str | None):
    t = live["timer"]
    if t["running"]:
        t["remaining"] = max(0, round((t["deadline"] - ms()) / 1000))
        t["running"], t["deadline"] = False, None
    live["pause_reason"] = reason


def side_name(room: Room, side: str) -> str:
    return room.m.get(f"_name_{side}") or ("المدرسة الأولى" if side == "a" else "المدرسة الثانية")


async def load_names(room: Room):
    for side in ("a", "b"):
        s = await db.schools.find_one({"id": room.m[f"school_{side}_id"]}, {"_id": 0, "name": 1})
        room.m[f"_name_{side}"] = (s or {}).get("name", "")


async def lk_mute(room: Room, side: str, muted: bool):
    if not lk_enabled():
        return
    from livekit import api as lkapi
    name = room.m.get("room_name") or f"match-{room.mid}"
    try:
        async with lkapi.LiveKitAPI(LK_URL, LK_KEY, LK_SECRET) as lk:
            res = await lk.room.list_participants(lkapi.ListParticipantsRequest(room=name))
            for p in res.participants:
                if p.identity == f"school-{side}" or p.identity.startswith(f"school-{side}-"):
                    for t in p.tracks:
                        if t.type == 0:
                            await lk.room.mute_published_track(lkapi.MuteRoomTrackRequest(room=name, identity=p.identity, track_sid=t.sid, muted=muted))
    except Exception:
        pass


async def pick_tiebreak(room: Room, qtype: str | None):
    live, pair = room.live, [room.m["school_a_id"], room.m["school_b_id"]]
    busy = set()
    for o in await db.matches.find({"status": {"$ne": "finished"}, "id": {"$ne": room.mid}}, {"_id": 0, "questions": 1, "tiebreak_questions": 1}).to_list(5000):
        busy.update(o.get("questions") or [])
        busy.update(o.get("tiebreak_questions") or [])
    flt = {"deleted": {"$ne": True}, "id": {"$nin": list(busy | set(live["order"]))},
           "usage": {"$not": {"$elemMatch": {"$or": [{"school_a_id": {"$in": pair}}, {"school_b_id": {"$in": pair}}]}}}}
    if qtype:
        flt["type"] = qtype
    pool = await db.questions.find(flt, {"_id": 0, "id": 1, "usage": 1}).to_list(10000)
    fresh = [q for q in pool if not q.get("usage")]
    return random.choice(fresh or pool)["id"] if pool else None


async def build_log(room: Room) -> list:
    live, out = room.live, []
    shown = live["order"][: live["idx"] + 1]
    qs = {q["id"]: q for q in await db.questions.find({"id": {"$in": shown}}, {"_id": 0, "norm": 0, "usage": 0}).to_list(200)}
    answers = {}
    for a in await db.live_answers.find({"match_id": room.mid}, NO_ID).to_list(500):
        answers[(a["qid"], a["side"])] = a
    for n, qid in enumerate(shown):
        q = {**qs.get(qid, {"id": qid, "type": "essay", "text": "سؤال محذوف"}), **(live["edits"].get(qid) or {})}
        res = live["results"].get(qid) or {}
        row = {"n": n + 1, "id": qid, "type": q["type"], "text": q["text"], "points": q.get("points"), "tiebreak": qid in live["tiebreak"],
               "shown_at": res.get("shown_at"), "question": q, "mode": qmode(live, qid), "owner": res.get("owner"), "skipped": bool(res.get("skipped"))}
        for side in ("a", "b"):
            a, r = answers.get((qid, side)) or {}, res.get(side) or {}
            taken = None
            if res.get("shown_at") and (a.get("submitted_at") or a.get("updated_at")):
                taken = max(0, round(((a.get("submitted_at") or a.get("updated_at")) - res["shown_at"]) / 1000))
            row[side] = {"answer": a.get("value"), "submitted": a.get("submitted", False), "verdict": r.get("verdict"),
                         "points": r.get("points"), "by": r.get("by_name"), "at": r.get("at"), "seconds": taken}
        out.append(row)
    return out


# ---------- actions ----------
async def judge_action(room: Room, user: dict, msg: dict) -> bool:
    live, t = room.live, msg.get("t")
    if room.m["status"] == "finished":
        raise ValueError("انتهت المباراة")
    if t == "draw":
        # القرعة: مرة واحدة قبل أول سؤال، والنتيجة ثابتة
        if live.get("starter"):
            raise ValueError("أُجريت القرعة بالفعل")
        if live["idx"] >= 0:
            raise ValueError("لا قرعة بعد عرض الأسئلة")
        side = random.choice(("a", "b"))
        live["starter"] = side
        live["draw"] = {"side": side, "at": ms(), "by": user["full_name"]}
        notify(live, f"نتيجة القرعة: تبدأ {side_name(room, side)}", "info", to=("a", "b", "display", "judge"))
    elif t == "start":
        if live["phase"] != "lobby":
            raise ValueError("المباراة بدأت بالفعل")
        if not live.get("starter"):
            raise ValueError("أجرِ القرعة أولاً لتحديد المدرسة التي تبدأ")
        if not (live["ready"]["a"] and live["ready"]["b"]) and not msg.get("override"):
            raise ValueError("لم يجهز الفريقان بعد")
        order = list((await db.matches.find_one({"id": room.mid}, {"_id": 0, "questions": 1}) or {}).get("questions") or [])
        if not order:
            raise ValueError("لا توجد أسئلة مُسندة لهذه المباراة")
        order = await ordered(order, (await mix_for(room.m["round"]))[1])
        live["phase"], live["order"] = "running", order
        await db.matches.update_one({"id": room.mid}, {"$set": {"status": "live", "started_at": now_iso(), "started_by": user["full_name"]}})
        room.m["status"] = "live"
    elif t == "edit":
        qid = msg["qid"]
        if qid not in live["order"] or live["order"].index(qid) <= live["idx"]:
            raise ValueError("يمكن تعديل الأسئلة القادمة فقط")
        e = {k: msg[k] for k in ("text", "points", "time") if msg.get(k) not in (None, "")}
        if "points" in e:
            e["points"] = max(0.5, float(e["points"]))
        if "time" in e:
            e["time"] = max(5, int(e["time"]))
        if e:
            live["edits"][qid] = {**(live["edits"].get(qid) or {}), **e}
        if msg.get("mode") in MODES:
            live["modes"][qid] = msg["mode"]
    elif t == "show":
        if live["phase"] != "running":
            raise ValueError("ابدأ المباراة أولاً")
        nxt = live["idx"] + 1
        if nxt >= len(live["order"]):
            raise ValueError("لا يوجد سؤال تالٍ، استدعِ سؤالاً ترجيحياً أو أنهِ المباراة")
        if live["idx"] >= 0 and not q_done(live, live["order"][live["idx"]]):
            raise ValueError("اعتمد إجابة السؤال الحالي أولاً")
        mode = qmode(live, live["order"][nxt])
        owner = turn_owner(live, nxt) if mode == "turn" else None
        live["idx"] = nxt
        q = await current_question(room)
        live["results"][q["id"]] = {**(live["results"].get(q["id"]) or {}), "shown_at": ms(), "mode": mode, "owner": owner}
        live["timer"] = {"running": True, "deadline": ms() + int(q.get("time") or 60) * 1000, "remaining": int(q.get("time") or 60)}
        live.update({"locked": False, "revealed": False, "celebrate": None, "pause_reason": None})
    elif t == "pause":
        pause(live, "أوقفه المحكّم")
    elif t == "resume":
        if live["timer"]["running"] or live["timer"]["remaining"] <= 0 or live["locked"]:
            return False
        live["timer"] = {"running": True, "deadline": ms() + live["timer"]["remaining"] * 1000, "remaining": live["timer"]["remaining"]}
        live["pause_reason"] = None
    elif t == "add_time":
        tm, sec = live["timer"], int(msg.get("sec") or 30)
        if tm["running"]:
            tm["deadline"] += sec * 1000
        tm["remaining"] = tm.get("remaining", 0) + sec
        if not live["revealed"]:
            live["locked"] = False
    elif t == "lock":
        pause(live, None)
        live["locked"] = True
    elif t == "reveal":
        pause(live, None)
        live["locked"] = live["revealed"] = True
    elif t == "skip":
        # «الأسبق بالضغط» ولم يضغط أحد: يُغلق السؤال دون نقاط
        q = await current_question(room)
        if not q or q_done(live, q["id"]):
            raise ValueError("لا يوجد سؤال مفتوح")
        res = live["results"].setdefault(q["id"], {})
        if res.get("owner"):
            raise ValueError("ضغطت مدرسة بالفعل: اعتمد إجابتها")
        pause(live, None)
        live["locked"] = True
        res.update({"skipped": True, "skipped_by": user["full_name"], "at": now_iso()})
    elif t == "verdict":
        side, verdict = msg.get("side"), msg.get("verdict")
        q = await current_question(room)
        if not q or side not in ("a", "b") or verdict not in ("correct", "half", "wrong"):
            raise ValueError("طلب غير صالح")
        res = live["results"].setdefault(q["id"], {})
        mode = qmode(live, q["id"])
        if mode != "both" and res.get("owner") != side:
            raise ValueError("هذا السؤال ليس لهذه المدرسة")
        if res.get(side):
            raise ValueError(f"اعتمدها {res[side]['by_name']} مسبقاً")
        pts = float(q.get("points") or 1)
        points = pts if verdict == "correct" else pts / 2 if verdict == "half" else 0
        res[side] = {"verdict": verdict, "points": points, "by": user["id"], "by_name": user["full_name"], "at": now_iso()}
        if mode != "both":
            pause(live, None)
            live["locked"] = True
        if points:
            live["celebrate"] = {"side": side, "points": points, "name": side_name(room, side), "at": ms()}
    elif t == "regrade":
        # تعديل درجة سؤال اعتُمد سابقاً (خطأ في الاعتماد): تُحفظ الدرجة السابقة في السجل، وتنعكس على المجموع فوراً
        side, qid = msg.get("side"), msg.get("qid")
        if live["phase"] != "running":
            raise ValueError("يُعدَّل الاعتماد أثناء المباراة فقط، قبل إنهائها")
        res = live["results"].get(qid) or {}
        if side not in ("a", "b") or qid not in live["order"][: live["idx"] + 1] or not res.get(side):
            raise ValueError("لا يوجد اعتماد لهذه المدرسة في هذا السؤال")
        q = {**(await db.questions.find_one({"id": qid}, {"_id": 0, "points": 1}) or {}), **(live["edits"].get(qid) or {})}
        pts = float(q.get("points") or 1)
        try:
            points = round(float(msg.get("points")) * 2) / 2
        except (TypeError, ValueError):
            raise ValueError("درجة غير صالحة")
        if not 0 <= points <= pts:
            raise ValueError(f"الدرجة بين 0 و{pts:g}")
        old = res[side]
        if old["points"] == points:
            return False
        verdict = "correct" if points == pts else "wrong" if points == 0 else "half" if points == pts / 2 else "partial"
        history = (old.get("history") or []) + [{k: old.get(k) for k in ("verdict", "points", "by_name", "at")}]
        res[side] = {"verdict": verdict, "points": points, "by": user["id"], "by_name": user["full_name"], "at": now_iso(),
                     "edited": True, "history": history, "reason": (msg.get("reason") or "").strip()[:200]}
        n = live["order"].index(qid) + 1
        notify(live, f"عدّلت اللجنة درجة {side_name(room, side)} في السؤال {n}: من {old['points']:g} إلى {points:g}", "info",
               to=("a", "b", "display", "judge"))
    elif t == "mute":
        side = msg.get("side")
        if side not in ("a", "b"):
            raise ValueError("طلب غير صالح")
        live["muted"][side] = bool(msg.get("value"))
        await lk_mute(room, side, live["muted"][side])
    elif t == "tiebreak":
        qid = await pick_tiebreak(room, msg.get("type"))
        if not qid:
            raise ValueError("لا توجد أسئلة متاحة من هذا النوع لم يرها الفريقان")
        live["order"].append(qid)
        live["tiebreak"].append(qid)
        await db.matches.update_one({"id": room.mid}, {"$addToSet": {"tiebreak_questions": qid}})
    elif t == "display":
        live["display"]["enabled"] = bool(msg.get("enabled"))
    elif t == "revive":
        # إحياء اتصال طرف: يعيد جهازه الاتصال بالغرفة والفيديو، أو يحدّث الصفحة كاملة
        side = msg.get("side")
        if side not in ("a", "b", "display"):
            raise ValueError("طلب غير صالح")
        rv = live.setdefault("revive", {})
        rv[side] = int(rv.get(side) or 0) + 1
        live.setdefault("revive_kind", {})[side] = "reload" if msg.get("kind") == "reload" else "soft"
    elif t == "video":
        # تحويل الاتصال أثناء المباراة دون المساس بالمؤقت أو الأسئلة أو النقاط
        mode = msg.get("mode")
        if mode not in ("livekit", "meet"):
            raise ValueError("طلب غير صالح")
        if mode == "meet" and not (await video_for(room.mid))["has_link"]:
            raise ValueError("لا يوجد رابط جوجل ميت: أضف الرابط الاحتياطي العام في إعدادات الدوري")
        live["video_override"] = mode
        notify(live, "تحوّل الاتصال إلى جوجل ميت: اضغطوا «افتح الاجتماع هنا» في مكان الفيديو" if mode == "meet"
               else "عاد الاتصال إلى فيديو المنصة: أغلقوا نافذة جوجل ميت", "info", to=("a", "b", "display", "judge"))
    elif t == "finish":
        await finish(room, user, (msg.get("reason") or "").strip())
    else:
        raise ValueError("إجراء غير معروف")
    return True


def is_early(live: dict) -> bool:
    if live["idx"] < len(live["order"]) - 1:
        return True
    return live["idx"] < 0 or not q_done(live, live["order"][live["idx"]])


async def finish(room: Room, user: dict, reason: str):
    live = room.live
    if live["phase"] != "running":
        raise ValueError("المباراة لم تبدأ")
    early = is_early(live)
    if early and len(reason) < 3:
        raise ValueError("اكتب سبب الإنهاء المبكر")
    sc = scores(live)
    if sc["a"] == sc["b"]:
        raise ValueError("النتيجة متعادلة: استدعِ سؤالاً ترجيحياً")
    pause(live, None)
    live["phase"] = "finished"
    m = room.m
    shown = live["order"][: live["idx"] + 1]
    win = "a" if sc["a"] > sc["b"] else "b"
    live["celebrate"] = {"side": win, "points": 0, "name": side_name(room, win), "at": ms(), "final": True}
    upd = {"status": "finished", "score_a": sc["a"], "score_b": sc["b"], "correct_a": sc["correct_a"], "correct_b": sc["correct_b"],
           "winner_id": m["school_a_id"] if win == "a" else m["school_b_id"], "finished_at": now_iso(), "finished_by": user["full_name"],
           "log": await build_log(room),
           "ended_early": {"reason": reason, "by": user["full_name"], "at": now_iso(), "shown": len(shown), "total": len(live["order"])} if early else None}
    # الحفظ برقم المراجعة: إن سبقتنا عملية أخرى لا تُعتمد النتيجة مرتين
    rev = int(live.get("rev") or 0)
    new = {**live, "rev": rev + 1}
    res = await db.matches.update_one({"id": room.mid, "status": {"$ne": "finished"}, "live.rev": rev}, {"$set": {**upd, "live": new}})
    if not res.matched_count:
        raise Conflict()
    room.live = new
    room.m.update({**upd, "live": new})
    await record_usage({**m, "questions": shown, "tiebreak_questions": []})
    from schedule import advance
    await advance({**m, **upd})


async def school_action(room: Room, side: str, msg: dict) -> bool:
    live, t = room.live, msg.get("t")
    if t == "ready":
        if live["phase"] != "lobby":
            return False
        live["ready"][side] = bool(msg.get("value"))
        return True
    q = await current_question(room)
    if not q or live["locked"] or live["revealed"] or live["phase"] != "running":
        raise ValueError("انتهى وقت الإجابة")
    res = live["results"].setdefault(q["id"], {})
    mode = qmode(live, q["id"])
    if t == "buzz":
        if mode != "buzz":
            raise ValueError("هذا السؤال ليس بطريقة الأسبق")
        if res.get("owner"):
            raise ValueError("سبقتكم المدرسة الأخرى" if res["owner"] != side else "لكم الإجابة الآن")
        res.update({"owner": side, "buzz_at": ms()})
        tm = int(q.get("time") or 60)
        live["timer"] = {"running": True, "deadline": ms() + tm * 1000, "remaining": tm}
        live["pause_reason"] = None
        notify(live, f"ضغطت {side_name(room, side)} أولاً، والإجابة لها", "info", to=("a", "b", "display", "judge"))
        return True
    if t in ("draft", "submit"):
        if mode == "turn" and res.get("owner") != side:
            raise ValueError("هذا السؤال للمدرسة الأخرى")
        if mode == "buzz" and res.get("owner") != side:
            raise ValueError("اضغطوا «نطلب الإجابة» أولاً" if not res.get("owner") else "سبقتكم المدرسة الأخرى")
        if res.get(side):
            raise ValueError("اعتُمدت إجابتكم بالفعل")
        flt = {"match_id": room.mid, "qid": q["id"], "side": side}
        if mode != "both" and ((await db.live_answers.find_one(flt, {"_id": 0, "submitted": 1})) or {}).get("submitted"):
            # بالدور أو الأسبق: الإجابة نهائية بعد تأكيدها، لأن المدرسة الأخرى تراها
            raise ValueError("أُرسلت إجابتكم وهي نهائية")
        upd = {"updated_at": ms()}
        if t == "draft":
            upd["value"] = msg.get("value")
        else:
            if "value" in msg:
                upd["value"] = msg.get("value")
            upd.update({"submitted": True, "submitted_at": ms()})
        await db.live_answers.update_one(flt, {"$set": upd}, upsert=True)
        await db.matches.update_one({"id": room.mid}, {"$inc": {"ans_rev": 1}})
        if t == "draft":
            ans = await answers_for(room.mid, q["id"])
            for s in room.socks:
                if s["side"] == "judge":
                    await send(s, {"t": "answer", "side": side, "value": msg.get("value"), "auto": auto_grade(q, msg.get("value"))})
                elif s["side"] in ("a", "b", "display") and s["side"] != side:
                    await send(s, {"t": "status", "side": side, "status": ans_status(ans.get(side), False)})
            return False
        return True
    raise ValueError("إجراء غير معروف")


async def on_disconnect(room: Room, sock: dict):
    if sock in room.socks:
        room.socks.remove(sock)
    await db.live_presence.delete_one({"sid": sock["sid"]})
    side = sock["side"]
    if side in ("a", "b") and not side_online(await presence(room.mid), side):
        async def lost():
            live = room.live
            if live["phase"] == "running" and live["timer"]["running"]:
                pause(live, f"انقطع اتصال {side_name(room, side)}")
            notify(live, f"انقطع اتصال {side_name(room, side)}" + ("، أُوقف المؤقت تلقائياً" if live["phase"] == "running" else ""), "error")
            return True
        try:
            await run_action(room, lost)
        except Exception:
            pass
    if room.socks:
        await broadcast(room)


async def touch(sock: dict, room: Room, extra: dict | None = None):
    await db.live_presence.update_one({"sid": sock["sid"]}, {"$set": {"mid": room.mid, "side": sock["side"], "name": sock["name"], "uid": sock["uid"],
                                                                     "proc": PROC, "seen": ms(), **(extra or {})}}, upsert=True)


async def ws_loop(ws: WebSocket, room: Room, sock: dict, user: dict | None):
    side = sock["side"]
    was_online = side_online(await presence(room.mid), side)
    room.socks.append(sock)
    await touch(sock, room)
    if side in ("a", "b") and not was_online and room.live["pause_reason"]:
        async def back():
            notify(room.live, f"عاد اتصال {side_name(room, side)}، يمكنك استئناف المؤقت", "info")
            return True
        try:
            await run_action(room, back)
        except Exception:
            pass
    await broadcast(room)
    try:
        while True:
            msg = await ws.receive_json()
            if msg.get("t") == "ping":
                if user and user.get("_sid") and not await session_ok(user["_sid"]):
                    # دخل الحساب من جهاز آخر: يخرج هذا الجهاز من الغرفة
                    await send(sock, {"t": "denied", "text": "سُجّل الدخول إلى حسابكم من جهاز آخر، فخرجتم من هذا الجهاز"})
                    await ws.close(4401)
                    break
                extra = {}
                if msg.get("rtt") is not None:
                    extra["rtt"] = int(msg["rtt"])
                if msg.get("lk") is not None:
                    extra["lk"] = str(msg["lk"])[:20]
                    extra["peers"] = int(msg.get("peers") or 0)
                await touch(sock, room, extra)
                await send(sock, {"t": "pong", "ts": msg.get("ts")})
                continue
            if side == "display":
                continue
            try:
                if side == "judge":
                    changed = await run_action(room, lambda: judge_action(room, user, msg))
                else:
                    changed = await run_action(room, lambda: school_action(room, side, msg))
            except ValueError as exc:
                await send(sock, {"t": "error", "text": str(exc)})
                continue
            if changed:
                await broadcast(room)
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        await on_disconnect(room, sock)


@router.websocket("/ws/match/{mid}")
async def match_ws(ws: WebSocket, mid: str, token: str = "", key: str = ""):
    await ws.accept()
    try:
        room = await get_room(mid)
    except HTTPException:
        await ws.close(4404)
        return
    if not room.m.get("_name_a"):
        await load_names(room)
    user = None
    if key:
        if not (room.live["display"]["enabled"] and secrets.compare_digest(key, room.live["display"]["key"])):
            await ws.send_json({"t": "denied", "text": "شاشة العرض غير مفعّلة لهذه المباراة"})
            await ws.close(4403)
            return
        side, name = "display", "شاشة العرض"
    else:
        user = await user_from_token(token)
        if user and user.get("_revoked"):
            await ws.send_json({"t": "denied", "text": "سُجّل الدخول إلى حسابكم من جهاز آخر، فخرجتم من هذا الجهاز"})
            await ws.close(4401)
            return
        side = await role_in(user, room.m) if user and not user.get("must_change_password") else None
        if not side:
            await ws.send_json({"t": "denied", "text": "لا تملك صلاحية دخول هذه الغرفة"})
            await ws.close(4403)
            return
        if side in ("a", "b") and not lobby_open(room.m) and room.m["status"] != "finished":
            await ws.send_json({"t": "denied", "text": f"تُفتح قاعة الانتظار قبل الموعد بـ {LOBBY_MINUTES} دقيقة"})
            await ws.close(4403)
            return
        name = user["full_name"]
    await ws_loop(ws, room, {"ws": ws, "side": side, "name": name, "uid": (user or {}).get("id"), "sid": secrets.token_hex(8)}, user)


async def expire_timers():
    """انتهاء المؤقت: تقوم به أي عملية من عمليات الخادم، ويُحفظ مرة واحدة برقم المراجعة."""
    now = ms()
    for m in await db.matches.find({"live.phase": "running", "live.timer.running": True, "live.timer.deadline": {"$lte": now}}, {"_id": 0, "id": 1}).to_list(50):
        try:
            room = await get_room(m["id"])
            if not room.m.get("_name_a"):
                await load_names(room)

            async def expire():
                t = room.live["timer"]
                if not (t["running"] and t["deadline"] and t["deadline"] <= ms()):
                    return False
                t.update({"running": False, "deadline": None, "remaining": 0})
                room.live["locked"] = True
                return True
            if await run_action(room, expire) and room.socks:
                await broadcast(room)
        except Exception:
            continue


async def sync_rooms():
    """يرى تغييرات العمليات الأخرى (إجراء، إجابة، دخول أو خروج طرف) ويعيد البث لمتصلي هذه العملية."""
    for room in [r for r in list(ROOMS.values()) if r.socks]:
        try:
            m = await db.matches.find_one({"id": room.mid}, {"_id": 0, "live.rev": 1, "ans_rev": 1, "status": 1})
            if not m:
                continue
            pres = await presence(room.mid)
            room.m["ans_rev"] = m.get("ans_rev")
            sig = (((m.get("live") or {}).get("rev")), m.get("ans_rev"), m.get("status"),
                   tuple(sorted((p["side"], p["name"], p.get("lk") or "", p.get("peers") or 0, (p.get("rtt") or 0) // 150) for p in pres)))
            if sig != room.sig:
                async with room.lock:
                    await room.reload()
                await broadcast(room)
        except Exception:
            continue


async def ticker():
    n = 0
    while True:
        await asyncio.sleep(0.5)
        n += 1
        try:
            await sync_rooms()
            if n % 2 == 0:
                await expire_timers()
            if n % 4 == 0:
                await db.matches.update_many({"live.phase": "running", "live.timer.running": True}, {"$set": {"live_hb": ms()}})
            if n % 120 == 0:
                await db.live_presence.delete_many({"seen": {"$lt": ms() - 10 * 60_000}})
                await track_lk_minutes()
        except Exception:
            continue


TECH_PAUSE = "توقف مؤقت لسبب تقني"


async def recover_rooms():
    # يُوقف المؤقت فقط إذا كان الخادم كله متوقفاً فعلاً (لا نبض منذ 8 ثوانٍ)،
    # حتى لا توقف عمليةٌ تبدأ مباراةً تديرها عملية أخرى سليمة
    for m in await db.matches.find({"live.phase": "running", "status": "live"}, NO_ID).to_list(100):
        live, t = normalize(m["live"]), m["live"]["timer"]
        hb = m.get("live_hb") or 0
        if ms() - hb < 8000:
            continue
        if t.get("running") and t.get("deadline"):
            t.update({"running": False, "remaining": max(0, round((t["deadline"] - min(hb or ms(), t["deadline"])) / 1000)), "deadline": None})
        live["pause_reason"] = TECH_PAUSE
        rev = int(live.get("rev") or 0)
        await db.matches.update_one({"id": m["id"], "live.rev": m["live"].get("rev")}, {"$set": {"live": {**live, "rev": rev + 1}}})


def month_key() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m")


async def track_lk_minutes():
    if not lk_enabled():
        return
    minute = int(time.time() // 60)
    mids = sorted({p["mid"] for p in await db.live_presence.find({"seen": {"$gt": ms() - 60_000}}, {"_id": 0, "mid": 1}).to_list(1000)})
    if not mids:
        return
    from livekit import api as lkapi
    total = 0
    try:
        async with lkapi.LiveKitAPI(LK_URL, LK_KEY, LK_SECRET) as lk:
            for mid in mids:
                m = await db.matches.find_one({"id": mid}, {"_id": 0, "room_name": 1}) or {}
                res = await lk.room.list_participants(lkapi.ListParticipantsRequest(room=m.get("room_name") or f"match-{mid}"))
                total += len(res.participants)
    except Exception:
        return
    if total:
        # عملية واحدة فقط تحتسب كل دقيقة
        await db.lk_usage.update_one({"id": month_key(), "last_min": {"$ne": minute}}, {"$inc": {"minutes": total}, "$set": {"last_min": minute}}, upsert=True)


# ---------- REST ----------
def lk_token(room_name: str, identity: str, name: str, publish: bool, hidden: bool = False) -> dict:
    if not lk_enabled():
        return {"enabled": False}
    from livekit import api as lkapi
    grants = lkapi.VideoGrants(room_join=True, room=room_name, can_subscribe=True, can_publish=publish, can_publish_data=False, hidden=hidden)
    tok = lkapi.AccessToken(LK_KEY, LK_SECRET).with_identity(identity).with_name(name).with_grants(grants).with_ttl(timedelta(hours=4)).to_jwt()
    return {"enabled": True, "token": tok, "url": LK_URL}


@router.get("/live/{mid}/lk-token")
async def live_token(mid: str, user: dict = Depends(require("school", *STAFF_ROLES))):
    m = await db.matches.find_one({"id": mid}, NO_ID)
    if not m:
        raise HTTPException(404, "المباراة غير موجودة")
    side = await role_in(user, m)
    if not side:
        raise HTTPException(403, "لا تملك صلاحية دخول هذه الغرفة")
    if side in ("a", "b") and not lobby_open(m):
        raise HTTPException(403, "قاعة الانتظار لم تُفتح بعد")
    room = ROOMS.get(mid)
    if (await video_for(mid, room.live if room else m.get("live")))["mode"] == "meet":
        return {"enabled": False, "meet": True}
    # هوية فريدة لكل جهاز: دخول جهازين بالحساب نفسه لا يطرد أحدهما الآخر من الفيديو
    identity = f"school-{side}-{secrets.token_hex(3)}" if side != "judge" else f"judge-{user['id']}-{secrets.token_hex(3)}"
    return lk_token(m.get("room_name") or f"match-{mid}", identity, user["full_name"], True)


@router.get("/display/{mid}/lk-token")
async def display_token(mid: str, key: str):
    room = await get_room(mid)
    if not (room.live["display"]["enabled"] and secrets.compare_digest(key, room.live["display"]["key"])):
        raise HTTPException(403, "شاشة العرض غير مفعّلة")
    if (await video_for(mid, room.live))["mode"] == "meet":
        return {"enabled": False, "meet": True}
    return lk_token(room.m.get("room_name") or f"match-{mid}", f"display-{secrets.token_hex(3)}", "شاشة العرض", False, hidden=True)


@router.get("/me/next-match")
async def my_next_match(user: dict = Depends(school_dep)):
    sid = user.get("school_id")
    flt = {"$or": [{"school_a_id": sid}, {"school_b_id": sid}]}
    m = await db.matches.find_one({**flt, "status": "live"}, {"_id": 0, "live": 0, "log": 0}) or \
        (await db.matches.find({**flt, "status": "scheduled"}, {"_id": 0, "live": 0, "log": 0}).sort("scheduled_at", 1).limit(1).to_list(1) or [None])[0]
    if not m:
        return None
    schools = {s["id"]: s for s in await db.schools.find({"id": {"$in": [m["school_a_id"], m["school_b_id"]]}}, SCHOOL_BRIEF).to_list(2)}
    opens = datetime.fromisoformat(m["scheduled_at"]) - timedelta(minutes=LOBBY_MINUTES)
    return clean({**m, "school_a": schools.get(m["school_a_id"]), "school_b": schools.get(m["school_b_id"]),
                  "opens_at": opens.isoformat(), "open": lobby_open(m)})


@router.get("/matches/{mid}/log")
async def match_log(mid: str, user: dict = Depends(staff_dep)):
    m = await db.matches.find_one({"id": mid}, NO_ID)
    if not m:
        raise HTTPException(404, "المباراة غير موجودة")
    if user["role"] == "judge" and user["id"] not in await effective_judges(m):
        raise HTTPException(403, "لا تملك صلاحية لهذه المباراة")
    log = m.get("log")
    if log is None and m.get("live"):
        room = ROOMS.get(mid) or Room(m)
        log = await build_log(room)
    schools = {s["id"]: s for s in await db.schools.find({"id": {"$in": [m["school_a_id"], m["school_b_id"]]}}, SCHOOL_BRIEF).to_list(2)}
    return clean({"match": {k: m.get(k) for k in ("id", "round", "scheduled_at", "status", "score_a", "score_b", "winner_id", "started_at", "started_by", "finished_at", "finished_by", "ended_early")},
                  "school_a": schools.get(m["school_a_id"]), "school_b": schools.get(m["school_b_id"]), "log": log or []})


def any_live_room() -> bool:
    return any(r.live["phase"] == "running" for r in ROOMS.values())  # ويُكمَّل بفحص status == live في قاعدة البيانات
