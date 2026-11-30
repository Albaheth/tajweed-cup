import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { fmtDateTime } from "@/lib/fmt";
import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";
import { JudgesPicker } from "./JudgesPicker";

const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export const ChangesTable = ({ changes = [] }) => (
  <div className="rounded-2xl bg-[#F7F9F8] p-3 max-h-72 overflow-y-auto" data-testid="changes-table">
    {changes.map((c) => (
      <div key={c.round} className="flex items-center gap-3 py-1.5 text-sm border-b border-white last:border-0">
        <span className="chip chip-mint">الجولة {c.round}</span>
        <span className="line-through text-[#8A938E]">{fmtDateTime(c.old)}</span>
        <Icon name="arrow" size={14} />
        <span className="font-bold text-[#0B5E45]">{fmtDateTime(c.new)}</span>
        {c.slots?.length > 1 && <span className="text-xs text-[#8A6216]">ثم {c.slots.slice(1).map(fmtDateTime).join("، ")}</span>}
      </div>
    ))}
    {!changes.length && <div className="text-sm text-[#5B6660]">لا توجد جولات غير ملعوبة لتغيير مواعيدها</div>}
  </div>
);

function ListInput({ type, items, onAdd, onRemove, testId, placeholder }) {
  const [v, setV] = useState("");
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input type={type} className="field" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} data-testid={`${testId}-input`} />
        <button type="button" className="btn btn-soft" onClick={() => { if (v) { onAdd(v); setV(""); } }} data-testid={`${testId}-add`}><Icon name="plus" size={18} /></button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((x) => (
          <span key={x} className="chip chip-cream" data-testid={`${testId}-chip`}>{x}<button type="button" onClick={() => onRemove(x)} className="bg-transparent border-0 p-0 cursor-pointer text-[#B42318]" aria-label="إزالة"><Icon name="x" size={12} /></button></span>
        ))}
      </div>
    </div>
  );
}

export function SchedulePattern({ initial }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ per_slot: 0, ...initial });
  const [preview, setPreview] = useState(null);
  const toggleDay = (d) => setF({ ...f, weekdays: f.weekdays.includes(d) ? f.weekdays.filter((x) => x !== d) : [...f.weekdays, d].sort() });
  const save = async () => {
    try {
      await api.put("/league/schedule", f);
      toast.success("تم حفظ نسق الجدولة");
      qc.invalidateQueries({ queryKey: ["settings"] });
      return true;
    } catch (e) { toast.error(errMsg(e)); return false; }
  };
  const previewApply = async () => {
    if (!(await save())) return;
    const { data } = await api.post("/league/apply-pattern", null, { params: { dry_run: true } });
    setPreview(data.changes);
  };
  const confirm = async () => {
    try {
      await api.post("/league/apply-pattern", null, { params: { dry_run: false } });
      toast.success("طُبِّق النسق على الجولات غير الملعوبة");
      qc.invalidateQueries();
      setPreview(null);
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <section className="card rounded-[28px] p-6 flex flex-col gap-4" data-testid="schedule-pattern">
      <div className="flex justify-between items-center">
        <div><div className="text-xl font-extrabold">نسق الجدولة</div><div className="text-sm text-[#5B6660]">تُوزَّع الجولات غير الملعوبة تلقائياً على الأيام والأوقات المحددة، مع تخطّي الإجازات</div></div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-white" onClick={save} data-testid="save-pattern-button">حفظ النسق</button>
          <button type="button" className="btn btn-gold" onClick={previewApply} data-testid="apply-pattern-button"><Icon name="calendar" size={18} />تطبيق على الجولات القادمة</button>
        </div>
      </div>
      <div className="grid grid-cols-[220px_1fr_260px_260px] gap-4 items-start">
        <label className="label">تاريخ أول جولة<input type="date" className="field" value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} data-testid="pattern-start-date" /></label>
        <div className="label">أيام التكرار (كل أسبوع)
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((d, i) => (
              <button key={d} type="button" onClick={() => toggleDay(i)} data-testid={`pattern-day-${i}`} className="rounded-full px-3 py-2 text-sm border-0 cursor-pointer transition-colors"
                style={f.weekdays.includes(i) ? { background: "linear-gradient(135deg, #0B5E45, #16A37A)", color: "#fff", fontWeight: 700 } : { background: "#F1F4F2" }}>كل {d}</button>
            ))}
          </div>
        </div>
        <div className="label">أوقات الجولات في اليوم
          <ListInput type="time" items={f.times} testId="pattern-time" onAdd={(v) => setF({ ...f, times: [...new Set([...f.times, v])].sort() })} onRemove={(v) => f.times.length > 1 && setF({ ...f, times: f.times.filter((x) => x !== v) })} />
        </div>
        <div className="label">الإجازات (يتخطاها الجدول)
          <ListInput type="date" items={f.holidays} testId="pattern-holiday" onAdd={(v) => setF({ ...f, holidays: [...new Set([...f.holidays, v])].sort() })} onRemove={(v) => setF({ ...f, holidays: f.holidays.filter((x) => x !== v) })} />
        </div>
      </div>
      <div className="flex items-center gap-4 bg-[#F7F9F8] rounded-2xl px-4 py-3" data-testid="pattern-per-slot">
        <span className="font-bold text-sm">عدد المباريات في كل موعد</span>
        <div className="flex gap-1.5">
          {[0, 1, 2, 3, 4].map((k) => (
            <button key={k} type="button" onClick={() => setF({ ...f, per_slot: k })} data-testid={`per-slot-${k}`}
              className="border-0 cursor-pointer rounded-xl px-3.5 py-2 text-sm" style={(f.per_slot || 0) === k ? { background: "linear-gradient(135deg, #0B5E45, #16A37A)", color: "#fff", fontWeight: 700 } : { background: "#fff" }}>{k === 0 ? "كل مباريات الجولة" : k}</button>
          ))}
        </div>
        <span className="text-xs text-[#5B6660] flex-1">مثال: 2 مع وقت واحد في اليوم = مباراتان في اليوم، فتمتد جولة الأربع مباريات على يومين من أيام النسق</span>
      </div>
      <div className="text-xs text-[#5B6660]">وقت واحد = موعد واحد في اليوم، وعدة أوقات = أكثر من موعد في اليوم نفسه. المباريات التي في موعد واحد تُقام في الوقت نفسه، كل منها في غرفة مستقلة. وبعد تغيير العدد اضغط «معاينة وتطبيق النسق» لتتوزع المواعيد.</div>
      <Modal open={!!preview} onClose={() => setPreview(null)} title="المواعيد الجديدة" sub="تتغير الجولات غير الملعوبة فقط، ولا تُمس أي مباراة انتهت" testId="apply-pattern-modal">
        <ChangesTable changes={preview || []} />
        <button type="button" className="btn btn-primary self-start" onClick={confirm} disabled={!preview?.length} data-testid="apply-pattern-confirm">تأكيد وحفظ</button>
      </Modal>
    </section>
  );
}

