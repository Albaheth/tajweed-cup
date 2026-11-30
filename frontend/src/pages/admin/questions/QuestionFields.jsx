import { useState } from "react";
import { LETTERS, TYPE_LABEL } from "@/lib/fmt";
import { RichText } from "@/components/RichText";
import { Icon } from "@/components/Icon";

export const EMPTY_Q = (type = "mcq") => ({ type, text: "", options: type === "mcq" ? ["", "", "", ""] : [], answer: null, accepted: [], pairs: type === "match" ? [{ left: "", right: "" }, { left: "", right: "" }] : [], correction: "", model_answer: "", criteria: "", explanation: "", points: null, time: null, category: "" });

export function qIssues(q) {
  const out = [];
  if (!q.text?.trim()) out.push("نص السؤال فارغ");
  if (q.type === "mcq") {
    if ((q.options || []).filter((o) => o.trim()).length < 2) out.push("يلزم خياران على الأقل");
    if (!Number.isInteger(q.answer) || !q.options[q.answer]?.trim()) out.push("لم تُحدَّد الإجابة · اضغط الخيار الصحيح");
  }
  if (q.type === "tf" && typeof q.answer !== "boolean") out.push("لم تُحدَّد الإجابة (صح / خطأ)");
  if (q.type === "fill" && !(q.accepted || []).length) out.push("لم تُحدَّد الإجابات المقبولة");
  if (q.type === "match" && (q.pairs || []).filter((p) => p.left?.trim() && p.right?.trim()).length < 2) out.push("يلزم زوجان مكتملان على الأقل");
  return out;
}

const Small = ({ label, children }) => <label className="label text-[13px]">{label}{children}</label>;

function AcceptedInput({ q, set, tid }) {
  const [raw, setRaw] = useState((q.accepted || []).join(" / "));
  return <Small label="الإجابات المقبولة (افصل بـ /)"><input className="field h-10" value={raw} onChange={(e) => { setRaw(e.target.value); set({ accepted: e.target.value.split("/").map((x) => x.trim()).filter(Boolean) }); }} data-testid={`${tid}-accepted`} /></Small>;
}

