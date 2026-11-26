import io
import random
from typing import List, Optional, Any

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import Response
from pydantic import BaseModel, Field

from core import db, new_id, now_iso, require, get_settings, clean, ADMIN_ROLES, STAFF_ROLES, NO_ID
from qparser import TYPES, LETTERS, normalize_ar, similarity, parse_text, completeness
from admin_tools import backup

router = APIRouter(prefix="/api")
admin_dep = require(*ADMIN_ROLES)
staff_dep = require(*STAFF_ROLES)
FIELDS = ["type", "text", "options", "answer", "accepted", "pairs", "correction", "model_answer", "criteria", "explanation", "points", "time", "category"]


class QuestionIn(BaseModel):
    type: str
    text: str = Field(min_length=1)
    options: List[str] = []
    answer: Any = None
    accepted: List[str] = []
    pairs: List[dict] = []
    correction: str = ""
    model_answer: str = ""
    criteria: str = ""
    explanation: str = ""
    points: Optional[float] = None
    time: Optional[int] = None
    category: str = ""


class BatchIn(BaseModel):
    items: List[QuestionIn]


class ParseIn(BaseModel):
    type: str
    text: str
    force_ai: bool = False


class BulkIn(BaseModel):
    ids: List[str] = Field(min_length=1)
    action: str
    value: Any = None


class AssignIn(BaseModel):
    question_id: str


async def school_names():
    return {s["id"]: s["name"] for s in await db.schools.find({}, {"_id": 0, "id": 1, "name": 1}).to_list(2000)}


def short(n: str) -> str:
    return (n or "").replace("مدرسة ", "").replace(" للبنين", "")


async def to_doc(q: QuestionIn) -> dict:
    if q.type not in TYPES:
        raise HTTPException(400, "نوع غير صالح")
    s = await get_settings()
    d = q.model_dump()
    d["points"] = d["points"] or s["default_points"]
    d["time"] = d["time"] or s["default_time"]
    d["norm"] = normalize_ar(d["text"])
    return d


async def find_duplicates(items: list) -> list:
    bank = await db.questions.find({"deleted": {"$ne": True}}, {"_id": 0, "id": 1, "number": 1, "text": 1, "norm": 1}).to_list(10000)
    seen = []
    for it in items:
        n = normalize_ar(it.get("text"))
        best = None
        for b in bank:
            r = 1.0 if b.get("norm") == n else similarity(n, b.get("norm") or normalize_ar(b["text"]))
            if r >= 0.85 and (not best or r > best["ratio"]):
                best = {"id": b["id"], "number": b["number"], "text": b["text"], "ratio": round(r, 2), "in_bank": True}
        for j, prev in enumerate(seen):
            if not best and similarity(n, prev) >= 0.85:
                best = {"number": None, "text": f"السؤال {j + 1} في هذه الدفعة", "ratio": round(similarity(n, prev), 2), "in_bank": False}
        it["duplicate"] = best
        seen.append(n)
    return items


async def assignment_map():
    names = await school_names()
    out = {}
    for m in await db.matches.find({"status": {"$ne": "finished"}, "questions.0": {"$exists": True}}, {"_id": 0}).to_list(5000):
        label = f"ج{m['round']} · {short(names.get(m['school_a_id']))} × {short(names.get(m['school_b_id']))}"
        for qid in m["questions"]:
            out.setdefault(qid, []).append({"match_id": m["id"], "label": label})
    return out


@router.get("/questions")
async def list_questions(search: str = "", type: str = "", status: str = "all", _: dict = Depends(admin_dep)):
    qs = await db.questions.find({"deleted": {"$ne": True}}, {"_id": 0, "norm": 0}).sort("number", 1).to_list(10000)
    assigned = await assignment_map()
    stats = {"total": len(qs), "used": sum(1 for q in qs if q.get("usage")), "by_type": {t: 0 for t in TYPES}}
    stats["unused"] = stats["total"] - stats["used"]
    for q in qs:
        stats["by_type"][q["type"]] = stats["by_type"].get(q["type"], 0) + 1
        q["assigned"] = assigned.get(q["id"], [])
    ns = normalize_ar(search)
    items = [q for q in qs if (not type or q["type"] == type)
             and (status == "all" or (status == "used") == bool(q.get("usage")))
             and (not ns or ns in normalize_ar(q["text"]) or ns in normalize_ar(q.get("category")) or ns == str(q["number"]))]
    return {"items": clean(items), "stats": stats}


