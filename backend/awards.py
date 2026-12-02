import asyncio
import io
import os
from typing import Optional

import arabic_reshaper
from bidi.algorithm import get_display
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from core import db, require, compute_standings, get_settings, clean, now_iso, ADMIN_ROLES, NO_ID
from storage import get_object
from live import lk_enabled, month_key

router = APIRouter(prefix="/api")
admin_dep = require(*ADMIN_ROLES)
super_dep = require("super_admin")
any_dep = require("school", *ADMIN_ROLES)

FONT_DIR = os.path.join(os.path.dirname(__file__), "fonts")
pdfmetrics.registerFont(TTFont("Amiri", os.path.join(FONT_DIR, "Amiri-Regular.ttf")))
pdfmetrics.registerFont(TTFont("AmiriBold", os.path.join(FONT_DIR, "Amiri-Bold.ttf")))

PLACES = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر", "الحادي عشر", "الثاني عشر"]

# خط Changa للنصوص (هوية المسابقة)، وAmiri للعنوان
import base64 as _b64
import tempfile as _tmp
from cert_fonts import CHANGA_BOLD, CHANGA_MEDIUM
for _name, _data in (("ChangaBold", CHANGA_BOLD), ("ChangaMedium", CHANGA_MEDIUM)):
    _f = _tmp.NamedTemporaryFile(suffix=".ttf", delete=False)
    _f.write(_b64.b64decode(_data))
    _f.close()
    pdfmetrics.registerFont(TTFont(_name, _f.name))

DEFAULT_CERT = {
    "id": "certificate", "league": "دوري التجويد نحو الإتقان السديد", "season": "العام الدراسي 2026 / 2027",
    "issuer": "قسم التربية الإسلامية بمدرسة الخوض للبنين (9–12)",
    "director_label": "مدير مدرسة الخوض", "dept_label": "قسم التربية الإسلامية",
    "sig_director": None, "sig_dept": None, "stamp": None,
}
KINDS = ("school", "teacher", "s1", "s2")
KIND_LABEL = {"school": "شهادة المدرسة", "teacher": "شهادة المعلم المشرف", "s1": "شهادة الطالب الأول", "s2": "شهادة الطالب الثاني"}


class CertIn(BaseModel):
    league: str = Field(min_length=1, max_length=120)
    season: str = Field(max_length=80)
    issuer: str = Field(min_length=1, max_length=160)
    director_label: str = Field(min_length=1, max_length=60)
    dept_label: str = Field(min_length=1, max_length=60)
    sig_director: Optional[str] = None
    sig_dept: Optional[str] = None
    stamp: Optional[str] = None


async def cert_settings() -> dict:
    return {**DEFAULT_CERT, **(await db.settings.find_one({"id": "certificate"}, NO_ID) or {})}


async def ranked() -> list:
    rows = [r for r in await compute_standings() if r.get("active", True)]
    for i, r in enumerate(rows):
        r["position"] = i + 1
    return rows


@router.get("/league/final")
async def league_final():
    rows = await ranked()
    total = await db.matches.count_documents({})
    played = await db.matches.count_documents({"status": "finished"})
    s = await get_settings()
    return clean({"standings": rows, "total": total, "played": played, "complete": bool(total) and played == total, "honors": s["honors"]})


@router.get("/certificates/settings")
async def get_cert(_: dict = Depends(admin_dep)):
    return clean(await cert_settings())


@router.put("/certificates/settings")
async def put_cert(body: CertIn, _: dict = Depends(admin_dep)):
    await db.settings.update_one({"id": "certificate"}, {"$set": body.model_dump()}, upsert=True)
    return clean(await cert_settings())


def ar(text: str) -> str:
    return get_display(arabic_reshaper.reshape(text))


def wrap(text: str, font: str, size: float, width: float) -> list:
    lines, cur = [], ""
    for word in text.split():
        trial = f"{cur} {word}".strip()
        if pdfmetrics.stringWidth(arabic_reshaper.reshape(trial), font, size) > width and cur:
            lines.append(cur)
            cur = word
        else:
            cur = trial
    return lines + ([cur] if cur else [])


