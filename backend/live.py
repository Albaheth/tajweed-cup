import asyncio
import os
import random
import secrets
import time
from datetime import datetime, timezone, timedelta

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect

from core import db, now_iso, require, user_from_token, get_settings, clean, STAFF_ROLES, NO_ID, SCHOOL_BRIEF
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
            "display": {"enabled": False, "key": secrets.token_urlsafe(12)}, "celebrate": None, "tiebreak": []}


class Room:
    def __init__(self, m: dict):
        self.mid = m["id"]
        self.m = m
        self.live = m.get("live") or fresh_live(m)
        self.socks: list[dict] = []
        self.lock = asyncio.Lock()
        self.quality = {"a": None, "b": None}

    async def save(self):
        await db.matches.update_one({"id": self.mid}, {"$set": {"live": self.live}})

    def online(self, side):
        return any(s["side"] == side for s in self.socks)


ROOMS: dict[str, Room] = {}


async def get_room(mid: str) -> Room:
    m = await db.matches.find_one({"id": mid}, NO_ID)
    if not m:
        raise HTTPException(404, "المباراة غير موجودة")
    if not (m.get("school_a_id") and m.get("school_b_id")):
        raise HTTPException(400, "لم يتحدد طرفا هذه المباراة بعد: تنتظر نتائج المباريات السابقة في التصفيات")
    room = ROOMS.get(mid)
    if room is None:
        room = ROOMS[mid] = Room(m)
        if not m.get("live"):
            await room.save()
    room.m = {**m, "live": room.live}
    return room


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


