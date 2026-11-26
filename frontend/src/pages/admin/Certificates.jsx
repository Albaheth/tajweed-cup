import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { PageHeader } from "@/components/DashLayout";
import { ImageSlot } from "@/components/Upload";
import { Icon } from "@/components/Icon";

export async function downloadPdf(url, name) {
  try {
    const res = await api.get(url, { responseType: "blob" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(res.data);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  } catch (e) { toast.error(errMsg(e)); }
}

const Field = ({ label, k, f, set, rows }) => (
  <label className="label">{label}
    {rows ? <textarea rows={rows} className="field leading-7" value={f[k] || ""} onChange={(e) => set(k, e.target.value)} data-testid={`cert-${k}`} />
      : <input className="field" value={f[k] || ""} onChange={(e) => set(k, e.target.value)} data-testid={`cert-${k}`} />}
  </label>
);

export default function Certificates() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["cert-settings"], queryFn: () => api.get("/certificates/settings").then((r) => r.data) });
  const { data: fin } = useQuery({ queryKey: ["final"], queryFn: () => api.get("/league/final").then((r) => r.data) });
  const [f, setF] = useState(null);
  useEffect(() => { if (data) setF(data); }, [data]);
  if (!f) return null;
  const set = (k, v) => setF({ ...f, [k]: v });
  const save = async (extra = {}) => {
    try {
      await api.put("/certificates/settings", { ...f, ...extra });
      toast.success("حُفظت إعدادات الشهادة");
      qc.invalidateQueries({ queryKey: ["cert-settings"] });
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <>
      <PageHeader title="الشهادات" sub="شهادات رقمية بصيغة PDF بشعارات الوزارة والمدرسة والقسم، باسمَي الطالبين والمركز"
        actions={<>
          <button type="button" className="btn btn-white" onClick={() => downloadPdf("/certificates/all.pdf", "certificates.pdf")} data-testid="download-all-certs"><Icon name="download" size={18} />تحميل كل الشهادات</button>
          <button type="button" className="btn btn-primary" onClick={() => save()} data-testid="save-cert-button">حفظ</button>
        </>} />
      <div className="grid grid-cols-[1.3fr_1fr] gap-6 items-start">
        <div className="card rounded-[28px] p-6 flex flex-col gap-3" data-testid="cert-form">
          <div className="grid grid-cols-2 gap-3"><Field label="عنوان شهادة المراكز المكرّمة" k="title" f={f} set={set} /><Field label="عنوان شهادة المشاركة" k="participation_title" f={f} set={set} /></div>
          <Field label="نص شهادة المراكز المكرّمة" k="body" f={f} set={set} rows={4} />
          <Field label="نص شهادة المشاركة (لبقية المدارس)" k="participation_body" f={f} set={set} rows={4} />
          <div className="text-xs text-[#5B6660]">المتغيرات المتاحة: {"{students}"} اسما الطالبين · {"{school}"} المدرسة · {"{place}"} المركز · {"{league}"} اسم الدوري · {"{season}"} العام</div>
          <div className="grid grid-cols-2 gap-3"><Field label="اسم الدوري" k="league" f={f} set={set} /><Field label="العام الدراسي" k="season" f={f} set={set} /></div>
          <div className="grid grid-cols-[1fr_1fr_auto] gap-3 items-end">
            <Field label="اسم الموقّع" k="signer_name" f={f} set={set} />
            <Field label="صفة الموقّع" k="signer_title" f={f} set={set} />
            <ImageSlot path={f.signature} kind="signature" onChange={(p) => set("signature", p)} size={88} label="التوقيع" testId="cert-signature" />
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <div className="card rounded-[28px] p-6 flex items-center justify-between" data-testid="cert-publish-card">
            <div><div className="font-extrabold text-lg">إتاحة الشهادات للمدارس</div><div className="text-sm text-[#5B6660]">{f.published ? "تستطيع كل مدرسة تحميل شهادتها من لوحتها" : "الشهادات مخفية عن المدارس حالياً"}</div></div>
            <button type="button" className={`btn ${f.published ? "btn-soft" : "btn-gold"}`} onClick={() => { set("published", !f.published); save({ published: !f.published }); }} data-testid="cert-publish-toggle">{f.published ? "إخفاء" : "نشر الشهادات"}</button>
          </div>
          <div className="card rounded-[28px] p-5 flex flex-col gap-2" data-testid="cert-list">
            <div className="font-bold mb-1">{fin?.complete ? "الترتيب النهائي" : "حسب الترتيب الحالي (الدوري لم ينتهِ بعد)"}</div>
            {(fin?.standings || []).map((r) => (
              <div key={r.id} className="flex items-center justify-between bg-[#F7F9F8] rounded-2xl px-4 py-2.5">
                <span className="font-semibold"><b className="text-[#0B5E45] ml-2">{r.position}</b>{r.name}</span>
                <button type="button" className="btn btn-white py-1.5 px-3 text-xs" onClick={() => downloadPdf(`/certificates/${r.id}.pdf`, `certificate-${r.position}.pdf`)} data-testid={`download-cert-${r.position}`}><Icon name="download" size={14} />PDF</button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
