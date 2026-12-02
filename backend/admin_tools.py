import json
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import Response
from pydantic import BaseModel

from core import db, new_id, now_iso, require, NO_ID, clean

router = APIRouter(prefix="/api/admin")
super_dep = require("super_admin")
logger = logging.getLogger(__name__)

SNAPSHOT = ["matches", "rounds", "schools", "questions", "settings", "news"]
EXPORT = SNAPSHOT + ["users", "messages", "audit_logs", "branding", "files", "backups_meta"]


# مجموعات إضافية تُحفظ في نسخة «بدء مسابقة جديدة» فقط، لأنها تمسح حسابات المدارس ورسائلها
EXTRA = {"school_users": ("users", {"role": "school"}), "messages": ("messages", {}), "audit_logs": ("audit_logs", {}),
         "live_answers": ("live_answers", {}), "match_video": ("match_video", {})}


async def backup(reason: str, extra: bool = False):
    data = {c: await db[c].find({}, NO_ID).to_list(20000) for c in SNAPSHOT}
    if extra:
        for key, (col, flt) in EXTRA.items():
            data[key] = await db[col].find(flt, NO_ID).to_list(50000)
    await db.backups.insert_one({"id": new_id(), "reason": reason, "created_at": now_iso(), "data": data})
    old = await db.backups.find({"uploaded": {"$ne": True}}, {"_id": 0, "id": 1}).sort("created_at", -1).skip(30).to_list(1000)
    if old:
        await db.backups.delete_many({"id": {"$in": [o["id"] for o in old]}})


@router.get("/backups")
async def list_backups(_: dict = Depends(super_dep)):
    rows = await db.backups.aggregate([{"$sort": {"created_at": -1}}, {"$limit": 40}, {"$project": {
        "_id": 0, "id": 1, "reason": 1, "created_at": 1, "uploaded": 1,
        "schools": {"$size": {"$ifNull": ["$data.schools", []]}}, "matches": {"$size": {"$ifNull": ["$data.matches", []]}},
        "questions": {"$size": {"$ifNull": ["$data.questions", []]}}}}]).to_list(40)
    return clean(rows)


