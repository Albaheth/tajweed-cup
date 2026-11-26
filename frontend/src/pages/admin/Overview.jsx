import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDateTime, shortName, GRADS } from "@/lib/fmt";
import { PageHeader, Stagger } from "@/components/DashLayout";
import { Icon } from "@/components/Icon";
import { Tile, AnimatedNumber, StarPattern } from "@/components/Brand";
import { StandingsTable } from "@/components/StandingsTable";
import { QuestionAlerts } from "@/components/QuestionAlerts";
import { LkUsageCard } from "@/components/LkUsageCard";

const Kpi = ({ label, value, unit, icon, grad, note, i }) => (
  <Stagger i={i} className="card rounded-[24px] px-[22px] py-5">
    <div className="flex justify-between items-start"><Tile grad={grad}><Icon name={icon} size={22} color="#fff" /></Tile>{note && <span className="chip chip-mint">{note}</span>}</div>
    <div className="text-[38px] font-extrabold leading-tight mt-4"><AnimatedNumber value={value} /> <span className="text-base font-medium text-[#5B6660]">{unit}</span></div>
    <div className="text-[15px] text-[#5B6660]">{label}</div>
  </Stagger>
);

export default function Overview() {
  const { user } = useAuth();
  const { data: d } = useQuery({ queryKey: ["overview"], queryFn: () => api.get("/admin/overview").then((r) => r.data) });
  const nm = d?.next_match;
  return (
    <>
      <PageHeader kicker="السلام عليكم ورحمة الله" title="لوحة المعلومات" sub={`مرحباً ${user?.full_name || ""} · نظرة عامة على الدوري`} />
      <QuestionAlerts />
      {user?.role === "super_admin" && <div className="max-w-[560px]"><LkUsageCard /></div>}
      <div className="grid grid-cols-4 gap-[18px]" data-testid="overview-kpis">
        <Kpi i={0} label="المدارس المشاركة" value={d?.schools} unit="مدرسة" icon="school" grad={GRADS[0]} />
        <Kpi i={1} label="المباريات المنتهية" value={d?.matches_finished} unit={`من ${d?.matches_total ?? 0}`} icon="video" grad={GRADS[1]} note={`${d?.rounds ?? 0} جولات`} />
        <Kpi i={2} label="أسئلة في البنك" value={d?.questions} unit="سؤال" icon="book" grad={GRADS[2]} />
        <Kpi i={3} label="رسائل غير مقروءة" value={d?.unread} unit="رسالة" icon="msg" grad={GRADS[3]} />
      </div>
      <div className="flex gap-[18px]">
        <section className="flex-1 relative overflow-hidden rounded-[28px] text-white px-[34px] py-[30px] shadow-[0_24px_50px_rgba(11,94,69,0.25)]" style={{ background: "linear-gradient(135deg, #08402F, #0B5E45 45%, #16A37A)" }} data-testid="overview-next-match">
          <StarPattern id="ov" opacity={0.12} />
          <div className="relative text-[15px] text-[#F0CF7A] font-semibold">المباراة القادمة {nm ? `· الجولة ${nm.round}` : ""}</div>
          {nm ? (
            <>
              <div className="relative flex items-center gap-4 mt-2.5"><span className="text-[40px] font-extrabold">{shortName(nm.school_a?.name)}</span><span className="w-11 h-11 rounded-[14px] grid place-items-center font-extrabold text-[15px] text-[#101412]" style={{ background: GRADS[1] }}>ضد</span><span className="text-[40px] font-extrabold">{shortName(nm.school_b?.name)}</span></div>
              <div className="relative text-base text-[#CDEBDD] mt-1">{fmtDateTime(nm.scheduled_at)}</div>
            </>
          ) : <div className="relative text-2xl font-bold mt-3">لا توجد مباريات قادمة</div>}
          <div className="relative flex gap-3 mt-6">
            <Link to="/admin/league" className="btn btn-gold" data-testid="overview-league-link">خطة الدوري والجدول</Link>
            <Link to="/admin/schools" className="btn bg-white/10 text-white border border-white/30" data-testid="overview-schools-link">إدارة المدارس</Link>
          </div>
        </section>
        <section className="w-[340px] card rounded-[28px] p-6 flex flex-col gap-3">
          <div className="text-[17px] font-bold">اختصارات</div>
          {[["/admin/news", "نشر خبر جديد", "bell", GRADS[0]], ["/admin/messages", "صندوق الرسائل", "msg", GRADS[2]], ["/admin/branding", "الهوية والشعارات", "brush", GRADS[1]], ["/print/cards", "طباعة بطاقات الدخول", "print", GRADS[3]]].map(([to, l, ic, g]) => (
            <Link key={to} to={to} target={to.startsWith("/print") ? "_blank" : undefined} className="flex items-center gap-3 no-underline text-[#101412] rounded-2xl p-2 hover:bg-[#F2FAF6] transition-colors" data-testid={`shortcut-${ic}`}>
              <Tile grad={g} size={38} radius={12}><Icon name={ic} size={18} color="#fff" /></Tile><span className="font-semibold">{l}</span>
            </Link>
          ))}
        </section>
      </div>
      <div>
        <div className="text-2xl font-extrabold mb-3">صدارة الترتيب</div>
        <StandingsTable rows={d?.standings || []} />
      </div>
    </>
  );
}
