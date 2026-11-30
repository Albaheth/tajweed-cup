import json
import os
import re
import uuid
import logging
from difflib import SequenceMatcher

logger = logging.getLogger(__name__)

TYPES = {"mcq": "اختيار من متعدد", "tf": "صح أو خطأ", "fill": "أكمل الفراغ", "match": "توصيل", "essay": "مقالي", "oral": "تطبيقي شفهي"}
LETTERS = ["أ", "ب", "ج", "د", "هـ"]
DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
TASHKEEL = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]")
NUM_RE = re.compile(r"^\s*[0-9٠-٩۰-۹]+\s*[-–.)]\s*")
PTS_RE = re.compile(r"\[\s*([0-9٠-٩.]+)\s*(?:نقطة|نقاط|درجة|درجات)\s*\]")
TIME_RE = re.compile(r"\[\s*([0-9٠-٩]+)\s*(?:ث|ثانية|ثوان|ثواني)\s*\]")
OPT_SPLIT = re.compile(r"(?:^|(?<=\s))(هـ|[أبجد])\s*[.\-)]\s*")
PAIR_SPLIT = re.compile(r"\s*(?:=|\||←|→)\s*")
KEYS = [
    ("model_answer", re.compile(r"^(?:الإجابة|الاجابة)\s+النموذجية\s*[:：]\s*(.*)$")),
    ("criteria", re.compile(r"^معايير\s+التقييم\s*[:：]\s*(.*)$")),
    ("correction", re.compile(r"^التصحيح\s*[:：]\s*(.*)$")),
    ("explanation", re.compile(r"^(?:الإيضاح|الايضاح|التوضيح)\s*[:：]\s*(.*)$")),
    ("category", re.compile(r"^التصنيف\s*[:：]\s*(.*)$")),
    ("answer", re.compile(r"^(?:الإجابة|الاجابة|الجواب)\s*[:：]\s*(.*)$")),
]
BLANK_RE = re.compile(r"\.{3,}|…|_{3,}")


def normalize_ar(s: str) -> str:
    s = TASHKEEL.sub("", str(s or "")).translate(DIGITS)
    s = re.sub("[أإآٱ]", "ا", s).replace("ة", "ه").replace("ى", "ي").replace("ؤ", "و").replace("ئ", "ي")
    s = re.sub(r"[^\w\s]", " ", s)
    return re.sub(r"\s+", " ", s).strip().lower()


def similarity(a: str, b: str) -> float:
    return SequenceMatcher(None, a, b).ratio() if a and b else 0.0


def split_blocks(text: str) -> list:
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    blocks, cur = [], []
    for ln in lines:
        if not ln.strip():
            if cur:
                blocks.append(cur)
                cur = []
            continue
        if NUM_RE.match(ln) and cur and not KEYS[-1][1].match(ln.strip()):
            blocks.append(cur)
            cur = []
        cur.append(ln.rstrip())
    if cur:
        blocks.append(cur)
    return blocks


def base_item(qtype: str) -> dict:
    return {"type": qtype, "text": "", "options": [], "answer": None, "accepted": [], "pairs": [], "correction": "",
            "model_answer": "", "criteria": "", "explanation": "", "points": None, "time": None, "category": "", "issues": []}


def parse_options(lines: list) -> list:
    joined = " ".join(lines)
    parts = OPT_SPLIT.split(" " + joined)
    return [parts[i + 1].strip() for i in range(1, len(parts) - 1, 2) if parts[i + 1].strip()]


def parse_block(qtype: str, raw: list):
    block = "\n".join(raw)
    item = base_item(qtype)
    if m := PTS_RE.search(block):
        item["points"] = float(m.group(1).translate(DIGITS))
    if m := TIME_RE.search(block):
        item["time"] = int(m.group(1).translate(DIGITS))
    block = TIME_RE.sub("", PTS_RE.sub("", block))
    lines = [ln.strip() for ln in block.split("\n") if ln.strip()]
    if lines:
        lines[0] = NUM_RE.sub("", lines[0], count=1)
    body, opt_lines, answer_raw = [], [], None
    for ln in lines:
        for key, rx in KEYS:
            if m := rx.match(ln):
                if key == "answer":
                    answer_raw = m.group(1).strip()
                else:
                    item[key] = m.group(1).strip()
                break
        else:
            if qtype == "mcq" and OPT_SPLIT.match(ln):
                opt_lines.append(ln)
            elif qtype == "match" and PAIR_SPLIT.search(ln) and body:
                left, right = PAIR_SPLIT.split(ln, maxsplit=1)
                item["pairs"].append({"left": left.strip(), "right": right.strip()})
            elif opt_lines and qtype == "mcq":
                opt_lines.append(ln)
            else:
                body.append(ln)
    item["text"] = " ".join(body).strip()
    if not item["text"]:
        return None
    if qtype == "mcq":
        item["options"] = parse_options(opt_lines)
        if len(item["options"]) < 2:
            return None
        if answer_raw:
            a = answer_raw.strip().rstrip(".)-").strip()
            if a in LETTERS[: len(item["options"])]:
                item["answer"] = LETTERS.index(a)
            else:
                na = normalize_ar(OPT_SPLIT.sub("", answer_raw))
                item["answer"] = next((i for i, o in enumerate(item["options"]) if normalize_ar(o) == na), None)
        if item["answer"] is None:
            item["issues"].append("لم تُحدَّد الإجابة الصحيحة")
    elif qtype == "tf":
        a = normalize_ar(answer_raw or "")
        item["answer"] = True if a in ("صح", "صحيح", "صحيحه", "صواب") else False if a in ("خطا", "خاطيه", "خطاء", "غلط") else None
        if item["answer"] is None:
            item["issues"].append("لم تُحدَّد الإجابة (صح / خطأ)")
        elif item["answer"] is False and not item["correction"]:
            item["issues"].append("يُفضَّل كتابة التصحيح للعبارة الخاطئة")
    elif qtype == "fill":
        item["accepted"] = [x.strip() for x in re.split(r"\s*/\s*", answer_raw or "") if x.strip()]
        if not BLANK_RE.search(item["text"]):
            item["issues"].append("لا يوجد فراغ (......) في نص السؤال")
        if not item["accepted"]:
            item["issues"].append("لم تُحدَّد الإجابات المقبولة")
    elif qtype == "match":
        if len(item["pairs"]) < 2:
            return None
    elif qtype == "essay" and answer_raw and not item["model_answer"]:
        item["model_answer"] = answer_raw
    return item


