import { useEffect, useState } from "react";
import { RichText } from "@/components/RichText";
import { TYPE_LABEL, initial, shortName } from "@/lib/fmt";
import { useCountdown, fmtClock, STATUS_LABEL, VERDICT_LABEL, MODE_LABEL } from "@/lib/live";
import { AnswerText } from "@/components/live/AnswerWidget";
import { QualityChip, G, GOLD } from "@/components/live/LiveBits";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";

const nameOf = (st, side) => shortName(st.match[`school_${side}`]?.name);
// لمن السؤال: «لمدرسة كذا» بالدور، أو «الأسبق بالضغط»، أو «للمدرستين معاً»
export const whoLabel = (st, mode, owner) => (mode === "turn" ? `دور ${nameOf(st, owner)}` : mode === "buzz" ? (owner ? `الأسبق: ${nameOf(st, owner)}` : "الأسبق بالضغط") : "للمدرستين معاً");

const LK = { connected: ["الفيديو متصل", "chip-mint"], connecting: ["يتصل الفيديو…", "chip-gold"], reconnecting: ["يعيد الفيديو الاتصال…", "chip-gold"],
  disconnected: ["انقطع الفيديو", "chip-red"], failed: ["تعذّر الفيديو", "chip-red"], meet: ["جوجل ميت", "chip-gray"] };

// حالة فيديو المدرسة كما يبلّغ بها جهازها: هل اتصل؟ وكم طرفاً يرى؟
export function MediaChip({ st, side }) {
  const m = st.media?.[side] || {};
  if (!st.online[side]) return null;
  const [label, cls] = LK[m.lk] || ["لم يبدأ الفيديو بعد", "chip-gray"];
  return <span className={`chip ${cls}`} data-testid={`media-${side}`} title="يرى: عدد الأطراف الذين يصله فيديوهم">{label}{m.lk === "connected" ? ` · يرى ${m.peers ?? 0}` : ""}</span>;
}

// إحياء اتصال مدرسة من لوحة المحكّم
export function ReviveButtons({ st, side, send }) {
  const name = nameOf(st, side);
  return (
    <span className="flex gap-1.5">
      <button type="button" className="chip chip-gray border-0 cursor-pointer" title="يعيد جهاز المدرسة الاتصال بالغرفة والفيديو دون تحديث الصفحة"
        onClick={() => send({ t: "revive", side, kind: "soft" })} data-testid={`revive-${side}`}>إحياء اتصالها</button>
      <button type="button" className="chip chip-gray border-0 cursor-pointer" title="يحدّث صفحة المدرسة كاملة، وتبقى إجاباتها ونقاطها محفوظة"
        onClick={() => window.confirm(`تحديث صفحة ${name} الآن؟ النقاط والإجابات محفوظة.`) && send({ t: "revive", side, kind: "reload" })} data-testid={`reload-${side}`}>تحديث صفحتها</button>
    </span>
  );
}

const AUTO = { correct: "التصحيح الآلي: صحيحة", wrong: "التصحيح الآلي: خاطئة" };

const fmtPts = (n) => String(n);

