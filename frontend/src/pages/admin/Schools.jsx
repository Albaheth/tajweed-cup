import { useState } from "react";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/DashLayout";
import { SchoolBadge } from "@/components/Brand";
import { Icon } from "@/components/Icon";
import { SchoolForm } from "./SchoolForm";

export const SchoolCard = ({ s, i, onEdit }) => (
  <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} className="card rounded-[22px] p-4" data-testid={`school-card-${s.id}`}>
    <div className="flex items-center gap-2.5">
      <SchoolBadge school={s} idx={i} size={42} />
      <span className="min-w-0"><span className="block font-bold truncate">{s.name}</span><span className="text-[13px] text-[#5B6660]">{s.governorate}{s.active === false && <span className="chip chip-red mr-1.5">معطّلة</span>}{s.withdrawn && <span className="chip chip-red mr-1.5" data-testid={`school-withdrawn-${s.id}`}>منسحبة</span>}</span></span>
    </div>
    <div className="flex justify-between items-center mt-3 bg-[#F7F9F8] rounded-xl px-2.5 py-1.5">
      <span className="text-[13px]" dir="ltr">{s.username}</span>
      <button type="button" onClick={() => onEdit(s)} className="text-[13px] font-bold text-[#0B5E45] bg-transparent border-0 cursor-pointer" data-testid={`school-edit-${s.id}`}>تعديل</button>
    </div>
  </motion.div>
);

export const AddSchoolCard = ({ onClick }) => (
  <button type="button" onClick={onClick} data-testid="add-school-button" className="min-h-[118px] rounded-[22px] text-[#0B5E45] font-extrabold cursor-pointer flex flex-col items-center justify-center gap-1.5 transition-colors hover:bg-[#E3F4EC]" style={{ border: "2px dashed #16A37A", background: "#F2FAF6" }}>
    <span className="tile w-10 h-10 rounded-xl text-2xl" style={{ background: "linear-gradient(135deg, #0B5E45, #16A37A)" }}><Icon name="plus" color="#fff" width={2.4} /></span>إضافة مدرسة
  </button>
);

export function useSchoolEditor() {
  const [state, setState] = useState({ open: false, school: null });
  const el = <SchoolForm open={state.open} school={state.school} onClose={() => setState({ open: false, school: null })} />;
  return { el, edit: (school) => setState({ open: true, school }), add: () => setState({ open: true, school: null }) };
}

export default function Schools() {
  const { data = [] } = useQuery({ queryKey: ["schools"], queryFn: () => api.get("/schools").then((r) => r.data) });
  const ed = useSchoolEditor();
  return (
    <>
      <PageHeader title={`المدارس المشاركة · ${data.length}`} sub="لا حدّ لعدد المدارس، وتُنشأ بيانات الدخول عند الإضافة"
        actions={<a href="/print/cards" target="_blank" rel="noreferrer" className="btn btn-white" data-testid="print-cards-button"><Icon name="print" />طباعة بطاقات الدخول</a>} />
      <div className="grid grid-cols-5 gap-3.5">
        {data.map((s, i) => <SchoolCard key={s.id} s={s} i={i} onEdit={ed.edit} />)}
        <AddSchoolCard onClick={ed.add} />
      </div>
      <div className="card p-2">
        <table className="w-full text-sm border-collapse" data-testid="schools-table">
          <thead><tr className="text-[#5B6660]">{["المدرسة", "المحافظة", "الطالبان", "المعلم المشرف", "رقم التواصل", "اسم المستخدم"].map((h) => <th key={h} className="text-right font-medium p-3">{h}</th>)}</tr></thead>
          <tbody>
            {data.map((s) => (
              <tr key={s.id} className="border-t border-[#F0F3F1] hover:bg-[#F7F9F8] cursor-pointer" onClick={() => ed.edit(s)}>
                <td className="p-3 font-bold">{s.name}</td><td className="p-3">{s.governorate}</td><td className="p-3">{s.students?.map((x) => x.name).filter(Boolean).join(" و ") || "—"}</td>
                <td className="p-3">{s.supervisor_name || "—"}</td><td className="p-3" dir="ltr">{s.supervisor_phone || "—"}</td><td className="p-3" dir="ltr">{s.username}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ed.el}
    </>
  );
}
