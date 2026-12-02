import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { downloadPdf } from "@/pages/admin/Certificates";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { GRADS, fmtDateTime, shortName, num } from "@/lib/fmt";
import { PageHeader, Stagger } from "@/components/DashLayout";
import { Icon } from "@/components/Icon";
import { Tile, AnimatedNumber, StarPattern } from "@/components/Brand";
import { useMyDashboard, ResultsList, MessageForm, MessageThreads } from "./SchoolPages";

const Kpi = ({ label, value, unit, note, icon, grad, i }) => (
  <Stagger i={i} className="card rounded-[24px] px-[22px] py-5">
    <div className="flex justify-between items-start"><Tile grad={grad}><Icon name={icon} size={22} color="#fff" /></Tile><span className="chip chip-mint">{note}</span></div>
    <div className="text-[38px] font-extrabold leading-tight mt-4" data-testid={`kpi-${icon}`}><AnimatedNumber value={value} /> <span className="text-base font-medium text-[#5B6660]">{unit}</span></div>
    <div className="text-[15px] text-[#5B6660]">{label}</div>
  </Stagger>
);

function useCountdown(iso) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const diff = Math.max(0, (iso ? new Date(iso).getTime() : now) - now);
  const d = Math.floor(diff / 86400000), h = Math.floor(diff / 3600000) % 24, m = Math.floor(diff / 60000) % 60, s = Math.floor(diff / 1000) % 60;
  return { parts: [[d, "يوم"], [h, "ساعة"], [m, "دقيقة"], [s, "ثانية"]], open: iso && diff <= 15 * 60000 };
}

function NextMatch({ nm, me, qpm }) {
  const { parts, open } = useCountdown(nm?.scheduled_at);
  return (
    <section className="flex-1 min-w-0 relative rounded-[24px] lg:rounded-[28px] overflow-hidden text-white px-5 py-5 lg:px-[34px] lg:py-[30px] shadow-[0_24px_50px_rgba(11,94,69,0.25)]" style={{ background: "linear-gradient(135deg, #08402F, #0B5E45 45%, #16A37A)" }} data-testid="next-match-card">
      <StarPattern id="nm" opacity={0.1} />
      <div aria-hidden="true" className="absolute -top-20 -left-16 w-[280px] h-[280px] rounded-full" style={{ background: "radial-gradient(circle, rgba(240,207,122,0.45), rgba(240,207,122,0) 70%)" }} />
      {nm ? (
        <>
          <div className="relative flex flex-col lg:flex-row justify-between lg:items-center gap-4">
            <div className="min-w-0">
              <div className="text-sm lg:text-[15px] text-[#F0CF7A] font-semibold">مباراتكم القادمة · الجولة {nm.round}{nm.stage ? ` · ${nm.stage}` : ""}</div>
              <div className="flex items-center gap-3 lg:gap-4 mt-2.5 flex-wrap"><span className="text-[26px] lg:text-[40px] font-extrabold">{shortName(me)}</span><span className="w-10 h-10 lg:w-11 lg:h-11 rounded-[14px] grid place-items-center font-extrabold text-[15px] text-[#101412]" style={{ background: GRADS[1] }}>ضد</span>{nm.opponent ? <span className="text-[26px] lg:text-[40px] font-extrabold">{shortName(nm.opponent.name)}</span> : <span className="text-lg lg:text-[22px] font-bold text-[#CDEBDD]">{nm.opponent_slot || "يُحدد لاحقاً"}</span>}</div>
              <div className="text-sm lg:text-base text-[#CDEBDD] mt-1">{fmtDateTime(nm.scheduled_at)} · {qpm} أسئلة</div>
            </div>
            <div className="flex gap-2.5" data-testid="countdown">
              {parts.map(([v, l]) => <div key={l} className="w-[64px] lg:w-[76px] text-center bg-white/10 border border-white/20 rounded-[18px] py-2.5 lg:py-3"><div className="text-[24px] lg:text-[30px] font-extrabold leading-tight">{String(v).padStart(2, "0")}</div><div className="text-[13px] text-[#CDEBDD]">{l}</div></div>)}
            </div>
          </div>
          <div className="relative flex flex-wrap items-center gap-3 lg:gap-3.5 mt-5 lg:mt-6">
            {open ? <Link to="/school/room" className="btn btn-gold text-[17px] font-extrabold px-[30px] py-3.5 rounded-2xl" data-testid="enter-room-button">دخول غرفة المسابقة</Link>
              : <button type="button" disabled className="btn btn-gold text-[17px] font-extrabold px-[30px] py-3.5 rounded-2xl" data-testid="enter-room-button">دخول غرفة المسابقة</button>}
            <Link to="/school/camera" className="btn bg-white/10 text-white border border-white/30 rounded-2xl font-semibold" data-testid="camera-test-link">اختبار الكاميرا والصوت</Link>
            <span className="text-[13px] text-[#CDEBDD]">يُفعَّل الدخول قبل الموعد بـ 15 دقيقة</span>
          </div>
        </>
      ) : <div className="relative text-2xl font-bold py-8">لا توجد مباريات قادمة، بارك الله فيكم</div>}
    </section>
  );
}

