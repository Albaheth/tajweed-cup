import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg, fileUrl, uploadImage } from "@/lib/api";
import { fmtDate } from "@/lib/fmt";
import { PageHeader } from "@/components/DashLayout";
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

// لوحة رسم التوقيع: يُرسم بالفأرة أو باللمس، ويُحفظ صورة بخلفية شفافة
function SignaturePad({ onSave, onCancel }) {
  const cv = useRef(null);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);
  const [busy, setBusy] = useState(false);
  const pos = (e) => {
    const r = cv.current.getBoundingClientRect();
    return [(e.clientX - r.left) * (cv.current.width / r.width), (e.clientY - r.top) * (cv.current.height / r.height)];
  };
  const down = (e) => {
    const ctx = cv.current.getContext("2d");
    ctx.lineWidth = 5; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#14285A";
    const [x, y] = pos(e);
    ctx.beginPath(); ctx.moveTo(x, y);
    drawing.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (!drawing.current) return;
    const ctx = cv.current.getContext("2d");
    const [x, y] = pos(e);
    ctx.lineTo(x, y); ctx.stroke();
    setEmpty(false);
  };
  const up = () => { drawing.current = false; };
  const clear = () => { cv.current.getContext("2d").clearRect(0, 0, cv.current.width, cv.current.height); setEmpty(true); };
  const save = () => {
    setBusy(true);
    cv.current.toBlob(async (blob) => {
      try {
        const file = new File([blob], "signature.png", { type: "image/png" });
        onSave((await uploadImage(file, "signature")).path);
      } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
    }, "image/png");
  };
  return (
    <div className="flex flex-col gap-2" data-testid="signature-pad">
      <canvas ref={cv} width={900} height={320} className="w-full rounded-2xl bg-white border-2 border-dashed border-[#C9D6CF] touch-none cursor-crosshair"
        style={{ aspectRatio: "900 / 320" }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />
      <div className="flex gap-2 flex-wrap">
        <button type="button" className="btn btn-primary text-sm" disabled={empty || busy} onClick={save} data-testid="signature-save">{busy ? "جارٍ الحفظ…" : "اعتماد التوقيع"}</button>
        <button type="button" className="btn btn-soft text-sm" onClick={clear}>مسح</button>
        <button type="button" className="btn btn-white text-sm" onClick={onCancel}>إلغاء</button>
      </div>
    </div>
  );
}

