from datetime import date, datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from core import (
    db, new_id, now_iso, require, get_settings, local_to_utc_iso, round_robin, rounds_view, clean,
    ADMIN_ROLES, STAFF_ROLES, NO_ID, SCHOOL_BRIEF, build_placement, PLACEMENT_SIZES, winner_of, teams,
)
import random
from admin_tools import backup

router = APIRouter(prefix="/api")
admin_dep = require(*ADMIN_ROLES)
staff_dep = require(*STAFF_ROLES)


def new_match(rnd: int, a: str, b: str, when: str) -> dict:
    mid = new_id()
    return {"id": mid, "round": rnd, "school_a_id": a, "school_b_id": b, "scheduled_at": when, "status": "scheduled",
            "score_a": 0, "score_b": 0, "correct_a": 0, "correct_b": 0, "winner_id": None, "questions": [],
            "tiebreak_questions": [], "judges": None, "room_name": f"match-{mid}", "created_at": now_iso()}


def iter_slots(sched: dict, after_iso: Optional[str] = None, skip: set = frozenset()):
    d = date.fromisoformat(sched["start_date"])
    holidays = set(sched.get("holidays") or [])
    wds = {(w + 6) % 7 for w in (sched.get("weekdays") or [0])}
    times = sorted(sched.get("times") or ["09:00"])
    after = datetime.fromisoformat(after_iso) if after_iso else None
    for _ in range(3650):
        if d.weekday() in wds and d.isoformat() not in holidays:
            for t in times:
                iso = local_to_utc_iso(d.isoformat(), t)
                if (after is None or datetime.fromisoformat(iso) > after) and iso not in skip:
                    yield iso
        d += timedelta(days=1)
    raise HTTPException(400, "تعذّر إيجاد مواعيد ضمن النسق المحدد")


def next_slot(sched, after_iso, skip=frozenset()):
    return next(iter_slots(sched, after_iso, skip))


async def ensure_rounds():
    known = {r["round"] for r in await db.rounds.find({}, {"_id": 0, "round": 1}).to_list(1000)}
    matches = await db.matches.find({}, {"_id": 0, "round": 1, "scheduled_at": 1}).to_list(5000)
    first = {}
    for m in matches:
        first[m["round"]] = min(first.get(m["round"], m["scheduled_at"]), m["scheduled_at"])
    for r, when in first.items():
        if r not in known:
            await db.rounds.insert_one({"id": new_id(), "round": r, "scheduled_at": when, "fixed": False, "judges": [], "created_at": now_iso()})
    await db.rounds.delete_many({"round": {"$nin": list(first)}})
    await db.matches.update_many({"room_name": {"$exists": False}}, [{"$set": {"room_name": {"$concat": ["match-", "$id"]}}}])
    await db.matches.update_many({"judges": {"$size": 0}, "judges_override": {"$ne": True}}, {"$set": {"judges": None}})


async def round_info():
    rounds = await db.rounds.find({}, NO_ID).sort("round", 1).to_list(1000)
    played = set(await db.matches.distinct("round", {"status": {"$ne": "scheduled"}}))
    for r in rounds:
        r["played"] = r["round"] in played
    return rounds


async def per_slot() -> int:
    """أقصى عدد للمباريات في الموعد الواحد (0 = كل مباريات الجولة في موعد واحد)."""
    return int((await get_settings())["schedule"].get("per_slot") or 0)


async def round_queue(rnd: int) -> list:
    """مباريات الجولة التي يحدد النسقُ موعدها، بترتيب ثابت (رقم المباراة في التصفيات، ثم ترتيب الإنشاء)."""
    # كل مباريات الجولة غير المنتهية بترتيبها، ومنها ذات الوقت الخاص: تحتفظ بمكانها في الترتيب ولا يتغير وقتها
    ms = await db.matches.find({"round": rnd, "status": "scheduled"}, NO_ID).to_list(500)
    return sorted(ms, key=lambda m: ((m.get("bracket") or {}).get("no", 0), m.get("created_at", ""), m["id"]))


