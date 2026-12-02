import os
from typing import Optional
import uuid
import secrets
from functools import cmp_to_key
from pathlib import Path
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo

import bcrypt
import jwt
from dotenv import load_dotenv
from fastapi import Depends, Header, HTTPException, Request
from motor.motor_asyncio import AsyncIOMotorClient

load_dotenv(Path(__file__).parent / ".env")

client = AsyncIOMotorClient(os.environ["MONGO_URL"])
db = client[os.environ["DB_NAME"]]
JWT_SECRET = os.environ["JWT_SECRET"]
MUSCAT = ZoneInfo("Asia/Muscat")

ADMIN_ROLES = ("super_admin", "admin")
STAFF_ROLES = ("super_admin", "admin", "judge")
GOVERNORATES = [
    "مسقط", "ظفار", "مسندم", "البريمي", "الداخلية", "شمال الباطنة",
    "جنوب الباطنة", "جنوب الشرقية", "شمال الشرقية", "الظاهرة", "الوسطى",
]
DEFAULT_SETTINGS = {
    "id": "league", "system": "round_robin", "questions_per_match": 7, "default_points": 1,
    "default_time": 60, "win_points": 3, "loss_points": 0, "question_mode": "no_repeat_school",
    "honors": 3, "tiebreak": "sudden_questions", "video_mode": "livekit",
    "type_mix": {"mcq": 2, "tf": 1, "fill": 1, "match": 1, "essay": 1, "oral": 1},
    "type_order": ["mcq", "tf", "fill", "match", "essay", "oral"],
    "schedule": {"start_date": "2026-11-01", "weekdays": [0], "times": ["09:00"], "holidays": []},
}
SCHOOL_BRIEF = {"_id": 0, "id": 1, "name": 1, "governorate": 1, "logo": 1, "active": 1, "withdrawn": 1}
NO_ID = {"_id": 0}


def clean(x):
    if isinstance(x, list):
        return [clean(i) for i in x]
    if isinstance(x, dict):
        return {k: clean(v) for k, v in x.items() if k != "_id"}
    return x


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return str(uuid.uuid4())


