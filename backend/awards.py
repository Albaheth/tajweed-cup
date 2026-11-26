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

from core import db, require, compute_standings, get_settings, clean, ADMIN_ROLES, NO_ID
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
DEFAULT_CERT = {
    "id": "certificate", "title": "شهادة تكريم", "participation_title": "شهادة شكر وتقدير",
    "body": "يسرّ قسم التربية الإسلامية بمدرسة الخوض للبنين أن يتقدّم بخالص الشكر والتقدير إلى الطالبين {students} من {school} لحصولهما على المركز {place} في {league}، سائلين الله لهما دوام التوفيق والسداد.",
    "participation_body": "يسرّ قسم التربية الإسلامية بمدرسة الخوض للبنين أن يتقدّم بخالص الشكر والتقدير إلى الطالبين {students} من {school} لمشاركتهما المتميزة في {league} وحصولهما على المركز {place}، سائلين الله لهما دوام التوفيق.",
    "league": "دوري التجويد نحو الإتقان السديد", "season": "العام الدراسي 2026 / 2027",
    "signer_name": "", "signer_title": "رئيس قسم التربية الإسلامية", "signature": None, "published": False,
}


class CertIn(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    participation_title: str = Field(min_length=1, max_length=80)
    body: str = Field(min_length=1, max_length=900)
    participation_body: str = Field(min_length=1, max_length=900)
    league: str = Field(min_length=1, max_length=120)
    season: str = Field(max_length=80)
    signer_name: str = Field(max_length=80)
    signer_title: str = Field(max_length=80)
    signature: Optional[str] = None
    published: bool = False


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


@router.get("/certificates/status")
async def cert_status(user: dict = Depends(any_dep)):
    c = await cert_settings()
    return {"published": c["published"] or user["role"] != "school"}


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


def draw_logo(c, img, cx, cy, box=78):
    if img is None:
        return
    w, h = img.getSize()
    k = min(box / w, box / h)
    c.drawImage(img, cx - w * k / 2, cy - h * k / 2, w * k, h * k, mask="auto")


def draw_cert(c, row, school, cfg, logos, sig, honors):
    W, H = landscape(A4)
    green, gold, ink = HexColor("#0B5E45"), HexColor("#C9962E"), HexColor("#101412")
    c.setFillColor(HexColor("#FBFAF5"))
    c.rect(0, 0, W, H, stroke=0, fill=1)
    c.setStrokeColor(green)
    c.setLineWidth(10)
    c.rect(22, 22, W - 44, H - 44)
    c.setStrokeColor(gold)
    c.setLineWidth(2)
    c.rect(38, 38, W - 76, H - 76)
    c.setLineWidth(0.8)
    c.rect(44, 44, W - 88, H - 88)
    for i, img in enumerate(logos):
        draw_logo(c, img, [W - 120, W / 2, 120][i], H - 105)
    honored = row["position"] <= honors
    place = PLACES[row["position"] - 1] if row["position"] <= len(PLACES) else str(row["position"])
    c.setFillColor(green)
    c.setFont("AmiriBold", 44)
    c.drawCentredString(W / 2, H - 200, ar(cfg["title"] if honored else cfg["participation_title"]))
    c.setFillColor(gold)
    c.setFont("AmiriBold", 18)
    c.drawCentredString(W / 2, H - 232, ar(f"المركز {place} · {cfg['league']}"))
    names = [s.get("name") for s in school.get("students") or [] if s.get("name")]
    students = " و ".join(names) or "—"
    text = (cfg["body"] if honored else cfg["participation_body"]).format(students=students, school=school["name"], place=place, league=cfg["league"], season=cfg["season"])
    c.setFillColor(ink)
    y = H - 285
    for line in wrap(text, "Amiri", 19, W - 220):
        c.setFont("Amiri", 19)
        c.drawCentredString(W / 2, y, ar(line))
        y -= 34
    c.setFillColor(green)
    c.setFont("AmiriBold", 26)
    c.drawCentredString(W / 2, y - 14, ar(students))
    c.setFillColor(ink)
    c.setFont("AmiriBold", 18)
    c.drawCentredString(W / 2, y - 44, ar(school["name"]))
    c.setFont("Amiri", 15)
    c.setFillColor(HexColor("#5B6660"))
    c.drawCentredString(W / 2, 92, ar(cfg["season"]))
    if sig is not None:
        draw_logo(c, sig, 170, 130, 90)
    c.setFillColor(ink)
    c.setFont("AmiriBold", 16)
    c.drawCentredString(170, 80, ar(cfg["signer_name"] or " "))
    c.setFont("Amiri", 13)
    c.drawCentredString(170, 62, ar(cfg["signer_title"] or " "))
    c.setFont("AmiriBold", 15)
    c.drawCentredString(W - 170, 80, ar(f"النقاط: {row['pts']} · الفوز: {row['won']}"))
    c.showPage()


async def render(rows: list) -> bytes:
    cfg = await cert_settings()
    branding = await db.branding.find_one({"id": "branding"}, NO_ID) or {}
    logos = [await image(branding.get(k)) for k in ("ministry_logo", "school_logo", "department_logo")]
    sig = await image(cfg.get("signature"))
    honors = (await get_settings())["honors"]
    schools = {s["id"]: s for s in await db.schools.find({"id": {"$in": [r["id"] for r in rows]}}, NO_ID).to_list(500)}
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=landscape(A4))
    c.setTitle("شهادات دوري التجويد")
    for r in rows:
        draw_cert(c, r, schools[r["id"]], cfg, logos, sig, honors)
    c.save()
    return buf.getvalue()


def pdf_response(data: bytes, name: str) -> Response:
    return Response(content=data, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/certificates/all.pdf")
async def all_certs(_: dict = Depends(admin_dep)):
    rows = await ranked()
    return pdf_response(await render(rows), "certificates.pdf")


@router.get("/certificates/{sid}.pdf")
async def one_cert(sid: str, user: dict = Depends(any_dep)):
    if user["role"] == "school":
        if user.get("school_id") != sid:
            raise HTTPException(403, "غير مسموح")
        if not (await cert_settings())["published"]:
            raise HTTPException(403, "لم تُنشر الشهادات بعد")
    row = next((r for r in await ranked() if r["id"] == sid), None)
    if not row:
        raise HTTPException(404, "المدرسة غير موجودة")
    return pdf_response(await render([row]), f"certificate-{row['position']}.pdf")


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