async def image(path: Optional[str]):
    if not path:
        return None
    try:
        data, _ = await asyncio.to_thread(get_object, path)
        return ImageReader(io.BytesIO(data))
    except Exception:
        return None


def draw_logo(c, img, cx, cy, box=78, boxh=None):
    if img is None:
        return
    w, h = img.getSize()
    k = min(box / w, (boxh or box) / h)
    c.drawImage(img, cx - w * k / 2, cy - h * k / 2, w * k, h * k, mask="auto")


def cert_text(kind: str, school: dict, row: dict, cfg: dict, honors: int) -> dict:
    """نص الشهادة بحسب المكرَّم ومركز مدرسته وجنسه."""
    pos = row["position"]
    honored = pos <= honors and not school.get("withdrawn")
    place = PLACES[pos - 1] if pos <= len(PLACES) else str(pos)
    league, sname = cfg["league"], school["name"]
    if kind == "school":
        name = sname
        body = (f"تقديراً لمشاركتها وحصول فريقها على المركز {place} في {league}، سائلين الله لها دوام التميّز والعطاء."
                if honored else f"تقديراً لمشاركتها المتميزة في {league}، سائلين الله لها دوام التميّز والعطاء.")
        return {"label": "", "name": name, "body": body, "place": place if honored else None}
    if kind == "teacher":
        f = school.get("supervisor_gender") == "f"
        title = "المعلمة المشرفة" if f else "المعلم المشرف"
        name = school.get("supervisor_name") or "—"
        h, his = ("ها", "لها") if f else ("ه", "له")
        body = (f"تقديراً لجهود{h} المخلصة في الإشراف على فريق {sname} وإعداده، وحصول الفريق على المركز {place} في {league}، سائلين الله {his} مزيداً من العطاء."
                if honored else f"تقديراً لجهود{h} المخلصة في الإشراف على فريق {sname} ومشاركته المتميزة في {league}، سائلين الله {his} مزيداً من العطاء.")
        return {"label": title, "name": name, "body": body, "place": place if honored else None}
    i = 0 if kind == "s1" else 1
    studs = school.get("students") or []
    st = studs[i] if i < len(studs) else {}
    f = st.get("gender") == "f"
    title = "الطالبة" if f else "الطالب"
    h, his, rep = ("ها", "لها", "ممثّلةً") if f else ("ه", "له", "ممثّلاً")
    body = (f"تقديراً لتمثيل{h} {sname} وحصول فريقها على المركز {place} في {league}، سائلين الله {his} دوام التوفيق والسداد."
            if honored else f"تقديراً لمشاركت{h} المتميزة {rep} {sname} في {league}، سائلين الله {his} دوام التوفيق والسداد.")
    return {"label": title, "name": st.get("name") or "—", "body": body, "place": place if honored else None}


def star(c, cx, cy, r, fill, stroke=None):
    """نجمة ثمانية (هوية المسابقة)."""
    import math
    p = c.beginPath()
    for k in range(16):
        rr = r if k % 2 == 0 else r * 0.62
        a = math.pi / 2 + k * math.pi / 8
        x, y = cx + rr * math.cos(a), cy + rr * math.sin(a)
        p.moveTo(x, y) if k == 0 else p.lineTo(x, y)
    p.close()
    c.setFillColor(fill)
    if stroke is not None:
        c.setStrokeColor(stroke)
        c.setLineWidth(0.8)
    c.drawPath(p, fill=1, stroke=1 if stroke is not None else 0)