// خانة توقيع أو ختم: معاينة، ورسم مباشر، أو إرفاق صورة بخلفية شفافة
function MarkSlot({ title, hint, path, onChange, canDraw, testId }) {
  const input = useRef(null);
  const [draw, setDraw] = useState(false);
  const [busy, setBusy] = useState(false);
  const pick = async (f) => {
    if (!f) return;
    setBusy(true);
    try { onChange((await uploadImage(f, "signature")).path); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  return (
    <div className="bg-[#F7F9F8] rounded-2xl p-4 flex flex-col gap-3" data-testid={testId}>
      <div><div className="font-bold">{title}</div><div className="text-xs text-[#5B6660]">{hint}</div></div>
      {draw ? <SignaturePad onSave={(p) => { onChange(p); setDraw(false); }} onCancel={() => setDraw(false)} /> : (
        <>
          <div className="h-[110px] rounded-xl bg-white grid place-items-center overflow-hidden" style={{ backgroundImage: "linear-gradient(45deg,#F1F4F2 25%,transparent 25%,transparent 75%,#F1F4F2 75%),linear-gradient(45deg,#F1F4F2 25%,transparent 25%,transparent 75%,#F1F4F2 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0, 8px 8px" }}>
            {path ? <img src={fileUrl(path)} alt={title} className="max-h-[100px] max-w-full object-contain" /> : <span className="text-sm text-[#8A938E]">لم يُضف بعد</span>}
          </div>
          <div className="flex gap-2 flex-wrap">
            {canDraw && <button type="button" className="btn btn-soft text-sm" onClick={() => setDraw(true)} data-testid={`${testId}-draw`}>رسم التوقيع</button>}
            <button type="button" className="btn btn-white text-sm" onClick={() => input.current?.click()} disabled={busy} data-testid={`${testId}-upload`}>{busy ? "جارٍ الرفع…" : "إرفاق صورة"}</button>
            {path && <button type="button" className="btn btn-white text-sm text-[#B42318]" onClick={() => onChange(null)}>إزالة</button>}
          </div>
          <input ref={input} type="file" accept="image/png,image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        </>
      )}
    </div>
  );
}

const Field = ({ label, k, f, set }) => (
  <label className="label">{label}<input className="field" value={f[k] || ""} onChange={(e) => set(k, e.target.value)} data-testid={`cert-${k}`} /></label>
);

export default function Certificates() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["cert-settings"], queryFn: () => api.get("/certificates/settings").then((r) => r.data) });
  const { data: list = [] } = useQuery({ queryKey: ["cert-overview"], queryFn: () => api.get("/certificates/overview").then((r) => r.data) });
  const [f, setF] = useState(null);
  useEffect(() => { if (data) setF(data); }, [data]);
  if (!f) return null;
  const persist = async (next, quiet) => {
    try {
      const { id, ...body } = next;
      await api.put("/certificates/settings", body);
      if (!quiet) toast.success("حُفظت إعدادات الشهادات");
      qc.invalidateQueries({ queryKey: ["cert-settings"] });
    } catch (e) { toast.error(errMsg(e)); }
  };
  const set = (k, v) => setF({ ...f, [k]: v });
  const setMark = (k, v) => { const next = { ...f, [k]: v }; setF(next); persist(next, true); toast.success(v ? "حُفظ" : "أُزيل"); };
  const send = async (s, value) => {
    if (value && !window.confirm(`إرسال شهادات ${s.name}؟ تظهر في حسابها جاهزة للتحميل.`)) return;
    try {
      await api.post(`/certificates/${s.id}/send`, { send: value });
      toast.success(value ? `أُرسلت الشهادات إلى ${s.name}` : `أُلغي إرسال شهادات ${s.name}`);
      qc.invalidateQueries({ queryKey: ["cert-overview"] });
    } catch (e) { toast.error(errMsg(e)); }
  };
  const missing = [!f.sig_director && "توقيع المدير", !f.sig_dept && "توقيع القسم", !f.stamp && "ختم المدرسة"].filter(Boolean);
  return (
    <>
      <PageHeader title="الشهادات" sub="لكل مدرسة أربع شهادات: للمدرسة، وللمعلم المشرف، ولكل طالب. ترسلها لكل مدرسة متى شئت"
        actions={<>
          <button type="button" className="btn btn-white" onClick={() => downloadPdf("/certificates/all.pdf", "certificates.pdf")} data-testid="download-all-certs"><Icon name="download" size={18} />تحميل كل الشهادات</button>
          <button type="button" className="btn btn-primary" onClick={() => persist(f)} data-testid="save-cert-button">حفظ</button>
        </>} />
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_1.15fr] gap-6 items-start">
        <div className="flex flex-col gap-4">
          <div className="card rounded-[28px] p-6 flex flex-col gap-3" data-testid="cert-form">
            <div className="font-extrabold text-lg">نص الشهادة</div>
            <Field label="الجهة المانحة (بعد «يتقدّم»)" k="issuer" f={f} set={set} />
            <div className="grid grid-cols-2 gap-3"><Field label="اسم المسابقة" k="league" f={f} set={set} /><Field label="العام الدراسي" k="season" f={f} set={set} /></div>
            <div className="text-xs text-[#5B6660] leading-6">النص يُكتب تلقائياً لكل شهادة: المراكز الثلاثة الأولى بذكر المركز، والبقية «المشاركة المتميزة»، ويتبع جنس الطالب والمعلم المحدد في بيانات المدرسة.</div>
          </div>
          <div className="card rounded-[28px] p-6 flex flex-col gap-3" data-testid="cert-marks">
            <div className="font-extrabold text-lg">التوقيعان والختم</div>
            <div className="text-xs text-[#5B6660]">تُوضع في أسفل كل شهادة. ارسم التوقيع مباشرة، أو أرفق صورة بخلفية شفافة (PNG).</div>
            <div className="grid grid-cols-2 gap-3"><Field label="عنوان التوقيع الأيمن" k="director_label" f={f} set={set} /><Field label="عنوان التوقيع الأيسر" k="dept_label" f={f} set={set} /></div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <MarkSlot title={f.director_label} hint="توقيع" path={f.sig_director} onChange={(p) => setMark("sig_director", p)} canDraw testId="sig-director" />
              <MarkSlot title={f.dept_label} hint="توقيع" path={f.sig_dept} onChange={(p) => setMark("sig_dept", p)} canDraw testId="sig-dept" />
            </div>
            <MarkSlot title="ختم المدرسة" hint="صورة الختم بخلفية شفافة، يوضع في وسط أسفل الشهادة" path={f.stamp} onChange={(p) => setMark("stamp", p)} testId="stamp" />
          </div>
        </div>
        <div className="card rounded-[28px] p-5 flex flex-col gap-2.5" data-testid="cert-list">
          <div className="flex items-center justify-between gap-2">
            <div className="font-extrabold text-lg">المدارس حسب الترتيب</div>
            {missing.length > 0 && <span className="chip chip-gold text-xs">ينقص: {missing.join("، ")}</span>}
          </div>
          {list.map((s) => (
            <div key={s.id} className="bg-[#F7F9F8] rounded-2xl px-4 py-3 flex flex-col gap-2" data-testid={`cert-school-${s.position}`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-bold"><b className="text-[#0B5E45] ml-2">{s.position}</b>{s.name}{s.withdrawn && <span className="chip chip-red mr-2 text-xs">منسحبة</span>}</span>
                <span className="flex items-center gap-2">
                  {s.sent && <span className="chip chip-mint text-xs" data-testid={`cert-sent-${s.position}`}>أُرسلت · {fmtDate(s.sent.at)}</span>}
                  {s.sent ? <button type="button" className="btn btn-white text-xs py-1.5 px-3" onClick={() => send(s, false)} data-testid={`cert-unsend-${s.position}`}>إلغاء الإرسال</button>
                    : <button type="button" className="btn btn-gold text-xs py-1.5 px-3" onClick={() => send(s, true)} data-testid={`cert-send-${s.position}`}>إرسال الشهادات</button>}
                </span>
              </div>
              <div className="flex gap-1.5 flex-wrap">
                {s.certs.map((c) => (
                  <button key={c.kind} type="button" className="chip chip-gray border-0 cursor-pointer" title={c.name || ""} onClick={() => downloadPdf(`/certificates/${s.id}/${c.kind}.pdf`, `${c.label}.pdf`)} data-testid={`cert-dl-${s.position}-${c.kind}`}>
                    <Icon name="download" size={13} />{c.label}
                  </button>
                ))}
                <button type="button" className="chip chip-mint border-0 cursor-pointer" onClick={() => downloadPdf(`/certificates/${s.id}/all.pdf`, `شهادات-${s.name}.pdf`)}><Icon name="download" size={13} />الكل</button>
                {s.certs.length < 4 && <span className="text-xs text-[#8A6216] self-center">أكمل أسماء الطلاب أو المعلم في بيانات المدرسة لتظهر بقية الشهادات</span>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