AI_SYSTEM = """أنت محلل أسئلة تجويد. حوّل النص العربي إلى JSON فقط بالشكل: {"items":[...]} بلا أي شرح.
كل عنصر: {"text": نص السؤال بدون الرقم, "options": [نصوص الخيارات بدون الحروف], "answer": رقم الخيار الصحيح من 0 للاختيار من متعدد أو true/false لصح وخطأ أو null,
"accepted": [الإجابات المقبولة لأكمل], "pairs": [{"left":..., "right":...}] للتوصيل, "correction": "", "model_answer": "", "criteria": "", "explanation": "",
"points": رقم أو null, "time": ثوانٍ أو null, "category": تصنيف تجويدي مثل "المدود" إن كان واضحاً وإلا ""}.
النوع المطلوب لكل الأسئلة: {type}. حافظ حرفياً على النص بين ( ) أو ﴿ ﴾ وعلى علامتي ** ** كما هي. لا تخترع إجابة غير مذكورة؛ اجعلها null."""


async def ai_parse(qtype: str, text: str) -> list:
    from emergentintegrations.llm.chat import LlmChat, UserMessage, TextDelta, StreamDone
    chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=f"parse-{uuid.uuid4()}",
                   system_message=AI_SYSTEM.replace("{type}", f"{qtype} ({TYPES[qtype]})")).with_model("openai", "gpt-5.6-terra")
    out = []
    async for ev in chat.stream_message(UserMessage(text=text)):
        if isinstance(ev, TextDelta):
            out.append(ev.content)
        elif isinstance(ev, StreamDone):
            break
    raw = "".join(out)
    start, end = raw.find("{"), raw.rfind("}")
    data = json.loads(raw[start:end + 1]) if start >= 0 else {"items": []}
    items = []
    for x in data.get("items", []):
        it = base_item(qtype)
        for k in it:
            if k in x and x[k] is not None and k not in ("type", "issues"):
                it[k] = x[k]
        it["ai"] = True
        it["issues"] = completeness(it)
        items.append(it)
    return items


def completeness(it: dict) -> list:
    t, issues = it["type"], []
    if not (it.get("text") or "").strip():
        issues.append("نص السؤال فارغ")
    if t == "mcq":
        if len(it.get("options") or []) < 2:
            issues.append("يلزم خياران على الأقل")
        if not isinstance(it.get("answer"), int) or it["answer"] >= len(it.get("options") or []):
            issues.append("لم تُحدَّد الإجابة الصحيحة")
    elif t == "tf" and it.get("answer") not in (True, False):
        issues.append("لم تُحدَّد الإجابة (صح / خطأ)")
    elif t == "fill" and not it.get("accepted"):
        issues.append("لم تُحدَّد الإجابات المقبولة")
    elif t == "match" and len(it.get("pairs") or []) < 2:
        issues.append("يلزم زوجان على الأقل")
    return issues


async def parse_text(qtype: str, text: str, force_ai: bool = False) -> dict:
    if qtype not in TYPES:
        raise ValueError("نوع غير صالح")
    items, failed = [], []
    if not force_ai:
        for raw in split_blocks(text):
            it = parse_block(qtype, raw)
            (items.append(it) if it else failed.append("\n".join(raw)))
    ai_error = None
    if force_ai or failed:
        try:
            items += await ai_parse(qtype, text if force_ai else "\n\n".join(failed))
            failed = []
        except Exception as exc:
            logger.error("AI parse failed: %s", exc)
            ai_error = "تعذّر الاستعانة بالذكاء الاصطناعي، راجع الأجزاء غير المفهومة يدوياً"
    return {"items": items, "unparsed": failed, "ai_error": ai_error}