async def next_number() -> int:
    last = await db.questions.find({}, {"_id": 0, "number": 1}).sort("number", -1).limit(1).to_list(1)
    return (last[0]["number"] if last else 0) + 1


@router.post("/questions")
async def create_question(body: QuestionIn, _: dict = Depends(admin_dep)):
    d = await to_doc(body)
    doc = {"id": new_id(), "number": await next_number(), **d, "usage": [], "deleted": False, "created_at": now_iso()}
    await db.questions.insert_one(dict(doc))
    return clean(doc)


@router.post("/questions/batch")
async def save_batch(body: BatchIn, _: dict = Depends(admin_dep)):
    n = await next_number()
    docs = []
    for i, q in enumerate(body.items):
        docs.append({"id": new_id(), "number": n + i, **(await to_doc(q)), "usage": [], "deleted": False, "created_at": now_iso()})
    if docs:
        await db.questions.insert_many([dict(d) for d in docs])
    return {"saved": len(docs)}


@router.put("/questions/{qid}")
async def update_question(qid: str, body: QuestionIn, _: dict = Depends(admin_dep)):
    d = await to_doc(body)
    res = await db.questions.update_one({"id": qid, "deleted": {"$ne": True}}, {"$set": {**d, "updated_at": now_iso()}})
    if not res.matched_count:
        raise HTTPException(404, "السؤال غير موجود")
    return clean(await db.questions.find_one({"id": qid}, {"_id": 0, "norm": 0}))


async def soft_delete(ids: list):
    await db.questions.update_many({"id": {"$in": ids}}, {"$set": {"deleted": True, "deleted_at": now_iso()}})
    await db.matches.update_many({"status": "scheduled"}, {"$pull": {"questions": {"$in": ids}}})


@router.delete("/questions/{qid}")
async def delete_question(qid: str, _: dict = Depends(admin_dep)):
    await soft_delete([qid])
    return {"ok": True}


@router.post("/questions/bulk")
async def bulk_edit(body: BulkIn, _: dict = Depends(admin_dep)):
    await backup(f"تعديل جماعي للأسئلة ({body.action})")
    flt = {"id": {"$in": body.ids}}
    if body.action == "points":
        if not isinstance(body.value, (int, float)) or body.value <= 0:
            raise HTTPException(400, "قيمة النقاط غير صالحة")
        await db.questions.update_many(flt, {"$set": {"points": body.value}})
    elif body.action == "time":
        if not isinstance(body.value, int) or body.value < 5:
            raise HTTPException(400, "قيمة الزمن غير صالحة")
        await db.questions.update_many(flt, {"$set": {"time": body.value}})
    elif body.action == "category":
        await db.questions.update_many(flt, {"$set": {"category": str(body.value or "").strip()}})
    elif body.action == "delete":
        await soft_delete(body.ids)
    else:
        raise HTTPException(400, "إجراء غير صالح")
    return {"ok": True, "count": len(body.ids)}


@router.post("/questions/parse")
async def parse(body: ParseIn, _: dict = Depends(admin_dep)):
    try:
        res = await parse_text(body.type, body.text, body.force_ai)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    res["items"] = await find_duplicates(res["items"])
    return res


HEADERS = ["الرقم", "النوع", "السؤال", "الخيارات", "الإجابة", "الأزواج", "التصحيح", "الإجابة النموذجية", "معايير التقييم", "الإيضاح", "النقاط", "الزمن", "التصنيف"]
TYPE_BY_LABEL = {v: k for k, v in TYPES.items()}