async def snapshot(room: Room, role: str) -> dict:
    m, live = room.m, room.live
    schools = {s["id"]: s for s in await db.schools.find({"id": {"$in": [m["school_a_id"], m["school_b_id"]]}}, {**SCHOOL_BRIEF, "students": 1}).to_list(2)}
    jids = await effective_judges(m)
    names = {u["id"]: u["full_name"] for u in await db.users.find({"id": {"$in": jids}}, {"_id": 0, "id": 1, "full_name": 1}).to_list(50)}
    q = await current_question(room)
    ans = await answers_for(room.mid, q["id"]) if q else {}
    qs = {x["id"]: x for x in await db.questions.find({"id": {"$in": live["order"]}}, {"_id": 0, "id": 1, "type": 1, "text": 1, "points": 1, "time": 1}).to_list(200)}
    queue = [{**qs.get(i, {"id": i, "type": "essay", "text": "سؤال محذوف"}), **(live["edits"].get(i) or {}), "tiebreak": i in live["tiebreak"],
              "done": bool((live["results"].get(i) or {}).get("a") and (live["results"].get(i) or {}).get("b"))} for i in live["order"]]
    out = {
        "match": {"id": m["id"], "round": m["round"], "scheduled_at": m["scheduled_at"], "status": m["status"],
                  "school_a": schools.get(m["school_a_id"]), "school_b": schools.get(m["school_b_id"]),
                  "score_a": m.get("score_a"), "score_b": m.get("score_b"), "winner_id": m.get("winner_id")},
        "role": role, "phase": live["phase"], "ready": live["ready"], "idx": live["idx"], "total": len(live["order"]),
        "timer": live["timer"], "now": ms(), "pause_reason": live["pause_reason"], "locked": live["locked"], "revealed": live["revealed"],
        "muted": live["muted"], "celebrate": live["celebrate"], "score": scores(live),
        "online": {"a": room.online("a"), "b": room.online("b"), "judges": sorted({s["name"] for s in room.socks if s["side"] == "judge"}),
                   "display": sum(1 for s in room.socks if s["side"] == "display")},
        "judges": [names.get(j, "—") for j in jids], "lk": lk_enabled(), "video": await video_for(room.mid, live), "early": is_early(live) if live["phase"] == "running" else False,
        "stats": match_stats(m) if live["phase"] == "finished" else None, "ended_early": m.get("ended_early"),
        "results": live["results"].get(q["id"], {}) if q else {},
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
        out.update({"queue": queue, "full_question": q, "quality": room.quality, "display": live["display"],
                    "answers": {s: {"value": (ans.get(s) or {}).get("value"), "auto": auto_grade(q, (ans.get(s) or {}).get("value")) if q else None} for s in ("a", "b")},
                    "bank": {"unused": await db.questions.count_documents({"deleted": {"$ne": True}, "usage.0": {"$exists": False}}),
                             "used": await db.questions.count_documents({"deleted": {"$ne": True}, "usage.0": {"$exists": True}})}})
    elif role in ("a", "b") and q:
        out["mine"] = (ans.get(role) or {}).get("value")
        if live["revealed"]:
            other = "b" if role == "a" else "a"
            out["other"] = (ans.get(other) or {}).get("value")
    elif role == "display" and q and live["revealed"]:
        out["answers"] = {s: (ans.get(s) or {}).get("value") for s in ("a", "b")}
    return clean(out)


async def send(sock: dict, msg: dict):
    try:
        await sock["ws"].send_json(msg)
    except Exception:
        pass


async def broadcast(room: Room):
    cache = {}
    for s in list(room.socks):
        if s["side"] not in cache:
            cache[s["side"]] = await snapshot(room, s["side"])
        await send(s, {"t": "state", "state": cache[s["side"]]})


async def alert(room: Room, text: str, level: str = "warn", to=("judge",)):
    for s in list(room.socks):
        if s["side"] in to:
            await send(s, {"t": "alert", "text": text, "level": level})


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
                if p.identity == f"school-{side}":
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
               "shown_at": res.get("shown_at"), "question": q}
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
async def judge_action(room: Room, user: dict, msg: dict):
    live, t = room.live, msg.get("t")
    if room.m["status"] == "finished":
        raise ValueError("انتهت المباراة")
    if t == "start":
        if live["phase"] != "lobby":
            raise ValueError("المباراة بدأت بالفعل")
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
        live["edits"][qid] = {**(live["edits"].get(qid) or {}), **e}
    elif t == "show":
        if live["phase"] != "running":
            raise ValueError("ابدأ المباراة أولاً")
        nxt = live["idx"] + 1
        if nxt >= len(live["order"]):
            raise ValueError("لا يوجد سؤال تالٍ، استدعِ سؤالاً ترجيحياً أو أنهِ المباراة")
        if live["idx"] >= 0:
            cur = live["results"].get(live["order"][live["idx"]]) or {}
            if not (cur.get("a") and cur.get("b")):
                raise ValueError("اعتمد إجابتي الفريقين أولاً")
        live["idx"] = nxt
        q = await current_question(room)
        live["results"].setdefault(q["id"], {})["shown_at"] = ms()
        live["timer"] = {"running": True, "deadline": ms() + int(q.get("time") or 60) * 1000, "remaining": int(q.get("time") or 60)}
        live.update({"locked": False, "revealed": False, "celebrate": None, "pause_reason": None})
    elif t == "pause":
        pause(live, "أوقفه المحكّم")
    elif t == "resume":
        if not live["timer"]["running"] and live["timer"]["remaining"] > 0 and not live["locked"]:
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
    elif t == "verdict":
        side, verdict = msg.get("side"), msg.get("verdict")
        q = await current_question(room)
        if not q or side not in ("a", "b") or verdict not in ("correct", "half", "wrong"):
            raise ValueError("طلب غير صالح")
        res = live["results"].setdefault(q["id"], {})
        if res.get(side):
            raise ValueError(f"اعتمدها {res[side]['by_name']} مسبقاً")
        pts = float(q.get("points") or 1)
        points = pts if verdict == "correct" else pts / 2 if verdict == "half" else 0
        res[side] = {"verdict": verdict, "points": points, "by": user["id"], "by_name": user["full_name"], "at": now_iso()}
        if points:
            live["celebrate"] = {"side": side, "points": points, "name": side_name(room, side), "at": ms()}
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
        await db.matches.update_one({"id": room.mid}, {"$push": {"tiebreak_questions": qid}})
    elif t == "display":
        live["display"]["enabled"] = bool(msg.get("enabled"))
    elif t == "video":
        # تحويل الاتصال أثناء المباراة دون المساس بالمؤقت أو الأسئلة أو النقاط
        mode = msg.get("mode")
        if mode not in ("livekit", "meet"):
            raise ValueError("طلب غير صالح")
        if mode == "meet" and not (await video_for(room.mid))["has_link"]:
            raise ValueError("لا يوجد رابط جوجل ميت: أضف الرابط الاحتياطي العام في إعدادات الدوري")
        live["video_override"] = mode
        text = ("تحوّل الاتصال إلى جوجل ميت: اضغطوا «افتح الاجتماع هنا» في مكان الفيديو" if mode == "meet"
                else "عاد الاتصال إلى فيديو المنصة: أغلقوا نافذة جوجل ميت")
        await alert(room, text, "info", to=("a", "b", "display", "judge"))
    elif t == "finish":
        await finish(room, user, (msg.get("reason") or "").strip())
    else:
        raise ValueError("إجراء غير معروف")


def is_early(live: dict) -> bool:
    if live["idx"] < len(live["order"]) - 1:
        return True
    cur = live["results"].get(live["order"][live["idx"]]) or {} if live["idx"] >= 0 else {}
    return not (cur.get("a") and cur.get("b"))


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
    upd = {"status": "finished", "score_a": sc["a"], "score_b": sc["b"], "correct_a": sc["correct_a"], "correct_b": sc["correct_b"],
           "winner_id": m["school_a_id"] if sc["a"] > sc["b"] else m["school_b_id"], "finished_at": now_iso(), "finished_by": user["full_name"],
           "log": await build_log(room), "live": live,
           "ended_early": {"reason": reason, "by": user["full_name"], "at": now_iso(), "shown": len(shown), "total": len(live["order"])} if early else None}
    await db.matches.update_one({"id": room.mid}, {"$set": upd})
    room.m.update(upd)
    await record_usage({**m, "questions": shown, "tiebreak_questions": []})
    from schedule import advance
    await advance({**m, **upd})
    live["celebrate"] = {"side": "a" if sc["a"] > sc["b"] else "b", "points": 0, "name": side_name(room, "a" if sc["a"] > sc["b"] else "b"), "at": ms(), "final": True}


