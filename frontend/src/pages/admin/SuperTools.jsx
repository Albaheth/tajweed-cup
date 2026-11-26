import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { fmtDate, fmtTime } from "@/lib/fmt";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";

const PHRASE = "حذف البيانات التجريبية";

async function downloadBackup() {
  const res = await api.get("/admin/backup/export", { responseType: "blob" });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = `tajweed-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function PurgeModal({ onClose }) {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["demo-summary"], queryFn: () => api.get("/admin/demo-summary").then((r) => r.data) });
  const [text, setText] = useState("");
  const go = async () => {
    try {
      const { data: r } = await api.post("/admin/purge-demo", { confirm: text });
      toast.success(`حُذفت ${r.schools} مدارس و${r.matches} مباراة و${r.questions} سؤالاً و${r.news} أخبار`);
      qc.invalidateQueries();
      onClose();
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Modal open onClose={onClose} title="حذف كل البيانات التجريبية" sub="تُحفظ نسخة احتياطية تلقائياً قبل الحذف، ولن تُعاد البيانات التجريبية بعد ذلك" testId="purge-modal">
      <div className="rounded-2xl bg-[#FDECEA] text-[#B42318] p-4 text-sm" data-testid="purge-summary">
        سيُحذف: {data?.schools ?? "…"} مدارس تجريبية وحساباتها ورسائلها، و{data?.matches ?? "…"} مباراة، و{data?.questions ?? "…"} سؤالاً تجريبياً، و{data?.news ?? "…"} أخبار. لا تتأثر المدارس والأسئلة التي أضفتها أنت.
      </div>
      <label className="label">اكتب «{PHRASE}» للتأكيد<input className="field" value={text} onChange={(e) => setText(e.target.value)} data-testid="purge-confirm-input" /></label>
      <button type="button" className="btn btn-danger self-start" disabled={text.trim() !== PHRASE} onClick={go} data-testid="purge-confirm-button"><Icon name="trash" size={18} />حذف نهائي</button>
    </Modal>
  );
}

const SEASON_PHRASE = "بدء مسابقة جديدة";
const SEASON_OPTS = [
  { k: "matches", label: "المباريات والجولات والدرجات", hint: "يعود الترتيب إلى الصفر" },
  { k: "schools", label: "المدارس وحساباتها ورسائلها", hint: "يلزم معه مسح المباريات" },
  { k: "question_usage", label: "سجل استخدام الأسئلة", hint: "تبقى الأسئلة نفسها وتعود «غير مستخدمة»" },
  { k: "news", label: "الأخبار", hint: "أخبار المسابقة السابقة" },
];

function NewSeasonModal({ onClose }) {
  const qc = useQueryClient();
  const [opts, setOpts] = useState({ matches: true, schools: true, question_usage: true, news: false });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const toggle = (k, v) => setOpts((o) => {
    const n = { ...o, [k]: v };
    if (k === "schools" && v) n.matches = true;
    if (k === "matches" && !v) n.schools = false;
    if (n.matches) n.question_usage = true;
    return n;
  });
  const go = async () => {
    setBusy(true);
    try {
      const { data: r } = await api.post("/admin/new-season", { confirm: text, ...opts });
      const parts = [r.matches != null && `${r.matches} مباراة`, r.schools != null && `${r.schools} مدارس`, r.questions_reset != null && `تصفير استخدام ${r.questions_reset} سؤالاً`, r.news != null && `${r.news} أخبار`].filter(Boolean);
      toast.success(`بدأت مسابقة جديدة · ${parts.join("، ")}`);
      qc.invalidateQueries();
      onClose();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="بدء مسابقة جديدة" sub="تُحفظ قبلها نسخة احتياطية كاملة يمكنك استعادتها من صفحة النسخ الاحتياطية" testId="new-season-modal">
      <div className="flex flex-col gap-2">
        {SEASON_OPTS.map((o) => (
          <label key={o.k} className="flex items-center gap-3 bg-[#F7F9F8] rounded-2xl px-4 py-3 cursor-pointer" data-testid={`season-opt-${o.k}`}>
            <input type="checkbox" checked={opts[o.k]} disabled={o.k === "question_usage" && opts.matches} onChange={(e) => toggle(o.k, e.target.checked)} />
            <span className="flex-1"><span className="block font-bold">{o.label}</span><span className="text-xs text-[#5B6660]">{o.hint}</span></span>
          </label>
        ))}
      </div>
      <div className="rounded-2xl bg-[#FBF1DA] text-[#6B5320] p-4 text-sm leading-7">
        لا تُمس: حسابات الإدارة والمحكّمين، وبنك الأسئلة، وإعدادات الدوري، وهوية المنصة. وعند مسح المباريات يُصفَّر سجل استخدام الأسئلة معها.
      </div>
      <label className="label">اكتب «{SEASON_PHRASE}» للتأكيد<input className="field" value={text} onChange={(e) => setText(e.target.value)} data-testid="season-confirm-input" /></label>
      <button type="button" className="btn btn-danger self-start" disabled={busy || text.trim() !== SEASON_PHRASE} onClick={go} data-testid="season-confirm-button"><Icon name="refresh" size={18} />ابدأ من جديد</button>
    </Modal>
  );
}

export function SuperTools() {
  const [purge, setPurge] = useState(false);
  const [season, setSeason] = useState(false);
  const { data: backups = [] } = useQuery({ queryKey: ["backups"], queryFn: () => api.get("/admin/backups").then((r) => r.data) });
  return (
    <section className="card rounded-[28px] p-6 flex flex-col gap-4" data-testid="super-tools">
      <div className="text-xl font-extrabold">أدوات المشرف العام</div>
      <div className="flex gap-3">
        <button type="button" className="btn btn-primary" onClick={() => downloadBackup().catch((e) => toast.error(errMsg(e)))} data-testid="export-backup-button"><Icon name="upload" size={18} className="rotate-180" />تصدير نسخة احتياطية</button>
        <button type="button" className="btn btn-danger" onClick={() => setPurge(true)} data-testid="purge-demo-button"><Icon name="trash" size={18} />حذف كل البيانات التجريبية</button>
        <button type="button" className="btn btn-gold" onClick={() => setSeason(true)} data-testid="new-season-button"><Icon name="refresh" size={18} />بدء مسابقة جديدة</button>
      </div>
      <div>
        <div className="text-sm font-bold mb-1.5">النسخ الاحتياطية التلقائية (قبل كل عملية جماعية)</div>
        <div className="flex flex-col gap-1 max-h-48 overflow-y-auto text-sm" data-testid="backups-list">
          {backups.map((b) => <div key={b.id} className="flex justify-between bg-[#F7F9F8] rounded-xl px-3 py-2"><span>{b.reason}</span><span className="text-[#5B6660]">{fmtDate(b.created_at)} · {fmtTime(b.created_at)}</span></div>)}
          {!backups.length && <span className="text-[#5B6660]">لا توجد نسخ بعد</span>}
        </div>
      </div>
      {purge && <PurgeModal onClose={() => setPurge(false)} />}
      {season && <NewSeasonModal onClose={() => setSeason(false)} />}
    </section>
  );
}
