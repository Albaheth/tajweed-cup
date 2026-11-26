import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { fmtDate, fmtTime } from "@/lib/fmt";
import { PageHeader } from "@/components/DashLayout";
import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";

const PHRASE = "استعادة النسخة";

function RestoreModal({ b, onClose }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await api.post(`/admin/backups/${b.id}/restore`, { confirm: text });
      toast.success("تمت الاستعادة، وحُفظت نسخة من الوضع السابق يمكنك الرجوع إليها");
      qc.invalidateQueries();
      onClose();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="استعادة نسخة احتياطية" sub={`${b.reason} · ${fmtDate(b.created_at)} ${fmtTime(b.created_at)}`} testId="restore-modal">
      <div className="rounded-2xl bg-[#FBF1DA] text-[#6B5320] p-4 text-sm leading-7">
        ستُستبدل المدارس والمباريات والجولات والأسئلة والإعدادات والأخبار بمحتوى هذه النسخة ({b.schools} مدارس، {b.matches} مباراة، {b.questions} سؤالاً).
        قبل ذلك تُحفظ نسخة تلقائية من الوضع الحالي لتتمكن من التراجع عن الاستعادة. الحسابات والرسائل لا تتأثر. لا تُسمح الاستعادة أثناء مباراة مباشرة.
      </div>
      <label className="label">اكتب «{PHRASE}» للتأكيد<input className="field" value={text} onChange={(e) => setText(e.target.value)} data-testid="restore-confirm-input" /></label>
      <button type="button" className="btn btn-danger self-start" disabled={busy || text.trim() !== PHRASE} onClick={go} data-testid="restore-confirm-button"><Icon name="undo" size={18} />استعادة</button>
    </Modal>
  );
}

export default function Backups() {
  const qc = useQueryClient();
  const file = useRef(null);
  const [sel, setSel] = useState(null);
  const { data = [] } = useQuery({ queryKey: ["backups"], queryFn: () => api.get("/admin/backups").then((r) => r.data) });
  const upload = async (f) => {
    if (!f) return;
    const fd = new FormData();
    fd.append("file", f);
    try {
      await api.post("/admin/backups/upload", fd);
      toast.success("رُفعت النسخة وأُضيفت للقائمة، يمكنك استعادتها الآن");
      qc.invalidateQueries({ queryKey: ["backups"] });
    } catch (e) { toast.error(errMsg(e)); } finally { file.current.value = ""; }
  };
  return (
    <>
      <PageHeader title="النسخ الاحتياطية" sub="نسخة تلقائية قبل كل عملية جماعية · يمكنك الاستعادة من أي نسخة أو رفع نسخة من ملف"
        actions={<>
          <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => upload(e.target.files[0])} data-testid="backup-file-input" />
          <button type="button" className="btn btn-primary" onClick={() => file.current.click()} data-testid="upload-backup-button"><Icon name="upload" size={18} />رفع نسخة من ملف</button>
        </>} />
      <div className="card rounded-[28px] overflow-hidden" data-testid="backups-table">
        <table className="w-full border-collapse text-right">
          <thead className="bg-[#F7F9F8] text-sm"><tr><th className="px-4 py-3">التاريخ</th><th className="px-4 py-3">السبب</th><th className="px-4 py-3">المحتوى</th><th className="px-4 py-3" /></tr></thead>
          <tbody>
            {data.map((b) => (
              <tr key={b.id} className="border-t border-[#F0F3F1]" data-testid={`backup-row-${b.id}`}>
                <td className="px-4 py-3 whitespace-nowrap">{fmtDate(b.created_at)} · {fmtTime(b.created_at)}</td>
                <td className="px-4 py-3">{b.reason}{b.uploaded && <span className="chip chip-cream mr-2">مرفوعة</span>}</td>
                <td className="px-4 py-3 text-sm text-[#5B6660]">{b.schools} مدارس · {b.matches} مباراة · {b.questions} سؤال</td>
                <td className="px-4 py-3 text-left"><button type="button" className="btn btn-soft py-2 px-4 text-sm" onClick={() => setSel(b)} data-testid={`restore-${b.id}`}><Icon name="undo" size={16} />استعادة</button></td>
              </tr>
            ))}
            {!data.length && <tr><td colSpan={4} className="p-8 text-center text-[#5B6660]">لا توجد نسخ بعد</td></tr>}
          </tbody>
        </table>
      </div>
      {sel && <RestoreModal b={sel} onClose={() => setSel(null)} />}
    </>
  );
}