export function GenerateModal({ open, onClose }) {
  const qc = useQueryClient();
  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: () => api.get("/league/settings").then((r) => r.data) });
  const [system, setSystem] = useState("placement");
  const [mode, setMode] = useState("append");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open && settings?.system) setSystem(settings.system); }, [open, settings?.system]);
  const go = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/league/generate", { mode: system === "placement" ? "rebuild" : mode, system });
      toast.success(system === "placement" ? `أُجريت القرعة: ${data.created} مباراة في شجرة التصفيات` : data.created ? `أُضيفت ${data.created} مباراة` : "الجدول مكتمل، لا توجد مباريات ناقصة");
      qc.invalidateQueries();
      onClose();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const tile = (active, onClick, title, desc, tid) => (
    <button type="button" onClick={onClick} data-testid={tid} className="text-right rounded-2xl p-4 border-0 cursor-pointer transition-shadow"
      style={{ background: active ? "#F2FAF6" : "#F7F9F8", boxShadow: active ? "inset 0 0 0 2px #16A37A" : "none" }}>
      <div className="font-bold">{title}</div><div className="text-sm text-[#5B6660]">{desc}</div>
    </button>
  );
  return (
    <Modal open={open} onClose={onClose} title="توليد الجدول" sub="لا تُحذف أي مباراة انتهت أو نتيجتها أبداً، وتُحفظ نسخة احتياطية تلقائياً قبل التنفيذ" testId="generate-modal">
      <div className="text-sm font-bold text-[#5B6660]">نظام المسابقة</div>
      <div className="grid grid-cols-2 gap-2">
        {tile(system === "placement", () => setSystem("placement"), "تصفيات", "الفائز يلاقي الفائز والخاسر يلاقي الخاسر حتى تُحسم كل المراكز", "gen-system-placement")}
        {tile(system === "round_robin", () => setSystem("round_robin"), "دوري نقاط", "كل مدرسة تلاقي الجميع، والترتيب بالنقاط", "gen-system-round_robin")}
      </div>
      {system === "placement" ? (
        <div className="rounded-2xl bg-[#FBF1DA] text-[#6B5320] p-4 text-sm leading-7" data-testid="gen-placement-info">
          تُجرى قرعة عشوائية للجولة الأولى، وتُبنى شجرة التصفيات كاملة: 8 مدارس = 3 جولات و12 مباراة، و4 مدارس = جولتان و4 مباريات، و16 مدرسة = 4 جولات و32 مباراة.
          يلزم أن يكون عدد المدارس المفعّلة 4 أو 8 أو 16، وألا يكون في الجدول مباريات بدأت أو انتهت. وبعد القرعة يمكنك تبديل أماكن المدارس في الجولة الأولى.
        </div>
      ) : (
        <>
          {tile(mode === "append", () => setMode("append"), "إضافة المباريات الناقصة فقط", "للمدارس المضافة أثناء الدوري: تُولَّد مبارياتها ضد الجميع في الجولات القادمة أو في جولات جديدة", "gen-mode-append")}
          {tile(mode === "rebuild", () => setMode("rebuild"), "إعادة بناء الجولات غير الملعوبة", "تُعاد قرعة المباريات غير الملعوبة كلها وفق نسق الجدولة", "gen-mode-rebuild")}
        </>
      )}
      <button type="button" className="btn btn-gold self-start" disabled={busy} onClick={go} data-testid="gen-confirm-button"><Icon name="refresh" />{busy ? "جارٍ التوليد…" : system === "placement" ? "إجراء القرعة" : "تنفيذ"}</button>
    </Modal>
  );
}

