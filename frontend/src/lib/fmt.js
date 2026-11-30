const TZ = "Asia/Muscat";
const LOC = "ar-OM-u-nu-latn";

export const fmtDate = (iso, opts = { day: "numeric", month: "long" }) =>
  iso ? new Intl.DateTimeFormat(LOC, { timeZone: TZ, ...opts }).format(new Date(iso)) : "";
export const fmtTime = (iso) => {
  if (!iso) return "";
  const s = new Intl.DateTimeFormat(LOC, { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  return s.replace("ص", "صباحاً").replace("م", "مساءً");
};
export const fmtDateTime = (iso) => `${fmtDate(iso, { weekday: "long", day: "numeric", month: "long" })} · ${fmtTime(iso)}`;

export function localParts(iso) {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  return { date, time };
}

// اسم طرف المباراة، أو موضعه في التصفيات إن لم يتحدد بعد («الفائز من المباراة 3»)
export const sideName = (m, side) => {
  const sc = m?.[`school_${side}`];
  return sc?.name ? shortName(sc.name) : m?.[`slot_${side}`] || "يُحدد لاحقاً";
};
export const sidePending = (m, side) => !m?.[`school_${side}`]?.name;

export const shortName = (n = "") => n.replace(/^مدرسة\s+/, "").replace(/\s+للبنين.*$/, "").replace(/\s+للبنات.*$/, "");
export const initial = (n = "") => {
  const s = shortName(n);
  return s.startsWith("ال") ? s.charAt(2) : s.charAt(0);
};

export const num = (v) => (Number.isInteger(Number(v)) ? Number(v) : Number(v || 0).toFixed(1));

export const GRADS = [
  "linear-gradient(135deg, #0B5E45, #16A37A)",
  "linear-gradient(135deg, #F0CF7A, #C9962E)",
  "linear-gradient(135deg, #3F8FD9, #2A6FB8)",
  "linear-gradient(135deg, #8E7CE0, #6A55C9)",
];
export const MEDALS = [
  "linear-gradient(135deg, #F0CF7A, #C9962E)",
  "linear-gradient(135deg, #E6EAEE, #AEB6BE)",
  "linear-gradient(135deg, #E9B98C, #B5774A)",
];

export const ROUND_STATE = {
  finished: { label: "انتهت", cls: "chip-gray" },
  upcoming: { label: "القادمة", cls: "chip-gold" },
  scheduled: { label: "مجدولة", cls: "chip-mint" },
};
export const MSG_STATUS = {
  new: { label: "جديد", cls: "chip-cream" },
  in_progress: { label: "قيد المعالجة", cls: "chip-gray" },
  resolved: { label: "تم الحل", cls: "chip-mint" },
};
export const ROLE_LABEL = { super_admin: "مشرف عام", admin: "إداري", judge: "محكّم", school: "مدرسة" };
export const MSG_TYPES = ["مشكلة تقنية", "استفسار", "طلب تعديل بيانات", "أخرى"];
export const NEWS_TAGS = ["إعلان", "تنبيه تقني", "تكريم", "خبر"];
export const QUESTION_MODES = {
  no_repeat_school: "لا يتكرر على المدرسة نفسها",
  once_league: "مرة واحدة في الدوري كله",
  unified_round: "مجموعة موحدة لكل جولة",
};

export function genPassword(n = 8) {
  const a = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const arr = new Uint32Array(n);
  window.crypto.getRandomValues(arr);
  return Array.from(arr, (x) => a[x % a.length]).join("");
}

export const TYPE_LABEL = { mcq: "اختيار من متعدد", tf: "صح أو خطأ", fill: "أكمل الفراغ", match: "توصيل", essay: "مقالي", oral: "تطبيقي شفهي" };
export const TYPE_COLOR = { mcq: "#0B5E45", tf: "#16A37A", fill: "#C9962E", match: "#3F8FD9", essay: "#8E7CE0", oral: "#E9B98C" };
export const LETTERS = ["أ", "ب", "ج", "د", "هـ"];
