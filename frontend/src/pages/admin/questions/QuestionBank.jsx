import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PieChart, Pie, Cell } from "recharts";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { TYPE_LABEL, TYPE_COLOR, GRADS, fmtDateTime } from "@/lib/fmt";
import { PageHeader } from "@/components/DashLayout";
import { Icon } from "@/components/Icon";
import { Tile, AnimatedNumber } from "@/components/Brand";
import { RichText } from "@/components/RichText";
import { Modal } from "@/components/Modal";
import { QuestionFields, EMPTY_Q, qIssues } from "./QuestionFields";

function EditDialog({ q, onClose }) {
  const qc = useQueryClient();
  const [v, setV] = useState(q.id ? q : EMPTY_Q());
  const issues = qIssues(v);
  const save = async () => {
    try {
      if (q.id) await api.put(`/questions/${q.id}`, v); else await api.post("/questions", v);
      toast.success("تم حفظ السؤال");
      qc.invalidateQueries({ queryKey: ["questions"] });
      onClose();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async () => {
    if (!window.confirm("حذف السؤال من البنك؟ يبقى سجل استخدامه محفوظاً.")) return;
    await api.delete(`/questions/${q.id}`);
    qc.invalidateQueries({ queryKey: ["questions"] });
    onClose();
  };
  return (
    <Modal open onClose={onClose} width={820} title={q.id ? `تعديل السؤال ${q.number}` : "إضافة سؤال يدوياً"} testId="question-edit-modal">
      <QuestionFields q={v} onChange={setV} tid="edit" showType={!q.id} />
      {q.usage?.length > 0 && <div className="text-xs text-[#5B6660]">سجل الاستخدام: {q.usage.map((u) => `${u.label} (${fmtDateTime(u.at)})`).join(" · ")}</div>}
      {issues.length > 0 && <div className="text-sm text-[#6B5320] bg-[#FBF1DA] rounded-xl px-3 py-2">{issues.join(" · ")}</div>}
      <div className="flex gap-2">
        <button type="button" className="btn btn-primary" disabled={issues.length > 0} onClick={save} data-testid="question-save-button">حفظ</button>
        {q.id && <button type="button" className="btn btn-danger mr-auto" onClick={remove} data-testid="question-delete-button"><Icon name="trash" size={16} />حذف</button>}
      </div>
    </Modal>
  );
}

function AssignDialog({ q, onClose }) {
  const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ["eligibility", q.id], queryFn: () => api.get(`/questions/${q.id}/eligibility`).then((r) => r.data) });
  const assign = async (m) => {
    try {
      await api.post(`/matches/${m.id}/questions`, { question_id: q.id });
      toast.success(`أُسند السؤال إلى ${m.label}`);
      qc.invalidateQueries();
      onClose();
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Modal open onClose={onClose} width={720} title={`استدعاء السؤال ${q.number} للمباراة`} sub="تُطبَّق قاعدة «وضع استخدام الأسئلة» مع مراعاة المباريات المتزامنة" testId="assign-modal">
      <div className="flex flex-col gap-2 max-h-[55vh] overflow-y-auto">
        {data.map((m) => (
          <div key={m.id} className="flex items-center gap-3 bg-[#F7F9F8] rounded-xl px-3 py-2.5" data-testid={`assign-match-${m.id}`}>
            <span className="chip chip-mint">ج{m.round}</span>
            <span className="flex-1"><span className="block font-bold">{m.label}</span><span className="text-xs text-[#5B6660]">{fmtDateTime(m.scheduled_at)} · {m.count} أسئلة</span></span>
            {m.reason ? <span className="chip chip-cream" data-testid={`assign-reason-${m.id}`}>{m.reason}</span>
              : <button type="button" className="btn btn-primary py-1.5 px-4 text-sm" onClick={() => assign(m)} data-testid={`assign-btn-${m.id}`}>إسناد</button>}
          </div>
        ))}
        {!data.length && <div className="text-[#5B6660] text-sm">لا توجد مباريات مجدولة</div>}
      </div>
    </Modal>
  );
}

const statusText = (q) => (q.usage?.length ? `مستخدم · ${q.usage.map((u) => u.label).join("، ")}` : q.assigned?.length ? `مُسند · ${q.assigned.map((a) => a.label).join("، ")}` : "غير مستخدم");

function BulkBar({ ids, clear }) {
  const qc = useQueryClient();
  const [points, setPoints] = useState("");
  const [cat, setCat] = useState("");
  const run = async (action, value) => {
    if (action === "delete" && !window.confirm(`حذف ${ids.length} سؤال؟`)) return;
    try {
      await api.post("/questions/bulk", { ids, action, value });
      toast.success("تم التعديل الجماعي");
      qc.invalidateQueries({ queryKey: ["questions"] });
      clear();
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="flex items-center gap-3 rounded-2xl px-4 py-3 text-white" style={{ background: GRADS[0] }} data-testid="bulk-bar">
      <span className="font-bold">{ids.length} محدد</span>
      <input type="number" step="0.5" className="field h-10 w-28 bg-white" placeholder="النقاط" value={points} onChange={(e) => setPoints(e.target.value)} data-testid="bulk-points-input" />
      <button type="button" className="btn btn-gold py-2 text-sm" disabled={!points} onClick={() => run("points", Number(points))} data-testid="bulk-points-apply">تغيير النقاط</button>
      <input className="field h-10 w-48 bg-white" placeholder="التصنيف" value={cat} onChange={(e) => setCat(e.target.value)} data-testid="bulk-category-input" />
      <button type="button" className="btn btn-gold py-2 text-sm" disabled={!cat} onClick={() => run("category", cat)} data-testid="bulk-category-apply">تغيير التصنيف</button>
      <button type="button" className="btn btn-danger py-2 text-sm mr-auto" onClick={() => run("delete")} data-testid="bulk-delete">حذف</button>
      <button type="button" className="bg-transparent border-0 text-white cursor-pointer" onClick={clear} aria-label="إلغاء التحديد"><Icon name="x" /></button>
    </div>
  );
}

function Stats({ s }) {
  const pie = Object.entries(s?.by_type || {}).map(([k, v]) => ({ k, v }));
  return (
    <div className="flex gap-[18px]">
      {[["الإجمالي", s?.total, "book", GRADS[0]], ["غير المستخدم", s?.unused, "check", GRADS[1]], ["المستخدم", s?.used, "chart", GRADS[2]]].map(([l, v, ic, g]) => (
        <div key={l} className="flex-1 card rounded-[24px] px-[22px] py-5 flex items-center gap-4"><Tile grad={g} size={52} radius={16}><Icon name={ic} size={24} color="#fff" /></Tile>
          <span><span className="block text-[34px] font-extrabold leading-tight" data-testid={`qstat-${ic}`}><AnimatedNumber value={v || 0} /></span><span className="text-sm text-[#5B6660]">{l}</span></span></div>
      ))}
      <div className="w-[380px] card rounded-[24px] px-5 py-3 flex items-center gap-4" data-testid="types-pie">
        <PieChart width={96} height={96}><Pie data={pie} dataKey="v" innerRadius={28} outerRadius={46} stroke="none">{pie.map((p) => <Cell key={p.k} fill={TYPE_COLOR[p.k]} />)}</Pie></PieChart>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs flex-1">{pie.map((p) => <span key={p.k} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: TYPE_COLOR[p.k] }} />{TYPE_LABEL[p.k]} <b>{p.v}</b></span>)}</div>
      </div>
    </div>
  );
}

export default function QuestionBank() {
  const nav = useNavigate();
  const fileRef = useRef(null);
  const [f, setF] = useState({ search: "", type: "", status: "all" });
  const [sel, setSel] = useState([]);
  const [edit, setEdit] = useState(null);
  const [assign, setAssign] = useState(null);
  const { data } = useQuery({ queryKey: ["questions", f], queryFn: () => api.get("/questions", { params: f }).then((r) => r.data) });
  const items = data?.items || [];
  const toggle = (id) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  const exportX = async () => {
    const res = await api.get("/questions/export", { responseType: "blob" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(res.data);
    a.download = "question-bank.xlsx";
    a.click();
  };
  const importX = async (file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    try {
      const { data: r } = await api.post("/questions/import", fd);
      nav("/admin/questions/paste", { state: { items: r.items } });
    } catch (e) { toast.error(errMsg(e)); }
    fileRef.current.value = "";
  };
  return (
    <>
      <PageHeader title="بنك الأسئلة" sub="كل الأسئلة في مكان واحد، مع ما استُخدم منها وما بقي" actions={<>
        <button type="button" className="btn btn-white" onClick={() => fileRef.current?.click()} data-testid="import-excel-button"><Icon name="upload" size={18} />استيراد Excel</button>
        <button type="button" className="btn btn-white" onClick={() => exportX().catch((e) => toast.error(errMsg(e)))} data-testid="export-excel-button"><Icon name="upload" size={18} className="rotate-180" />تصدير Excel</button>
        <button type="button" className="btn btn-white" onClick={() => setEdit({})} data-testid="add-question-button">+ إضافة سؤال يدوياً</button>
        <button type="button" className="btn btn-primary" onClick={() => nav("/admin/questions/paste")} data-testid="bulk-paste-button"><Icon name="list" size={18} />لصق أسئلة دفعة واحدة</button>
        <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => importX(e.target.files?.[0])} data-testid="import-excel-input" />
      </>} />
      <Stats s={data?.stats} />
      <section className="card rounded-[28px] px-6 py-5 flex flex-col gap-4">
        <div className="flex gap-3">
          <div className="relative flex-1"><input className="field pr-11" placeholder="بحث في نص السؤال أو التصنيف أو الرقم" value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} data-testid="question-search" /><span className="absolute right-4 top-1/2 -translate-y-1/2 text-[#5B6660]"><Icon name="search" size={18} /></span></div>
          <select className="field w-52" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} data-testid="question-type-filter"><option value="">كل الأنواع</option>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select className="field w-44" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} data-testid="question-status-filter"><option value="all">الكل</option><option value="unused">غير المستخدم</option><option value="used">المستخدم</option></select>
        </div>
        {sel.length > 0 && <BulkBar ids={sel} clear={() => setSel([])} />}
        <table className="w-full border-collapse text-[15px]" data-testid="questions-table">
          <thead><tr className="text-[#5B6660] text-sm">
            <th className="p-3 w-10"><input type="checkbox" checked={items.length > 0 && sel.length === items.length} onChange={(e) => setSel(e.target.checked ? items.map((q) => q.id) : [])} data-testid="select-all-questions" /></th>
            {["الرقم", "السؤال", "النوع", "النقاط", "الحالة", ""].map((h, i) => <th key={i} className="text-right font-medium p-3">{h}</th>)}
          </tr></thead>
          <tbody>
            {items.map((q) => (
              <tr key={q.id} className="border-t border-[#F0F3F1]" data-testid={`question-row-${q.number}`}>
                <td className="p-3"><input type="checkbox" checked={sel.includes(q.id)} onChange={() => toggle(q.id)} data-testid={`select-question-${q.number}`} /></td>
                <td className="p-3 font-bold text-[#0B5E45]">{q.number}</td>
                <td className="p-3 max-w-[460px]"><RichText as="div" text={q.text} className="line-clamp-2" />{q.category && <span className="text-xs text-[#8A6216]">{q.category}</span>}</td>
                <td className="p-3"><span className="chip" style={{ background: `${TYPE_COLOR[q.type]}1F`, color: TYPE_COLOR[q.type] }}>{TYPE_LABEL[q.type]}</span></td>
                <td className="p-3">{q.points}</td>
                <td className="p-3 text-sm max-w-[240px]"><span className={`chip ${q.usage?.length ? "chip-gray" : q.assigned?.length ? "chip-cream" : "chip-mint"} whitespace-normal`}>{statusText(q)}</span></td>
                <td className="p-3"><div className="flex gap-1.5 justify-end">
                  <button type="button" className="btn btn-soft py-1.5 px-3 text-sm" onClick={() => setEdit(q)} data-testid={`edit-question-${q.number}`}>تعديل</button>
                  <button type="button" className="btn btn-white py-1.5 px-3 text-sm whitespace-nowrap" onClick={() => setAssign(q)} data-testid={`assign-question-${q.number}`}>استدعاء للمباراة</button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!items.length && <div className="text-center text-[#5B6660] py-8">لا توجد أسئلة مطابقة</div>}
      </section>
      {edit && <EditDialog q={edit} onClose={() => setEdit(null)} />}
      {assign && <AssignDialog q={assign} onClose={() => setAssign(null)} />}
    </>
  );
}