function TypeFields({ q, set, tid }) {
  if (q.type === "mcq") {
    const opts = q.options || [];
    return (
      <div className="grid grid-cols-2 gap-2">
        {opts.map((o, i) => {
          const on = q.answer === i;
          return (
            <div key={i} className="flex items-center gap-1.5 rounded-xl p-1.5" style={{ background: on ? "linear-gradient(135deg, #0B5E45, #16A37A)" : "#fff", border: on ? "none" : "1px dashed #C9962E" }}>
              <button type="button" onClick={() => set({ answer: i })} className="w-8 h-8 rounded-lg border-0 cursor-pointer font-bold shrink-0" style={{ background: on ? "rgba(255,255,255,.2)" : "#FBF1DA", color: on ? "#fff" : "#6B5320" }} data-testid={`${tid}-opt-${i}-select`} title="الإجابة الصحيحة">{LETTERS[i] || i + 1}</button>
              <input className="flex-1 min-w-0 bg-transparent border-0 outline-none text-sm py-1" style={{ color: on ? "#fff" : undefined }} value={o} onChange={(e) => set({ options: opts.map((x, j) => (j === i ? e.target.value : x)) })} data-testid={`${tid}-opt-${i}`} />
              {opts.length > 2 && <button type="button" aria-label="حذف الخيار" className="bg-transparent border-0 cursor-pointer" style={{ color: on ? "#fff" : "#B42318" }} onClick={() => set({ options: opts.filter((_, j) => j !== i), answer: q.answer === i ? null : q.answer > i ? q.answer - 1 : q.answer })}><Icon name="x" size={14} /></button>}
            </div>
          );
        })}
        {opts.length < 5 && <button type="button" className="btn btn-white py-1.5 text-sm" onClick={() => set({ options: [...opts, ""] })} data-testid={`${tid}-add-opt`}>+ خيار</button>}
      </div>
    );
  }
  if (q.type === "tf") {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex gap-2">
          {[[true, "صح"], [false, "خطأ"]].map(([v, l]) => (
            <button key={l} type="button" onClick={() => set({ answer: v })} data-testid={`${tid}-tf-${v}`} className="btn py-2 px-5 text-sm" style={q.answer === v ? { background: "linear-gradient(135deg, #0B5E45, #16A37A)", color: "#fff" } : { background: "#fff", border: "1px dashed #C9962E" }}>{l}</button>
          ))}
        </div>
        {q.answer === false && <Small label="التصحيح (يعتمده المحكّم يدوياً)"><input className="field h-10" value={q.correction} onChange={(e) => set({ correction: e.target.value })} data-testid={`${tid}-correction`} /></Small>}
      </div>
    );
  }
  if (q.type === "fill") {
    return <AcceptedInput q={q} set={set} tid={tid} />;
  }
  if (q.type === "match") {
    const pairs = q.pairs || [];
    const upd = (i, k, v) => set({ pairs: pairs.map((p, j) => (j === i ? { ...p, [k]: v } : p)) });
    return (
      <div className="flex flex-col gap-1.5">
        {pairs.map((p, i) => (
          <div key={i} className="flex items-center gap-2">
            <input className="field h-10" value={p.left} onChange={(e) => upd(i, "left", e.target.value)} data-testid={`${tid}-pair-${i}-left`} />
            <span className="text-[#C9962E] font-bold">=</span>
            <input className="field h-10" value={p.right} onChange={(e) => upd(i, "right", e.target.value)} data-testid={`${tid}-pair-${i}-right`} />
            {pairs.length > 2 && <button type="button" aria-label="حذف" className="bg-transparent border-0 cursor-pointer text-[#B42318]" onClick={() => set({ pairs: pairs.filter((_, j) => j !== i) })}><Icon name="x" size={14} /></button>}
          </div>
        ))}
        <button type="button" className="btn btn-white py-1.5 text-sm self-start" onClick={() => set({ pairs: [...pairs, { left: "", right: "" }] })} data-testid={`${tid}-add-pair`}>+ زوج</button>
      </div>
    );
  }
  if (q.type === "essay") return <Small label="الإجابة النموذجية (للجنة فقط)"><textarea rows={2} className="field" value={q.model_answer} onChange={(e) => set({ model_answer: e.target.value })} data-testid={`${tid}-model`} /></Small>;
  return <Small label="معايير التقييم (اختياري)"><textarea rows={2} className="field" value={q.criteria} onChange={(e) => set({ criteria: e.target.value })} data-testid={`${tid}-criteria`} /></Small>;
}

export function QuestionFields({ q, onChange, tid = "q", showType = false }) {
  const set = (patch) => onChange({ ...q, ...patch });
  return (
    <div className="flex flex-col gap-3">
      {showType && (
        <Small label="النوع">
          <select className="field h-10" value={q.type} onChange={(e) => onChange({ ...EMPTY_Q(e.target.value), text: q.text, points: q.points, time: q.time, category: q.category })} data-testid={`${tid}-type`}>
            {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Small>
      )}
      <Small label="نص السؤال: ما بين ( ) آية بالخط العثماني، وما بين ** ** موضع مهم يُخط تحته"><textarea rows={2} className="field" value={q.text} onChange={(e) => set({ text: e.target.value })} data-testid={`${tid}-text`} /></Small>
      {q.text && <div className="rounded-xl bg-white px-3 py-2 font-bold text-[17px]" data-testid={`${tid}-preview`}><RichText text={q.text} /></div>}
      <TypeFields q={q} set={set} tid={tid} />
      <div className="grid grid-cols-[110px_110px_1fr] gap-2">
        <Small label="النقاط"><input type="number" step="0.5" className="field h-10" value={q.points ?? ""} placeholder="افتراضي" onChange={(e) => set({ points: e.target.value === "" ? null : Number(e.target.value) })} data-testid={`${tid}-points`} /></Small>
        <Small label="الزمن (ث)"><input type="number" className="field h-10" value={q.time ?? ""} placeholder="افتراضي" onChange={(e) => set({ time: e.target.value === "" ? null : Number(e.target.value) })} data-testid={`${tid}-time`} /></Small>
        <Small label="التصنيف"><input className="field h-10" value={q.category} placeholder="مثل: النون الساكنة، المدود" onChange={(e) => set({ category: e.target.value })} data-testid={`${tid}-category`} /></Small>
      </div>
      <Small label="الإيضاح (يظهر بعد السؤال)"><input className="field h-10" value={q.explanation} onChange={(e) => set({ explanation: e.target.value })} data-testid={`${tid}-explanation`} /></Small>
    </div>
  );
}
