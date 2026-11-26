import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { GRADS, QUESTION_MODES, localParts } from "@/lib/fmt";
import { PageHeader } from "@/components/DashLayout";
import { Icon } from "@/components/Icon";
import { Tile } from "@/components/Brand";
import { RoundCard } from "@/components/League";
import { StandingsTable } from "@/components/StandingsTable";
import { Modal } from "@/components/Modal";
import { SchoolCard, AddSchoolCard, useSchoolEditor } from "./Schools";

const SettingBox = ({ label, icon, grad, children }) => (
  <div className="card rounded-[22px] px-[18px] py-4">
    <div className="flex items-center gap-2.5"><Tile grad={grad} size={34} radius={11}><Icon name={icon} size={18} color="#fff" width={1.9} /></Tile><span className="text-sm text-[#5B6660]">{label}</span></div>
    <div className="mt-2.5">{children}</div>
  </div>
);
const NumIn = ({ value, onChange, testId, suffix }) => (
  <div className="relative"><input type="number" className="field font-bold" value={value ?? ""} onChange={(e) => onChange(Number(e.target.value))} data-testid={testId} />{suffix && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#5B6660]">{suffix}</span>}</div>
);
const Static = ({ children }) => <div className="field font-bold flex items-center text-[15px]">{children}</div>;

function SettingsGrid({ s, set }) {
  return (
    <section className="grid grid-cols-4 gap-4" data-testid="league-settings">
      <SettingBox label="نظام البطولة" icon="trophy" grad={GRADS[0]}><Static>دوري نقاط · دور واحد</Static></SettingBox>
      <SettingBox label="أسئلة المباراة" icon="list" grad={GRADS[2]}><NumIn value={s.questions_per_match} onChange={(v) => set("questions_per_match", v)} testId="setting-questions-per-match" /></SettingBox>
      <SettingBox label="نقاط السؤال الافتراضية" icon="star" grad={GRADS[1]}><NumIn value={s.default_points} onChange={(v) => set("default_points", v)} testId="setting-default-points" /></SettingBox>
      <SettingBox label="زمن السؤال الافتراضي" icon="clock" grad={GRADS[3]}><NumIn value={s.default_time} onChange={(v) => set("default_time", v)} testId="setting-default-time" suffix="ثانية" /></SettingBox>
      <SettingBox label="نقاط الفوز / الخسارة" icon="chart" grad={GRADS[0]}>
        <div className="flex gap-2 items-center"><NumIn value={s.win_points} onChange={(v) => set("win_points", v)} testId="setting-win-points" /><span className="text-[#C9962E] font-bold">/</span><NumIn value={s.loss_points} onChange={(v) => set("loss_points", v)} testId="setting-loss-points" /></div>
      </SettingBox>
      <SettingBox label="عند التعادل" icon="scale" grad={GRADS[1]}><Static>أسئلة ترجيحية حتى يتقدّم فريق</Static></SettingBox>
      <SettingBox label="وضع استخدام الأسئلة" icon="book" grad={GRADS[2]}>
        <select className="field font-bold" value={s.question_mode} onChange={(e) => set("question_mode", e.target.value)} data-testid="setting-question-mode">
          {Object.entries(QUESTION_MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </SettingBox>
      <SettingBox label="التكريم (عدد المراكز)" icon="star" grad={GRADS[3]}><NumIn value={s.honors} onChange={(v) => set("honors", v)} testId="setting-honors" suffix="+ شهادة للجميع" /></SettingBox>
    </section>
  );
}

function GenerateModal({ open, onClose, hasResults }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ start_date: new Date().toISOString().slice(0, 10), time: "09:00", second_time: "11:00", interval_days: 7 });
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await api.post("/league/generate", { ...f, second_time: f.second_time || null });
      toast.success("تم توليد الجدول بطريقة الدوران");
      qc.invalidateQueries();
      onClose();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="توليد الجدول تلقائياً" sub="دوري بدور واحد: تلتقي كل مدرسة بجميع المدارس، ومع العدد الفردي تستريح مدرسة في كل جولة" testId="generate-modal">
      <div className="grid grid-cols-2 gap-3">
        <label className="label">تاريخ الجولة الأولى<input type="date" className="field" value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} data-testid="gen-start-date" /></label>
        <label className="label">الفاصل بين الجولات (أيام)<input type="number" className="field" value={f.interval_days} onChange={(e) => setF({ ...f, interval_days: Number(e.target.value) })} data-testid="gen-interval" /></label>
        <label className="label">وقت المباريات (النصف الأول)<input type="time" className="field" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} data-testid="gen-time" /></label>
        <label className="label">وقت النصف الثاني (اختياري)<input type="time" className="field" value={f.second_time} onChange={(e) => setF({ ...f, second_time: e.target.value })} data-testid="gen-second-time" /></label>
      </div>
      {hasResults && <div className="rounded-xl bg-[#FDECEA] text-[#B42318] text-sm p-3" data-testid="gen-warning">تنبيه: سيُحذف الجدول الحالي بما فيه نتائج المباريات المنتهية.</div>}
      <button type="button" className="btn btn-gold" disabled={busy} onClick={go} data-testid="gen-confirm-button"><Icon name="refresh" />{busy ? "جارٍ التوليد…" : "توليد الجدول"}</button>
    </Modal>
  );
}