// تعديل درجة سؤال اعتُمد سابقاً: تنعكس على المجموع فوراً، وتصل المدرستين برسالة، وتُحفظ الدرجة السابقة في السجل
function RegradeModal({ st, q, n, send, onClose }) {
  const sides = ["a", "b"].filter((s) => q.res?.[s]);
  const [vals, setVals] = useState(() => Object.fromEntries(sides.map((s) => [s, q.res[s].points])));
  const [reason, setReason] = useState("");
  const set = (s, v) => setVals((x) => ({ ...x, [s]: Math.min(q.max, Math.max(0, Math.round(v * 2) / 2)) }));
  const changed = sides.filter((s) => vals[s] !== q.res[s].points);
  const save = () => {
    changed.forEach((s) => send({ t: "regrade", qid: q.id, side: s, points: vals[s], reason }));
    onClose();
  };
  return (
    <Modal open onClose={onClose} width={560} title={`تعديل درجة السؤال ${n}`} sub={`الدرجة الكاملة ${fmtPts(q.max)} · تنعكس على المجموع فوراً، وتُحفظ الدرجة السابقة في سجل المباراة`} testId="regrade-modal">
      <div className="flex flex-col gap-3">
        {sides.map((s) => (
          <div key={s} className="flex items-center justify-between gap-3 bg-[#F7F9F8] rounded-2xl px-4 py-3" data-testid={`regrade-${s}`}>
            <span><b className="block">{nameOf(st, s)}</b><span className="text-xs text-[#5B6660]">الحالية: {fmtPts(q.res[s].points)} ({VERDICT_LABEL[q.res[s].verdict]}) · {q.res[s].by_name}</span></span>
            <span className="flex items-center gap-1.5">
              {[["كاملة", q.max], ["نصف", q.max / 2], ["صفر", 0]].map(([l, v]) => (
                <button key={l} type="button" className={`chip border-0 cursor-pointer ${vals[s] === v ? "chip-mint" : "chip-gray"}`} onClick={() => set(s, v)}>{l}</button>
              ))}
              <button type="button" className="w-8 h-8 rounded-lg bg-white border border-[#DDE3E0] cursor-pointer font-bold" onClick={() => set(s, vals[s] - 0.5)} aria-label="إنقاص نصف درجة" data-testid={`regrade-dec-${s}`}>−</button>
              <b className="w-10 text-center text-lg" data-testid={`regrade-val-${s}`}>{fmtPts(vals[s])}</b>
              <button type="button" className="w-8 h-8 rounded-lg bg-white border border-[#DDE3E0] cursor-pointer font-bold" onClick={() => set(s, vals[s] + 0.5)} aria-label="زيادة نصف درجة" data-testid={`regrade-inc-${s}`}>+</button>
            </span>
          </div>
        ))}
        <label className="label">سبب التعديل (اختياري، يُسجَّل)<input className="field" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثال: خطأ في نطق الحرف لم يُنتبه له" data-testid="regrade-reason" /></label>
        <div className="flex gap-2">
          <button type="button" className="btn btn-primary" disabled={!changed.length} onClick={save} data-testid="regrade-save">حفظ التعديل</button>
          <button type="button" className="btn btn-soft" onClick={onClose}>إلغاء</button>
        </div>
      </div>
    </Modal>
  );
}

export function Queue({ st, send }) {
  const [edit, setEdit] = useState(null);
  return (
    <div className="bg-white rounded-[26px] p-[18px] shadow-[0_12px_32px_rgba(16,40,30,0.07)]" data-testid="judge-queue">
      <div className="font-bold text-[17px] mb-2.5">أسئلة المباراة</div>
      {st.queue.map((q, i) => {
        const s = st.dots[i];
        return (
          <div key={q.id} className={`flex items-center gap-2.5 px-2.5 py-2 rounded-[14px] ${s === "now" ? "bg-[#F2FAF6]" : ""}`}>
            <span className="w-[30px] h-[30px] rounded-[10px] grid place-items-center text-[13px] font-extrabold shrink-0" style={s === "done" ? { background: G, color: "#fff" } : s === "now" ? { background: GOLD } : { background: "#F1F4F2" }}>{i + 1}</span>
            <span className="flex-1 min-w-0"><RichText text={q.text} className="block text-sm font-semibold truncate" /><span className="text-xs text-[#5B6660]">{TYPE_LABEL[q.type]}{q.tiebreak ? " · ترجيحي" : ""} · <b className="text-[#8A6216]">{whoLabel(st, q.mode, q.owner)}</b>{s === "now" ? " · الحالي" : i === st.idx + 1 ? " · التالي" : ""}</span>
              {q.res && Object.keys(q.res).length > 0 && (
                <span className="flex items-center gap-1 mt-1 flex-wrap">
                  {["a", "b"].filter((x) => q.res[x]).map((x) => (
                    <span key={x} className={`text-[11px] font-bold rounded-full px-2 ${q.res[x].points ? "bg-[#E3F4EC] text-[#0B5E45]" : "bg-[#F1F4F2] text-[#5B6660]"}`}>{nameOf(st, x)} {fmtPts(q.res[x].points)}{q.res[x].edited ? " · معدّلة" : ""}</span>
                  ))}
                  {st.phase === "running" && send && <button type="button" className="text-[11px] font-bold text-[#8A6216] bg-[#FBF1DA] border-0 rounded-full px-2 cursor-pointer" onClick={() => setEdit(i)} data-testid={`regrade-open-${i + 1}`}>تعديل</button>}
                </span>
              )}
            </span>
          </div>
        );
      })}
      {edit !== null && st.queue[edit] && <RegradeModal st={st} q={st.queue[edit]} n={edit + 1} send={send} onClose={() => setEdit(null)} />}
    </div>
  );
}

