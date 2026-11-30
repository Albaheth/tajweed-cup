import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { TYPE_LABEL } from "@/lib/fmt";
import { PageHeader } from "@/components/DashLayout";
import { Icon } from "@/components/Icon";
import { QuestionFields, qIssues } from "./QuestionFields";

const SAMPLES = {
  mcq: "1- المد الذي سببه الهمز ويمد 4 أو 5 وجوبا هو:\nأ. المتصل   ب. المنفصل   ج. العارض للسكون   د. اللين\nالإجابة: أ\n\n2- حكم **النون الساكنة** في قوله تعالى (مِنْ خَوْفٍ):\nأ- إظهار حلقي\nب- إخفاء\nج- إقلاب\nالإجابة: أ [2 نقطة] [90 ث]",
  tf: "1- حكم النون في (مِن رَّبِّهِمْ) إدغام بغنة.\nالإجابة: خطأ\nالتصحيح: إدغام بلا غنة",
  fill: "1- يُمد المد اللازم ...... حركات.\nالإجابة: ست / 6",
  match: "1- صل كل حكم بمثاله:\nإظهار حلقي = (مِنْ خَوْفٍ)\nإخفاء حقيقي = (مِن شَرِّ)\nإدغام بغنة = (فَمَن يَعْمَلْ)",
  essay: "1- عرّف الإخفاء الحقيقي واذكر مثالاً.\nالإجابة النموذجية: النطق بالنون بين الإظهار والإدغام مع الغنة، مثل (مِن شَرِّ)",
  oral: "1- اقرأ سورة الإخلاص مع مراعاة أحكام التجويد.\nمعايير التقييم: القلقلة في (أَحَدٌ) عند الوقف، والمد العارض للسكون",
};
const RULES = {
  mcq: "الخيارات «أ. ب. ج. د.» في سطر واحد أو أسطر منفصلة، والإجابة في سطر «الإجابة: أ»",
  tf: "«الإجابة: صح» أو «الإجابة: خطأ»، وسطر اختياري «التصحيح: ...»",
  fill: "الفراغ نقاط متتالية «......»، و«الإجابة: ست / 6» (المقبولة مفصولة بـ /)",
  match: "سطر عنوان ثم أزواج «الحكم = المثال» (ويُقبل | أو ←)",
  essay: "«الإجابة النموذجية: ...» (اختياري)",
  oral: "نص التكليف، و«معايير التقييم: ...» (اختياري)",
};

const Steps = ({ step }) => (
  <div className="flex items-center gap-1.5 text-[13px] font-bold">
    {["1 النوع", "2 اللصق", "3 المراجعة والاعتماد"].map((s, i) => (
      <span key={s} className="flex items-center gap-1.5">
        {i > 0 && <span className="w-[18px] h-0.5" style={{ background: i < step ? "#16A37A" : "#E3E8E5" }} />}
        <span className="px-3 py-1 rounded-full" style={i + 1 === step ? { background: "linear-gradient(135deg, #F0CF7A, #C9962E)" } : { background: "#E3F4EC", color: "#0B5E45" }}>{s}</span>
      </span>
    ))}
  </div>
);

function PreviewCard({ q, i, onChange, onRemove }) {
  const issues = qIssues(q);
  const ok = !issues.length;
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.04 }}
      className="rounded-[20px] p-4 flex flex-col gap-2" style={{ background: ok ? "#F2FAF6" : "#FFF8E6", boxShadow: `inset 0 0 0 1.5px ${ok ? "#BFE5D3" : "#F0CF7A"}` }} data-testid={`preview-card-${i}`}>
      <div className="flex justify-between items-center text-xs font-bold">
        <span style={{ color: ok ? "#0B5E45" : "#6B5320" }} data-testid={`preview-status-${i}`}>سؤال {i + 1} · {ok ? "جاهز" : issues.join(" · ")}{q.ai && " · حُلِّل بالذكاء الاصطناعي"}</span>
        <button type="button" className="bg-transparent border-0 cursor-pointer text-[#B42318] flex items-center gap-1" onClick={onRemove} data-testid={`preview-remove-${i}`}><Icon name="trash" size={14} />استبعاد</button>
      </div>
      {q.duplicate && <div className="text-xs rounded-lg px-3 py-2 bg-[#FDECEA] text-[#B42318]" data-testid={`preview-duplicate-${i}`}>تنبيه تكرار: {q.duplicate.in_bank ? `يشبه السؤال رقم ${q.duplicate.number} في البنك` : q.duplicate.text} ({Math.round(q.duplicate.ratio * 100)}%)</div>}
      <QuestionFields q={q} onChange={onChange} tid={`p${i}`} />
    </motion.div>
  );
}

