import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { localParts, TYPE_LABEL, sideName, fmtDateTime } from "@/lib/fmt";
import { Modal } from "@/components/Modal";
import { RichText } from "@/components/RichText";
import { Icon } from "@/components/Icon";
import { JudgesPicker } from "./JudgesPicker";

function MatchQuestions({ match, editable }) {
  const qc = useQueryClient();
  const key = ["match-questions", match.id];
  const { data = [] } = useQuery({ queryKey: key, queryFn: () => api.get(`/matches/${match.id}/questions`).then((r) => r.data) });
  const act = async (fn, ok) => {
    try { const r = await fn(); if (ok) toast.success(ok(r?.data)); qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ["questions"] }); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="border-t border-[#F0F3F1] pt-4 flex flex-col gap-2" data-testid="match-questions">
      <div className="flex justify-between items-center">
        <span className="font-bold">أسئلة المباراة · {data.length}</span>
        {editable && <button type="button" className="btn btn-soft py-2 px-3 text-sm" data-testid="autofill-button"
          onClick={() => act(() => api.post(`/matches/${match.id}/autofill`), (d) => (d.missing ? `أُضيف ${d.added}، ولا توجد أسئلة مؤهلة كافية (${d.missing} ناقص)` : `أُضيف ${d.added} سؤال`))}>
          <Icon name="refresh" size={16} />تعبئة تلقائية وفق وضع الاستخدام</button>}
      </div>
      {data.map((q, i) => (
        <div key={q.id} className="flex items-center gap-2 bg-[#F7F9F8] rounded-xl px-3 py-2 text-sm" data-testid={`match-question-${q.id}`}>
          <span className="font-bold text-[#0B5E45]">{i + 1}</span><span className="chip chip-mint">{TYPE_LABEL[q.type]}</span>
          <RichText text={q.text} className="flex-1 truncate" />
          {editable && <button type="button" className="bg-transparent border-0 cursor-pointer text-[#B42318]" aria-label="إزالة" onClick={() => act(() => api.delete(`/matches/${match.id}/questions/${q.id}`))} data-testid={`unassign-${q.id}`}><Icon name="x" size={16} /></button>}
        </div>
      ))}
    </div>
  );
}

const VIDEO_MODES = [["default", "يتبع الإعداد العام"], ["livekit", "فيديو المنصة"], ["meet", "جوجل ميت"]];

function MatchVideo({ value, onChange }) {
  return (
    <div className="flex flex-col gap-2 border-t border-[#F0F3F1] pt-4" data-testid="match-video">
      <div className="flex items-center justify-between gap-3">
        <span className="font-bold text-sm">الفيديو في هذه المباراة</span>
        <div className="flex gap-1 bg-[#F4F7F5] p-1 rounded-xl">
          {VIDEO_MODES.map(([k, label]) => (
            <button key={k} type="button" onClick={() => onChange({ ...value, mode: k })} data-testid={`match-video-${k}`}
              className="border-0 cursor-pointer rounded-lg px-3 py-1.5 text-xs" style={value.mode === k ? { background: "#0B5E45", color: "#fff", fontWeight: 700 } : { background: "transparent" }}>{label}</button>
          ))}
        </div>
      </div>
      <label className="label">رابط خاص بهذه المباراة (اتركه فارغاً لاستخدام الرابط الاحتياطي العام)
        <input className="field" dir="ltr" placeholder="https://meet.google.com/abc-defg-hij" value={value.url} onChange={(e) => onChange({ ...value, url: e.target.value })} data-testid="match-meet-url" />
      </label>
      <div className="text-xs text-[#5B6660]">رابط واحد يدخله الجميع: المدرستان والمحكّم. يظهر فقط لمن في غرفة المباراة، ولا يظهر في الصفحات العامة.</div>
    </div>
  );
}

