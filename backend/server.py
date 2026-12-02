import asyncio
import logging
import os
import uuid
from contextlib import suppress
from datetime import timedelta, datetime, timezone
from typing import List, Optional

import jwt
from fastapi import FastAPI, APIRouter, Depends, HTTPException, UploadFile, File, Form, Query, Response, Header
from pymongo import ASCENDING, DESCENDING, IndexModel
from pydantic import BaseModel, Field
from starlette.middleware.cors import CORSMiddleware

from core import (
    db, client, now_iso, new_id, hash_pw, verify_pw, gen_password, make_token, public_user, current_user,
    user_from_token, require, get_settings, local_to_utc_iso, compute_standings, rounds_view,
    ADMIN_ROLES, STAFF_ROLES, GOVERNORATES, NO_ID, clean,
    JWT_SECRET, SINGLE_SESSION_ROLES, active_session, open_session,
)
from storage import put_object, get_object, init_storage, APP_NAME
from seed import ensure_super_admin, seed_demo, migrate
from schedule import router as schedule_router, ensure_rounds
from questions import router as questions_router, record_usage
from admin_tools import router as admin_tools_router
from live import router as live_router, ticker, recover_rooms
from awards import router as awards_router

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")

INDEXES: dict[str, list[IndexModel]] = {
    "users": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("username", ASCENDING)], name="username", unique=True)],
    "schools": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "matches": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("round", ASCENDING), ("scheduled_at", ASCENDING)], name="round_time"), IndexModel([("status", ASCENDING)], name="status")],
    "questions": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("number", ASCENDING)], name="number")],
    "news": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("published_at", DESCENDING)], name="published_desc")],
    "messages": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("school_id", ASCENDING), ("created_at", DESCENDING)], name="school_created"), IndexModel([("read", ASCENDING)], name="read")],
    "audit_logs": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "files": [IndexModel([("path", ASCENDING)], name="path", unique=True)],
    "sessions": [IndexModel([("sid", ASCENDING)], name="sid", unique=True), IndexModel([("user_id", ASCENDING), ("active", ASCENDING)], name="user_active")],
    "live_presence": [IndexModel([("sid", ASCENDING)], name="sid", unique=True), IndexModel([("mid", ASCENDING), ("seen", DESCENDING)], name="mid_seen")],
    "live_answers": [IndexModel([("match_id", ASCENDING), ("qid", ASCENDING), ("side", ASCENDING)], name="match_q_side")],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)


app = FastAPI()
api = APIRouter(prefix="/api")
admin_dep = require(*ADMIN_ROLES)
super_dep = require("super_admin")
school_dep = require("school")
staff_dep = require(*STAFF_ROLES)

SCHOOL_PUBLIC = {"_id": 0, "card_password": 0}


# ---------- Auth ----------
class LoginIn(BaseModel):
    username: str
    password: str
    force: bool = False   # إغلاق الجلسة الأخرى والدخول هنا
    agent: Optional[str] = None


class ChangePwIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=6)


MAX_FAILS, LOCK_MINUTES = 5, 10


