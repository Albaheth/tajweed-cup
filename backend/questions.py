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
    need = s["questions_per_match"] - len(m.get("questions") or [])
    pool = await db.questions.find({"deleted": {"$ne": True}}, NO_ID).to_list(10000)
    random.shuffle(pool)
    added = 0
    for q in pool:
        if added >= need:
            break
        m = await db.matches.find_one({"id": mid}, NO_ID)
        if await eligibility(q, m, s["question_mode"]) is None:
            await add_to_match(q, m, s["question_mode"])
            added += 1
    return {"added": added, "missing": max(0, need - added)}


async def record_usage(m: dict):
    names = await school_names()
    label = f"ج{m['round']} · {short(names.get(m['school_a_id']))} × {short(names.get(m['school_b_id']))}"
    entry = {"round": m["round"], "match_id": m["id"], "school_a_id": m["school_a_id"], "school_b_id": m["school_b_id"], "label": label, "at": now_iso()}
    ids = (m.get("questions") or []) + (m.get("tiebreak_questions") or [])
    await db.questions.update_many({"id": {"$in": ids}, "usage.match_id": {"$ne": m["id"]}}, {"$push": {"usage": entry}})