function PositionRing({ pos, total, mastery }) {
  const C = 389.6;
  const frac = total ? (total - pos + 1) / total : 0;
  return (
    <section className="w-full lg:w-[300px] card rounded-[28px] p-6 flex flex-col items-center" data-testid="position-ring">
      <div className="text-[17px] font-bold self-start">مركزكم الحالي</div>
      <div className="relative w-[150px] h-[150px] mt-3">
        <svg aria-hidden="true" width="150" height="150" viewBox="0 0 150 150">
          <defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#16A37A" /><stop offset="1" stopColor="#C9962E" /></linearGradient></defs>
          <circle cx="75" cy="75" r="62" fill="none" stroke="#EEF3F0" strokeWidth="14" />
          <circle cx="75" cy="75" r="62" fill="none" stroke="url(#rg)" strokeWidth="14" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 75 75)" style={{ transition: "stroke-dashoffset 1.2s ease" }} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-5xl font-extrabold leading-none">{pos || "–"}</span><span className="text-sm text-[#5B6660]">من {total}</span></div>
      </div>
      <div className="text-sm text-[#5B6660] mt-2.5 text-center">نسبة الإتقان {mastery}% من الأسئلة</div>
    </section>
  );
}

function RoundChart({ results, qpm }) {
  const data = [...results].reverse().map((r) => ({ name: `الجولة ${r.round}`, v: r.my_score }));
  return (
    <section className="flex-1 min-w-0 card rounded-[28px] px-4 lg:px-[26px] py-5 lg:py-6" data-testid="round-chart">
      <div className="flex justify-between items-center"><span className="text-[19px] font-bold">نقاط الأسئلة في كل جولة</span><span className="text-[13px] text-[#5B6660]">من {qpm}</span></div>
      <div className="h-[240px] mt-2.5" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 20, left: -20, bottom: 0 }}>
            <defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#16A37A" stopOpacity={0.35} /><stop offset="1" stopColor="#16A37A" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid stroke="#EEF1EF" vertical={false} />
            <XAxis dataKey="name" reversed tick={{ fontFamily: "Changa", fontSize: 13, fill: "#5B6660" }} axisLine={false} tickLine={false} />
            <YAxis orientation="right" tick={{ fontFamily: "Changa", fontSize: 12, fill: "#5B6660" }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={{ fontFamily: "Changa", borderRadius: 12, border: "none", boxShadow: "0 12px 32px rgba(16,40,30,.12)" }} formatter={(v) => [v, "نقاط"]} />
            <Area type="monotone" dataKey="v" stroke="#0B5E45" strokeWidth={3} fill="url(#ag)" dot={{ r: 6, fill: "#fff", stroke: "#0B5E45", strokeWidth: 3 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

// شهادات المدرسة: تظهر بعد أن ترسلها الإدارة لهذه المدرسة
function CertCard({ school }) {
  const { data } = useQuery({ queryKey: ["my-certs"], queryFn: () => api.get("/certificates/mine").then((r) => r.data) });
  if (!data?.sent || !school) return null;
  return (
    <section className="card rounded-[28px] px-5 md:px-[26px] py-5 flex flex-col gap-3" style={{ background: "linear-gradient(160deg, #FFF8E6, #FBF1DA)" }} data-testid="school-certs">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div><div className="text-[19px] font-extrabold">شهادات الشكر والتقدير</div><div className="text-sm text-[#5B6660]">جاهزة للتحميل والطباعة · بارك الله في جهودكم</div></div>
        <button type="button" className="btn btn-gold" onClick={() => downloadPdf(`/certificates/${school.id}/all.pdf`, "الشهادات.pdf")} data-testid="school-cert-all"><Icon name="download" size={18} />تحميل الكل</button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
        {data.certs.map((c) => (
          <button key={c.kind} type="button" className="bg-white rounded-2xl px-4 py-3 text-right border-0 cursor-pointer shadow-[0_8px_20px_rgba(16,40,30,0.06)] hover:shadow-[0_0_0_2px_#F0CF7A]"
            onClick={() => downloadPdf(`/certificates/${school.id}/${c.kind}.pdf`, `${c.label}.pdf`)} data-testid={`school-cert-${c.kind}`}>
            <span className="block font-bold">{c.label}</span>
            <span className="text-sm text-[#5B6660] flex items-center gap-1.5"><Icon name="download" size={14} />{c.name || ""}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export default function SchoolHome() {
  const { data: d } = useMyDashboard();
  const row = d?.row || {};
  const s = d?.school;
  const totalQ = (row.played || 0) * (d?.questions_per_match || 7);
  const mastery = totalQ ? Math.round(((row.correct || 0) / totalQ) * 100) : 0;
  const students = s?.students?.map((x) => x.name).filter(Boolean).join(" و ") || "—";
  return (
    <>
      <PageHeader title={s?.name || "…"} sub={`محافظة ${s?.governorate || ""} · الطالبان: ${students}`} />
      <CertCard school={s} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-[18px]">
        <Kpi i={0} label="نقاط الدوري" value={row.pts} unit="نقطة" note={`${row.won ?? 0} من ${row.played ?? 0}`} icon="trophy" grad={GRADS[0]} />
        <Kpi i={1} label="المركز الحالي" value={row.position} unit={`من ${d?.total_schools ?? 0}`} note={row.position === 1 ? "الصدارة" : row.position <= 3 ? "منصة التتويج" : "بالتوفيق"} icon="star" grad={GRADS[1]} />
        <Kpi i={2} label="نقاط الأسئلة" value={row.qp} unit="نقطة" note={`${num(row.qp || 0)} نقطة`} icon="chart" grad={GRADS[2]} />
        <Kpi i={3} label="الإجابات الصحيحة" value={row.correct} unit={`من ${totalQ}`} note={`${mastery}%`} icon="check" grad={GRADS[3]} />
      </div>
      <div className="flex flex-col lg:flex-row gap-4 lg:gap-[18px]"><NextMatch nm={d?.next_match} me={s?.name} qpm={d?.questions_per_match} /><PositionRing pos={row.position} total={d?.total_schools} mastery={mastery} /></div>
      <div className="flex flex-col lg:flex-row gap-4 lg:gap-[18px]">
        <RoundChart results={d?.results || []} qpm={d?.questions_per_match} />
        <section className="w-full lg:w-[470px] card rounded-[28px] px-4 lg:px-[26px] py-5 lg:py-6" data-testid="results-card"><div className="text-[19px] font-bold mb-2">نتائج جولاتكم</div><ResultsList results={(d?.results || []).slice(0, 4)} winPoints={d?.win_points} /></section>
      </div>
      <div className="flex flex-col lg:flex-row gap-4 lg:gap-[18px] items-stretch lg:items-start"><MessageForm /><MessageThreads limit={4} /></div>
    </>
  );
}
