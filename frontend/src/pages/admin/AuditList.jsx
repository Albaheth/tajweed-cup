import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { fmtDate, fmtTime } from "@/lib/fmt";
import { Icon } from "@/components/Icon";

const LABELS = { students: "الطالبان", supervisor_name: "المعلم المشرف", supervisor_phone: "رقم التواصل", password: "كلمة المرور" };
const show = (v) => (Array.isArray(v) ? v.map((s) => s.name || "—").join(" و ") : v || "—");

export const AuditChanges = ({ changes }) => (
  <div className="flex flex-col gap-1.5">
    {Object.entries(changes || {}).map(([k, v]) => (
      <div key={k} className="text-sm"><b>{LABELS[k] || k}:</b> <span className="line-through text-[#8A938E]">{show(v.old)}</span> ← <span className="text-[#0B5E45] font-semibold">{show(v.new)}</span></div>
    ))}
  </div>
);

export const RevertButton = ({ audit, onDone }) => {
  const qc = useQueryClient();
  if (!audit?.revertible) return null;
  if (audit.reverted) return <span className="chip chip-gray">تم التراجع</span>;
  const revert = async () => {
    try {
      await api.post(`/audit/${audit.id}/revert`);
      toast.success("تم التراجع عن التعديل");
      qc.invalidateQueries();
      onDone?.();
    } catch (e) { toast.error(errMsg(e)); }
  };
  return <button type="button" className="btn btn-danger py-2 px-4 text-sm" onClick={revert} data-testid={`revert-audit-${audit.id}`}><Icon name="undo" size={16} />تراجع عن التعديل</button>;
};

export function AuditList({ schoolId }) {
  const { data = [] } = useQuery({ queryKey: ["audit", schoolId], queryFn: () => api.get("/audit", { params: { school_id: schoolId } }).then((r) => r.data) });
  if (!data.length) return null;
  return (
    <div className="border-t border-[#F0F3F1] pt-4" data-testid="audit-list">
      <div className="font-bold mb-2">سجل تعديلات المدرسة</div>
      <div className="flex flex-col gap-2 max-h-56 overflow-y-auto">
        {data.map((a) => (
          <div key={a.id} className="bg-[#F7F9F8] rounded-xl p-3 flex items-start justify-between gap-3">
            <div><div className="text-xs text-[#5B6660] mb-1">{a.actor} · {fmtDate(a.created_at)} · {fmtTime(a.created_at)}</div><AuditChanges changes={a.changes} /></div>
            <RevertButton audit={a} />
          </div>
        ))}
      </div>
    </div>
  );
}
