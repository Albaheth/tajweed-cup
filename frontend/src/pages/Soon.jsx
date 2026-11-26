import { PageHeader } from "@/components/DashLayout";
import { StarPattern } from "@/components/Brand";
import { Icon } from "@/components/Icon";

export default function Soon({ title, phase, text }) {
  return (
    <>
      <PageHeader title={title} />
      <section className="relative overflow-hidden rounded-[28px] text-white px-12 py-16 shadow-[0_24px_50px_rgba(11,94,69,0.25)]" style={{ background: "linear-gradient(135deg, #08402F, #0B5E45 45%, #16A37A)" }} data-testid="coming-soon">
        <StarPattern id="soon" />
        <div className="relative flex items-center gap-6">
          <span className="w-20 h-20 rounded-[24px] bg-white/15 grid place-items-center"><Icon name="clock" size={36} color="#F0CF7A" /></span>
          <div>
            <div className="text-[#F0CF7A] font-semibold">المرحلة {phase}</div>
            <div className="text-3xl font-extrabold mt-1">قيد البناء</div>
            <div className="text-[#CDEBDD] mt-2 max-w-[640px] leading-relaxed">{text}</div>
          </div>
        </div>
      </section>
    </>
  );
}
