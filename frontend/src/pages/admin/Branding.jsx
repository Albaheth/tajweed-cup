import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg, fileUrl } from "@/lib/api";
import { PageHeader } from "@/components/DashLayout";
import { useBranding, StarPattern } from "@/components/Brand";
import { ImageSlot } from "@/components/Upload";

const SLOTS = [["ministry_logo", "شعار وزارة التربية والتعليم"], ["school_logo", "شعار المدرسة"], ["department_logo", "شعار قسم التربية الإسلامية"]];

export default function Branding() {
  const qc = useQueryClient();
  const { data: b } = useBranding();
  const save = async (key, value) => {
    try {
      await api.put("/branding", { ...b, [key]: value });
      qc.invalidateQueries();
      toast.success("تم تحديث الهوية");
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <>
      <PageHeader title="الهوية والشعارات" sub="تظهر الشعارات في رأس الصفحات وتذييلها وغرفة المسابقة وبطاقات الدخول" />
      <section className="grid grid-cols-3 gap-4">
        {SLOTS.map(([k, label]) => (
          <div key={k} className="card rounded-[24px] p-6 flex flex-col items-center gap-3" data-testid={`branding-slot-${k}`}>
            <div className="font-bold">{label}</div>
            <ImageSlot path={b?.[k]} kind="branding" size={140} onChange={(v) => save(k, v)} testId={`upload-${k}`} />
            <div className="text-xs text-[#5B6660]">يُفضّل PNG بخلفية شفافة</div>
          </div>
        ))}
      </section>
      <section className="card rounded-[28px] p-7 flex gap-8 items-center">
        <div className="w-[360px] flex flex-col gap-3">
          <div className="text-xl font-extrabold">صورة المدرسة (اختيارية)</div>
          <div className="text-sm text-[#5B6660] leading-relaxed">تظهر في الواجهة الرئيسية داخل إطار بحدود متدرجة من الأخضر إلى الذهبي مع طبقة لونية ونقش إسلامي. وإن لم تُرفع يبقى الإطار بالتدرج والنقش.</div>
          <ImageSlot path={b?.school_photo} kind="branding" size={120} onChange={(v) => save("school_photo", v)} testId="upload-school_photo" />
        </div>
        <div className="flex-1 h-[340px] rounded-[36px] p-1 shadow-[0_40px_80px_rgba(11,94,69,0.2)]" style={{ background: "linear-gradient(135deg, #16A37A, #F0CF7A)" }} data-testid="branding-photo-preview">
          <div className="relative w-full h-full rounded-[32px] overflow-hidden" style={{ background: "linear-gradient(160deg, #0B5E45, #0E7A59)" }}>
            {b?.school_photo && <img src={fileUrl(b.school_photo)} alt="" className="absolute inset-0 w-full h-full object-cover" />}
            {b?.school_photo && <div className="absolute inset-0" style={{ background: "linear-gradient(160deg, rgba(11,94,69,0.55), rgba(14,122,89,0.25) 60%, rgba(201,150,46,0.25))" }} />}
            <StarPattern id="bp" opacity={b?.school_photo ? 0.18 : 0.22} />
          </div>
        </div>
      </section>
    </>
  );
}