@api.post("/auth/login")
async def login(body: LoginIn):
    uname = body.username.strip().lower()
    att = await db.login_attempts.find_one({"username": uname}, NO_ID) or {}
    now = datetime.now(timezone.utc)
    if att.get("locked_until") and datetime.fromisoformat(att["locked_until"]) > now:
        mins = int((datetime.fromisoformat(att["locked_until"]) - now).total_seconds() // 60) + 1
        raise HTTPException(429, f"تم إيقاف الدخول مؤقتاً بسبب محاولات خاطئة متكررة، حاول بعد {mins} دقيقة")
    user = await db.users.find_one({"username": uname}, NO_ID)
    if not user or not verify_pw(body.password, user["password_hash"]):
        fails = (att.get("fails", 0) if not att.get("locked_until") else 0) + 1
        upd = {"username": uname, "fails": fails, "locked_until": None}
        if fails >= MAX_FAILS:
            upd.update(fails=0, locked_until=(now + timedelta(minutes=LOCK_MINUTES)).isoformat())
        await db.login_attempts.update_one({"username": uname}, {"$set": upd}, upsert=True)
        left = MAX_FAILS - fails
        msg = f"تم إيقاف الدخول {LOCK_MINUTES} دقائق بسبب المحاولات الخاطئة" if fails >= MAX_FAILS else f"اسم المستخدم أو كلمة المرور غير صحيحة · متبقٍ {left} محاولات"
        raise HTTPException(429 if fails >= MAX_FAILS else 401, msg)
    if not user.get("active", True):
        raise HTTPException(403, "هذا الحساب معطّل مؤقتاً، تواصل مع الإدارة")
    await db.login_attempts.delete_one({"username": uname})
    sid = None
    if user["role"] in SINGLE_SESSION_ROLES:
        if await active_session(user["id"]) and not body.force:
            # كلمة المرور صحيحة، لكن الحساب متصل الآن من جهاز آخر
            raise HTTPException(409, "هذا الحساب متصل الآن من جهاز آخر. أغلقه هناك، أو اضغط «أغلق الجلسة الأخرى وادخل هنا»")
        sid = await open_session(user, body.agent or "")
    return {"token": make_token(user, sid), "user": public_user(user)}


@api.post("/auth/logout")
async def logout(authorization: str = Header(None)):
    token = authorization[7:] if authorization and authorization.startswith("Bearer ") else None
    try:
        payload = jwt.decode(token or "", JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        return {"ok": True}
    if payload.get("sid"):
        await db.sessions.update_one({"sid": payload["sid"]}, {"$set": {"active": False, "ended_at": now_iso(), "ended_reason": "تسجيل خروج"}})
    return {"ok": True}


@api.post("/auth/ping")
async def ping(user: dict = Depends(current_user)):
    return {"ok": True}


@api.get("/auth/me")
async def me(user: dict = Depends(current_user)):
    return public_user(user)


@api.post("/auth/change-password")
async def change_password(body: ChangePwIn, user: dict = Depends(current_user)):
    if not verify_pw(body.current_password, user["password_hash"]):
        raise HTTPException(400, "كلمة المرور الحالية غير صحيحة")
    await db.users.update_one({"id": user["id"]}, {"$set": {"password_hash": hash_pw(body.new_password), "must_change_password": False}})
    if user["role"] == "school":
        await db.schools.update_one({"id": user["school_id"]}, {"$set": {"card_password": None}})
        await log_school_change(user, {"password": {"old": "••••", "new": "••••"}}, revertible=False)
    return {"ok": True}


# ---------- Files ----------
@api.post("/upload")
async def upload(file: UploadFile = File(...), kind: str = Form("misc"), user: dict = Depends(current_user)):
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(400, "يُسمح برفع الصور فقط")
    data = await file.read()
    if len(data) > 8 * 1024 * 1024:
        raise HTTPException(400, "حجم الصورة يتجاوز 8 ميغابايت")
    ext = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else "png"
    path = f"{APP_NAME}/uploads/{kind}/{uuid.uuid4()}.{ext}"
    try:
        result = await asyncio.to_thread(put_object, path, data, file.content_type)
    except Exception as exc:
        logger.error("upload failed: %s", exc)
        raise HTTPException(502, "تعذّر رفع الملف، حاول مرة أخرى")
    is_public = kind in ("branding", "school_logo")
    await db.files.insert_one({"id": new_id(), "path": result["path"], "original_filename": file.filename, "content_type": file.content_type,
                               "size": result.get("size"), "public": is_public, "owner_id": user["id"], "owner_school_id": user.get("school_id"),
                               "is_deleted": False, "created_at": now_iso()})
    return {"path": result["path"], "public": is_public, "name": file.filename}


@api.get("/files/{path:path}")
async def get_file(path: str, auth: Optional[str] = Query(None)):
    record = await db.files.find_one({"path": path, "is_deleted": False}, NO_ID)
    if not record:
        raise HTTPException(404, "الملف غير موجود")
    if not record["public"]:
        user = await user_from_token(auth)
        if user and user.get("_revoked"):
            user = None
        allowed = user and (user["role"] in STAFF_ROLES or (record.get("owner_school_id") and user.get("school_id") == record["owner_school_id"]))
        if user and not allowed and user["role"] == "school":
            allowed = bool(await db.schools.find_one({"id": user["school_id"], "students.photo": path}, {"_id": 0, "id": 1}))
        if not allowed:
            raise HTTPException(403, "غير مسموح")
    data, ctype = await asyncio.to_thread(get_object, path)
    return Response(content=data, media_type=record.get("content_type") or ctype, headers={"Cache-Control": "private, max-age=86400"})


# ---------- Branding ----------
class BrandingIn(BaseModel):
    ministry_logo: Optional[str] = None
    school_logo: Optional[str] = None
    department_logo: Optional[str] = None
    school_photo: Optional[str] = None


@api.get("/branding")
async def get_branding():
    return await db.branding.find_one({"id": "branding"}, NO_ID) or {}


@api.put("/branding")
async def put_branding(body: BrandingIn, _: dict = Depends(admin_dep)):
    await db.branding.update_one({"id": "branding"}, {"$set": body.model_dump()}, upsert=True)
    return await get_branding()


# ---------- Public ----------
@api.get("/public/home")
async def public_home():
    settings = await get_settings()
    standings = await compute_standings()
    rounds = await rounds_view()
    news = clean(await db.news.find({}, NO_ID).sort("published_at", -1).to_list(6))
    total_matches = sum(len(r["matches"]) for r in rounds)
    finished_rounds = [r for r in rounds if r["state"] == "finished"]
    upcoming = next((m for r in rounds if r["state"] != "finished" for m in r["matches"] if m["status"] != "finished"), None)
    return {
        "branding": await get_branding(), "standings": standings, "rounds": rounds, "news": news, "next_match": upcoming,
        "last_finished_round": finished_rounds[-1]["round"] if finished_rounds else 0,
        "stats": {"schools": len(standings), "matches": total_matches, "questions_per_match": settings["questions_per_match"], "honors": settings["honors"]},
    }


@api.get("/meta")
async def meta():
    return {"governorates": GOVERNORATES}


# ---------- Accounts (super admin) ----------
class AccountIn(BaseModel):
    full_name: str
    username: str
    role: str
    password: Optional[str] = None
    active: bool = True


class ResetIn(BaseModel):
    password: Optional[str] = None


def clean_username(u: str) -> str:
    u = u.strip().lower()
    if len(u) < 3 or " " in u:
        raise HTTPException(400, "اسم المستخدم يجب أن يكون 3 أحرف على الأقل وبدون مسافات")
    return u


async def ensure_username_free(username: str, except_id: str | None = None):
    existing = await db.users.find_one({"username": username}, {"_id": 0, "id": 1})
    if existing and existing["id"] != except_id:
        raise HTTPException(400, "اسم المستخدم مستخدم مسبقاً")


@api.get("/accounts")
async def list_accounts(_: dict = Depends(super_dep)):
    users = await db.users.find({"role": {"$in": list(STAFF_ROLES)}}, NO_ID).sort("created_at", 1).to_list(1000)
    return [public_user(u) for u in users]


@api.post("/accounts")
async def create_account(body: AccountIn, _: dict = Depends(super_dep)):
    if body.role not in STAFF_ROLES:
        raise HTTPException(400, "دور غير صالح")
    username = clean_username(body.username)
    await ensure_username_free(username)
    pw = body.password or gen_password()
    if len(pw) < 6:
        raise HTTPException(400, "كلمة المرور 6 أحرف على الأقل")
    user = {"id": new_id(), "username": username, "full_name": body.full_name, "role": body.role, "school_id": None,
            "password_hash": hash_pw(pw), "active": body.active, "must_change_password": False, "created_at": now_iso()}
    await db.users.insert_one(user)
    return {"user": public_user(user), "password": pw}


@api.put("/accounts/{uid}")
async def update_account(uid: str, body: AccountIn, me_: dict = Depends(super_dep)):
    target = await db.users.find_one({"id": uid, "role": {"$in": list(STAFF_ROLES)}}, NO_ID)
    if not target:
        raise HTTPException(404, "الحساب غير موجود")
    if body.role not in STAFF_ROLES:
        raise HTTPException(400, "دور غير صالح")
    if uid == me_["id"] and (body.role != "super_admin" or not body.active):
        raise HTTPException(400, "لا يمكنك تعطيل حسابك أو تغيير دورك")
    username = clean_username(body.username)
    await ensure_username_free(username, uid)
    upd = {"full_name": body.full_name, "username": username, "role": body.role, "active": body.active}
    if body.password:
        upd["password_hash"] = hash_pw(body.password)
    await db.users.update_one({"id": uid}, {"$set": upd})
    return public_user({**target, **upd})


@api.post("/accounts/{uid}/reset-password")
async def reset_account_password(uid: str, body: ResetIn, _: dict = Depends(super_dep)):
    pw = body.password or gen_password()
    res = await db.users.update_one({"id": uid, "role": {"$in": list(STAFF_ROLES)}}, {"$set": {"password_hash": hash_pw(pw)}})
    if not res.matched_count:
        raise HTTPException(404, "الحساب غير موجود")
    return {"password": pw}


@api.delete("/accounts/{uid}")
async def delete_account(uid: str, me_: dict = Depends(super_dep)):
    if uid == me_["id"]:
        raise HTTPException(400, "لا يمكنك حذف حسابك")
    await db.users.delete_one({"id": uid, "role": {"$in": list(STAFF_ROLES)}})
    return {"ok": True}


# ---------- Schools ----------
class Student(BaseModel):
    name: str = ""
    photo: Optional[str] = None
    gender: Optional[str] = None   # "m" طالب، "f" طالبة (للشهادات). تحدده الإدارة


class SchoolIn(BaseModel):
    name: str
    governorate: str
    logo: Optional[str] = None
    students: List[Student] = Field(default_factory=lambda: [Student(), Student()])
    supervisor_name: str = ""
    supervisor_phone: str = ""
    supervisor_gender: Optional[str] = None   # "m" معلم، "f" معلمة
    username: str
    password: Optional[str] = None


@api.get("/schools")
async def list_schools(_: dict = Depends(admin_dep)):
    return clean(await db.schools.find({}, NO_ID).sort("created_at", 1).to_list(2000))


@api.post("/schools")
async def create_school(body: SchoolIn, _: dict = Depends(admin_dep)):
    if body.governorate not in GOVERNORATES:
        raise HTTPException(400, "المحافظة غير صحيحة")
    username = clean_username(body.username)
    await ensure_username_free(username)
    pw = body.password or gen_password()
    if len(pw) < 6:
        raise HTTPException(400, "كلمة المرور 6 أحرف على الأقل")
    sid = new_id()
    school = {"id": sid, "name": body.name.strip(), "governorate": body.governorate, "logo": body.logo,
              "students": [s.model_dump() for s in body.students[:2]], "supervisor_name": body.supervisor_name,
              "supervisor_phone": body.supervisor_phone, "supervisor_gender": body.supervisor_gender or "m",
              "username": username, "card_password": pw, "created_at": now_iso()}
    await db.schools.insert_one(dict(school))
    await db.users.insert_one({"id": new_id(), "username": username, "full_name": school["name"], "role": "school", "school_id": sid,
                               "password_hash": hash_pw(pw), "active": True, "must_change_password": False, "created_at": now_iso()})
    return school


@api.put("/schools/{sid}")
async def update_school(sid: str, body: SchoolIn, _: dict = Depends(admin_dep)):
    school = await db.schools.find_one({"id": sid}, NO_ID)
    if not school:
        raise HTTPException(404, "المدرسة غير موجودة")
    user = await db.users.find_one({"school_id": sid}, NO_ID)
    username = clean_username(body.username)
    await ensure_username_free(username, user["id"] if user else None)
    upd = {"name": body.name.strip(), "governorate": body.governorate, "logo": body.logo, "students": [s.model_dump() for s in body.students[:2]],
           "supervisor_name": body.supervisor_name, "supervisor_phone": body.supervisor_phone, "username": username,
           "supervisor_gender": body.supervisor_gender or school.get("supervisor_gender") or "m"}
    user_upd = {"username": username, "full_name": upd["name"]}
    if body.password:
        upd["card_password"] = body.password
        user_upd["password_hash"] = hash_pw(body.password)
    await db.schools.update_one({"id": sid}, {"$set": upd})
    await db.users.update_one({"school_id": sid}, {"$set": user_upd})
    return clean({**school, **upd})


@api.post("/schools/{sid}/reset-password")
async def reset_school_password(sid: str, body: ResetIn, _: dict = Depends(admin_dep)):
    pw = body.password or gen_password()
    res = await db.users.update_one({"school_id": sid}, {"$set": {"password_hash": hash_pw(pw)}})
    if not res.matched_count:
        raise HTTPException(404, "المدرسة غير موجودة")
    await db.schools.update_one({"id": sid}, {"$set": {"card_password": pw}})
    return {"password": pw}


@api.delete("/schools/{sid}")
async def deactivate_school(sid: str, _: dict = Depends(admin_dep)):
    if await db.matches.count_documents({"bracket": {"$exists": True}, "$or": [{"school_a_id": sid}, {"school_b_id": sid}]}):
        raise HTTPException(400, "المدرسة في شجرة التصفيات: التعطيل يحذف مبارياتها ويكسر المسار. استعمل «إعلان الانسحاب» بدلاً منه")
    res = await db.schools.update_one({"id": sid}, {"$set": {"active": False, "deactivated_at": now_iso()}})
    if not res.matched_count:
        raise HTTPException(404, "المدرسة غير موجودة")
    await db.users.update_many({"school_id": sid}, {"$set": {"active": False}})
    await db.matches.delete_many({"status": "scheduled", "$or": [{"school_a_id": sid}, {"school_b_id": sid}]})
    await ensure_rounds()
    return {"ok": True}


@api.post("/schools/{sid}/activate")
async def activate_school(sid: str, _: dict = Depends(admin_dep)):
    await db.schools.update_one({"id": sid}, {"$set": {"active": True}})
    await db.users.update_many({"school_id": sid}, {"$set": {"active": True}})
    return {"ok": True}


# ---------- School self-service + audit ----------
class SchoolSelfIn(BaseModel):
    students: List[Student]
    supervisor_name: str
    supervisor_phone: str


FIELD_LABELS = {"students": "الطالبان", "supervisor_name": "المعلم المشرف", "supervisor_phone": "رقم التواصل", "password": "كلمة المرور"}


async def log_school_change(user: dict, changes: dict, revertible: bool = True):
    school = await db.schools.find_one({"id": user["school_id"]}, {"_id": 0, "name": 1})
    audit = {"id": new_id(), "school_id": user["school_id"], "actor_id": user["id"], "actor": user["username"], "changes": changes,
             "revertible": revertible, "reverted": False, "created_at": now_iso()}
    await db.audit_logs.insert_one(dict(audit))
    labels = "، ".join(FIELD_LABELS.get(k, k) for k in changes)
    await db.messages.insert_one({"id": new_id(), "kind": "profile_change", "school_id": user["school_id"], "type": "تعديل بيانات",
                                  "title": f"عدّلت {school['name'] if school else 'المدرسة'}: {labels}", "body": "", "images": [],
                                  "audit_id": audit["id"], "status": "new", "reply": "", "read": False, "created_at": now_iso()})


@api.get("/me/school")
async def my_school(user: dict = Depends(school_dep)):
    return await db.schools.find_one({"id": user["school_id"]}, SCHOOL_PUBLIC)


@api.put("/me/school")
async def update_my_school(body: SchoolSelfIn, user: dict = Depends(school_dep)):
    school = await db.schools.find_one({"id": user["school_id"]}, NO_ID)
    # الجنس تحدده الإدارة: يبقى كما هو عند تعديل المدرسة بياناتها
    old = school.get("students") or []
    studs = [{**s.model_dump(), "gender": (old[i].get("gender") if i < len(old) else None)} for i, s in enumerate(body.students[:2])]
    new = {"students": studs, "supervisor_name": body.supervisor_name, "supervisor_phone": body.supervisor_phone}
    changes = {k: {"old": school.get(k), "new": v} for k, v in new.items() if school.get(k) != v}
    if changes:
        await db.schools.update_one({"id": user["school_id"]}, {"$set": new})
        await log_school_change(user, changes)
    return await db.schools.find_one({"id": user["school_id"]}, SCHOOL_PUBLIC)


@api.get("/audit")
async def list_audit(school_id: Optional[str] = None, _: dict = Depends(admin_dep)):
    flt = {"school_id": school_id} if school_id else {}
    return clean(await db.audit_logs.find(flt, NO_ID).sort("created_at", -1).to_list(500))


@api.post("/audit/{aid}/revert")
async def revert_audit(aid: str, admin: dict = Depends(admin_dep)):
    log = await db.audit_logs.find_one({"id": aid}, NO_ID)
    if not log or not log["revertible"] or log["reverted"]:
        raise HTTPException(400, "لا يمكن التراجع عن هذا التعديل")
    await db.schools.update_one({"id": log["school_id"]}, {"$set": {k: v["old"] for k, v in log["changes"].items()}})
    await db.audit_logs.update_one({"id": aid}, {"$set": {"reverted": True, "reverted_by": admin["username"], "reverted_at": now_iso()}})
    await db.messages.update_one({"audit_id": aid}, {"$set": {"status": "resolved", "reply": "تم التراجع عن التعديل من قِبل الإدارة.", "read": True}})
    return {"ok": True}


@api.get("/me/dashboard")
async def my_dashboard(user: dict = Depends(school_dep)):
    sid = user["school_id"]
    school = await db.schools.find_one({"id": sid}, SCHOOL_PUBLIC)
    standings = await compute_standings()
    row = next((r for r in standings if r["id"] == sid), None)
    names = {s["id"]: s for s in standings}
    matches = await db.matches.find({"$or": [{"school_a_id": sid}, {"school_b_id": sid}]}, {"_id": 0, "questions": 0}).sort("scheduled_at", 1).to_list(500)
    settings = await get_settings()
    results, nxt = [], None
    for m in matches:
        mine_a = m["school_a_id"] == sid
        opp = names.get(m["school_b_id"] if mine_a else m["school_a_id"])
        item = {"id": m["id"], "round": m["round"], "scheduled_at": m["scheduled_at"], "status": m["status"], "opponent": opp,
                "my_score": m["score_a"] if mine_a else m["score_b"], "opp_score": m["score_b"] if mine_a else m["score_a"],
                "won": m.get("winner_id") == sid}
        if m.get("bracket"):
            from core import slot_label, stage_label
            item["stage"] = stage_label(m["bracket"]["group"])
            if not opp:
                item["opponent_slot"] = slot_label(m["bracket"].get("feed_b" if mine_a else "feed_a"))
        if m["status"] == "finished":
            results.append(item)
        elif not nxt:
            nxt = item
    return {"school": school, "row": row, "total_schools": len(standings), "results": results[::-1], "next_match": nxt,
            "questions_per_match": settings["questions_per_match"], "win_points": settings["win_points"]}


# ---------- League ----------
class SettingsIn(BaseModel):
    questions_per_match: int = Field(ge=1, le=50)
    default_points: float = Field(gt=0)
    default_time: int = Field(ge=5, le=900)
    win_points: int = Field(ge=0)
    loss_points: int = Field(ge=0)
    question_mode: str
    honors: int = Field(ge=1, le=10)
    type_mix: Optional[dict[str, int]] = None
    type_order: Optional[list[str]] = None
    video_mode: Optional[str] = None


class MatchIn(BaseModel):
    round: int
    school_a_id: Optional[str] = None
    school_b_id: Optional[str] = None
    date: str
    time: str
    status: str = "scheduled"
    score_a: float = 0
    score_b: float = 0
    follow_round: bool = False


@api.get("/league/settings")
async def league_settings():
    return await get_settings()


@api.put("/league/settings")
async def save_settings(body: SettingsIn, _: dict = Depends(admin_dep)):
    if body.question_mode not in ("no_repeat_school", "once_league", "unified_round"):
        raise HTTPException(400, "وضع الأسئلة غير صالح")
    if body.video_mode is not None and body.video_mode not in ("livekit", "meet"):
        raise HTTPException(400, "طريقة الفيديو غير صالحة")
    data = body.model_dump(exclude_none=True)
    if body.type_mix is not None:
        from questions import clean_mix
        data["type_mix"], data["type_order"] = clean_mix(body.type_mix, body.type_order)
        data["questions_per_match"] = sum(data["type_mix"].values())
    await db.settings.update_one({"id": "league"}, {"$set": data}, upsert=True)
    return await get_settings()


@api.get("/league/rounds")
async def league_rounds():
    return await rounds_view()


@api.get("/league/standings")
async def league_standings():
    return await compute_standings()


@api.put("/matches/{mid}")
async def update_match(mid: str, body: MatchIn, _: dict = Depends(admin_dep)):
    current = await db.matches.find_one({"id": mid}, NO_ID)
    if not current:
        raise HTTPException(404, "المباراة غير موجودة")
    if current["status"] != "scheduled":
        raise HTTPException(400, "مباراة بدأت أو انتهت ولا يمكن تعديلها أو حذف نتيجتها")
    bracket = bool(current.get("bracket"))
    if bracket:
        # في التصفيات يحدد المسارُ طرفي المباراة وجولتها، ولا يُغيَّران من هنا
        body.round, body.school_a_id, body.school_b_id = current["round"], current.get("school_a_id"), current.get("school_b_id")
        if body.status == "finished" and not (body.school_a_id and body.school_b_id):
            raise HTTPException(400, "لم يتحدد طرفا المباراة بعد، فلا يمكن تسجيل نتيجتها")
    elif not (body.school_a_id and body.school_b_id):
        raise HTTPException(400, "اختر المدرستين")
    if body.school_a_id == body.school_b_id:
        raise HTTPException(400, "لا يمكن أن تلتقي المدرسة بنفسها")
    if body.status not in ("scheduled", "finished"):
        raise HTTPException(400, "حالة غير صالحة")
    if body.status == "finished" and body.score_a == body.score_b:
        raise HTTPException(400, "لا يوجد تعادل نهائي، يجب أن يتقدم فريق بأسئلة ترجيحية")
    ids = [body.school_a_id, body.school_b_id]
    if not bracket:
        if await db.schools.count_documents({"id": {"$in": ids}, "active": {"$ne": False}}) != 2:
            raise HTTPException(400, "إحدى المدرستين غير مفعّلة")
        others = {"id": {"$ne": mid}}
        if await db.matches.find_one({**others, "round": body.round, "$or": [{"school_a_id": {"$in": ids}}, {"school_b_id": {"$in": ids}}]}):
            raise HTTPException(400, "إحدى المدرستين لها مباراة أخرى في هذه الجولة")
        if await db.matches.find_one({**others, "$or": [{"school_a_id": ids[0], "school_b_id": ids[1]}, {"school_a_id": ids[1], "school_b_id": ids[0]}]}):
            raise HTTPException(400, "هذه المواجهة موجودة مسبقاً في الجدول")
    try:
        when = local_to_utc_iso(body.date, body.time)
    except ValueError:
        raise HTTPException(400, "التاريخ أو الوقت غير صحيح")
    rd = await db.rounds.find_one({"round": body.round}, NO_ID)
    override = False
    back_to_round = False
    if body.follow_round and rd:
        # العودة إلى موعد الجولة: يُعاد توزيعها مع مباريات جولتها بعد الحفظ
        when, back_to_round = current["scheduled_at"], True
    elif rd:
        # موعد خاص فقط إذا تغيّر الموعد فعلاً، أو كان خاصاً من قبل
        override = bool(current.get("time_override")) or when != current["scheduled_at"]
        if body.round != current["round"]:
            override = when != rd["scheduled_at"]
    upd = {"round": body.round, "school_a_id": body.school_a_id, "school_b_id": body.school_b_id, "scheduled_at": when, "status": body.status,
           "score_a": body.score_a, "score_b": body.score_b, "time_override": override}
    if body.status == "finished":
        upd["winner_id"] = body.school_a_id if body.score_a > body.score_b else body.school_b_id
        upd["finished_at"] = now_iso()
    await db.matches.update_one({"id": mid}, {"$set": upd})
    if body.status == "finished":
        await record_usage({**current, **upd})
        from schedule import advance
        await advance({**current, **upd})
    await ensure_rounds()
    if back_to_round and body.status == "scheduled":
        from schedule import redistribute
        await redistribute(body.round)
    return {"ok": True}


# ---------- News ----------
class NewsIn(BaseModel):
    tag: str = "إعلان"
    title: str
    body: str = ""
    published_at: Optional[str] = None


@api.get("/news")
async def list_news():
    return clean(await db.news.find({}, NO_ID).sort("published_at", -1).to_list(200))


@api.post("/news")
async def create_news(body: NewsIn, _: dict = Depends(admin_dep)):
    item = {"id": new_id(), **body.model_dump(), "created_at": now_iso()}
    item["published_at"] = body.published_at or now_iso()
    await db.news.insert_one(dict(item))
    return item


@api.put("/news/{nid}")
async def update_news(nid: str, body: NewsIn, _: dict = Depends(admin_dep)):
    upd = body.model_dump()
    if not upd["published_at"]:
        upd.pop("published_at")
    await db.news.update_one({"id": nid}, {"$set": upd})
    return clean(await db.news.find_one({"id": nid}, NO_ID))


@api.delete("/news/{nid}")
async def delete_news(nid: str, _: dict = Depends(admin_dep)):
    await db.news.delete_one({"id": nid})
    return {"ok": True}


# ---------- Messages ----------
class MessageIn(BaseModel):
    type: str
    title: str = Field(min_length=2)
    body: str = ""
    images: List[str] = []


class MessageUpdate(BaseModel):
    status: Optional[str] = None
    reply: Optional[str] = None


@api.post("/messages")
async def send_message(body: MessageIn, user: dict = Depends(school_dep)):
    owned = await db.files.count_documents({"path": {"$in": body.images}, "owner_school_id": user["school_id"]})
    if owned != len(body.images):
        raise HTTPException(400, "مرفقات غير صالحة")
    msg = {"id": new_id(), "kind": "message", "school_id": user["school_id"], **body.model_dump(), "status": "new", "reply": "",
           "read": False, "created_at": now_iso()}
    await db.messages.insert_one(dict(msg))
    return msg


@api.get("/messages/mine")
async def my_messages(user: dict = Depends(school_dep)):
    return clean(await db.messages.find({"school_id": user["school_id"]}, NO_ID).sort("created_at", -1).to_list(200))


@api.get("/messages")
async def all_messages(_: dict = Depends(admin_dep)):
    msgs = await db.messages.find({}, NO_ID).sort("created_at", -1).to_list(1000)
    schools = {s["id"]: s for s in await db.schools.find({}, {"_id": 0, "id": 1, "name": 1, "governorate": 1}).to_list(2000)}
    audits = {a["id"]: a for a in await db.audit_logs.find({"id": {"$in": [m.get("audit_id") for m in msgs if m.get("audit_id")]}}, NO_ID).to_list(1000)}
    for m in msgs:
        m["school"] = schools.get(m["school_id"])
        if m.get("audit_id"):
            m["audit"] = audits.get(m["audit_id"])
    return clean(msgs)


@api.get("/messages/unread-count")
async def unread_count(_: dict = Depends(admin_dep)):
    return {"count": await db.messages.count_documents({"read": False})}


@api.put("/messages/{mid}")
async def update_message(mid: str, body: MessageUpdate, admin: dict = Depends(admin_dep)):
    upd = {"read": True}
    if body.status:
        if body.status not in ("new", "in_progress", "resolved"):
            raise HTTPException(400, "حالة غير صالحة")
        upd["status"] = body.status
    if body.reply is not None:
        upd.update(reply=body.reply, replied_by=admin["username"], replied_at=now_iso())
        if not body.status:
            upd["status"] = "resolved"
    await db.messages.update_one({"id": mid}, {"$set": upd})
    return {"ok": True}


# ---------- Admin overview ----------
@api.get("/admin/overview")
async def admin_overview(_: dict = Depends(staff_dep)):
    rounds = await rounds_view()
    standings = await compute_standings()
    all_m = [m for r in rounds for m in r["matches"]]
    upcoming = next((m for m in all_m if m["status"] != "finished"), None)
    return {
        "schools": len(standings), "matches_total": len(all_m), "matches_finished": sum(1 for m in all_m if m["status"] == "finished"),
        "questions": await db.questions.count_documents({}), "unread": await db.messages.count_documents({"read": False}),
        "news": await db.news.count_documents({}), "standings": standings[:5], "next_match": upcoming, "rounds": len(rounds),
    }


@api.get("/")
async def root():
    return {"message": "Tajweed League API"}


app.include_router(api)
app.include_router(schedule_router)
app.include_router(questions_router)
app.include_router(admin_tools_router)
app.include_router(live_router)
app.include_router(awards_router)
app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","), allow_methods=["*"], allow_headers=["*"])


@app.on_event("startup")
async def startup():
    app.state.index_task = asyncio.create_task(ensure_indexes())
    await recover_rooms()
    app.state.ticker = asyncio.create_task(ticker())
    await ensure_super_admin()
    await seed_demo()
    await migrate()
    await ensure_rounds()
    try:
        await asyncio.to_thread(init_storage)
    except Exception as exc:
        logger.error("Storage init failed: %s", exc)


@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()
    app.state.ticker.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
