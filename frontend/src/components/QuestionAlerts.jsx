import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { TYPE_LABEL } from "@/lib/fmt";
import { RichText } from "@/components/RichText";
import { Icon } from "@/components/Icon";

export function QuestionAlerts() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data } = useQuery({ queryKey: ["questions-health"], queryFn: () => api.get("/questions/health").then((r) => r.data), refetchInterval: 60_000 });
  if (!data) return null;
  const { conflicts, forecast: f } = data;
  const fix = async () => {
    setBusy(true);
    try {
      const { data: r } = await api.post("/questions/conflicts/fix");
      toast.success(`استُبدل ${r.fixed} سؤالاً${r.left ? ` · تعذّر استبدال ${r.left} لعدم وجود بديل غير مستخدم من النوع نفسه` : ""}`);
      qc.invalidateQueries();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const missing = Object.entries(f.missing).filter(([, n]) => n > 0);
  if (!conflicts.length && !missing.length) return null;
  return (
    <div className="flex flex-col gap-3" data-testid="question-alerts">
      {conflicts.length > 0 && (
        <div className="rounded-[22px] bg-[#FDECEA] text-[#7A1D14] p-4 flex flex-col gap-2" data-testid="conflicts-alert">
          <div className="flex items-center justify-between gap-3">
            <span className="font-bold flex items-center gap-2"><Icon name="shield" size={18} />تعارض في أسئلة {new Set(conflicts.map((c) => c.match_id)).size} مباراة ({conflicts.length} سؤال) بعد تغيير المواعيد أو الفرق</span>
            <span className="flex gap-2">
              <button type="button" className="btn btn-white py-2 px-3 text-sm" onClick={() => setOpen(!open)} data-testid="conflicts-toggle">{open ? "إخفاء" : "التفاصيل"}</button>
              <button type="button" className="btn btn-primary py-2 px-3 text-sm" disabled={busy} onClick={fix} data-testid="auto-replace-button"><Icon name="refresh" size={16} />استبدال تلقائي من غير المستخدم</button>
            </span>
          </div>
          {open && conflicts.map((c) => (
            <div key={`${c.match_id}-${c.question_id}`} className="bg-white/70 rounded-xl px-3 py-2 text-sm flex gap-2 items-center" data-testid={`conflict-${c.match_id}-${c.question_id}`}>
              <span className="font-bold shrink-0">{c.label}</span><span className="chip chip-gray shrink-0">{c.number ? `#${c.number}` : "—"} {TYPE_LABEL[c.type] || ""}</span>
              <RichText text={c.text} className="truncate flex-1" /><span className="shrink-0 font-semibold">{c.reason}</span>
            </div>
          ))}
        </div>
      )}
      {missing.length > 0 && (
        <div className="rounded-[22px] bg-[#FBF1DA] text-[#6B5320] p-4 text-sm leading-7" data-testid="shortage-alert">
          <b>تنبيه مسبق:</b> رصيد الأسئلة غير المستخدمة لا يكفي الجولات القادمة ({f.upcoming_matches} مباراة). ينقص: {missing.map(([t, n]) => `${TYPE_LABEL[t]} ${n}`).join(" · ")}.
          <span className="opacity-80"> (الحساب على توزيع كل مباراة: {Object.entries(f.mix).filter(([, n]) => n).map(([t, n]) => `${TYPE_LABEL[t]} ${n}`).join("، ")})</span>
        </div>
      )}
    </div>
  );
}