function MatchModal({ match, schools, onClose }) {
  const qc = useQueryClient();
  const [f, setF] = useState(null);
  useEffect(() => {
    if (match) setF({ round: match.round, school_a_id: match.school_a_id, school_b_id: match.school_b_id, ...localParts(match.scheduled_at), status: match.status, score_a: match.score_a, score_b: match.score_b });
  }, [match]);
  if (!match || !f) return null;
  const set = (k, v) => setF({ ...f, [k]: v });
  const save = async () => {
    try {
      await api.put(`/matches/${match.id}`, f);
      toast.success("تم تحديث المواجهة");
      qc.invalidateQueries();
      onClose();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const sel = (k, testId) => (
    <select className="field" value={f[k]} onChange={(e) => set(k, e.target.value)} data-testid={testId}>{schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
  );
  return (
    <Modal open onClose={onClose} title={`تعديل مواجهة · الجولة ${match.round}`} sub="يمكن تعديل الفريقين والموعد، أو تسجيل نتيجة يدوياً" testId="match-modal">
      <div className="grid grid-cols-2 gap-3">
        <label className="label">المدرسة الأولى{sel("school_a_id", "match-school-a")}</label>
        <label className="label">المدرسة الثانية{sel("school_b_id", "match-school-b")}</label>
        <label className="label">التاريخ<input type="date" className="field" value={f.date} onChange={(e) => set("date", e.target.value)} data-testid="match-date" /></label>
        <label className="label">الوقت (مسقط)<input type="time" className="field" value={f.time} onChange={(e) => set("time", e.target.value)} data-testid="match-time" /></label>
        <label className="label">الجولة<input type="number" className="field" value={f.round} onChange={(e) => set("round", Number(e.target.value))} data-testid="match-round" /></label>
        <label className="label">الحالة
          <select className="field" value={f.status} onChange={(e) => set("status", e.target.value)} data-testid="match-status"><option value="scheduled">مجدولة</option><option value="finished">انتهت</option></select>
        </label>
        {f.status === "finished" && (
          <>
            <label className="label">نقاط الأولى<input type="number" step="0.5" className="field" value={f.score_a} onChange={(e) => set("score_a", Number(e.target.value))} data-testid="match-score-a" /></label>
            <label className="label">نقاط الثانية<input type="number" step="0.5" className="field" value={f.score_b} onChange={(e) => set("score_b", Number(e.target.value))} data-testid="match-score-b" /></label>
          </>
        )}
      </div>
      <button type="button" className="btn btn-primary" onClick={save} data-testid="match-save-button">حفظ</button>
    </Modal>
  );
}

export default function LeaguePlan() {
  const qc = useQueryClient();
  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: () => api.get("/league/settings").then((r) => r.data) });
  const { data: rounds = [] } = useQuery({ queryKey: ["rounds"], queryFn: () => api.get("/league/rounds").then((r) => r.data) });
  const { data: schools = [] } = useQuery({ queryKey: ["schools"], queryFn: () => api.get("/schools").then((r) => r.data) });
  const { data: standings = [] } = useQuery({ queryKey: ["standings"], queryFn: () => api.get("/league/standings").then((r) => r.data) });
  const [s, setS] = useState(null);
  const [gen, setGen] = useState(false);
  const [match, setMatch] = useState(null);
  const ed = useSchoolEditor();
  useEffect(() => { if (settings) setS(settings); }, [settings]);
  const save = async () => {
    try {
      await api.put("/league/settings", s);
      toast.success("تم حفظ الإعدادات");
      qc.invalidateQueries();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const total = rounds.reduce((a, r) => a + r.matches.length, 0);
  const hasResults = rounds.some((r) => r.matches.some((m) => m.status === "finished"));
  return (
    <>
      <PageHeader title="خطة الدوري والمدارس" sub="دوري نقاط: تلتقي كل مدرسة بجميع المدارس، ولكل مدرسة مركز في الترتيب النهائي"
        actions={<button type="button" className="btn btn-primary" onClick={save} disabled={!s} data-testid="save-settings-button">حفظ الإعدادات</button>} />
      {s && <SettingsGrid s={s} set={(k, v) => setS({ ...s, [k]: v })} />}
      <section>
        <div className="flex justify-between items-center mb-3.5">
          <div><h2 className="text-2xl font-extrabold m-0">المدارس المشاركة · {schools.length}</h2><div className="text-sm text-[#5B6660]">لا حدّ لعدد المدارس، وأعد توليد الجدول بعد الإضافة</div></div>
          <a href="/print/cards" target="_blank" rel="noreferrer" className="btn btn-white text-sm" data-testid="league-print-cards">طباعة بطاقات الدخول</a>
        </div>
        <div className="grid grid-cols-5 gap-3.5">{schools.map((x, i) => <SchoolCard key={x.id} s={x} i={i} onEdit={ed.edit} />)}<AddSchoolCard onClick={ed.add} /></div>
      </section>
      <section>
        <div className="flex justify-between items-center mb-3.5">
          <div><h2 className="text-2xl font-extrabold m-0" data-testid="schedule-title">جدول الجولات · {rounds.length} جولات · {total} مباراة</h2><div className="text-sm text-[#5B6660]">مولَّد تلقائياً، واضغط أي مواجهة لتعديلها أو تعديل موعدها يدوياً</div></div>
          <button type="button" className="btn btn-gold text-sm" onClick={() => setGen(true)} data-testid="regenerate-schedule-button"><Icon name="refresh" size={18} />{rounds.length ? "إعادة توليد الجدول" : "توليد الجدول تلقائياً"}</button>
        </div>
        <div className="grid grid-cols-4 gap-4">{rounds.map((r) => <RoundCard key={r.round} r={r} onMatchClick={setMatch} />)}</div>
        {!rounds.length && <div className="card p-10 text-center text-[#5B6660]">لم يُولَّد الجدول بعد</div>}
      </section>
      <section>
        <h2 className="text-2xl font-extrabold mb-1">الترتيب الحالي</h2>
        <div className="text-sm text-[#5B6660] mb-3">لا أحد مغلوب في العلم، ولكل مدرسة مركزها</div>
        <StandingsTable rows={standings} />
      </section>
      <GenerateModal open={gen} onClose={() => setGen(false)} hasResults={hasResults} />
      <MatchModal match={match} schools={schools} onClose={() => setMatch(null)} />
      {ed.el}
    </>
  );
}