def answer_cell(q):
    if q["type"] == "mcq" and isinstance(q.get("answer"), int):
        return LETTERS[q["answer"]] if q["answer"] < len(LETTERS) else ""
    if q["type"] == "tf":
        return "صح" if q.get("answer") is True else "خطأ" if q.get("answer") is False else ""
    if q["type"] == "fill":
        return " / ".join(q.get("accepted") or [])
    return ""


@router.get("/questions/export")
async def export_xlsx(_: dict = Depends(admin_dep)):
    from openpyxl import Workbook
    wb = Workbook()
    ws = wb.active
    ws.title = "بنك الأسئلة"
    ws.sheet_view.rightToLeft = True
    ws.append(HEADERS)
    for q in await db.questions.find({"deleted": {"$ne": True}}, NO_ID).sort("number", 1).to_list(10000):
        ws.append([q["number"], TYPES[q["type"]], q["text"], " | ".join(q.get("options") or []), answer_cell(q),
                   " | ".join(f"{p['left']} = {p['right']}" for p in q.get("pairs") or []), q.get("correction", ""),
                   q.get("model_answer", ""), q.get("criteria", ""), q.get("explanation", ""), q.get("points"), q.get("time"), q.get("category", "")])
    buf = io.BytesIO()
    wb.save(buf)
    return Response(buf.getvalue(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": 'attachment; filename="question-bank.xlsx"'})


@router.post("/questions/import")
async def import_xlsx(file: UploadFile = File(...), _: dict = Depends(admin_dep)):
    from openpyxl import load_workbook
    try:
        ws = load_workbook(io.BytesIO(await file.read()), read_only=True).active
    except Exception:
        raise HTTPException(400, "ملف Excel غير صالح")
    rows = list(ws.iter_rows(values_only=True))
    if not rows or list(rows[0][: len(HEADERS)]) != HEADERS:
        raise HTTPException(400, "يجب أن يطابق الملف أعمدة ملف التصدير")
    items = []
    for r in rows[1:]:
        v = {h: ("" if c is None else c) for h, c in zip(HEADERS, r)}
        t = TYPE_BY_LABEL.get(str(v["النوع"]).strip())
        if not t or not str(v["السؤال"]).strip():
            continue
        opts = [o.strip() for o in str(v["الخيارات"]).split("|") if o.strip()]
        ans = str(v["الإجابة"]).strip()
        it = {"type": t, "text": str(v["السؤال"]).strip(), "options": opts, "answer": None, "accepted": [], "pairs": [],
              "correction": str(v["التصحيح"]), "model_answer": str(v["الإجابة النموذجية"]), "criteria": str(v["معايير التقييم"]),
              "explanation": str(v["الإيضاح"]), "points": float(v["النقاط"]) if v["النقاط"] != "" else None,
              "time": int(v["الزمن"]) if v["الزمن"] != "" else None, "category": str(v["التصنيف"])}
        if t == "mcq" and ans in LETTERS:
            it["answer"] = LETTERS.index(ans)
        elif t == "tf":
            it["answer"] = True if ans == "صح" else False if ans == "خطأ" else None
        elif t == "fill":
            it["accepted"] = [x.strip() for x in ans.split("/") if x.strip()]
        if t == "match":
            for p in str(v["الأزواج"]).split("|"):
                if "=" in p:
                    a, b = p.split("=", 1)
                    it["pairs"].append({"left": a.strip(), "right": b.strip()})
        it["issues"] = completeness(it)
        items.append(it)
    return {"items": await find_duplicates(items), "unparsed": [], "ai_error": None}


# ---------- match linking ----------
async def eligibility(q: dict, m: dict, mode: str) -> Optional[str]:
    if q["id"] in (m.get("questions") or []):
        return "مُسند لهذه المباراة"
    pair = {m["school_a_id"], m["school_b_id"]}
    others = await db.matches.find({"questions": q["id"], "id": {"$ne": m["id"]}}, NO_ID).to_list(500)
    used = [{"round": u["round"], "schools": {u.get("school_a_id"), u.get("school_b_id")}} for u in q.get("usage") or []]
    for o in others:
        if o["status"] != "finished" and o["scheduled_at"] == m["scheduled_at"] and not (mode == "unified_round" and o["round"] == m["round"]):
            return "مُسند لمباراة متزامنة في الوقت نفسه"
    hist = used + [{"round": o["round"], "schools": {o["school_a_id"], o["school_b_id"]}} for o in others]
    if mode == "once_league" and hist:
        return "استُخدم مسبقاً في الدوري"
    if mode == "no_repeat_school" and any(h["schools"] & pair for h in hist):
        return "سبق عرضه على إحدى المدرستين"
    if mode == "unified_round" and any(h["round"] != m["round"] for h in hist):
        return "مستخدم في جولة أخرى"
    return None


async def get_question(qid: str) -> dict:
    q = await db.questions.find_one({"id": qid, "deleted": {"$ne": True}}, NO_ID)
    if not q:
        raise HTTPException(404, "السؤال غير موجود")
    return q


async def get_open_match(mid: str) -> dict:
    m = await db.matches.find_one({"id": mid}, NO_ID)
    if not m:
        raise HTTPException(404, "المباراة غير موجودة")
    if m["status"] != "scheduled":
        raise HTTPException(400, "لا يمكن تعديل أسئلة مباراة بدأت أو انتهت")
    return m


async def add_to_match(q: dict, m: dict, mode: str):
    targets = [m]
    if mode == "unified_round":
        targets = await db.matches.find({"round": m["round"], "status": "scheduled"}, NO_ID).to_list(100)
    for t in targets:
        if q["id"] not in (t.get("questions") or []):
            reason = await eligibility(q, t, mode)
            if reason:
                raise HTTPException(400, reason)
            await db.matches.update_one({"id": t["id"]}, {"$push": {"questions": q["id"]}})


@router.get("/questions/{qid}/eligibility")
async def question_eligibility(qid: str, _: dict = Depends(admin_dep)):
    q = await get_question(qid)
    mode = (await get_settings())["question_mode"]
    names = await school_names()
    out = []
    for m in await db.matches.find({"status": "scheduled"}, NO_ID).sort("scheduled_at", 1).to_list(500):
        out.append({"id": m["id"], "round": m["round"], "scheduled_at": m["scheduled_at"], "count": len(m.get("questions") or []),
                    "label": f"{short(names.get(m['school_a_id']))} × {short(names.get(m['school_b_id']))}",
                    "reason": await eligibility(q, m, mode)})
    return out


@router.get("/matches/{mid}/questions")
async def match_questions(mid: str, _: dict = Depends(staff_dep)):
    m = await db.matches.find_one({"id": mid}, NO_ID)
    if not m:
        raise HTTPException(404, "المباراة غير موجودة")
    qs = {q["id"]: q for q in await db.questions.find({"id": {"$in": m.get("questions") or []}}, {"_id": 0, "norm": 0}).to_list(200)}
    return clean([qs[i] for i in m.get("questions") or [] if i in qs])


@router.post("/matches/{mid}/questions")
async def assign_question(mid: str, body: AssignIn, _: dict = Depends(admin_dep)):
    m = await get_open_match(mid)
    await add_to_match(await get_question(body.question_id), m, (await get_settings())["question_mode"])
    return {"ok": True}


@router.delete("/matches/{mid}/questions/{qid}")
async def unassign_question(mid: str, qid: str, _: dict = Depends(admin_dep)):
    m = await get_open_match(mid)
    mode = (await get_settings())["question_mode"]
    flt = {"round": m["round"], "status": "scheduled"} if mode == "unified_round" else {"id": mid}
    await db.matches.update_many(flt, {"$pull": {"questions": qid}})
    return {"ok": True}


@router.post("/matches/{mid}/autofill")
async def autofill(mid: str, _: dict = Depends(admin_dep)):
    m = await get_open_match(mid)
    s = await get_settings()
    mix, order = await mix_for(m["round"])
    have = await db.questions.find({"id": {"$in": m.get("questions") or []}}, {"_id": 0, "type": 1}).to_list(100)
    need = {t: max(0, mix.get(t, 0) - sum(1 for q in have if q["type"] == t)) for t in MIX_ORDER}
    pool = await db.questions.find({"deleted": {"$ne": True}, "type": {"$in": [t for t, n in need.items() if n]}}, NO_ID).to_list(10000)
    random.shuffle(pool)
    added = 0
    for q in pool:
        if not need.get(q["type"]):
            continue
        m = await db.matches.find_one({"id": mid}, NO_ID)
        if await eligibility(q, m, s["question_mode"]) is None:
            await add_to_match(q, m, s["question_mode"])
            need[q["type"]] -= 1
            added += 1
    flt = {"id": mid} if s["question_mode"] != "unified_round" else {"round": m["round"], "status": "scheduled"}
    for t in await db.matches.find(flt, {"_id": 0, "id": 1, "questions": 1}).to_list(100):
        await db.matches.update_one({"id": t["id"]}, {"$set": {"questions": await ordered(t.get("questions") or [], order)}})
    missing = {t: n for t, n in need.items() if n}
    return {"added": added, "missing": sum(missing.values()), "missing_by_type": missing}


async def record_usage(m: dict):
    names = await school_names()
    label = f"ج{m['round']} · {short(names.get(m['school_a_id']))} × {short(names.get(m['school_b_id']))}"
    entry = {"round": m["round"], "match_id": m["id"], "school_a_id": m["school_a_id"], "school_b_id": m["school_b_id"], "label": label, "at": now_iso()}
    ids = (m.get("questions") or []) + (m.get("tiebreak_questions") or [])
    await db.questions.update_many({"id": {"$in": ids}, "usage.match_id": {"$ne": m["id"]}}, {"$push": {"usage": entry}})


# ---------- automatic re-check ----------
MIX_ORDER = ["mcq", "tf", "fill", "match", "essay", "oral"]


def clean_mix(mix: dict, order: Optional[list]) -> tuple[dict, list]:
    out = {t: max(0, min(20, int(mix.get(t) or 0))) for t in MIX_ORDER}
    if not sum(out.values()):
        raise HTTPException(400, "تشكيلة المباراة يجب أن تحتوي سؤالاً واحداً على الأقل")
    seq = list(dict.fromkeys([t for t in (order or []) if t in MIX_ORDER] + MIX_ORDER))
    return out, seq


async def round_mixes() -> dict:
    s = await get_settings()
    return {r["round"]: (r.get("type_mix") or s["type_mix"], r.get("type_order") or s["type_order"])
            for r in await db.rounds.find({}, {"_id": 0, "round": 1, "type_mix": 1, "type_order": 1}).to_list(1000)}


async def mix_for(round_no: int) -> tuple[dict, list]:
    s = await get_settings()
    return (await round_mixes()).get(round_no, (s["type_mix"], s["type_order"]))


async def ordered(qids: list, order: list) -> list:
    types = {q["id"]: q["type"] for q in await db.questions.find({"id": {"$in": qids}}, {"_id": 0, "id": 1, "type": 1}).to_list(500)}
    rank = {t: i for i, t in enumerate(order)}
    return sorted(qids, key=lambda q: rank.get(types.get(q), 99))


class MixIn(BaseModel):
    type_mix: Optional[dict[str, int]] = None
    type_order: Optional[list[str]] = None


@router.put("/rounds/{n}/mix")
async def set_round_mix(n: int, body: MixIn, _: dict = Depends(admin_dep)):
    if body.type_mix is None:
        await db.rounds.update_one({"round": n}, {"$unset": {"type_mix": "", "type_order": ""}})
    else:
        mix, order = clean_mix(body.type_mix, body.type_order)
        await db.rounds.update_one({"round": n}, {"$set": {"type_mix": mix, "type_order": order}}, upsert=True)
    mix, order = await mix_for(n)
    for m in await db.matches.find({"round": n, "status": "scheduled"}, {"_id": 0, "id": 1, "questions": 1}).to_list(100):
        await db.matches.update_one({"id": m["id"]}, {"$set": {"questions": await ordered(m.get("questions") or [], order)}})
    return {"type_mix": mix, "type_order": order}


def type_mix(n: int) -> dict:
    mix = {t: 0 for t in MIX_ORDER}
    for i in range(n):
        mix[MIX_ORDER[i % len(MIX_ORDER)]] += 1
    return mix


async def conflict_list() -> list:
    mode = (await get_settings())["question_mode"]
    names = await school_names()
    open_ms = await db.matches.find({"status": {"$ne": "finished"}}, {"_id": 0, "live": 0, "log": 0}).sort("scheduled_at", 1).to_list(5000)
    ids = {q for m in open_ms for q in m.get("questions") or []}
    qs = {q["id"]: q for q in await db.questions.find({"id": {"$in": list(ids)}}, {"_id": 0, "norm": 0}).to_list(10000)}
    out = []
    for m in [x for x in open_ms if x["status"] == "scheduled"]:
        pair = {m["school_a_id"], m["school_b_id"]}
        label = f"ج{m['round']} · {short(names.get(m['school_a_id']))} × {short(names.get(m['school_b_id']))}"
        for qid in m.get("questions") or []:
            q = qs.get(qid)
            if not q or q.get("deleted"):
                out.append({"match_id": m["id"], "label": label, "question_id": qid, "number": None, "text": "سؤال محذوف", "type": None, "reason": "السؤال محذوف من البنك"})
                continue
            reason = None
            for o in open_ms:
                if o["id"] == m["id"] or qid not in (o.get("questions") or []):
                    continue
                same_round = mode == "unified_round" and o["round"] == m["round"]
                if o["scheduled_at"] == m["scheduled_at"] and not same_round:
                    reason = "السؤال نفسه في مباراتين متزامنتين"
                    break
                if mode == "no_repeat_school" and {o["school_a_id"], o["school_b_id"]} & pair and o["scheduled_at"] < m["scheduled_at"]:
                    reason = "مُسند لمباراة سابقة لإحدى المدرستين"
                    break
                if mode == "once_league" and o["scheduled_at"] < m["scheduled_at"]:
                    reason = "مُسند لمباراة أخرى في الدوري"
                    break
            usage = q.get("usage") or []
            if not reason and mode == "no_repeat_school":
                seen = [names.get(s) for u in usage for s in (u.get("school_a_id"), u.get("school_b_id")) if s in pair]
                if seen:
                    reason = f"سبق أن رأته {short(seen[0])}"
            if not reason and mode == "once_league" and usage:
                reason = "استُخدم سابقاً في الدوري"
            if not reason and mode == "unified_round" and any(u["round"] != m["round"] for u in usage):
                reason = "مستخدم في جولة أخرى"
            if reason:
                out.append({"match_id": m["id"], "label": label, "scheduled_at": m["scheduled_at"], "question_id": qid, "number": q["number"],
                            "text": q["text"], "type": q["type"], "reason": reason})
    return out


async def forecast() -> dict:
    s = await get_settings()
    mode = s["question_mode"]
    mixes = await round_mixes()
    mix_of = lambda m: mixes.get(m["round"], (s["type_mix"], s["type_order"]))[0]
    mix = s["type_mix"]
    sched = await db.matches.find({"status": "scheduled"}, {"_id": 0, "id": 1, "round": 1, "scheduled_at": 1, "school_a_id": 1, "school_b_id": 1, "questions": 1}).to_list(5000)
    bank = await db.questions.find({"deleted": {"$ne": True}}, {"_id": 0, "id": 1, "type": 1, "usage": 1}).to_list(10000)
    busy = {q for m in await db.matches.find({"status": {"$ne": "finished"}}, {"_id": 0, "questions": 1}).to_list(5000) for q in m.get("questions") or []}
    free = {t: sum(1 for q in bank if q["type"] == t and not q.get("usage") and q["id"] not in busy) for t in MIX_ORDER}
    qtype = {q["id"]: q["type"] for q in bank}
    need = {t: 0 for t in MIX_ORDER}
    if mode == "unified_round":
        rounds = {}
        for m in sched:
            rounds.setdefault(m["round"], (mix_of(m), set()))[1].update(m.get("questions") or [])
        for rmix, have in rounds.values():
            for t in MIX_ORDER:
                need[t] += max(0, rmix.get(t, 0) - sum(1 for q in have if qtype.get(q) == t))
        missing = {t: max(0, need[t] - free[t]) for t in MIX_ORDER}
    elif mode == "once_league":
        for m in sched:
            for t in MIX_ORDER:
                need[t] += max(0, mix_of(m).get(t, 0) - sum(1 for q in m.get("questions") or [] if qtype.get(q) == t))
        missing = {t: max(0, need[t] - free[t]) for t in MIX_ORDER}
    else:
        per_school, slots = {}, {}
        for m in sched:
            mm = mix_of(m)
            for sid in (m["school_a_id"], m["school_b_id"]):
                d = per_school.setdefault(sid, {})
                for t in MIX_ORDER:
                    d[t] = d.get(t, 0) + mm.get(t, 0)
            d = slots.setdefault(m["scheduled_at"], {})
            for t in MIX_ORDER:
                d[t] = d.get(t, 0) + mm.get(t, 0)
        missing = {}
        for t in MIX_ORDER:
            worst = 0
            for sid, d in per_school.items():
                unseen = sum(1 for q in bank if q["type"] == t and not any(sid in (u.get("school_a_id"), u.get("school_b_id")) for u in q.get("usage") or []))
                worst = max(worst, d.get(t, 0) - unseen)
            total_t = sum(1 for q in bank if q["type"] == t)
            worst = max([worst] + [d.get(t, 0) - total_t for d in slots.values()])
            need[t] = max([d.get(t, 0) for d in per_school.values()] + [0])
            missing[t] = max(0, worst)
    return {"mode": mode, "mix": mix, "need": need, "free": free, "missing": missing, "total_missing": sum(missing.values()),
            "upcoming_matches": len(sched)}


@router.get("/questions/health")
async def questions_health(_: dict = Depends(admin_dep)):
    return {"conflicts": await conflict_list(), "forecast": await forecast()}


@router.post("/questions/conflicts/fix")
async def fix_conflicts(_: dict = Depends(admin_dep)):
    conflicts = await conflict_list()
    if not conflicts:
        return {"fixed": 0, "left": 0}
    await backup("استبدال تلقائي لأسئلة متعارضة")
    mode = (await get_settings())["question_mode"]
    busy = {q for m in await db.matches.find({"status": {"$ne": "finished"}}, {"_id": 0, "questions": 1, "tiebreak_questions": 1}).to_list(5000)
            for q in (m.get("questions") or []) + (m.get("tiebreak_questions") or [])}
    pool = await db.questions.find({"deleted": {"$ne": True}, "usage.0": {"$exists": False}, "id": {"$nin": list(busy)}}, {"_id": 0, "id": 1, "type": 1}).to_list(10000)
    random.shuffle(pool)
    fixed, left, done = 0, 0, set()
    for c in conflicts:
        if (c["match_id"], c["question_id"]) in done:
            continue
        m = await db.matches.find_one({"id": c["match_id"]}, NO_ID)
        if not m or c["question_id"] not in (m.get("questions") or []):
            continue
        rep = next((p for p in pool if p["type"] == c["type"]), None) or (next(iter(pool), None) if c["type"] is None else None)
        if not rep:
            left += 1
            continue
        pool.remove(rep)
        targets = [m]
        if mode == "unified_round":
            targets = await db.matches.find({"round": m["round"], "status": "scheduled", "questions": c["question_id"]}, NO_ID).to_list(100)
        for t in targets:
            qs = [rep["id"] if x == c["question_id"] else x for x in t["questions"]]
            await db.matches.update_one({"id": t["id"]}, {"$set": {"questions": qs}})
            done.add((t["id"], c["question_id"]))
        fixed += 1
    return {"fixed": fixed, "left": left, "remaining": len(await conflict_list())}
