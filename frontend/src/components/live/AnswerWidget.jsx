import { RichText } from "@/components/RichText";
import { LETTERS } from "@/lib/fmt";

const G = "linear-gradient(135deg, #0B5E45, #16A37A)";

function Mcq({ q, value, onChange, disabled, other, mineLabel }) {
  const revealed = q.answer != null;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 lg:gap-3.5">
      {(q.options || []).map((o, i) => {
        const mine = value === i;
        const correct = revealed && q.answer === i;
        const hl = revealed ? correct : mine;
        const myTag = mineLabel || "اختياركم";
        const tag = revealed ? (correct ? "الإجابة الصحيحة" : other === i ? "اختيار الفريق الآخر" : mine ? myTag : "") : mine ? myTag : "";
        return (
          <button key={i} type="button" disabled={disabled} onClick={() => onChange?.(i)} data-testid={`mcq-option-${i}`}
            className="flex items-center gap-3 lg:gap-3.5 px-3 lg:px-4 py-3 lg:py-3.5 rounded-[18px] lg:rounded-[20px] min-h-[60px] lg:min-h-[76px] text-lg lg:text-[21px] font-semibold text-right cursor-pointer disabled:cursor-default transition-transform hover:-translate-y-0.5"
            style={{ background: hl ? "#F2FAF6" : "#fff", border: hl ? "2px solid #16A37A" : "1.5px solid #E6EBE8", boxShadow: correct ? "0 0 0 6px rgba(240,207,122,0.45), 0 16px 34px rgba(11,94,69,0.18)" : hl ? "0 12px 28px rgba(11,94,69,0.15)" : "0 6px 16px rgba(16,40,30,0.04)" }}>
            <span className="w-10 h-10 lg:w-[46px] lg:h-[46px] rounded-[12px] lg:rounded-[14px] grid place-items-center font-extrabold shrink-0" style={hl ? { background: G, color: "#fff" } : { background: "#F1F4F2", color: "#2B332F" }}>{LETTERS[i]}</span>
            <RichText text={o} className="flex-1" />
            {tag && <span className="text-[13px] font-bold px-2.5 py-0.5 rounded-full" style={{ background: tag === "اختيار الفريق الآخر" ? "#F1F4F2" : "#0B5E45", color: tag === "اختيار الفريق الآخر" ? "#2B332F" : "#fff" }}>{tag}</span>}
          </button>
        );
      })}
    </div>
  );
}

function Tf({ q, value, onChange, disabled }) {
  const v = value || {};
  const btn = (choice, label) => {
    const on = v.choice === choice;
    const right = q.answer != null && q.answer === choice;
    return (
      <button type="button" disabled={disabled} onClick={() => onChange({ ...v, choice })} data-testid={`tf-${choice ? "true" : "false"}`}
        className="flex-1 py-5 rounded-[20px] text-2xl font-extrabold cursor-pointer disabled:cursor-default"
        style={{ background: on ? G : "#fff", color: on ? "#fff" : "#101412", border: right ? "3px solid #F0CF7A" : "1.5px solid #E6EBE8" }}>{label}</button>
    );
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-3.5">{btn(true, "صح")}{btn(false, "خطأ")}</div>
      {v.choice === false && (
        <label className="label">التصحيح
          <input className="field text-lg" disabled={disabled} value={v.correction || ""} onChange={(e) => onChange({ ...v, correction: e.target.value })} placeholder="اكتب العبارة الصحيحة" data-testid="tf-correction" />
        </label>
      )}
      {q.correction && <div className="text-sm text-[#0B5E45]">التصحيح المعتمد: <RichText text={q.correction} /></div>}
    </div>
  );
}

function Match({ q, value, onChange, disabled }) {
  const v = value || {};
  return (
    <div className="flex flex-col gap-2.5">
      {(q.lefts || []).map((l, i) => (
        <div key={i} className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:gap-3">
          <div className="bg-[#F2FAF6] rounded-2xl px-4 py-3 text-lg font-semibold"><span className="font-extrabold text-[#0B5E45] ml-2">{i + 1}</span><RichText text={l} /></div>
          <span className="hidden sm:inline text-[#C9962E] font-bold">←</span>
          <select className="field text-lg" disabled={disabled} value={v[i] ?? ""} onChange={(e) => onChange({ ...v, [i]: e.target.value })} data-testid={`match-select-${i}`}>
            <option value="">اختر…</option>
            {(q.rights || []).map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
      ))}
      {q.pairs && <div className="text-sm text-[#0B5E45]">الصحيح: {q.pairs.map((p) => `${p.left} ← ${p.right}`).join(" · ")}</div>}
    </div>
  );
}

export function AnswerWidget({ q, value, onChange, disabled, other, mineLabel }) {
  if (q.type === "mcq") return <Mcq q={q} value={value} onChange={onChange} disabled={disabled} other={other} mineLabel={mineLabel} />;
  if (q.type === "tf") return <Tf q={q} value={value} onChange={onChange} disabled={disabled} />;
  if (q.type === "match") return <Match q={q} value={value} onChange={onChange} disabled={disabled} />;
  if (q.type === "fill") return (
    <div className="flex flex-col gap-2">
      <input className="field text-xl font-semibold" disabled={disabled} value={value || ""} onChange={(e) => onChange(e.target.value)} placeholder="اكتب الكلمة الناقصة" data-testid="fill-input" />
      {q.accepted && <div className="text-sm text-[#0B5E45]">تُقبل: {q.accepted.join(" / ")}</div>}
    </div>
  );
  if (q.type === "essay") return (
    <textarea className="field text-lg leading-8" rows={5} disabled={disabled} value={value || ""} onChange={(e) => onChange(e.target.value)} placeholder="اكتب إجابتكم هنا… تظهر للجنة لحظياً" data-testid="essay-input" />
  );
  return (
    <div className="rounded-[20px] bg-[#FBF1DA] px-5 py-6 text-center" data-testid="oral-card">
      <div className="text-xl font-extrabold">دوركم في الأداء الشفهي</div>
      <div className="text-[#6B5320] mt-1">لا حاجة للكتابة · تستمع اللجنة وتقيّم</div>
    </div>
  );
}

export function AnswerText({ q, value }) {
  if (!q) return null;
  if (q.type === "oral") return <span className="text-[#5B6660]">أداء شفهي · تقيّمه اللجنة بالاستماع</span>;
  if (value == null || value === "" || (typeof value === "object" && !Object.keys(value).length)) return <span className="text-[#8A938E]">لا إجابة بعد</span>;
  if (q.type === "mcq") return <span>{LETTERS[value]}) <RichText text={(q.options || [])[value]} /></span>;
  if (q.type === "tf") return <span>{value.choice == null ? "—" : value.choice ? "صح" : "خطأ"}{value.correction ? ` · التصحيح: ${value.correction}` : ""}</span>;
  if (q.type === "match") return <span>{(q.pairs || q.lefts || []).map((p, i) => `${i + 1}← ${value[i] || "؟"}`).join(" · ")}</span>;
  return <RichText text={String(value)} className="whitespace-pre-wrap" />;
}