@router.get("/backup/export")
async def export_backup(_: dict = Depends(super_dep)):
    data = {c: await db[c].find({}, NO_ID).to_list(50000) for c in EXPORT if c != "backups_meta"}
    payload = {"exported_at": now_iso(), "app": "tajweed-league", "collections": data}
    name = f"tajweed-backup-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M')}.json"
    return Response(json.dumps(payload, ensure_ascii=False, default=str), media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


class PurgeIn(BaseModel):
    confirm: str


RESTORE_PHRASE = "استعادة النسخة"


@router.post("/backups/upload")
async def upload_backup(file: UploadFile = File(...), _: dict = Depends(super_dep)):
    try:
        payload = json.loads((await file.read()).decode("utf-8"))
    except Exception:
        raise HTTPException(400, "ملف النسخة غير صالح")
    cols = payload.get("collections") if isinstance(payload, dict) else None
    if not isinstance(cols, dict) or payload.get("app") != "tajweed-league" or not isinstance(cols.get("matches"), list):
        raise HTTPException(400, "هذا الملف ليس نسخة احتياطية من المنصة")
    data = {c: [d for d in cols[c] if isinstance(d, dict)] for c in SNAPSHOT if isinstance(cols.get(c), list)}
    bid = new_id()
    await db.backups.insert_one({"id": bid, "reason": f"نسخة مرفوعة من ملف ({file.filename})", "created_at": now_iso(), "data": data, "uploaded": True})
    return {"id": bid, "counts": {c: len(v) for c, v in data.items()}}


@router.post("/backups/{bid}/restore")
async def restore_backup(bid: str, body: PurgeIn, _: dict = Depends(super_dep)):
    from live import ROOMS, any_live_room
    if body.confirm.strip() != RESTORE_PHRASE:
        raise HTTPException(400, "اكتب عبارة التأكيد كما هي")
    if any_live_room() or await db.matches.count_documents({"status": "live"}):
        raise HTTPException(409, "لا يمكن الاستعادة أثناء وجود مباراة مباشرة جارية")
    doc = await db.backups.find_one({"id": bid}, NO_ID)
    if not doc:
        raise HTTPException(404, "النسخة غير موجودة")
    label = datetime.fromisoformat(doc["created_at"]).strftime("%Y-%m-%d %H:%M")
    await backup(f"قبل الاستعادة من نسخة {label} UTC")
    counts = {}
    for c in SNAPSHOT:
        rows = (doc.get("data") or {}).get(c)
        if rows is None:
            continue
        await db[c].delete_many({})
        if rows:
            await db[c].insert_many([{k: v for k, v in r.items() if k != "_id"} for r in rows])
        counts[c] = len(rows)
    for key, (col, flt) in EXTRA.items():
        rows = (doc.get("data") or {}).get(key)
        if rows is None:
            continue
        await db[col].delete_many(flt)
        if rows:
            await db[col].insert_many([{k: v for k, v in r.items() if k != "_id"} for r in rows])
        counts[key] = len(rows)
    ROOMS.clear()
    return {"restored": counts}


@router.get("/demo-summary")
async def demo_summary(_: dict = Depends(super_dep)):
    ids = [s["id"] for s in await db.schools.find({"demo": True}, {"_id": 0, "id": 1}).to_list(100)]
    return {"schools": len(ids), "questions": await db.questions.count_documents({"demo": True}),
            "news": await db.news.count_documents({"demo": True}),
            "matches": await db.matches.count_documents({"$or": [{"school_a_id": {"$in": ids}}, {"school_b_id": {"$in": ids}}]})}


@router.post("/purge-demo")
async def purge_demo(body: PurgeIn, _: dict = Depends(super_dep)):
    if body.confirm.strip() != "حذف البيانات التجريبية":
        raise HTTPException(400, "اكتب عبارة التأكيد كما هي")
    await backup("حذف البيانات التجريبية")
    ids = [s["id"] for s in await db.schools.find({"demo": True}, {"_id": 0, "id": 1}).to_list(100)]
    real = [s["id"] for s in await db.schools.find({"demo": {"$ne": True}}, {"_id": 0, "id": 1}).to_list(5000)]
    involves = {"$or": [{"school_a_id": {"$in": ids}}, {"school_b_id": {"$in": ids}}]}
    flt = {"$and": [involves, {"$or": [{"status": "scheduled"}, {"$and": [{"school_a_id": {"$nin": real}}, {"school_b_id": {"$nin": real}}]}]}]}
    res = {
        "matches": (await db.matches.delete_many(flt)).deleted_count,
        "schools": (await db.schools.delete_many({"id": {"$in": ids}})).deleted_count,
        "questions": (await db.questions.delete_many({"demo": True})).deleted_count,
        "news": (await db.news.delete_many({"demo": True})).deleted_count,
    }
    await db.users.delete_many({"school_id": {"$in": ids}})
    await db.messages.delete_many({"school_id": {"$in": ids}})
    await db.audit_logs.delete_many({"school_id": {"$in": ids}})
    remaining = await db.matches.distinct("round")
    await db.rounds.delete_many({"round": {"$nin": remaining}})
    await db.settings.update_one({"id": "league"}, {"$set": {"demo_purged": True}}, upsert=True)
    return res


# ---------- بدء مسابقة جديدة ----------
NEW_SEASON_PHRASE = "بدء مسابقة جديدة"


class NewSeasonIn(BaseModel):
    confirm: str
    matches: bool = True
    schools: bool = True
    question_usage: bool = True
    news: bool = False


@router.post("/new-season")
async def new_season(body: NewSeasonIn, _: dict = Depends(super_dep)):
    from live import ROOMS, any_live_room
    if body.confirm.strip() != NEW_SEASON_PHRASE:
        raise HTTPException(400, "اكتب عبارة التأكيد كما هي")
    if not (body.matches or body.schools or body.question_usage or body.news):
        raise HTTPException(400, "اختر ما تريد مسحه")
    if any_live_room() or await db.matches.count_documents({"status": "live"}):
        raise HTTPException(409, "لا يمكن البدء من جديد أثناء وجود مباراة مباشرة جارية")
    await backup("قبل بدء مسابقة جديدة (نسخة كاملة تشمل حسابات المدارس ورسائلها)", extra=True)
    res = {}
    # حذف المدارس يستلزم حذف مبارياتها، فلا تبقى مباريات بلا مدارس
    if body.matches or body.schools:
        res["matches"] = (await db.matches.delete_many({})).deleted_count
        await db.rounds.delete_many({})
        await db.live_answers.delete_many({})
        await db.match_video.delete_many({})
        await db.schools.update_many({}, {"$unset": {"withdrawn": "", "cert_sent": ""}})  # مسابقة جديدة: لا انسحاب ولا شهادات سابقة
        ROOMS.clear()
    if body.schools:
        ids = await db.schools.distinct("id")
        res["schools"] = (await db.schools.delete_many({})).deleted_count
        await db.users.delete_many({"role": "school"})
        await db.messages.delete_many({"school_id": {"$in": ids}})
        await db.audit_logs.delete_many({"school_id": {"$in": ids}})
    if body.question_usage or body.matches or body.schools:
        # سجل الاستخدام يشير إلى مباريات لم تعد موجودة، فيُصفَّر معها
        res["questions_reset"] = (await db.questions.update_many({"usage.0": {"$exists": True}}, {"$set": {"usage": []}})).modified_count
    if body.news:
        res["news"] = (await db.news.delete_many({})).deleted_count
    return res
