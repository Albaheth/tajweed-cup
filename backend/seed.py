import os
import random
import logging
from datetime import date, timedelta

from core import db, now_iso, new_id, hash_pw, round_robin, local_to_utc_iso, DEFAULT_SETTINGS

logger = logging.getLogger(__name__)

DEMO_SCHOOLS = [
    ("مدرسة الخوض للبنين", "مسقط", "khoud_2026"), ("مدرسة الفلاح", "الداخلية", "falah_2026"),
    ("مدرسة الإيمان", "مسندم", "iman_2026"), ("مدرسة الفرقان", "ظفار", "furqan_2026"),
    ("مدرسة البيان", "البريمي", "bayan_2026"), ("مدرسة النور", "شمال الباطنة", "noor_2026"),
    ("مدرسة الرشاد", "جنوب الشرقية", "rashad_2026"), ("مدرسة الهدى", "الظاهرة", "huda_2026"),
]
DEMO_STUDENTS = [("أحمد", "سالم"), ("محمد", "خالد"), ("عبدالله", "يوسف"), ("حمد", "سعيد"), ("علي", "ناصر"), ("مازن", "هيثم"), ("فيصل", "زكريا"), ("عمر", "بدر")]

Q = []


def q(type_, text, cat, **kw):
    Q.append({"type": type_, "text": text, "category": cat, **kw})


