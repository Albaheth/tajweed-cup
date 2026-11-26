import asyncio, os, sys
sys.path.insert(0, "/app/backend")
from core import db, hash_pw, new_id, now_iso
from datetime import datetime, timezone, timedelta
async def main():
    if not await db.users.find_one({"username": "test_super"}):
        await db.users.insert_one({"id": new_id(), "username": "test_super", "full_name": "TEST_مشرف", "role": "super_admin", "password_hash": hash_pw("TestSuper@123"), "active": True, "must_change_password": False, "created_at": now_iso()})
    if not await db.users.find_one({"username": "test_judge"}):
        await db.users.insert_one({"id": new_id(), "username": "test_judge", "full_name": "TEST_محكم", "role": "judge", "password_hash": hash_pw("TestJudge@123"), "active": True, "must_change_password": False, "created_at": now_iso()})
    u = await db.users.find_one({"username": "khoud_2026"}); v = await db.users.find_one({"username": "falah_2026"})
    j = await db.users.find_one({"username": "test_judge"})
    qs = [q["id"] for q in await db.questions.find({"deleted": {"$ne": True}}).to_list(100)]
    types = {}
    for q in await db.questions.find({"deleted": {"$ne": True}}).to_list(100):
        types.setdefault(q["type"], q["id"])
    await db.matches.delete_many({"test": True})
    mid = "TEST_match_live"
    await db.matches.insert_one({"id": mid, "test": True, "round": 99, "school_a_id": u["school_id"], "school_b_id": v["school_id"],
        "scheduled_at": (datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat(), "status": "scheduled", "score_a": 0, "score_b": 0,
        "correct_a": 0, "correct_b": 0, "winner_id": None, "questions": [types[t] for t in ["essay","mcq","fill","tf","match","oral"]], "tiebreak_questions": [], "judges": [j["id"]], "room_name": "match-TEST", "created_at": now_iso()})
    print(mid, list(types))
asyncio.run(main())
