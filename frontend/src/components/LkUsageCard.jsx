import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { Icon } from "@/components/Icon";

export function LkUsageCard() {
  const qc = useQueryClient();
  const [edit, setEdit] = useState(null);
  const { data: u } = useQuery({ queryKey: ["lk-usage"], queryFn: () => api.get("/admin/lk-usage").then((r) => r.data), refetchInterval: 60_000 });
  if (!u) return null;
  const warn = u.pct >= 80;
  const save = async () => {
    try {
      await api.put("/admin/lk-usage", { limit: Number(edit) });
      setEdit(null);
      qc.invalidateQueries({ queryKey: ["lk-usage"] });
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className={`card rounded-[26px] p-5 flex flex-col gap-3 ${warn ? "ring-2 ring-[#E5484D]" : ""}`} data-testid="lk-usage-card">
      <div className="flex items-center justify-between">
        <span className="font-extrabold flex items-center gap-2"><Icon name="video" size={18} />دقائق البث (LiveKit) · {u.month}</span>
        <span className={`chip ${u.enabled ? "chip-mint" : "chip-gray"}`}>{u.enabled ? "مفعّل" : "غير مربوط"}</span>
      </div>
      <div className="flex items-end gap-2"><span className="text-3xl font-extrabold" data-testid="lk-minutes">{u.minutes.toLocaleString("ar")}</span><span className="text-[#5B6660] pb-1">من {u.limit.toLocaleString("ar")} دقيقة مشارك</span></div>
      <div className="h-3 rounded-full bg-[#EEF3F0] overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.min(100, u.pct)}%`, background: warn ? "#E5484D" : "linear-gradient(90deg, #0B5E45, #16A37A)" }} /></div>
      {warn && <div className="rounded-xl bg-[#FDECEA] text-[#7A1D14] text-sm font-bold px-3 py-2" data-testid="lk-warning">اقترب الاستهلاك من الحد الشهري ({u.pct}%)</div>}
      <div className="flex items-center justify-between text-xs text-[#5B6660]">
        <span>تقدير المنصة: عدد المتصلين بالغرفة كل دقيقة</span>
        {edit === null ? <button type="button" className="btn btn-white py-1 px-3 text-xs" onClick={() => setEdit(u.limit)} data-testid="lk-limit-edit">تعديل الحد</button>
          : <span className="flex gap-1.5"><input type="number" className="field w-28 py-1" value={edit} onChange={(e) => setEdit(e.target.value)} data-testid="lk-limit-input" /><button type="button" className="btn btn-primary py-1 px-3 text-xs" onClick={save} data-testid="lk-limit-save">حفظ</button></span>}
      </div>
    </div>
  );
}