NS, MD, QL, MS = "النون الساكنة والتنوين", "المدود", "القلقلة", "الميم الساكنة"
q("mcq", "المد الذي سببه الهمز ويمد 4 أو 5 وجوبا هو:", MD, options=["المتصل", "المنفصل", "العارض للسكون", "اللين"], answer=0)
q("mcq", "حكم النون الساكنة في قوله تعالى ﴿مِنْ خَوْفٍ﴾:", NS, options=["إظهار حلقي", "إخفاء حقيقي", "إدغام بغنة", "إقلاب"], answer=0)
q("mcq", "حكم النون الساكنة في قوله تعالى ﴿مِن شَرِّ مَا خَلَقَ﴾:", NS, options=["إظهار حلقي", "إخفاء حقيقي", "إقلاب", "إدغام بلا غنة"], answer=1)
q("mcq", "عدد حروف الإظهار الحلقي:", NS, options=["أربعة", "خمسة", "ستة", "سبعة"], answer=2)
q("mcq", "حروف القلقلة مجموعة في قولهم:", QL, options=["قطب جد", "يرملون", "سكت فحثه شخص", "خص ضغط قظ"], answer=0)
q("mcq", "نوع المد في قوله تعالى ﴿وَلَا الضَّالِّينَ﴾:", MD, options=["لازم كلمي مثقل", "لازم كلمي مخفف", "متصل", "بدل"], answer=0)
q("mcq", "حكم الميم الساكنة إذا جاء بعدها حرف الباء:", MS, options=["إخفاء شفوي", "إدغام متماثلين", "إظهار شفوي", "إقلاب"], answer=0)
q("mcq", "الحرف الذي تُقلب عنده النون الساكنة ميماً مخفاة:", NS, options=["الباء", "الميم", "الواو", "الياء"], answer=0)
q("tf", "حروف الإدغام بغنة مجموعة في كلمة «ينمو».", NS, answer=True)
q("tf", "حروف الإخفاء الحقيقي عشرة أحرف.", NS, answer=False, correction="حروف الإخفاء الحقيقي خمسة عشر حرفاً.")
q("tf", "يُمد المد الطبيعي بمقدار حركتين.", MD, answer=True)
q("tf", "حكم النون الساكنة في قوله تعالى ﴿مِن رَّبِّهِمْ﴾ إدغام بغنة.", NS, answer=False, correction="الحكم إدغام بلا غنة.")
q("tf", "المد في قوله تعالى ﴿إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ﴾ مد منفصل.", MD, answer=True)
q("tf", "القلقلة الكبرى تكون في وسط الكلمة.", QL, answer=False, correction="القلقلة الكبرى تكون عند الوقف على حرف القلقلة المشدد في آخر الكلمة.")
q("fill", "يُمد المد اللازم بمقدار ...... حركات.", MD, accepted=["ست", "6", "ستة"])
q("fill", "عدد حروف الإظهار الحلقي ...... أحرف.", NS, accepted=["ستة", "6", "ست"])
q("fill", "حكم الميم الساكنة إذا جاء بعدها ميم: ......", MS, accepted=["إدغام متماثلين صغير", "إدغام متماثلين", "الإدغام الشفوي"])
q("fill", "إذا جاء بعد النون الساكنة حرف الباء فحكمها ......", NS, accepted=["إقلاب", "الإقلاب"])
q("fill", "حروف المد ثلاثة: الألف والواو و......", MD, accepted=["الياء", "ياء"])
q("fill", "حكم النون الساكنة في قوله تعالى ﴿فَمَن يَعْمَلْ﴾: ......", NS, accepted=["إدغام بغنة", "الإدغام بغنة"])
q("match", "صل كل حكم بمثاله:", NS, pairs=[{"left": "إظهار حلقي", "right": "﴿مِنْ خَوْفٍ﴾"}, {"left": "إخفاء حقيقي", "right": "﴿مِن شَرِّ﴾"}, {"left": "إدغام بغنة", "right": "﴿فَمَن يَعْمَلْ﴾"}, {"left": "إدغام بلا غنة", "right": "﴿مِن رَّبِّهِمْ﴾"}])
q("match", "صل كل مد بمقدار مده:", MD, pairs=[{"left": "المد الطبيعي", "right": "حركتان"}, {"left": "المد اللازم", "right": "ست حركات"}, {"left": "المد المتصل", "right": "أربع أو خمس حركات"}, {"left": "المد العارض للسكون", "right": "2 أو 4 أو 6 حركات"}])
q("match", "صل كل حكم بحروفه:", NS, pairs=[{"left": "القلقلة", "right": "قطب جد"}, {"left": "الإدغام بغنة", "right": "ينمو"}, {"left": "الإدغام بلا غنة", "right": "اللام والراء"}, {"left": "الإقلاب", "right": "الباء"}])
q("match", "صل حالة الميم الساكنة بحكمها:", MS, pairs=[{"left": "قبل الباء", "right": "إخفاء شفوي"}, {"left": "قبل الميم", "right": "إدغام متماثلين"}, {"left": "قبل باقي الحروف", "right": "إظهار شفوي"}])
q("essay", "عرّف الإخفاء الحقيقي، واذكر مثالاً عليه من القرآن الكريم.", NS, model_answer="النطق بالنون الساكنة أو التنوين بصفة بين الإظهار والإدغام، عارياً عن التشديد مع بقاء الغنة، مثل ﴿مِن شَرِّ مَا خَلَقَ﴾.")
q("essay", "اشرح الفرق بين المد المتصل والمد المنفصل مع التمثيل.", MD, model_answer="المتصل: حرف المد والهمز في كلمة واحدة ويمد وجوباً 4 أو 5. المنفصل: حرف المد في آخر كلمة والهمز في أول التي بعدها ويمد جوازاً 2 أو 4 أو 5، مثل ﴿إِنَّا أَعْطَيْنَاكَ﴾.")
q("essay", "ما الحكمة من تعلم أحكام التجويد؟", "عام", model_answer="صون اللسان عن الخطأ في كتاب الله، وأداء القرآن كما أُنزل.")
q("oral", "اقرأ سورة الإخلاص مع مراعاة أحكام التجويد.", QL, criteria="صحة المخارج، والقلقلة عند الوقف على ﴿أَحَدٌ﴾، والمد العارض للسكون.")
q("oral", "اقرأ قوله تعالى ﴿الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ﴾ وبيّن نوع المد عند الوقف.", MD, criteria="ضبط المد العارض للسكون، وتفخيم لفظ الجلالة وترقيقه.")
q("oral", "اقرأ سورة الكوثر وبيّن مواضع المد المنفصل.", MD, criteria="صحة القراءة، وتحديد الموضع ﴿إِنَّا أَعْطَيْنَاكَ﴾، ومقدار المد.")


async def ensure_super_admin():
    username = os.environ["SUPER_ADMIN_USERNAME"]
    if await db.users.find_one({"username": username}):
        return
    await db.users.insert_one({
        "id": new_id(), "username": username, "full_name": "المشرف العام", "role": "super_admin",
        "password_hash": hash_pw(os.environ["SUPER_ADMIN_INITIAL_PASSWORD"]), "school_id": None,
        "active": True, "must_change_password": True, "created_at": now_iso(),
    })
    logger.info("Super admin '%s' created", username)