async def slots_needed(rnd: int, k: int) -> int:
    n = len(await round_queue(rnd))
    return max(1, -(-n // k)) if k else 1


async def apply_changes(changes: list):
    k = await per_slot()
    for c in changes:
        upd = {"scheduled_at": c["new"]}
        if "fixed" in c:
            upd["fixed"] = c["fixed"]
        await db.rounds.update_one({"round": c["round"]}, {"$set": upd})
        slots = c.get("slots") or [c["new"]]
        queue = await round_queue(c["round"])
        for i, m in enumerate(queue):
            if m.get("time_override"):
                continue
            # كل دفعة من k مباريات في موعد، والدفعة التالية في الموعد الذي يليه
            when = slots[min(i // k, len(slots) - 1)] if k else slots[0]
            await db.matches.update_one({"id": m["id"]}, {"$set": {"scheduled_at": when}})


async def redistribute(rnd: int):
    """يعيد توزيع مباريات جولة على مواعيدها: يبدأ من موعد الجولة ثم مواعيد النسق التالية الخالية."""
    rd = await db.rounds.find_one({"round": rnd}, NO_ID)
    if not rd:
        return
    sched = (await get_settings())["schedule"]
    more = iter_slots(sched, rd["scheduled_at"], await busy_times(exclude_round=rnd))
    slots = [rd["scheduled_at"]] + [next(more) for _ in range(await slots_needed(rnd, int(sched.get("per_slot") or 0)) - 1)]
    await apply_changes([{"round": rnd, "new": rd["scheduled_at"], "slots": slots}])


async def busy_times(exclude_round: Optional[int] = None, only_fixed: bool = False) -> set:
    rounds = await round_info()
    keep = {r["round"] for r in rounds if r["round"] != exclude_round and (not only_fixed or (r.get("fixed") and not r["played"]))}
    return set(await db.matches.distinct("scheduled_at", {"round": {"$in": list(keep)}}))


async def plan_pattern(round_numbers: Optional[set] = None, after_iso: Optional[str] = None) -> list:
    sched = (await get_settings())["schedule"]
    k = int(sched.get("per_slot") or 0)
    rounds = await round_info()
    played_rounds = [r["round"] for r in rounds if r["played"]]
    played_times = await db.matches.distinct("scheduled_at", {"round": {"$in": played_rounds}})
    after = after_iso or (max(played_times) if played_times else None)
    targets = [r for r in rounds if not r["played"] and not r.get("fixed") and (round_numbers is None or r["round"] in round_numbers)]
    skip = await busy_times(only_fixed=True)
    slots = iter_slots(sched, after, skip)
    out = []
    for r in targets:
        got = [next(slots) for _ in range(await slots_needed(r["round"], k))]
        out.append({"round": r["round"], "old": r["scheduled_at"], "new": got[0], "slots": got})
    return out


class ScheduleIn(BaseModel):
    start_date: str
    weekdays: List[int] = Field(min_length=1)
    times: List[str] = Field(min_length=1)
    holidays: List[str] = []
    per_slot: int = Field(default=0, ge=0, le=64)


class GenerateIn(BaseModel):
    mode: str = "append"
    system: Optional[str] = None  # round_robin | placement


class PostponeIn(BaseModel):
    mode: str
    date: Optional[str] = None
    time: Optional[str] = None
    dry_run: bool = True


class JudgesIn(BaseModel):
    judges: Optional[List[str]] = None


@router.put("/league/schedule")
async def save_schedule(body: ScheduleIn, _: dict = Depends(admin_dep)):
    try:
        date.fromisoformat(body.start_date)
        for t in body.times:
            local_to_utc_iso(body.start_date, t)
        for h in body.holidays:
            date.fromisoformat(h)
    except ValueError:
        raise HTTPException(400, "تاريخ أو وقت غير صحيح")
    if any(w not in range(7) for w in body.weekdays):
        raise HTTPException(400, "يوم غير صالح")
    data = body.model_dump()
    data["times"] = sorted(set(data["times"]))
    data["holidays"] = sorted(set(data["holidays"]))
    await db.settings.update_one({"id": "league"}, {"$set": {"schedule": data}}, upsert=True)
    return data


@router.post("/league/apply-pattern")
async def apply_pattern(dry_run: bool = True, _: dict = Depends(admin_dep)):
    changes = await plan_pattern()
    if not dry_run:
        await backup("تطبيق نسق الجدولة")
        await apply_changes(changes)
    return {"changes": changes}


@router.post("/league/generate")
async def generate(body: GenerateIn, _: dict = Depends(admin_dep)):
    if body.mode not in ("append", "rebuild"):
        raise HTTPException(400, "وضع غير صالح")
    system = body.system or (await get_settings()).get("system", "round_robin")
    if system not in ("round_robin", "placement"):
        raise HTTPException(400, "نظام غير صالح")
    schools = await db.schools.find({"active": {"$ne": False}}, {"_id": 0, "id": 1}).sort("created_at", 1).to_list(2000)
    ids = [s["id"] for s in schools]
    if len(ids) < 2:
        raise HTTPException(400, "أضف مدرستين مفعّلتين على الأقل")
    if system == "placement":
        return await generate_placement(ids)
    if await db.matches.count_documents({"bracket": {"$exists": True}}):
        raise HTTPException(400, "الجدول الحالي جدول تصفيات. احذف جولاته أولاً من «تحديد وحذف» ثم ولّد دوري النقاط")
    await db.settings.update_one({"id": "league"}, {"$set": {"system": "round_robin"}}, upsert=True)
    await backup("توليد الجدول" if body.mode == "rebuild" else "إضافة مباريات ناقصة")
    if body.mode == "rebuild":
        await db.matches.delete_many({"status": "scheduled"})
        await ensure_rounds()
    existing = await db.matches.find({}, NO_ID).to_list(5000)
    have = {frozenset((m["school_a_id"], m["school_b_id"])) for m in existing}
    rounds = await round_info()
    after = max((r["scheduled_at"] for r in rounds), default=None)
    max_round = max((r["round"] for r in rounds), default=0)
    busy = {}
    for m in existing:
        busy.setdefault(m["round"], set()).update((m["school_a_id"], m["school_b_id"]))
    open_rounds = [r["round"] for r in rounds if not r["played"]] if body.mode == "append" else []
    new_rounds, created = [], 0
    for pairs in round_robin(ids):
        for a, b in pairs:
            if frozenset((a, b)) in have:
                continue
            target = next((r for r in open_rounds + new_rounds if a not in busy.get(r, set()) and b not in busy.get(r, set())), None)
            if target is None:
                max_round += 1
                target = max_round
                new_rounds.append(target)
            busy.setdefault(target, set()).update((a, b))
            rd = next((r for r in rounds if r["round"] == target), None)
            await db.matches.insert_one(new_match(target, a, b, rd["scheduled_at"] if rd else now_iso()))
            have.add(frozenset((a, b)))
            created += 1
    await ensure_rounds()
    if body.mode == "rebuild":
        await apply_changes(await plan_pattern())
    elif new_rounds:
        await apply_changes(await plan_pattern(set(new_rounds), after))
    return {"created": created, "rounds": await rounds_view()}


@router.post("/rounds/{n}/postpone")
async def postpone(n: int, body: PostponeIn, _: dict = Depends(admin_dep)):
    rounds = await round_info()
    rd = next((r for r in rounds if r["round"] == n), None)
    if not rd:
        raise HTTPException(404, "الجولة غير موجودة")
    if rd["played"]:
        raise HTTPException(400, "لا يمكن تأجيل جولة لُعبت أو بدأت")
    sched = (await get_settings())["schedule"]
    k = int(sched.get("per_slot") or 0)
    if body.mode == "date":
        try:
            new = local_to_utc_iso(body.date, body.time or "09:00")
        except (ValueError, TypeError):
            raise HTTPException(400, "التاريخ أو الوقت غير صحيح")
        # الدفعة الأولى في الموعد المختار، وما بعدها في مواعيد النسق التالية الخالية
        rest = iter_slots(sched, new, await busy_times(exclude_round=n))
        slots = [new] + [next(rest) for _ in range(await slots_needed(n, k) - 1)]
        changes = [{"round": n, "old": rd["scheduled_at"], "new": new, "slots": slots, "fixed": True}]
    elif body.mode == "shift":
        skip = await busy_times(only_fixed=True)
        skip -= set(await db.matches.distinct("scheduled_at", {"round": n}))
        it = iter_slots(sched, rd["scheduled_at"], skip)
        changes = []
        for r in [x for x in rounds if x["round"] >= n and not x["played"] and (x["round"] == n or not x.get("fixed"))]:
            got = [next(it) for _ in range(await slots_needed(r["round"], k))]
            changes.append({"round": r["round"], "old": r["scheduled_at"], "new": got[0], "slots": got, "fixed": False})
    else:
        raise HTTPException(400, "وضع غير صالح")
    if not body.dry_run:
        await backup(f"تأجيل الجولة {n}")
        await apply_changes(changes)
    return {"changes": changes}


async def valid_staff(ids: list):
    if not ids:
        return
    count = await db.users.count_documents({"id": {"$in": ids}, "role": {"$in": list(STAFF_ROLES)}})
    if count != len(set(ids)):
        raise HTTPException(400, "محكّم غير صالح")


@router.put("/rounds/{n}/judges")
async def round_judges(n: int, body: JudgesIn, _: dict = Depends(admin_dep)):
    await valid_staff(body.judges or [])
    await db.rounds.update_one({"round": n}, {"$set": {"judges": body.judges or []}})
    return {"ok": True}


@router.put("/matches/{mid}/judges")
async def match_judges(mid: str, body: JudgesIn, _: dict = Depends(admin_dep)):
    await valid_staff(body.judges or [])
    await db.matches.update_one({"id": mid}, {"$set": {"judges": body.judges, "judges_override": body.judges is not None}})
    return {"ok": True}


@router.get("/staff")
async def staff(_: dict = Depends(admin_dep)):
    users = await db.users.find({"role": {"$in": list(STAFF_ROLES)}, "active": {"$ne": False}}, {"_id": 0, "id": 1, "full_name": 1, "username": 1, "role": 1}).to_list(500)
    return clean(users)


@router.get("/live/matches")
async def live_matches(user: dict = Depends(staff_dep)):
    rounds = {r["round"]: r for r in await db.rounds.find({}, NO_ID).to_list(1000)}
    schools = {s["id"]: s for s in await db.schools.find({}, SCHOOL_BRIEF).to_list(2000)}
    names = {u["id"]: u["full_name"] for u in await db.users.find({"role": {"$in": list(STAFF_ROLES)}}, {"_id": 0, "id": 1, "full_name": 1}).to_list(500)}
    matches = await db.matches.find({"status": {"$ne": "finished"}}, {"_id": 0, "answers": 0, "live": 0, "log": 0}).sort("scheduled_at", 1).to_list(500)
    out = []
    for m in matches:
        judges = m.get("judges") if m.get("judges") is not None else rounds.get(m["round"], {}).get("judges", [])
        if user["role"] == "judge" and user["id"] not in judges:
            continue
        out.append({**m, "school_a": schools.get(m["school_a_id"]), "school_b": schools.get(m["school_b_id"]),
                    "effective_judges": [{"id": j, "name": names.get(j, "—")} for j in judges], "judges_inherited": m.get("judges") is None,
                    "can_enter": user["role"] == "super_admin" or user["id"] in judges})
    return clean(out)


# ---------- حذف جولات محددة ----------
DELETE_PLAYED_PHRASE = "حذف الجولات المنتهية"


class DeleteRoundsIn(BaseModel):
    rounds: List[int] = Field(min_length=1)
    confirm: Optional[str] = None


async def remove_matches(ids: list):
    """يحذف مباريات وكل ما يتبعها: الإجابات، وإعداد الفيديو، وسجل استخدامها في بنك الأسئلة."""
    from live import ROOMS
    if not ids:
        return
    await db.matches.delete_many({"id": {"$in": ids}})
    await db.live_answers.delete_many({"match_id": {"$in": ids}})
    await db.match_video.delete_many({"match_id": {"$in": ids}})
    await db.questions.update_many({"usage.match_id": {"$in": ids}}, {"$pull": {"usage": {"match_id": {"$in": ids}}}})
    for mid in ids:
        ROOMS.pop(mid, None)


@router.post("/rounds/delete")
async def delete_rounds(body: DeleteRoundsIn, _: dict = Depends(admin_dep)):
    from live import any_live_room
    nums = sorted(set(body.rounds))
    matches = await db.matches.find({"round": {"$in": nums}}, {"_id": 0, "id": 1, "status": 1}).to_list(5000)
    if any(m["status"] == "live" for m in matches) or any_live_room():
        raise HTTPException(409, "لا يمكن الحذف أثناء وجود مباراة مباشرة جارية")
    played = sum(1 for m in matches if m["status"] != "scheduled")
    if played and (body.confirm or "").strip() != DELETE_PLAYED_PHRASE:
        raise HTTPException(400, f"في الجولات المحددة {played} مباراة منتهية. اكتب عبارة التأكيد كما هي")
    await backup(f"حذف الجولات {', '.join(map(str, nums))}")
    await remove_matches([m["id"] for m in matches])
    await db.rounds.delete_many({"round": {"$in": nums}})
    await ensure_rounds()
    return {"rounds": len(nums), "matches": len(matches), "played": played}


# ---------- طريقة الفيديو لكل مباراة ----------
class MatchVideoIn(BaseModel):
    mode: str = "default"  # default = يتبع الإعداد العام
    url: Optional[str] = None


@router.get("/matches/{mid}/video")
async def get_match_video(mid: str, _: dict = Depends(admin_dep)):
    doc = await db.match_video.find_one({"match_id": mid}, NO_ID) or {}
    return {"mode": doc.get("mode") or "default", "url": doc.get("url") or ""}


@router.put("/matches/{mid}/video")
async def set_match_video(mid: str, body: MatchVideoIn, _: dict = Depends(admin_dep)):
    if body.mode not in ("default", "livekit", "meet"):
        raise HTTPException(400, "طريقة الفيديو غير صالحة")
    url = (body.url or "").strip()
    if url and not url.startswith("https://"):
        raise HTTPException(400, "رابط الاجتماع يجب أن يبدأ بـ https://")
    if body.mode == "meet" and not url and not (await db.settings.find_one({"id": "video_private"}, NO_ID) or {}).get("meet_url"):
        raise HTTPException(400, "أضف رابط جوجل ميت لهذه المباراة، أو الرابط الاحتياطي العام في إعدادات الدوري")
    if not await db.matches.count_documents({"id": mid}):
        raise HTTPException(404, "المباراة غير موجودة")
    await db.match_video.update_one({"match_id": mid}, {"$set": {"match_id": mid, "mode": body.mode, "url": url, "updated_at": now_iso()}}, upsert=True)
    return {"mode": body.mode, "url": url}


# ---------- الرابط الاحتياطي العام لجوجل ميت (خاص بالإدارة، لا يظهر في الإعدادات العامة) ----------
class VideoLinkIn(BaseModel):
    url: Optional[str] = None


@router.get("/league/video-link")
async def get_video_link(_: dict = Depends(admin_dep)):
    doc = await db.settings.find_one({"id": "video_private"}, NO_ID) or {}
    return {"url": doc.get("meet_url") or ""}


@router.put("/league/video-link")
async def set_video_link(body: VideoLinkIn, _: dict = Depends(admin_dep)):
    url = (body.url or "").strip()
    if url and not url.startswith("https://"):
        raise HTTPException(400, "رابط الاجتماع يجب أن يبدأ بـ https://")
    await db.settings.update_one({"id": "video_private"}, {"$set": {"id": "video_private", "meet_url": url, "updated_at": now_iso()}}, upsert=True)
    return {"url": url}



# ---------- التصفيات: التوليد والتأهل والتبديل ----------
async def generate_placement(ids: list):
    n = len(ids)
    if n not in PLACEMENT_SIZES:
        raise HTTPException(400, f"التصفيات تحتاج 4 أو 8 أو 16 مدرسة مفعّلة، والمفعّل الآن {n}. عدّل عدد المدارس ثم أعد التوليد")
    if await db.matches.count_documents({"status": {"$ne": "scheduled"}}):
        raise HTTPException(400, "في الجدول مباريات بدأت أو انتهت. احذف جولاتها من «تحديد وحذف» أو ابدأ مسابقة جديدة، ثم ولّد التصفيات")
    await backup("توليد جدول التصفيات")
    old = [m["id"] for m in await db.matches.find({}, {"_id": 0, "id": 1}).to_list(5000)]
    await remove_matches(old)
    await db.rounds.delete_many({})
    draw = list(ids)
    random.SystemRandom().shuffle(draw)
    for b in build_placement(draw):
        m = new_match(b["round"], b["a"], b["b"], now_iso())
        m["bracket"] = {"no": b["no"], "group": b["group"], "feed_a": b["feed_a"], "feed_b": b["feed_b"]}
        await db.matches.insert_one(m)
    await db.settings.update_one({"id": "league"}, {"$set": {"system": "placement"}}, upsert=True)
    await ensure_rounds()
    await apply_changes(await plan_pattern())
    return {"created": (n // 2) * (n.bit_length() - 1), "rounds": await rounds_view()}


async def advance(m: dict):
    """بعد انتهاء مباراة تصفيات: يُنقل الفائز والخاسر إلى مبارياتهما التالية التي لم تبدأ بعد."""
    b = m.get("bracket")
    if not b:
        return
    w = winner_of(m)
    if not w:
        return
    loser = next((x for x in teams(m) if x != w), None)
    pick = {"winner": w, "loser": loser}
    for side in ("a", "b"):
        async for nxt in db.matches.find({f"bracket.feed_{side}.no": b["no"], "status": "scheduled"}, NO_ID):
            sid = pick[nxt["bracket"][f"feed_{side}"]["take"]]
            await db.matches.update_one({"id": nxt["id"]}, {"$set": {f"school_{side}_id": sid}})
    await apply_forfeits()


class SwapIn(BaseModel):
    match_a: str
    side_a: str
    match_b: str
    side_b: str


@router.post("/bracket/swap")
async def bracket_swap(body: SwapIn, _: dict = Depends(admin_dep)):
    """تبديل مدرستين في الجولة الأولى من التصفيات قبل أن تبدأ مباراتاهما."""
    if body.side_a not in ("a", "b") or body.side_b not in ("a", "b"):
        raise HTTPException(400, "طلب غير صالح")
    if body.match_a == body.match_b and body.side_a == body.side_b:
        return {"ok": True}
    ma = await db.matches.find_one({"id": body.match_a}, NO_ID)
    mb = await db.matches.find_one({"id": body.match_b}, NO_ID)
    for m in (ma, mb):
        if not m or not m.get("bracket") or m["round"] != 1:
            raise HTTPException(400, "التبديل متاح في الجولة الأولى من التصفيات فقط")
        if m["status"] != "scheduled" or (m.get("live") or {}).get("phase") not in (None, "lobby"):
            raise HTTPException(400, "لا يمكن التبديل في مباراة بدأت أو انتهت")
    sa, sb = ma[f"school_{body.side_a}_id"], mb[f"school_{body.side_b}_id"]
    await backup("تبديل مدرستين في التصفيات")
    await db.matches.update_one({"id": ma["id"]}, {"$set": {f"school_{body.side_a}_id": sb}})
    await db.matches.update_one({"id": mb["id"]}, {"$set": {f"school_{body.side_b}_id": sa}})
    from live import ROOMS
    ROOMS.pop(ma["id"], None)
    ROOMS.pop(mb["id"], None)
    return {"ok": True, "rounds": await rounds_view()}


# ---------- إعادة مباراة منتهية ----------
class ReplayIn(BaseModel):
    date: str
    time: str
    reason: str
    new_questions: bool = True


@router.post("/matches/{mid}/replay")
async def replay_match(mid: str, body: ReplayIn, user: dict = Depends(admin_dep)):
    """إعادة مباراة منتهية في موعد جديد بقرار الإدارة (اعتراض على المادة العلمية مثلاً).
    النتيجة السابقة لا تُمحى: تُحفظ كاملة في سجل الإعادات، والمعتمد نتيجة آخر مباراة تُلعب."""
    m = await db.matches.find_one({"id": mid}, NO_ID)
    if not m:
        raise HTTPException(404, "المباراة غير موجودة")
    if m["status"] != "finished":
        raise HTTPException(400, "الإعادة للمباريات المنتهية فقط")
    if m.get("forfeit"):
        raise HTTPException(400, "هذه المباراة فوز بالانسحاب، ولا تُعاد")
    reason = body.reason.strip()
    if len(reason) < 3:
        raise HTTPException(400, "اكتب سبب الإعادة")
    try:
        when = local_to_utc_iso(body.date, body.time)
    except ValueError:
        raise HTTPException(400, "التاريخ أو الوقت غير صحيح")
    # في التصفيات: المباريات التي تأخذ فائز هذه المباراة أو خاسرها يجب ألا تكون بدأت
    deps = []
    if m.get("bracket"):
        no = m["bracket"]["no"]
        for side in ("a", "b"):
            async for nxt in db.matches.find({f"bracket.feed_{side}.no": no}, NO_ID):
                if nxt["status"] != "scheduled" or (nxt.get("live") or {}).get("phase") not in (None, "lobby"):
                    raise HTTPException(400, f"لا يمكن الإعادة: المباراة {nxt['bracket']['no']} التي تعتمد على نتيجتها بدأت أو انتهت")
                deps.append((nxt["id"], side))
    await backup(f"قبل إعادة مباراة الجولة {m['round']}")
    archived = {k: m.get(k) for k in ("scheduled_at", "started_at", "started_by", "finished_at", "finished_by", "score_a", "score_b",
                                       "correct_a", "correct_b", "winner_id", "ended_early", "log", "questions", "tiebreak_questions")}
    archived.update({"replayed_at": now_iso(), "replayed_by": user["full_name"], "reason": reason})
    await db.matches.update_one({"id": mid}, {
        "$push": {"replays": archived},
        "$set": {"status": "scheduled", "scheduled_at": when, "time_override": True, "score_a": 0, "score_b": 0, "tiebreak_questions": []},
        "$unset": {k: "" for k in ("winner_id", "started_at", "started_by", "finished_at", "finished_by", "correct_a", "correct_b",
                                   "ended_early", "log", "live", "live_hb", "ans_rev")},
    })
    await db.live_answers.delete_many({"match_id": mid})
    for nid, side in deps:
        await db.matches.update_one({"id": nid}, {"$set": {f"school_{side}_id": None}})
    from live import ROOMS
    ROOMS.pop(mid, None)
    added = None
    if body.new_questions:
        # أسئلة جديدة لم ترها المدرستان: الأسئلة السابقة سُجّلت مستخدمة لهما
        await db.matches.update_one({"id": mid}, {"$set": {"questions": []}})
        from questions import autofill
        added = await autofill(mid, user)
    return {"ok": True, "scheduled_at": when, "questions": added}


# ---------- انسحاب مدرسة من المسابقة (قرار 2 ديسمبر 2026) ----------
# كل مباراة لم تُلعب للمدرسة المنسحبة تُحتسب فوزاً بالانسحاب لخصمها، بنقاط مباراة كاملة (حصته من الأسئلة كلها صحيحة)،
# وتوضع المنسحبة في المركز الأخير. وفي التصفيات يتقدم الخصم في المسار تلقائياً.
_FORFEITING = False


async def full_points(m: dict) -> float:
    qs = m.get("questions") or []
    if qs:
        pts = [q.get("points") or 1 for q in await db.questions.find({"id": {"$in": qs}}, {"_id": 0, "points": 1}).to_list(200)]
        total = sum(pts) + (len(qs) - len(pts))
    else:
        from questions import mix_for
        total = sum((await mix_for(m["round"]))[0].values())
    return round(total / 2 * 2) / 2  # حصة المدرسة الواحدة، مقرّبة لنصف نقطة


async def forfeit_match(m: dict, wid: str, reason: str):
    win_side = "b" if m["school_a_id"] == wid else "a"
    lose_side = "a" if win_side == "b" else "b"
    pts = await full_points(m)
    upd = {"status": "finished", "winner_id": m[f"school_{win_side}_id"], f"score_{win_side}": pts, f"score_{lose_side}": 0,
           f"correct_{win_side}": 0, f"correct_{lose_side}": 0, "finished_at": now_iso(), "finished_by": "انسحاب",
           "forfeit": {"withdrawn_id": wid, "reason": reason, "points": pts, "at": now_iso()},
           "released_questions": m.get("questions") or [], "questions": [], "tiebreak_questions": []}
    res = await db.matches.update_one({"id": m["id"], "status": "scheduled"}, {"$set": upd, "$unset": {"live": "", "live_hb": ""}})
    if not res.matched_count:
        return False
    await db.live_answers.delete_many({"match_id": m["id"]})
    from live import ROOMS
    ROOMS.pop(m["id"], None)
    await advance({**m, **upd})
    return True


async def apply_forfeits() -> list:
    """يحتسب الفوز بالانسحاب لكل مباراة قادمة فيها مدرسة منسحبة وعُرف طرفاها. يُستدعى بعد كل نتيجة."""
    global _FORFEITING
    if _FORFEITING:
        return []
    _FORFEITING = True
    done = []
    try:
        wd = {s["id"]: s for s in await db.schools.find({"withdrawn": {"$exists": True}}, {"_id": 0, "id": 1, "withdrawn": 1}).to_list(100)}
        if not wd:
            return done
        for _ in range(100):
            ms = await db.matches.find({"status": "scheduled", "$or": [{"school_a_id": {"$in": list(wd)}}, {"school_b_id": {"$in": list(wd)}}]}, NO_ID).to_list(500)
            ready = [m for m in ms if m.get("school_a_id") and m.get("school_b_id")
                     and not (m["school_a_id"] in wd and m["school_b_id"] in wd)
                     and (m.get("live") or {}).get("phase") in (None, "lobby")]
            if not ready:
                break
            for m in ready:
                wid = m["school_a_id"] if m["school_a_id"] in wd else m["school_b_id"]
                if await forfeit_match(m, wid, wd[wid]["withdrawn"].get("reason", "")):
                    done.append(m["id"])
    finally:
        _FORFEITING = False
    return done


class WithdrawIn(BaseModel):
    reason: str
    confirm: str


@router.get("/schools/{sid}/withdraw-preview")
async def withdraw_preview(sid: str, _: dict = Depends(admin_dep)):
    ms = await db.matches.find({"status": {"$ne": "finished"}, "$or": [{"school_a_id": sid}, {"school_b_id": sid}]}, NO_ID).to_list(100)
    pts = [await full_points(m) for m in ms]
    return {"matches": len(ms), "live": sum(1 for m in ms if m["status"] == "live"), "points": max(pts) if pts else None}


@router.post("/schools/{sid}/withdraw")
async def withdraw_school(sid: str, body: WithdrawIn, user: dict = Depends(admin_dep)):
    s = await db.schools.find_one({"id": sid}, NO_ID)
    if not s:
        raise HTTPException(404, "المدرسة غير موجودة")
    if s.get("withdrawn"):
        raise HTTPException(400, "المدرسة منسحبة بالفعل")
    if body.confirm.strip() != "انسحاب":
        raise HTTPException(400, "اكتب كلمة «انسحاب» للتأكيد")
    if len(body.reason.strip()) < 3:
        raise HTTPException(400, "اكتب سبب الانسحاب")
    if await db.matches.count_documents({"status": "live", "$or": [{"school_a_id": sid}, {"school_b_id": sid}]}):
        raise HTTPException(400, "للمدرسة مباراة جارية الآن: أنهِها أولاً")
    await backup(f"قبل انسحاب {s['name']}")
    await db.schools.update_one({"id": sid}, {"$set": {"withdrawn": {"at": now_iso(), "by": user["full_name"], "reason": body.reason.strip()}}})
    done = await apply_forfeits()
    return {"ok": True, "forfeited": len(done)}
