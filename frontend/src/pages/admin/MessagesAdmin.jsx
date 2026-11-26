import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg, fileUrl } from "@/lib/api";
import { MSG_STATUS, fmtDate, fmtTime } from "@/lib/fmt";
import { PageHeader } from "@/components/DashLayout";
import { SchoolBadge } from "@/components/Brand";
import { RichText } from "@/components/RichText";
import { Modal } from "@/components/Modal";
import { AuditChanges, RevertButton } from "./AuditList";

const FILTERS = [["all", "الكل"], ["new", "جديد"], ["in_progress", "قيد المعالجة"], ["resolved", "تم الحل"]];

function Detail({ m }) {
  const qc = useQueryClient();
  const [reply, setReply] = useState(m.reply || "");
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    setReply(m.reply || "");
    if (!m.read) api.put(`/messages/${m.id}`, {}).then(() => qc.invalidateQueries({ queryKey: ["unread"] }));
  }, [m.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const update = async (body, ok) => {
    try {
      await api.put(`/messages/${m.id}`, body);
      toast.success(ok);
      qc.invalidateQueries();
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="card rounded-[28px] p-7 flex flex-col gap-4 sticky top-7" data-testid="message-detail">
      <div className="flex items-center gap-3">
        <SchoolBadge school={m.school} soft size={46} />
        <div className="flex-1"><div className="font-bold">{m.school?.name || "مدرسة محذوفة"}</div><div className="text-xs text-[#5B6660]">{m.type} · {fmtDate(m.created_at)} · {fmtTime(m.created_at)}</div></div>
        <select className="field w-44 h-10" value={m.status} onChange={(e) => update({ status: e.target.value }, "تم تحديث الحالة")} data-testid="message-status-select">
          {Object.entries(MSG_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>
      <div className="text-xl font-extrabold">{m.title}</div>
      {m.body && <RichText as="div" text={m.body} className="text-[15px] leading-relaxed text-[#2B332F] whitespace-pre-wrap" />}
      {m.audit && (
        <div className="rounded-2xl bg-[#FBF1DA] p-4 flex flex-col gap-3" data-testid="message-audit">
          <AuditChanges changes={m.audit.changes} />
          <RevertButton audit={m.audit} />
        </div>
      )}
      {m.images?.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          {m.images.map((p) => <button key={p} type="button" onClick={() => setPreview(p)} className="p-0 border-0 bg-transparent cursor-zoom-in" data-testid="message-image-thumb"><img src={fileUrl(p)} alt="مرفق" className="w-28 h-28 object-cover rounded-xl" /></button>)}
        </div>
      )}
      {m.kind !== "profile_change" && (
        <div className="flex flex-col gap-2 border-t border-[#F0F3F1] pt-4">
          <label className="label">رد الإدارة<textarea rows={3} className="field" value={reply} onChange={(e) => setReply(e.target.value)} data-testid="message-reply-input" /></label>
          <button type="button" className="btn btn-primary self-start" onClick={() => update({ reply }, "تم إرسال الرد")} disabled={!reply.trim()} data-testid="message-reply-button">إرسال الرد</button>
        </div>
      )}
      <Modal open={!!preview} onClose={() => setPreview(null)} title="معاينة الصورة" width={900} testId="image-preview-modal">
        {preview && <img src={fileUrl(preview)} alt="مرفق" className="w-full rounded-2xl" />}
      </Modal>
    </div>
  );
}

export default function MessagesAdmin() {
  const { data = [] } = useQuery({ queryKey: ["messages"], queryFn: () => api.get("/messages").then((r) => r.data), refetchInterval: 30_000 });
  const [filter, setFilter] = useState("all");
  const [sel, setSel] = useState(null);
  const list = data.filter((m) => filter === "all" || m.status === filter);
  const current = data.find((m) => m.id === sel);
  return (
    <>
      <PageHeader title="الرسائل" sub={`${data.filter((m) => !m.read).length} غير مقروءة · رسائل المدارس وإشعارات تعديل البيانات`} />
      <div className="flex gap-1.5 bg-white p-1.5 rounded-full self-start shadow-[0_8px_24px_rgba(16,40,30,0.06)]">
        {FILTERS.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setFilter(k)} data-testid={`messages-filter-${k}`} className="text-sm rounded-full px-4 py-2 border-0 cursor-pointer transition-colors"
            style={filter === k ? { background: "linear-gradient(135deg, #0B5E45, #16A37A)", color: "#fff", fontWeight: 700 } : { background: "transparent" }}>{l}</button>
        ))}
      </div>
      <div className="flex gap-5 items-start">
        <div className="w-[440px] flex flex-col gap-2.5" data-testid="messages-list">
          {list.map((m) => (
            <button key={m.id} type="button" onClick={() => setSel(m.id)} data-testid={`message-item-${m.id}`}
              className="text-right card rounded-[20px] p-4 border-0 cursor-pointer transition-shadow" style={sel === m.id ? { boxShadow: "0 0 0 2px #16A37A, 0 12px 32px rgba(16,40,30,0.07)" } : undefined}>
              <div className="flex justify-between gap-2 items-center">
                <span className="font-bold flex items-center gap-2">{!m.read && <span className="w-2 h-2 rounded-full bg-[#E5484D]" />}{m.title}</span>
                <span className={`chip ${MSG_STATUS[m.status]?.cls}`}>{MSG_STATUS[m.status]?.label}</span>
              </div>
              <div className="text-xs text-[#5B6660] mt-1">{m.school?.name} · {m.type} · {fmtDate(m.created_at)}{m.images?.length ? ` · ${m.images.length} صور` : ""}</div>
            </button>
          ))}
          {!list.length && <div className="card p-8 text-center text-[#5B6660]">لا توجد رسائل</div>}
        </div>
        <div className="flex-1 min-w-0">{current ? <Detail m={current} /> : <div className="card rounded-[28px] p-14 text-center text-[#5B6660]">اختر رسالة لعرضها</div>}</div>
      </div>
    </>
  );
}