async def migrate():
    s = await db.settings.find_one({"id": "league"}, {"_id": 0, "demo_purged": 1}) or {}
    if s.get("demo_purged"):
        return
    await db.schools.update_many({"username": {"$in": [u for _, _, u in DEMO_SCHOOLS]}, "demo": {"$exists": False}}, {"$set": {"demo": True}})
    await db.questions.update_many({"text": {"$in": [x["text"] for x in Q]}, "number": {"$lte": len(Q)}, "demo": {"$exists": False}}, {"$set": {"demo": True}})
    await db.news.update_many({"title": {"$in": DEMO_NEWS_TITLES}, "demo": {"$exists": False}}, {"$set": {"demo": True}})


DEMO_NEWS_TITLES = ["انطلاق الجولة الخامسة يوم الأحد", "اختبار الكاميرا والصوت قبل كل جولة", "حفل ختامي لتكريم المراكز الأولى"]


async def seed_demo():
    if not await db.settings.find_one({"id": "league"}):
        await db.settings.insert_one(dict(DEFAULT_SETTINGS))
    if not await db.branding.find_one({"id": "branding"}):
        await db.branding.insert_one({"id": "branding", "ministry_logo": None, "school_logo": None, "department_logo": None, "school_photo": None})
    settings = await db.settings.find_one({"id": "league"}, {"_id": 0, "demo_purged": 1}) or {}
    if settings.get("demo_purged") or await db.schools.count_documents({}) > 0:
        return
    ids = []
    for i, (name, gov, username) in enumerate(DEMO_SCHOOLS):
        sid = new_id()
        pw = "Khoud@2026" if i == 0 else username.split("_")[0].capitalize() + "@2026"
        s1, s2 = DEMO_STUDENTS[i]
        await db.schools.insert_one({
            "id": sid, "name": name, "governorate": gov, "logo": None,
            "students": [{"name": f"{s1} (طالب تجريبي)", "photo": None}, {"name": f"{s2} (طالب تجريبي)", "photo": None}],
            "supervisor_name": "[اسم المعلم المشرف]", "supervisor_phone": "[رقم التواصل]",
            "username": username, "card_password": pw, "created_at": now_iso(),
        })
        await db.users.insert_one({
            "id": new_id(), "username": username, "full_name": name, "role": "school", "school_id": sid,
            "password_hash": hash_pw(pw), "active": True, "must_change_password": False, "created_at": now_iso(),
        })
        ids.append(sid)
    rng = random.Random(7)
    start = date(2026, 11, 1)
    for r, pairs in enumerate(round_robin(ids)):
        day = (start + timedelta(days=7 * r)).isoformat()
        for k, (a, b) in enumerate(pairs):
            m = {"id": new_id(), "round": r + 1, "school_a_id": a, "school_b_id": b,
                 "scheduled_at": local_to_utc_iso(day, "09:00" if k < 2 else "11:00"), "status": "scheduled",
                 "score_a": 0, "score_b": 0, "correct_a": 0, "correct_b": 0, "winner_id": None,
                 "questions": [], "tiebreak_questions": [], "judges": [], "created_at": now_iso()}
            if r < 4:
                sa = rng.randint(3, 7)
                sb = rng.choice([x for x in range(2, 8) if x != sa])
                m.update(status="finished", score_a=sa, score_b=sb, correct_a=sa, correct_b=sb,
                         winner_id=a if sa > sb else b, finished_at=m["scheduled_at"])
            await db.matches.insert_one(m)
    for n, item in enumerate(Q):
        await db.questions.insert_one({
            "id": new_id(), "number": n + 1, "options": [], "answer": None, "accepted": [], "pairs": [],
            "correction": "", "model_answer": "", "criteria": "", "explanation": "", "points": 1, "time": 60,
            "usage": [], "created_at": now_iso(), **item,
        })
    news = [
        ("إعلان", "انطلاق الجولة الخامسة يوم الأحد", "تبدأ الساعة 9:00 صباحاً، ويُفتح دخول الغرفة قبلها بـ 15 دقيقة.", "2026-11-25"),
        ("تنبيه تقني", "اختبار الكاميرا والصوت قبل كل جولة", "جرّبوا الكاميرا من لوحة المدرسة قبل الموعد.", "2026-11-24"),
        ("تكريم", "حفل ختامي لتكريم المراكز الأولى", "وتُمنح جميع المدارس شهادات مشاركة.", "2026-11-20"),
    ]
    for tag, title, body, d in news:
        await db.news.insert_one({"id": new_id(), "tag": tag, "title": title, "body": body, "published_at": d + "T08:00:00+00:00", "created_at": now_iso()})
    logger.info("Demo data seeded")