def hash_pw(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_pw(pw: str, hashed: str) -> bool:
    return bcrypt.checkpw(pw.encode(), hashed.encode())


def gen_password(n: int = 8) -> str:
    alphabet = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789"
    return "".join(secrets.choice(alphabet) for _ in range(n))


def make_token(user: dict, sid: str | None = None) -> str:
    payload = {"sub": user["id"], "role": user["role"], "exp": datetime.now(timezone.utc) + timedelta(days=7)}
    if sid:
        payload["sid"] = sid
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


# ---------- جلسة واحدة لحساب المدرسة (قرار 2 ديسمبر 2026) ----------
# حساب المدرسة يعمل من جهاز واحد في الوقت نفسه. الجلسة «نشطة» إذا وصل منها طلب خلال 3 دقائق.
SINGLE_SESSION_ROLES = ("school",)
SESSION_IDLE = 180  # ثانية
REVOKED_MSG = "سُجّل الدخول إلى حسابكم من جهاز آخر، فخرجتم من هذا الجهاز"


def _now_ts() -> float:
    return datetime.now(timezone.utc).timestamp()


async def active_session(user_id: str) -> dict | None:
    return await db.sessions.find_one({"user_id": user_id, "active": True, "seen": {"$gt": _now_ts() - SESSION_IDLE}}, NO_ID)


async def open_session(user: dict, agent: str = "") -> str:
    """يُنهي أي جلسة سابقة لهذا الحساب ويفتح جلسة جديدة."""
    await db.sessions.update_many({"user_id": user["id"], "active": True}, {"$set": {"active": False, "ended_at": now_iso(), "ended_reason": "دخول من جهاز آخر"}})
    sid = secrets.token_hex(12)
    await db.sessions.insert_one({"sid": sid, "user_id": user["id"], "active": True, "created_at": now_iso(), "seen": _now_ts(), "agent": agent[:200]})
    return sid


async def session_ok(sid: str | None, touch: bool = True) -> bool:
    if not sid:
        return False
    s = await db.sessions.find_one({"sid": sid}, NO_ID)
    if not s or not s.get("active"):
        return False
    if touch and _now_ts() - s.get("seen", 0) > 30:
        await db.sessions.update_one({"sid": sid}, {"$set": {"seen": _now_ts()}})
    return True


def public_user(u: dict) -> dict:
    return {k: u.get(k) for k in ("id", "username", "full_name", "role", "school_id", "active", "must_change_password", "created_at")}


async def user_from_token(token: str | None) -> dict | None:
    if not token:
        return None
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
    user = await db.users.find_one({"id": payload["sub"]}, NO_ID)
    if not user or not user.get("active", True):
        return None
    if user["role"] in SINGLE_SESSION_ROLES:
        if not await session_ok(payload.get("sid")):
            return {"_revoked": True}
        user["_sid"] = payload["sid"]
    return user


async def current_user(request: Request, authorization: str = Header(None)) -> dict:
    token = authorization[7:] if authorization and authorization.startswith("Bearer ") else None
    user = await user_from_token(token)
    if user and user.get("_revoked"):
        raise HTTPException(401, REVOKED_MSG)
    if not user:
        raise HTTPException(401, "انتهت الجلسة، يرجى تسجيل الدخول")
    if user.get("must_change_password") and request.url.path not in ("/api/auth/me", "/api/auth/change-password"):
        raise HTTPException(403, "يجب تغيير كلمة المرور المؤقتة أولاً")
    return user


def require(*roles):
    async def dep(user: dict = Depends(current_user)) -> dict:
        if user["role"] not in roles:
            raise HTTPException(403, "لا تملك صلاحية لهذه العملية")
        return user
    return dep


async def get_settings() -> dict:
    s = await db.settings.find_one({"id": "league"}, NO_ID)
    out = {**DEFAULT_SETTINGS, **(s or {})}
    if s and not s.get("type_mix") and s.get("questions_per_match"):
        order = DEFAULT_SETTINGS["type_order"]
        out["type_mix"] = {t: 0 for t in order}
        for i in range(int(s["questions_per_match"])):
            out["type_mix"][order[i % len(order)]] += 1
    out["questions_per_match"] = sum(out["type_mix"].values())
    return out


def local_to_utc_iso(date_str: str, time_str: str) -> str:
    dt = datetime.fromisoformat(f"{date_str}T{time_str}").replace(tzinfo=MUSCAT)
    return dt.astimezone(timezone.utc).isoformat()


def round_robin(ids: list) -> list:
    teams = list(ids)
    if len(teams) % 2:
        teams.append(None)
    n = len(teams)
    fixed, rot = teams[0], teams[1:]
    rounds = []
    for _ in range(n - 1):
        order = [fixed] + rot
        pairs = [(order[k], order[n - 1 - k]) for k in range(n // 2)]
        rounds.append([p for p in pairs if p[0] and p[1]])
        rot = [rot[-1]] + rot[:-1]
    return rounds


def teams(m: dict) -> set:
    """المدرستان المعروفتان في المباراة؛ في التصفيات قد يكون أحد الطرفين لم يتحدد بعد."""
    return {x for x in (m.get("school_a_id"), m.get("school_b_id")) if x}


# ---------- التصفيات (تحديد المراكز) ----------
PLACEMENT_SIZES = (4, 8, 16)


def build_placement(ids: list) -> list:
    """شجرة تصفيات تحدد كل المراكز: الفائزون يلتقون بالفائزين والخاسرون بالخاسرين
    حتى تُحسم المراكز من 1 إلى n. تُعيد قائمة مباريات مرقّمة بترتيب اللعب."""
    n, out, no = len(ids), [], 0
    first = []
    for i in range(n // 2):
        no += 1
        first.append(no)
        out.append({"no": no, "round": 1, "a": ids[2 * i], "b": ids[2 * i + 1], "feed_a": None, "feed_b": None, "group": [1, n]})
    cur, rnd = [(1, n, first)], 1
    while cur[0][1] - cur[0][0] + 1 > 2:
        rnd += 1
        nxt = []
        for lo, hi, ms in cur:
            half = (hi - lo + 1) // 2
            for take, glo, ghi in (("winner", lo, lo + half - 1), ("loser", lo + half, hi)):
                nm = []
                for j in range(0, len(ms), 2):
                    no += 1
                    nm.append(no)
                    out.append({"no": no, "round": rnd, "a": None, "b": None, "group": [glo, ghi],
                                "feed_a": {"no": ms[j], "take": take}, "feed_b": {"no": ms[j + 1], "take": take}})
                nxt.append((glo, ghi, nm))
        cur = nxt
    return out


def slot_label(feed: Optional[dict]) -> Optional[str]:
    if not feed:
        return None
    return f"{'الفائز' if feed['take'] == 'winner' else 'الخاسر'} من المباراة {feed['no']}"


def stage_label(group: list) -> str:
    lo, hi = group
    if hi - lo == 1:
        return "النهائي: المركزان الأول والثاني" if lo == 1 else f"تحديد المركزين {lo} و{hi}"
    return f"مسار المراكز {lo}–{hi}"


def placement_ranges(matches: list, ids: list) -> dict:
    """لكل مدرسة: أفضل مركز وأدنى مركز ما زالت تتنافس عليهما، بحسب آخر مباراة منتهية لها."""
    n = len(ids)
    rng = {sid: [1, n] for sid in ids}
    for m in sorted((x for x in matches if x.get("bracket") and x["status"] == "finished"), key=lambda x: x["bracket"]["no"]):
        lo, hi = m["bracket"]["group"]
        w = winner_of(m)
        if not w:
            continue
        half = (hi - lo + 1) // 2
        for sid in teams(m):
            if sid in rng:
                rng[sid] = [lo, lo + half - 1] if sid == w else [lo + half, hi]
    return rng


def winner_of(m: dict):
    if m.get("winner_id"):
        return m["winner_id"]
    sa, sb = m.get("score_a") or 0, m.get("score_b") or 0
    if sa == sb:
        return None
    return m["school_a_id"] if sa > sb else m["school_b_id"]


async def compute_standings() -> list:
    s = await get_settings()
    schools = await db.schools.find({}, SCHOOL_BRIEF).to_list(2000)
    table = {x["id"]: {**x, "active": x.get("active", True), "played": 0, "won": 0, "lost": 0, "qp": 0, "pts": 0, "correct": 0} for x in schools}
    h2h = {}
    finished = await db.matches.find({"status": "finished"}, NO_ID).to_list(5000)
    for m in finished:
        a, b = m["school_a_id"], m["school_b_id"]
        w = winner_of(m)
        for sid, score, correct in ((a, m.get("score_a") or 0, m.get("correct_a") or 0), (b, m.get("score_b") or 0, m.get("correct_b") or 0)):
            row = table.get(sid)
            if row is None:
                continue
            row["played"] += 1
            row["qp"] += score
            row["correct"] += correct
            if w == sid:
                row["won"] += 1
                row["pts"] += s["win_points"]
            else:
                row["lost"] += 1
                row["pts"] += s["loss_points"]
        if w:
            loser = b if w == a else a
            h2h[(w, loser)] = h2h.get((w, loser), 0) + 1

    def cmp(x, y):
        for key in ("pts", "qp"):
            if x[key] != y[key]:
                return y[key] - x[key]
        hx, hy = h2h.get((x["id"], y["id"]), 0), h2h.get((y["id"], x["id"]), 0)
        if hx != hy:
            return hy - hx
        return (x["name"] > y["name"]) - (x["name"] < y["name"])

    if s.get("system") == "placement":
        bracket = [m for m in finished if m.get("bracket")]
        if bracket or await db.matches.count_documents({"bracket": {"$exists": True}}):
            ids = [x["id"] for x in table.values() if x["active"]]
            rng = placement_ranges(bracket, ids)
            for x in table.values():
                x["range"] = rng.get(x["id"])
            base = cmp
            # الترتيب يتبع شجرة التصفيات أولاً، ثم النقاط داخل المسار الواحد
            cmp = lambda x, y: ((x["range"] or [99, 99]) > (y["range"] or [99, 99])) - ((x["range"] or [99, 99]) < (y["range"] or [99, 99])) or base(x, y)
    # المدرسة المنسحبة في المركز الأخير دائماً
    rank = cmp
    rows = sorted(table.values(), key=cmp_to_key(lambda x, y: (bool(x.get("withdrawn")) - bool(y.get("withdrawn"))) or rank(x, y)))
    for i, r in enumerate(rows):
        r["position"] = i + 1
    return rows


async def rounds_view() -> list:
    schools = {x["id"]: x for x in await db.schools.find({}, SCHOOL_BRIEF).to_list(2000)}
    rdocs = {r["round"]: r for r in await db.rounds.find({}, NO_ID).to_list(1000)}
    matches = await db.matches.find({}, {"_id": 0, "answers": 0, "live": 0, "log": 0, "replays.log": 0, "replays.questions": 0, "replays.tiebreak_questions": 0}).sort([("round", 1), ("scheduled_at", 1)]).to_list(5000)
    by_round = {}
    for m in matches:
        m["school_a"] = schools.get(m["school_a_id"])
        m["school_b"] = schools.get(m["school_b_id"])
        if m.get("bracket"):
            b = m["bracket"]
            m["no"], m["stage"] = b["no"], stage_label(b["group"])
            m["slot_a"], m["slot_b"] = slot_label(b.get("feed_a")), slot_label(b.get("feed_b"))
        by_round.setdefault(m["round"], []).append(m)
    out, next_marked = [], False
    for r in sorted(by_round):
        ms = by_round[r]
        playing = {x for m in ms for x in teams(m)}
        if any(m.get("bracket") for m in ms):
            ms.sort(key=lambda m: m["bracket"]["no"])
        done = all(m["status"] == "finished" for m in ms)
        state = "finished" if done else ("upcoming" if not next_marked else "scheduled")
        if not done:
            next_marked = True
        rd = rdocs.get(r, {})
        out.append({
            "round": r, "state": state, "matches": ms, "played": any(m["status"] != "scheduled" for m in ms),
            "date": rd.get("scheduled_at") or min(m["scheduled_at"] for m in ms), "fixed": rd.get("fixed", False),
            "judges": rd.get("judges", []), "type_mix": rd.get("type_mix"), "type_order": rd.get("type_order"),
            "byes": [schools[i] for i in schools if i not in playing and schools[i].get("active", True)],
        })
    return out