// إعادة مباراة منتهية في موعد جديد: النتيجة السابقة تُحفظ في السجل، والمعتمد نتيجة المباراة المعادة
function ReplayMatch({ match, onDone }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ ...localParts(new Date(Date.now() + 86400000).toISOString()), reason: "", new_questions: true });
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!window.confirm("إعادة هذه المباراة؟ تُلغى نتيجتها من الترتيب حتى تُلعب من جديد، وتبقى محفوظة في سجل الإعادات.")) return;
    setBusy(true);
    try {
      const r = await api.post(`/matches/${match.id}/replay`, f);
      const q = r.data.questions;
      toast.success(q ? `جُدولت الإعادة · أُسند ${q.added} سؤالاً جديداً${q.missing ? `، وينقص ${q.missing}` : ""}` : "جُدولت الإعادة بالأسئلة نفسها");
      qc.invalidateQueries();
      onDone();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const past = match.replays || [];
  return (
    <div className="flex flex-col gap-3 rounded-2xl px-4 py-3.5" style={{ background: "#FBF1DA" }} data-testid="replay-section">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm"><b className="text-[#8A6216]">إعادة المباراة</b> عند اعتراض على المادة العلمية أو خلل أثّر في النتيجة. تُعتمد نتيجة آخر مباراة تُلعب.</span>
        {!open && <button type="button" className="btn btn-gold text-sm shrink-0" onClick={() => setOpen(true)} data-testid="replay-open-button">إعادة المباراة</button>}
      </div>
      {open && (
        <div className="grid grid-cols-2 gap-3">
          <label className="label">تاريخ الإعادة<input type="date" className="field" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} data-testid="replay-date" /></label>
          <label className="label">وقت الإعادة (مسقط)<input type="time" className="field" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} data-testid="replay-time" /></label>
          <label className="label col-span-2">سبب الإعادة (يُسجَّل)<input className="field" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="مثال: اعتراض على صحة إجابة السؤال الرابع" data-testid="replay-reason" /></label>
          <label className="col-span-2 flex items-center gap-2 text-sm font-semibold cursor-pointer"><input type="checkbox" checked={f.new_questions} onChange={(e) => setF({ ...f, new_questions: e.target.checked })} data-testid="replay-new-questions" />أسئلة جديدة لم ترها المدرستان (موصى به)</label>
          <div className="col-span-2 flex gap-2">
            <button type="button" className="btn btn-primary" disabled={busy || f.reason.trim().length < 3 || !f.date || !f.time} onClick={go} data-testid="replay-confirm-button">جدولة الإعادة</button>
            <button type="button" className="btn btn-soft" onClick={() => setOpen(false)}>إلغاء</button>
          </div>
        </div>
      )}
      {past.length > 0 && (
        <div className="text-sm flex flex-col gap-1" data-testid="replay-history">
          <b>نتائج سابقة أُلغيت بالإعادة:</b>
          {past.map((r, i) => <span key={i}>• {fmtDateTime(r.finished_at || r.scheduled_at)}: {r.score_a} — {r.score_b} · السبب: {r.reason} · {r.replayed_by}</span>)}
        </div>
      )}
    </div>
  );
}