async def school_action(room: Room, side: str, msg: dict):
    live, t = room.live, msg.get("t")
    if t == "ready":
        if live["phase"] != "lobby":
            return False
        live["ready"][side] = bool(msg.get("value"))
        return True
    q = await current_question(room)
    if t in ("draft", "submit"):
        if not q or live["locked"] or live["revealed"] or live["phase"] != "running":
            raise ValueError("انتهى وقت الإجابة")
        if (live["results"].get(q["id"]) or {}).get(side):
            raise ValueError("اعتُمدت إجابتكم بالفعل")
        flt = {"match_id": room.mid, "qid": q["id"], "side": side}
        upd = {"updated_at": ms()}
        if t == "draft":
            upd["value"] = msg.get("value")
        else:
            if "value" in msg:
                upd["value"] = msg.get("value")
            upd.update({"submitted": True, "submitted_at": ms()})
        await db.live_answers.update_one(flt, {"$set": upd}, upsert=True)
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
    side = sock["side"]
    if side in ("a", "b") and not room.online(side):
        live = room.live
        if live["phase"] == "running" and live["timer"]["running"]:
            pause(live, f"انقطع اتصال {side_name(room, side)}")
            await room.save()
        await alert(room, f"انقطع اتصال {side_name(room, side)}، أُوقف المؤقت تلقائياً", "error")
    await broadcast(room)


async def ws_loop(ws: WebSocket, room: Room, sock: dict, user: dict | None):
    room.socks.append(sock)
    if sock["side"] in ("a", "b") and sum(1 for s in room.socks if s["side"] == sock["side"]) == 1 and room.live["pause_reason"]:
        await alert(room, f"عاد اتصال {side_name(room, sock['side'])}، يمكنك استئناف المؤقت", "info")
    await broadcast(room)
    try:
        while True:
            msg = await ws.receive_json()
            if msg.get("t") == "ping":
                if sock["side"] in ("a", "b") and msg.get("rtt") is not None:
                    room.quality[sock["side"]] = int(msg["rtt"])
                await send(sock, {"t": "pong", "ts": msg.get("ts")})
                continue
            if sock["side"] == "display":
                continue
            async with room.lock:
                try:
                    if sock["side"] == "judge":
                        await judge_action(room, user, msg)
                        changed = True
                    else:
                        changed = await school_action(room, sock["side"], msg)
                    if changed:
                        await room.save()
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
    await ws_loop(ws, room, {"ws": ws, "side": side, "name": name, "uid": (user or {}).get("id")}, user)


async def ticker():
    n = 0
    while True:
        await asyncio.sleep(1)
        n += 1
        for room in list(ROOMS.values()):
            t = room.live["timer"]
            if t["running"] and n % 2 == 0:
                await db.matches.update_one({"id": room.mid}, {"$set": {"live_hb": ms()}})
            if t["running"] and t["deadline"] and t["deadline"] <= ms():
                async with room.lock:
                    t.update({"running": False, "deadline": None, "remaining": 0})
                    room.live["locked"] = True
                    await room.save()
                await broadcast(room)
        if n % 60 == 0:
            await track_lk_minutes()


TECH_PAUSE = "توقف مؤقت لسبب تقني"


async def recover_rooms():
    for m in await db.matches.find({"live.phase": "running", "status": "live"}, NO_ID).to_list(100):
        live, t = m["live"], m["live"]["timer"]
        if t.get("running") and t.get("deadline"):
            hb = m.get("live_hb") or ms()
            t.update({"running": False, "remaining": max(0, round((t["deadline"] - min(hb, t["deadline"])) / 1000)), "deadline": None})
        live["pause_reason"] = TECH_PAUSE
        await db.matches.update_one({"id": m["id"]}, {"$set": {"live": live}})
        room = ROOMS[m["id"]] = Room({**m, "live": live})
        await load_names(room)


def month_key() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m")


async def track_lk_minutes():
    if not lk_enabled():
        return
    active = [r for r in ROOMS.values() if r.live["phase"] in ("lobby", "running") and r.socks]
    if not active:
        return
    from livekit import api as lkapi
    total = 0
    try:
        async with lkapi.LiveKitAPI(LK_URL, LK_KEY, LK_SECRET) as lk:
            for r in active:
                res = await lk.room.list_participants(lkapi.ListParticipantsRequest(room=r.m.get("room_name") or f"match-{r.mid}"))
                total += len(res.participants)
    except Exception:
        return
    if total:
        await db.lk_usage.update_one({"id": month_key()}, {"$inc": {"minutes": total}}, upsert=True)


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
    identity = f"school-{side}" if side != "judge" else f"judge-{user['id']}"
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
    return any(r.live["phase"] == "running" for r in ROOMS.values())