export function TiebreakCard({ st, send }) {
  const tie = st.score.a === st.score.b;
  const [type, setType] = useState("");
  return (
    <div className="rounded-[26px] px-5 py-[18px]" style={{ background: "linear-gradient(160deg, #FFF8E6, #FBF1DA)" }} data-testid="tiebreak-card">
      <div className="flex items-center gap-2.5"><span className="w-[38px] h-[38px] rounded-xl grid place-items-center" style={{ background: GOLD }}><Icon name="scale" size={20} /></span><span className="font-bold text-[17px]">عند التعادل</span></div>
      <div className="text-sm text-[#3A3A3A] mt-2 leading-relaxed">استدعِ سؤالاً ترجيحياً لم يره الفريقان واختر نوعه.{tie && st.idx >= 0 ? " النتيجة متعادلة الآن." : ""}</div>
      <div className="flex gap-2 my-2.5"><span className="flex-1 bg-white rounded-xl p-1.5 text-center text-[13px]">غير مستخدم <b>{st.bank.unused}</b></span><span className="flex-1 bg-white rounded-xl p-1.5 text-center text-[13px]">مستخدم <b>{st.bank.used}</b></span></div>
      <select className="field mb-2 text-sm" value={type} onChange={(e) => setType(e.target.value)} data-testid="tiebreak-type-select">
        <option value="">أي نوع</option>
        {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <button type="button" className="w-full bg-[#101412] text-white font-bold rounded-[14px] py-2.5 border-0 cursor-pointer" onClick={() => send({ t: "tiebreak", type: type || null })} data-testid="tiebreak-button">استدعاء سؤال ترجيحي</button>
    </div>
  );
}

export function CurrentCard({ st, send }) {
  const left = useCountdown(st);
  const q = st.full_question;
  if (!q) return <div className="card rounded-[28px] p-8 text-center text-[#5B6660]" data-testid="no-current-question">لم يُعرض أي سؤال بعد · اعرض السؤال الأول من المعاينة أدناه</div>;
  const ctl = (label, msg, testId) => <button type="button" className="font-semibold text-sm bg-[#F1F4F2] border-0 rounded-xl px-4 py-2.5 cursor-pointer hover:bg-[#E3F4EC]" onClick={() => send(msg)} data-testid={testId}>{label}</button>;
  return (
    <div className="bg-white rounded-[28px] px-6 py-[22px] shadow-[0_16px_40px_rgba(11,94,69,0.10)] border-2 border-[#16A37A]" data-testid="current-question-card">
      <div className="flex justify-between items-center">
        <div className="flex gap-2">
          <span className="text-white text-[13px] font-bold px-3 py-1 rounded-full" style={{ background: G }}>السؤال {st.idx + 1} · معروض الآن</span>
          <span className="bg-[#FBF1DA] text-[#6B5320] text-[13px] font-bold px-3 py-1 rounded-full">{TYPE_LABEL[q.type]}</span>
          <span className="bg-[#F1F4F2] text-[13px] font-semibold px-3 py-1 rounded-full">{q.points} نقطة</span>
          <span className="chip chip-mint" data-testid="current-mode">{whoLabel(st, st.qmode, st.owner)}</span>
          {st.locked && <span className="chip chip-red">الإجابات مغلقة</span>}
        </div>
        <span className="text-[30px] font-extrabold text-[#0B5E45]" data-testid="judge-timer">{fmtClock(left)}</span>
      </div>
      <RichText as="div" text={q.text} className="text-2xl font-bold leading-relaxed mt-3" />
      <div className="bg-[#F2FAF6] rounded-2xl px-3.5 py-2.5 mt-2.5 text-sm leading-7 text-[#2B332F]">
        <b className="text-[#0B5E45]">الإجابة النموذجية (للجنة فقط): </b>
        {q.type === "mcq" ? <RichText text={(q.options || [])[q.answer]} /> : q.type === "tf" ? `${q.answer ? "صح" : "خطأ"}${q.correction ? ` · ${q.correction}` : ""}` : q.type === "fill" ? (q.accepted || []).join(" / ") : q.type === "match" ? (q.pairs || []).map((p) => `${p.left} ← ${p.right}`).join(" · ") : <RichText text={q.model_answer || q.criteria || "—"} />}
      </div>
      <div className="flex flex-wrap gap-2 mt-3.5">
        {st.timer.running ? ctl("إيقاف المؤقت", { t: "pause" }, "pause-timer-button") : ctl("استئناف المؤقت", { t: "resume" }, "resume-timer-button")}
        {ctl("+30 ثانية", { t: "add_time", sec: 30 }, "add-time-button")}
        {ctl("قفل الإجابات", { t: "lock" }, "lock-answers-button")}
        {ctl("إظهار الإجابة للطلاب", { t: "reveal" }, "reveal-answer-button")}
        {st.qmode === "buzz" && !st.owner && !st.results?.skipped && (
          <button type="button" className="font-bold text-sm bg-[#FDECEC] text-[#B42318] border-0 rounded-xl px-4 py-2.5 cursor-pointer" onClick={() => window.confirm("إغلاق السؤال دون نقاط لأحد؟") && send({ t: "skip" })} data-testid="skip-question-button">لم يضغط أحد · إغلاق السؤال</button>
        )}
      </div>
      {st.qmode === "buzz" && <div className={`mt-3 rounded-xl px-3.5 py-2.5 text-sm font-bold ${st.owner ? "bg-[#E3F4EC] text-[#0B5E45]" : "bg-[#FBF1DA] text-[#6B5320]"}`} data-testid="buzz-state">
        {st.results?.skipped ? "أُغلق السؤال دون إجابة" : st.owner ? `ضغطت ${nameOf(st, st.owner)} أولاً، والإجابة لها وحدها` : "بانتظار أول مدرسة تضغط «نطلب الإجابة»"}
      </div>}
    </div>
  );
}

export function NextPreview({ st, send }) {
  const next = st.queue[st.idx + 1];
  const [f, setF] = useState({ text: "", points: 1, time: 60 });
  useEffect(() => { if (next) setF({ text: next.text, points: next.points || 1, time: next.time || 60 }); }, [next?.id, next?.text, next?.points, next?.time]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!next) return <div className="card rounded-[28px] p-6 text-[#5B6660]" data-testid="no-next-question">لا يوجد سؤال تالٍ · {st.score.a === st.score.b ? "استدعِ سؤالاً ترجيحياً" : "يمكنك إنهاء المباراة"}</div>;
  const save = () => send({ t: "edit", qid: next.id, ...f });
  const ready = st.idx < 0 || !!st.queue[st.idx]?.done;
  const setMode = (mode) => send({ t: "edit", qid: next.id, mode });
  return (
    <div className="bg-white rounded-[28px] px-6 py-[22px] shadow-[0_12px_32px_rgba(16,40,30,0.07)]" data-testid="next-preview">
      <div className="flex justify-between items-center">
        <div className="flex gap-2 items-center"><span className="font-bold text-[17px]">السؤال التالي · معاينة قبل العرض</span><span className="bg-[#F1F4F2] text-xs font-semibold px-3 py-1 rounded-full">مخفي عن الطلاب</span></div>
        <span className="bg-[#FBF1DA] text-[#6B5320] text-[13px] font-bold px-3 py-1 rounded-full">{TYPE_LABEL[next.type]}{next.tiebreak ? " · ترجيحي" : ""}</span>
      </div>
      <div className="flex items-center gap-2 mt-3 flex-wrap" data-testid="mode-picker">
        <span className="text-sm font-semibold">طريقة السؤال:</span>
        {["turn", "buzz", "both"].map((m) => (
          <button key={m} type="button" className={`chip border-0 cursor-pointer ${next.mode === m ? "chip-mint ring-2 ring-[#16A37A]" : "chip-gray"}`} onClick={() => setMode(m)} data-testid={`mode-${m}`}>
            {m === "turn" ? `بالدور (دور ${nameOf(st, next.owner || st.starter || "a")})` : MODE_LABEL[m]}
          </button>
        ))}
      </div>
      <label className="label mt-3">نص السؤال (قابل للتعديل)<textarea rows={2} className="field resize-none leading-relaxed" value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} data-testid="next-text-input" /></label>
      <div className="text-[13px] text-[#5B6660] mt-2">كما سيظهر للطلاب:</div>
      <RichText as="div" text={f.text} className="text-lg font-semibold leading-[1.9]" />
      <div className="flex gap-3.5 mt-3 items-end">
        <div className="flex flex-col gap-1.5"><span className="text-sm font-semibold">النقاط</span>
          <div className="flex items-center bg-[#F7F9F8] border border-[#E3E8E5] rounded-[14px] overflow-hidden">
            <button type="button" aria-label="إنقاص" className="w-11 h-11 border-0 bg-transparent text-xl cursor-pointer" onClick={() => setF({ ...f, points: Math.max(0.5, f.points - 0.5) })} data-testid="next-points-dec">−</button>
            <span className="w-10 text-center font-extrabold text-lg" data-testid="next-points">{f.points}</span>
            <button type="button" aria-label="زيادة" className="w-11 h-11 border-0 bg-transparent text-xl cursor-pointer" onClick={() => setF({ ...f, points: f.points + 0.5 })} data-testid="next-points-inc">+</button>
          </div>
        </div>
        <label className="label">الزمن (ثانية)<input type="number" className="field w-[100px]" value={f.time} onChange={(e) => setF({ ...f, time: Number(e.target.value) })} data-testid="next-time-input" /></label>
        <span className="flex-1" />
        <button type="button" className="btn btn-white border-[1.5px] border-[#0B5E45] text-[#0B5E45]" onClick={save} data-testid="save-edit-button">حفظ التعديل</button>
        <button type="button" className="btn btn-primary" disabled={!ready} title={ready ? "" : "اعتمد إجابة السؤال الحالي أولاً"} onClick={() => { save(); send({ t: "show" }); }} data-testid="show-question-button">عرض على الطلاب</button>
      </div>
    </div>
  );
}