export function PostponeModal({ round, onClose }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState("shift");
  const [d, setD] = useState({ date: "", time: "09:00" });
  const [changes, setChanges] = useState(null);
  if (!round) return null;
  const run = async (dry) => {
    try {
      const { data } = await api.post(`/rounds/${round.round}/postpone`, { mode, ...d, dry_run: dry });
      if (dry) setChanges(data.changes);
      else {
        toast.success("تم تأجيل الجولة");
        qc.invalidateQueries();
        onClose();
      }
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Modal open onClose={onClose} title={`تأجيل الجولة ${round.round}`} sub={`موعدها الحالي: ${fmtDateTime(round.date)}`} testId="postpone-modal">
      <div className="grid grid-cols-2 gap-3">
        {[["shift", "تأجيلها مع ما بعدها", "إلى الموعد التالي في النسق، ويبقى التسلسل كما هو"], ["date", "نقلها وحدها", "إلى تاريخ ووقت تحددهما"]].map(([k, t, s]) => (
          <button key={k} type="button" onClick={() => { setMode(k); setChanges(null); }} data-testid={`postpone-mode-${k}`} className="text-right rounded-2xl p-4 border-0 cursor-pointer"
            style={{ background: mode === k ? "#F2FAF6" : "#F7F9F8", boxShadow: mode === k ? "inset 0 0 0 2px #16A37A" : "none" }}><div className="font-bold">{t}</div><div className="text-sm text-[#5B6660]">{s}</div></button>
        ))}
      </div>
      {mode === "date" && (
        <div className="grid grid-cols-2 gap-3">
          <label className="label">التاريخ<input type="date" className="field" value={d.date} onChange={(e) => { setD({ ...d, date: e.target.value }); setChanges(null); }} data-testid="postpone-date" /></label>
          <label className="label">الوقت<input type="time" className="field" value={d.time} onChange={(e) => { setD({ ...d, time: e.target.value }); setChanges(null); }} data-testid="postpone-time" /></label>
        </div>
      )}
      {changes && <ChangesTable changes={changes} />}
      <div className="flex gap-2">
        <button type="button" className="btn btn-white" onClick={() => run(true)} disabled={mode === "date" && !d.date} data-testid="postpone-preview">معاينة المواعيد الجديدة</button>
        <button type="button" className="btn btn-primary" onClick={() => run(false)} disabled={!changes} data-testid="postpone-confirm">تأكيد التأجيل</button>
      </div>
    </Modal>
  );
}

export function RoundJudgesModal({ round, onClose }) {
  const qc = useQueryClient();
  const [v, setV] = useState(round?.judges || []);
  if (!round) return null;
  const save = async () => {
    try {
      await api.put(`/rounds/${round.round}/judges`, { judges: v });
      toast.success("تم إسناد المحكّمين للجولة");
      qc.invalidateQueries();
      onClose();
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Modal open onClose={onClose} title={`محكّمو الجولة ${round.round}`} sub="يُطبَّق افتراضياً على كل مباريات الجولة، ويمكن تخصيص كل مباراة من نافذتها" testId="round-judges-modal">
      <JudgesPicker value={v} onChange={setV} testId="round-judges" />
      <button type="button" className="btn btn-primary self-start" onClick={save} data-testid="round-judges-save">حفظ</button>
    </Modal>
  );
}
