import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { MEDALS, shortName } from "@/lib/fmt";
import { LogoTiles, SchoolBadge, StarPattern } from "@/components/Brand";
import { StandingsTable } from "@/components/StandingsTable";

const PLACES = ["الأول", "الثاني", "الثالث"];
const HEIGHTS = [250, 190, 150];

function Step({ row, place, delay }) {
  return (
    <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, type: "spring", damping: 16 }} className="flex flex-col items-center w-[250px]" data-testid={`podium-${place + 1}`}>
      <SchoolBadge school={row} idx={place} size={place === 0 ? 92 : 76} />
      <div className="font-extrabold text-xl mt-3 text-center">{row.name}</div>
      <div className="text-sm text-[#5B6660]">{row.pts} نقطة · {row.won} فوز</div>
      <div className="relative w-full mt-3 rounded-t-[26px] grid place-items-center overflow-hidden" style={{ height: HEIGHTS[place], background: MEDALS[place] }}>
        <StarPattern id={`pd${place}`} opacity={0.18} />
        <div className="relative text-center"><div className="text-[64px] font-extrabold leading-none text-[#101412]/80">{place + 1}</div><div className="font-bold text-[#101412]/70">المركز {PLACES[place]}</div></div>
      </div>
    </motion.div>
  );
}

export default function Podium() {
  const { data } = useQuery({ queryKey: ["final"], queryFn: () => api.get("/league/final").then((r) => r.data) });
  const rows = data?.standings || [];
  const top = rows.slice(0, 3);
  const order = [1, 0, 2].filter((i) => top[i]);
  return (
    <div dir="rtl" className="min-h-screen bg-[#F4F7F5] relative overflow-hidden" data-testid="podium-page">
      <div aria-hidden="true" className="absolute -top-[260px] left-1/2 -translate-x-1/2 w-[900px] h-[700px] rounded-full" style={{ background: "radial-gradient(circle, rgba(240,207,122,0.35), rgba(240,207,122,0) 70%)" }} />
      <header className="relative flex items-center justify-between gap-3 px-4 lg:px-16 pt-4 lg:pt-7">
        <Link to="/" className="flex items-center gap-3 no-underline text-[#101412]" data-testid="podium-home-link"><LogoTiles size={36} showLabel={false} /><span className="font-extrabold text-base lg:text-xl">دوري التجويد<span className="hidden lg:inline"> نحو الإتقان السديد</span></span></Link>
        <Link to="/" className="btn btn-white no-underline">العودة للرئيسية</Link>
      </header>
      <section className="relative text-center mt-10">
        <div className="text-[#8A6216] font-semibold">{data?.complete ? "الترتيب النهائي" : `الترتيب الحالي · لُعبت ${data?.played ?? 0} من ${data?.total ?? 0} مباراة`}</div>
        <h1 className="text-4xl lg:text-5xl font-extrabold leading-[1.4] mt-1" data-testid="podium-title">منصة التتويج</h1>
        <p className="text-[#5B6660]">لا أحد مغلوب في العلم، ولكل مدرسة مركزها</p>
      </section>
      <section className="relative flex justify-center items-end gap-2 lg:gap-6 mt-8 lg:mt-10 px-3 origin-bottom scale-[0.62] sm:scale-90 lg:scale-100 -mb-24 sm:-mb-6 lg:mb-0">
        {order.map((i, k) => <Step key={top[i].id} row={top[i]} place={i} delay={0.2 + k * 0.2} />)}
        {!top.length && <div className="card p-10 text-[#5B6660]">لم تُلعب أي مباراة بعد</div>}
      </section>
      <section className="relative max-w-[1100px] mx-auto mt-12 pb-16 px-4 lg:px-0">
        <h2 className="text-2xl font-extrabold mb-3">مراكز جميع المدارس</h2>
        <StandingsTable rows={rows} />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
          {rows.map((r) => (
            <div key={r.id} className="card rounded-2xl px-4 py-3 flex items-center gap-3" data-testid={`place-card-${r.position}`}>
              <span className="w-10 h-10 rounded-xl grid place-items-center font-extrabold" style={{ background: MEDALS[r.position - 1] || "#F1F4F2" }}>{r.position}</span>
              <span className="font-bold">{shortName(r.name)}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