export function TeamAnswer({ st, side, send }) {
  const s = st.match[`school_${side}`];
  const a = st.answers?.[side] || {};
  const r = st.results?.[side];
  const status = st.status?.[side] || "waiting";
  const q = st.full_question;
  const typing = status === "typing";
  const notMine = q && st.qmode !== "both" && st.owner !== side;
  const waitingBuzz = notMine && st.qmode === "buzz" && !st.owner && !st.results?.skipped;
  return (
    <div className={`bg-white rounded-[26px] px-5 py-[18px] ${notMine && !waitingBuzz ? "opacity-60" : ""}`} style={{ boxShadow: typing ? "0 0 0 2px #F0CF7A, 0 16px 34px rgba(201,150,46,0.18)" : "0 12px 32px rgba(16,40,30,0.07)" }} data-testid={`team-answer-${side}`}>
      <div className="flex justify-between items-center gap-2">
        <span className="flex items-center gap-2.5"><span className="w-9 h-9 rounded-xl grid place-items-center font-extrabold" style={{ background: side === "a" ? G : GOLD, color: side === "a" ? "#fff" : "#101412" }}>{initial(s?.name)}</span><span className="font-bold">{s?.name}</span></span>
        <span className="flex gap-1.5 items-center">
          {!st.online[side] && <span className="chip chip-red" data-testid={`offline-${side}`}>منقطع</span>}
          <span className={`chip ${status === "submitted" ? "chip-mint" : "chip-gold"}`} data-testid={`judge-status-${side}`}>{!q ? "—" : waitingBuzz ? "لم تضغط" : notMine ? "ليس دورها" : STATUS_LABEL[status]}</span>
        </span>
      </div>
      <div className="flex justify-between items-center mt-2 gap-2 flex-wrap">
        <MediaChip st={st} side={side} />
        <ReviveButtons st={st} side={side} send={send} />
      </div>
      <div className="flex justify-between items-center mt-2 gap-2">
        <QualityChip rtt={st.online[side] ? st.quality?.[side] : null} testId={`quality-${side}`} />
        <button type="button" className={`chip border-0 cursor-pointer ${st.muted[side] ? "chip-red" : "chip-gray"}`} onClick={() => send({ t: "mute", side, value: !st.muted[side] })} data-testid={`mute-${side}-button`}>
          <Icon name="mic" size={14} />{st.muted[side] ? "إلغاء الكتم" : "كتم الميكروفون"}
        </button>
      </div>
      <div className="bg-[#F7F9F8] rounded-2xl px-3.5 py-3 mt-3 text-[15px] leading-8 min-h-[104px]" data-testid={`answer-text-${side}`}>
        {notMine ? <span className="text-[#8A938E]">{waitingBuzz ? "لم تضغط «نطلب الإجابة» بعد" : "السؤال للمدرسة الأخرى"}</span> : q ? <AnswerText q={q} value={a.value} /> : <span className="text-[#8A938E]">بانتظار السؤال</span>}
        {typing && <span className="inline-block w-0.5 h-5 bg-[#0B5E45] mr-0.5 align-middle animate-pulse" />}
      </div>
      {q && a.auto && !r && <div className="text-xs font-bold text-[#0B5E45] mt-2" data-testid={`auto-${side}`}>{AUTO[a.auto]} · بانتظار الاعتماد</div>}
      {r ? (
        <div className="mt-3 rounded-xl bg-[#E3F4EC] text-[#0B5E45] font-bold text-sm px-3 py-2.5" data-testid={`verdict-${side}`}>{VERDICT_LABEL[r.verdict]} · +{r.points} · {r.edited ? "عدّلها" : "اعتمدها"} {r.by_name}</div>
      ) : q && !notMine && !st.results?.skipped && (
        <div className="flex gap-2 mt-3">
          <button type="button" className="flex-1 font-extrabold text-sm text-white border-0 rounded-xl py-2.5 cursor-pointer" style={{ background: G }} onClick={() => send({ t: "verdict", side, verdict: "correct" })} data-testid={`verdict-correct-${side}`}>صحيحة</button>
          <button type="button" className="flex-1 font-semibold text-sm bg-[#F1F4F2] border-0 rounded-xl py-2.5 cursor-pointer" onClick={() => send({ t: "verdict", side, verdict: "half" })} data-testid={`verdict-half-${side}`}>نصف الدرجة</button>
          <button type="button" className="flex-1 font-bold text-sm bg-[#FDECEC] text-[#B42318] border-0 rounded-xl py-2.5 cursor-pointer" onClick={() => send({ t: "verdict", side, verdict: "wrong" })} data-testid={`verdict-wrong-${side}`}>خاطئة</button>
        </div>
      )}
    </div>
  );
}
