import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { NEWS_TAGS, fmtDate } from "@/lib/fmt";
import { PageHeader } from "@/components/DashLayout";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { RichText } from "@/components/RichText";

function NewsForm({ item, onClose }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ tag: item?.tag || "إعلان", title: item?.title || "", body: item?.body || "", published_at: item?.published_at?.slice(0, 10) || new Date().toISOString().slice(0, 10) });
  const save = async (e) => {
    e.preventDefault();
    try {
      const body = { ...f, published_at: `${f.published_at}T08:00:00+00:00` };
      if (item?.id) await api.put(`/news/${item.id}`, body); else await api.post("/news", body);
      toast.success("تم حفظ الخبر");
      qc.invalidateQueries();
      onClose();
    } catch (ex) { toast.error(errMsg(ex)); }
  };
  return (
    <Modal open onClose={onClose} title={item?.id ? "تعديل الخبر" : "خبر جديد"} testId="news-form-modal">
      <form onSubmit={save} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="label">التصنيف<select className="field" value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value })} data-testid="news-tag-select">{NEWS_TAGS.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className="label">تاريخ النشر<input type="date" className="field" value={f.published_at} onChange={(e) => setF({ ...f, published_at: e.target.value })} data-testid="news-date-input" /></label>
        </div>
        <label className="label">العنوان<input className="field" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required data-testid="news-title-input" /></label>
        <label className="label">النص: ما بين ( ) آية بالخط العثماني، وما بين ** ** يُخط تحته<textarea rows={4} className="field" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} data-testid="news-body-input" /></label>
        {f.body && <div className="rounded-xl bg-[#F7F9F8] p-3 text-sm text-[#5B6660]"><RichText text={f.body} /></div>}
        <button type="submit" className="btn btn-primary self-start" data-testid="news-save-button">حفظ ونشر</button>
      </form>
    </Modal>
  );
}

export default function NewsAdmin() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ["news"], queryFn: () => api.get("/news").then((r) => r.data) });
  const [edit, setEdit] = useState(null);
  const remove = async (n) => {
    if (!window.confirm(`حذف الخبر «${n.title}»؟`)) return;
    await api.delete(`/news/${n.id}`);
    qc.invalidateQueries();
    toast.success("تم الحذف");
  };
  return (
    <>
      <PageHeader title="الأخبار" sub="تظهر في الواجهة العامة ولوحات المدارس" actions={<button type="button" className="btn btn-primary" onClick={() => setEdit({})} data-testid="add-news-button"><Icon name="plus" />خبر جديد</button>} />
      <div className="grid grid-cols-2 gap-4">
        {data.map((n) => (
          <div key={n.id} className="card rounded-[22px] p-5 flex flex-col gap-2" data-testid={`admin-news-${n.id}`}>
            <div className="flex justify-between items-center"><span className="text-[13px] text-[#8A6216] font-semibold">{n.tag} · {fmtDate(n.published_at)}</span>
              <div className="flex gap-2">
                <button type="button" className="btn btn-soft py-1.5 px-3 text-sm" onClick={() => setEdit(n)} data-testid={`edit-news-${n.id}`}><Icon name="edit" size={16} />تعديل</button>
                <button type="button" className="btn btn-danger py-1.5 px-3 text-sm" onClick={() => remove(n)} data-testid={`delete-news-${n.id}`}><Icon name="trash" size={16} /></button>
              </div>
            </div>
            <div className="font-bold text-lg">{n.title}</div>
            <RichText as="div" text={n.body} className="text-sm text-[#5B6660] leading-relaxed" />
          </div>
        ))}
      </div>
      {edit && <NewsForm item={edit} onClose={() => setEdit(null)} />}
    </>
  );
}
