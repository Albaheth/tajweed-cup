import asyncio, sys
sys.path.insert(0, "/app/backend")
from core import db
async def main():
    await db.questions.update_many({}, {"$pull": {"usage": {"match_id": "TEST_match_live"}}})
    await db.live_answers.delete_many({"match_id": "TEST_match_live"})
    await db.matches.update_one({"id": "TEST_match_live"}, {"$set": {"status": "scheduled", "score_a": 0, "score_b": 0, "winner_id": None, "tiebreak_questions": []}, "$unset": {"live": "", "log": "", "finished_at": "", "started_at": "", "started_by": ""}})
    print(await db.questions.count_documents({"usage.match_id": "TEST_match_live"}))
asyncio.run(main())