export function MatchModal({ match, schools, onClose }) {
  const qc = useQueryClient();
  const [video, setVideo] = useState({ mode: "default", url: "" });
  useEffect(() => {
    setVideo({ mode: "default", url: "" });
    if (match && match.status !== "finished") api.get(`/matches/${match.id}/video`).then((r) => setVideo(r.data)).catch(() => {});
  }, [match]);
  const [f, setF] = useState(null);
  const [inherit, setInherit] = useState(true);
  const [judges, setJudges] = useState([]);
  useEffect(() => {
    if (match) {
      setF({ round: match.round, school_a_id: match.school_a_id, school_b_id: match.school_b_id, ...localParts(match.scheduled_at), status: match.status, score_a: match.score_a, score_b: match.score_b, follow_round: false });
      setInherit(match.judges == null);
      setJudges(match.judges || []);
    }
  }, [match]);
  if (!match || !f) return null;
  const locked = match.status !== "scheduled";
  const set = (k, v) => setF({ ...f, [k]: v });
  const save = async () => {
    try {
      if (!locked) await api.put(`/matches/${match.id}`, f);
      if (match.status !== "finished") await api.put(`/matches/${match.id}/video`, video);
      await api.put(`/matches/${match.id}/judges`, { judges: inherit ? null : judges });
      toast.success("تم الحفظ");
      qc.invalidateQueries();
      onClose();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const active = schools.filter((s) => s.active !== false);
  const sel = (k, testId) => (
    <select className="field" value={f[k]} disabled={locked} onChange={(e) => set(k, e.target.value)} data-testid={testId}>{active.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
  );
  return (
    <Modal open onClose={onClose} width={760} title={match.bracket ? `المباراة ${match.no} · الجولة ${match.round} · ${match.stage}` : `مواجهة · الجولة ${match.round}`} sub={locked ? "مباراة منتهية: نتيجتها محفوظة ولا يمكن تعديلها أو حذفها" : match.bracket ? "طرفا المباراة تحددهما شجرة التصفيات. عدّل الموعد أو المحكّمين أو الأسئلة" : "عدّل الفريقين أو الموعد أو المحكّمين أو الأسئلة"} testId="match-modal">
      <div className="grid grid-cols-2 gap-3">
        {match.bracket ? (
          <>
            <label className="label">الطرف الأول<div className="field bg-[#F7F9F8]" data-testid="match-school-a">{sideName(match, "a")}</div></label>
            <label className="label">الطرف الثاني<div className="field bg-[#F7F9F8]" data-testid="match-school-b">{sideName(match, "b")}</div></label>
          </>
        ) : (
          <>
            <label className="label">المدرسة الأولى{sel("school_a_id", "match-school-a")}</label>
            <label className="label">المدرسة الثانية{sel("school_b_id", "match-school-b")}</label>
          </>
        )}
        <label className="label">تاريخ هذه المباراة<input type="date" className="field" disabled={locked || f.follow_round} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value, follow_round: false })} data-testid="match-date" /></label>
        <label className="label">وقت هذه المباراة (مسقط)<input type="time" className="field" disabled={locked || f.follow_round} value={f.time} onChange={(e) => setF({ ...f, time: e.target.value, follow_round: false })} data-testid="match-time" /></label>
        <label className="label">الجولة<input type="number" className="field" disabled={locked || !!match.bracket} value={f.round} onChange={(e) => set("round", Number(e.target.value))} data-testid="match-round" /></label>
        <label className="label">الحالة
          <select className="field" disabled={locked} value={f.status} onChange={(e) => set("status", e.target.value)} data-testid="match-status"><option value="scheduled">مجدولة</option><option value="finished">انتهت (تسجيل نتيجة يدوياً)</option></select>
        </label>
        {f.status === "finished" && (
          <>
            <label className="label">نقاط الأولى<input type="number" step="0.5" className="field" disabled={locked} value={f.score_a} onChange={(e) => set("score_a", Number(e.target.value))} data-testid="match-score-a" /></label>
            <label className="label">نقاط الثانية<input type="number" step="0.5" className="field" disabled={locked} value={f.score_b} onChange={(e) => set("score_b", Number(e.target.value))} data-testid="match-score-b" /></label>
          </>
        )}
      </div>
      {!locked && (
        <div className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm" style={{ background: match.time_override ? "#FBF1DA" : "#F7F9F8" }} data-testid="match-time-mode">
          <span>{match.time_override
            ? <><b className="text-[#8A6216]">لهذه المباراة وقت خاص</b> لا يتغير مع نسق الجدولة أو التأجيل.</>
            : <>تتبع هذه المباراة موعد جولتها. لتحديد <b>وقت خاص لها وحدها</b> غيّر تاريخها أو وقتها أعلاه ثم احفظ.</>}</span>
          {match.time_override && (
            <label className="flex items-center gap-2 shrink-0 font-semibold cursor-pointer">
              <input type="checkbox" checked={f.follow_round} onChange={(e) => setF({ ...f, follow_round: e.target.checked, ...(e.target.checked ? localParts(match.scheduled_at) : {}) })} data-testid="match-follow-round" />أعِدها إلى موعد الجولة
            </label>
          )}
        </div>
      )}
      {match.forfeit && <div className="rounded-2xl px-4 py-3 text-sm bg-[#FBF1DA]" data-testid="forfeit-note"><b className="text-[#8A6216]">فوز بالانسحاب</b> · انسحبت {sideName(match, match.school_a_id === match.forfeit.withdrawn_id ? "a" : "b")} من المسابقة، فاحتُسبت لخصمها {match.forfeit.points} نقطة (مباراة كاملة).</div>}
      {match.status === "finished" && !match.forfeit && <ReplayMatch match={match} onDone={onClose} />}
      {match.status === "scheduled" && (match.replays || []).length > 0 && (
        <div className="rounded-2xl px-4 py-3 text-sm bg-[#FBF1DA]" data-testid="replay-note"><b className="text-[#8A6216]">مباراة معادة</b> · السبب: {match.replays[match.replays.length - 1].reason} · النتيجة الملغاة: {match.replays[match.replays.length - 1].score_a} — {match.replays[match.replays.length - 1].score_b}</div>
      )}
      {match.status !== "scheduled" && <Link to={`/admin/matches/${match.id}/log`} className="btn btn-soft self-start no-underline text-sm" data-testid="match-log-link">سجل المباراة</Link>}
      <div className="flex flex-col gap-2 border-t border-[#F0F3F1] pt-4">
        <label className="flex items-center gap-2 font-bold text-sm"><input type="checkbox" checked={inherit} onChange={(e) => setInherit(e.target.checked)} data-testid="match-judges-inherit" />محكّمو الجولة (افتراضي)</label>
        {!inherit && <JudgesPicker value={judges} onChange={setJudges} testId="match-judges" />}
      </div>
      {match.status !== "finished" && <MatchVideo value={video} onChange={setVideo} />}
      <MatchQuestions match={match} editable={!locked} />
      <button type="button" className="btn btn-primary self-start" onClick={save} data-testid="match-save-button">حفظ</button>
    </Modal>
  );
}