export default function BulkPaste() {
  const loc = useLocation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const imported = loc.state?.items;
  const [type, setType] = useState(imported?.[0]?.type || "mcq");
  const [text, setText] = useState("");
  const [items, setItems] = useState(imported || null);
  const [unparsed, setUnparsed] = useState([]);
  const [busy, setBusy] = useState(false);
  const step = items ? 3 : text ? 2 : 1;
  const parse = async (force_ai = false) => {
    setBusy(true);
    try {
      const { data } = await api.post("/questions/parse", { type, text, force_ai });
      setItems(data.items);
      setUnparsed(data.unparsed);
      if (data.ai_error) toast.error(data.ai_error);
      if (!data.items.length) toast.error("لم يُفهم أي سؤال، راجع الصيغة");
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const save = async () => {
    try {
      const { data } = await api.post("/questions/batch", { items });
      toast.success(`حُفظ ${data.saved} سؤال في البنك`);
      qc.invalidateQueries({ queryKey: ["questions"] });
      nav("/admin/questions");
    } catch (e) { toast.error(errMsg(e)); }
  };
  const ready = items?.length && items.every((q) => !qIssues(q).length);
  return (
    <>
      <PageHeader title="لصق أسئلة دفعة واحدة" sub={imported ? "مراجعة الأسئلة المستوردة من Excel قبل الحفظ" : "كل دفعة من نوع واحد فقط"} actions={<Steps step={step} />} />
      {!imported && (
        <section className="card rounded-[28px] px-6 py-5 flex flex-col gap-4">
          <div className="flex gap-2 flex-wrap">
            {Object.entries(TYPE_LABEL).map(([k, v]) => (
              <button key={k} type="button" onClick={() => { setType(k); setItems(null); }} data-testid={`paste-type-${k}`} className="rounded-full px-4 py-2 text-sm border-0 cursor-pointer transition-colors"
                style={type === k ? { background: "linear-gradient(135deg, #0B5E45, #16A37A)", color: "#fff", fontWeight: 700 } : { background: "#F1F4F2" }}>{v}</button>
            ))}
          </div>
          <div className="text-sm text-[#5B6660] bg-[#F7F9F8] rounded-xl px-4 py-3 leading-relaxed">
            يبدأ السؤال برقم ثم شرطة أو قوس أو نقطة («1-» أو «1)» أو «1.»)، ويفصل بين الأسئلة سطر فارغ، واختيارياً [2 نقطة] و[90 ث]. <b>{TYPE_LABEL[type]}:</b> {RULES[type]}
            <div className="mt-1.5">ما بين <b>( )</b> يظهر آيةً بالخط العثماني بين قوسي ﴿ ﴾، وما بين <b>** **</b> يظهر <span className="qmark">بخط تحته وبنط أكبر</span>.</div>
          </div>
          <label className="label">النص كما صاغه المعلمون
            <textarea rows={9} className="field leading-[1.9]" value={text} onChange={(e) => { setText(e.target.value); setItems(null); }} data-testid="paste-textarea" />
          </label>
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary" disabled={!text.trim() || busy} onClick={() => parse(false)} data-testid="parse-button">{busy ? "جارٍ التحليل…" : "تحليل النص"}</button>
            <button type="button" className="btn btn-white" disabled={!text.trim() || busy} onClick={() => parse(true)} data-testid="parse-ai-button">تحليل بالذكاء الاصطناعي</button>
            <button type="button" className="btn btn-soft mr-auto" onClick={() => { setText(SAMPLES[type]); setItems(null); }} data-testid="insert-sample-button">إدراج مثال</button>
          </div>
        </section>
      )}
      {items && (
        <section className="flex flex-col gap-3">
          <div className="flex justify-between items-center">
            <div className="text-lg font-extrabold" data-testid="preview-count">ما فهمته المنصة · {items.length} سؤال</div>
            <button type="button" className="btn btn-gold" disabled={!ready} onClick={save} data-testid="approve-save-button"><Icon name="check" size={18} />اعتماد وحفظ الأسئلة</button>
          </div>
          {unparsed.length > 0 && <div className="rounded-xl bg-[#FDECEA] text-[#B42318] text-sm p-3" data-testid="unparsed-blocks">لم تُفهم {unparsed.length} أجزاء: {unparsed.map((u) => u.slice(0, 40)).join(" · ")}</div>}
          {!ready && items.length > 0 && <div className="text-sm text-[#6B5320]">أكمل البطاقات الذهبية (اضغط الخيار الصحيح أو أكمل الحقول) أو استبعدها قبل الاعتماد.</div>}
          <div className="grid grid-cols-2 gap-3">
            {items.map((q, i) => <PreviewCard key={i} q={q} i={i} onChange={(v) => setItems(items.map((x, j) => (j === i ? v : x)))} onRemove={() => setItems(items.filter((_, j) => j !== i))} />)}
          </div>
        </section>
      )}
    </>
  );
}