def draw_cert(c, kind, row, school, cfg, assets, honors):
    W, H = landscape(A4)
    green, gold, gold_l, ink = HexColor("#0B5E45"), HexColor("#C9962E"), HexColor("#F0CF7A"), HexColor("#101412")
    t = cert_text(kind, school, row, cfg, honors)
    # الخلفية وموجات خفيفة
    c.setFillColor(HexColor("#FFFFFF"))
    c.rect(0, 0, W, H, stroke=0, fill=1)
    c.setLineWidth(0.6)
    for k in range(14):
        c.setStrokeColor(HexColor("#EEF4F1"))
        p = c.beginPath()
        y0 = 250 + k * 7
        p.moveTo(30, y0)
        p.curveTo(W * 0.3, y0 + 70, W * 0.62, y0 - 80, W - 30, y0 + 20)
        c.drawPath(p, stroke=1, fill=0)
    # الإطار: خطان ذهبيان، ونجوم في الزوايا وأعلى الوسط
    c.setStrokeColor(gold)
    c.setLineWidth(1.6)
    c.roundRect(18, 18, W - 36, H - 36, 14, stroke=1, fill=0)
    c.setLineWidth(0.7)
    c.roundRect(25, 25, W - 50, H - 50, 10, stroke=1, fill=0)
    for x, y in ((25, 25), (W - 25, 25), (25, H - 25), (W - 25, H - 25)):
        star(c, x, y, 11, green, gold)
        star(c, x, y, 4.5, gold_l)
    # شريط أخضر سفلي بنقش النجمة
    c.setFillColor(green)
    c.rect(25.4, 25.4, W - 50.8, 22, stroke=0, fill=1)
    c.setFillColor(gold)
    c.rect(25.4, 47.4, W - 50.8, 1.4, stroke=0, fill=1)
    for k in range(int((W - 80) // 34)):
        star(c, 52 + k * 34, 36.4, 4, HexColor("#2E8A6B"))
    # الشعارات: الوزارة يميناً، والمدرسة في الوسط، وجماعة التربية الإسلامية يساراً
    draw_logo(c, assets["logos"][0], W - 112, H - 88, 92, 72)
    draw_logo(c, assets["logos"][1], W / 2, H - 82, 74)
    draw_logo(c, assets["logos"][2], 112, H - 88, 92, 72)
    # العنوان
    c.setFillColor(gold)
    c.setFont("AmiriBold", 58)
    c.drawCentredString(W / 2, H - 186, ar("شكـــر وتقـديـــر"))
    c.setFillColor(ink)
    c.setFont("ChangaMedium", 15)
    c.drawCentredString(W / 2, H - 222, ar(f"يتقدّم {cfg['issuer']} بالشكر والتقدير إلى"))
    # شريط الاسم: أخضر بنهايتين مدببتين وماسة ذهبية على كل طرف
    name = (f"{t['label']} / {t['name']}" if t["label"] else t["name"])
    fs = 22
    while pdfmetrics.stringWidth(arabic_reshaper.reshape(name), "ChangaBold", fs) > 520 and fs > 14:
        fs -= 1
    tw = pdfmetrics.stringWidth(arabic_reshaper.reshape(name), "ChangaBold", fs)
    bw, bh, cy = max(360, tw + 90), 44, H - 268
    x0, x1 = W / 2 - bw / 2, W / 2 + bw / 2
    p = c.beginPath()
    p.moveTo(x0, cy); p.lineTo(x0 + 22, cy + bh / 2); p.lineTo(x1 - 22, cy + bh / 2); p.lineTo(x1, cy); p.lineTo(x1 - 22, cy - bh / 2); p.lineTo(x0 + 22, cy - bh / 2); p.close()
    c.setFillColor(green)
    c.drawPath(p, fill=1, stroke=0)
    c.setStrokeColor(gold)
    c.setLineWidth(1.2)
    c.line(x0 + 26, cy + bh / 2 - 4, x1 - 26, cy + bh / 2 - 4)
    for dx in (x0 - 14, x1 + 14):
        d = c.beginPath()
        d.moveTo(dx, cy + 9); d.lineTo(dx + 9, cy); d.lineTo(dx, cy - 9); d.lineTo(dx - 9, cy); d.close()
        c.setFillColor(gold)
        c.drawPath(d, fill=1, stroke=0)
    c.setFillColor(HexColor("#FFFFFF"))
    c.setFont("ChangaBold", fs)
    c.drawCentredString(W / 2, cy - fs * 0.36, ar(name))
    # النص
    y = H - 328
    if t["place"]:
        pw = pdfmetrics.stringWidth(arabic_reshaper.reshape(f"المركز {t['place']}"), "ChangaBold", 13) + 30
        c.setFillColor(HexColor("#FBF1DA"))
        c.roundRect(W / 2 - pw / 2, y - 6, pw, 22, 11, stroke=0, fill=1)
        c.setFillColor(HexColor("#8A6216"))
        c.setFont("ChangaBold", 13)
        c.drawCentredString(W / 2, y, ar(f"المركز {t['place']}"))
        y -= 30
    c.setFillColor(ink)
    for line in wrap(t["body"], "ChangaMedium", 16.5, W - 240):
        c.setFont("ChangaMedium", 16.5)
        c.drawCentredString(W / 2, y, ar(line))
        y -= 30
    c.setFillColor(gold)
    c.setFont("ChangaMedium", 12.5)
    c.drawCentredString(W / 2, y - 4, ar(f"{cfg['league']} · {cfg['season']}"))
    # التوقيعان والختم
    for x, label, sig in ((W - 175, cfg["director_label"], assets["sig_director"]), (175, cfg["dept_label"], assets["sig_dept"])):
        c.setFillColor(green)
        c.setFont("ChangaBold", 15)
        c.drawCentredString(x, 140, ar(label))
        c.setStrokeColor(HexColor("#D9DED9"))
        c.setLineWidth(0.6)
        c.setDash(2, 3)
        c.line(x - 80, 72, x + 80, 72)
        c.setDash()
        draw_logo(c, sig, x, 102, 150, 56)
    draw_logo(c, assets["stamp"], W / 2, 104, 100)
    c.showPage()


async def load_assets(cfg: dict) -> dict:
    branding = await db.branding.find_one({"id": "branding"}, NO_ID) or {}
    return {"logos": [await image(branding.get(k)) for k in ("ministry_logo", "school_logo", "department_logo")],
            "sig_director": await image(cfg.get("sig_director")), "sig_dept": await image(cfg.get("sig_dept")), "stamp": await image(cfg.get("stamp"))}


async def render(items: list) -> bytes:
    """items: [(kind, row)]"""
    cfg = await cert_settings()
    assets = await load_assets(cfg)
    honors = (await get_settings())["honors"]
    schools = {s["id"]: s for s in await db.schools.find({"id": {"$in": list({r["id"] for _, r in items})}}, NO_ID).to_list(500)}
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=landscape(A4))
    c.setTitle("شهادات دوري التجويد")
    for kind, r in items:
        draw_cert(c, kind, r, schools[r["id"]], cfg, assets, honors)
    c.save()
    return buf.getvalue()


def pdf_response(data: bytes, name: str) -> Response:
    return Response(content=data, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{name}"'})


def kinds_for(school: dict) -> list:
    """شهادات المدرسة المتاحة: المدرسة، والمعلم المشرف إن كُتب اسمه، وكل طالب كُتب اسمه."""
    studs = school.get("students") or []
    out = ["school"]
    if school.get("supervisor_name"):
        out.append("teacher")
    out += [k for i, k in enumerate(("s1", "s2")) if i < len(studs) and (studs[i].get("name") or "").strip()]
    return out


def cert_list(school: dict) -> list:
    studs = school.get("students") or []
    names = {"school": school["name"], "teacher": school.get("supervisor_name"),
             "s1": (studs[0].get("name") if studs else None), "s2": (studs[1].get("name") if len(studs) > 1 else None)}
    return [{"kind": k, "label": KIND_LABEL[k], "name": names[k]} for k in kinds_for(school)]


@router.get("/certificates/overview")
async def cert_overview(_: dict = Depends(admin_dep)):
    rows = await ranked()
    schools = {s["id"]: s for s in await db.schools.find({}, NO_ID).to_list(500)}
    return clean([{**{k: r[k] for k in ("id", "name", "position")}, "withdrawn": bool(schools[r["id"]].get("withdrawn")),
                   "sent": schools[r["id"]].get("cert_sent"), "certs": cert_list(schools[r["id"]])} for r in rows if r["id"] in schools])


class SendIn(BaseModel):
    send: bool = True


@router.post("/certificates/{sid}/send")
async def cert_send(sid: str, body: SendIn, user: dict = Depends(admin_dep)):
    """إرسال الشهادات لمدرسة بعينها: تظهر في حسابها جاهزة للتحميل. وإلغاء الإرسال يخفيها."""
    if body.send:
        res = await db.schools.update_one({"id": sid}, {"$set": {"cert_sent": {"at": now_iso(), "by": user["full_name"]}}})
    else:
        res = await db.schools.update_one({"id": sid}, {"$unset": {"cert_sent": ""}})
    if not res.matched_count:
        raise HTTPException(404, "المدرسة غير موجودة")
    return {"ok": True}


@router.get("/certificates/mine")
async def my_certs(user: dict = Depends(any_dep)):
    if user["role"] != "school":
        return {"sent": False, "certs": []}
    s = await db.schools.find_one({"id": user["school_id"]}, NO_ID)
    if not s or not s.get("cert_sent"):
        return {"sent": False, "certs": []}
    return {"sent": True, "certs": cert_list(s)}


@router.get("/certificates/all.pdf")
async def all_certs(_: dict = Depends(admin_dep)):
    rows = await ranked()
    schools = {s["id"]: s for s in await db.schools.find({}, NO_ID).to_list(500)}
    items = [(k, r) for r in rows if r["id"] in schools for k in kinds_for(schools[r["id"]])]
    return pdf_response(await render(items), "certificates.pdf")


@router.get("/certificates/{sid}/{kind}.pdf")
async def one_cert(sid: str, kind: str, user: dict = Depends(any_dep)):
    if user["role"] == "school":
        if user.get("school_id") != sid:
            raise HTTPException(403, "غير مسموح")
        s = await db.schools.find_one({"id": sid}, {"_id": 0, "cert_sent": 1})
        if not (s or {}).get("cert_sent"):
            raise HTTPException(403, "لم تُرسل الشهادات لمدرستكم بعد")
    row = next((r for r in await ranked() if r["id"] == sid), None)
    school = await db.schools.find_one({"id": sid}, NO_ID)
    if not row or not school:
        raise HTTPException(404, "المدرسة غير موجودة")
    avail = kinds_for(school)
    kinds = avail if kind == "all" else [kind] if kind in avail else None
    if not kinds:
        raise HTTPException(404, "لا توجد هذه الشهادة: أكمل بيانات المدرسة أولاً")
    return pdf_response(await render([(k, row) for k in kinds]), f"certificate-{kind}.pdf")


class LimitIn(BaseModel):
    limit: int = Field(ge=100, le=10_000_000)


@router.get("/admin/lk-usage")
async def lk_usage(_: dict = Depends(super_dep)):
    doc = await db.lk_usage.find_one({"id": month_key()}, NO_ID) or {}
    cfg = await db.settings.find_one({"id": "livekit"}, NO_ID) or {}
    limit = cfg.get("limit", 5000)
    minutes = doc.get("minutes", 0)
    return {"month": month_key(), "minutes": minutes, "limit": limit, "pct": round(minutes * 100 / limit, 1), "enabled": lk_enabled()}


@router.put("/admin/lk-usage")
async def set_lk_limit(body: LimitIn, _: dict = Depends(super_dep)):
    await db.settings.update_one({"id": "livekit"}, {"$set": {"limit": body.limit}}, upsert=True)
    return await lk_usage(_)
