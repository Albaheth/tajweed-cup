import { motion } from "framer-motion";
import { SchoolBadge } from "./Brand";
import { MEDALS, num } from "@/lib/fmt";

const Medal = ({ pos }) => (
  <span
    className="inline-grid place-items-center w-[34px] h-[34px] rounded-[11px] font-extrabold text-[15px]"
    style={pos <= 3 ? { background: MEDALS[pos - 1], color: "#101412" } : { background: "#F1F4F2", color: "#2B332F" }}
    data-testid={`standing-pos-${pos}`}
  >
    {pos}
  </span>
);

export const StandingsTable = ({ rows = [], highlightId }) => (
  <div className="card px-1 lg:px-[10px] py-2 overflow-x-auto" data-testid="standings-table">
    <table className="w-full border-collapse text-sm lg:text-base">
      <thead>
        <tr className="text-[#5B6660] text-sm">
          <th className="text-right py-[14px] px-2 lg:px-[18px] font-medium">المركز</th>
          <th className="text-right py-[14px] px-2 font-medium">المدرسة</th>
          {["لعب", "فاز", "خسر", "نقاط الأسئلة"].map((h, k) => <th key={h} className={`text-center py-[14px] px-1.5 lg:px-2 font-medium ${k < 3 ? "hidden sm:table-cell" : ""}`}>{h}</th>)}
          <th className="text-center py-[14px] px-2 lg:px-[18px] font-medium">النقاط</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s, i) => (
          <motion.tr
            key={s.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.04 }}
            style={i === 0 || s.id === highlightId ? { background: s.id === highlightId ? "#FBF1DA" : "#F2FAF6" } : { borderTop: "1px solid #F0F3F1" }}
            data-testid={`standing-row-${s.id}`}
          >
            <td className="py-3 px-2 lg:px-[18px]"><Medal pos={s.position} /></td>
            <td className="py-3 px-1 lg:px-2">
              <div className="flex items-center gap-2 lg:gap-3">
                <span className="hidden sm:block"><SchoolBadge school={s} soft /></span>
                <span><span className="block font-bold">{s.name}{s.active === false && <span className="chip chip-gray mr-2" data-testid={`standing-inactive-${s.id}`}>معطّلة</span>}{s.withdrawn && <span className="chip chip-red mr-2" data-testid={`standing-withdrawn-${s.id}`}>منسحبة</span>}</span><span className="text-[13px] text-[#5B6660]">{s.governorate}</span>{!s.withdrawn && s.range && s.range[0] !== s.range[1] && <span className="chip chip-cream mr-2 text-[11.5px]" data-testid={`standing-range-${s.id}`}>تتنافس على المراكز {s.range[0]}–{s.range[1]}</span>}</span>
              </div>
            </td>
            <td className="text-center py-3 px-2 hidden sm:table-cell">{s.played}</td>
            <td className="text-center py-3 px-2 hidden sm:table-cell">{s.won}</td>
            <td className="text-center py-3 px-2 hidden sm:table-cell">{s.lost}</td>
            <td className="text-center py-3 px-1.5 lg:px-2">{num(s.qp)}</td>
            <td className="text-center py-3 px-2 lg:px-[18px]"><span className="font-extrabold text-xl text-[#0B5E45]">{s.pts}</span></td>
          </motion.tr>
        ))}
        {!rows.length && <tr><td colSpan={7} className="text-center py-10 text-[#5B6660]">لا توجد مدارس بعد</td></tr>}
      </tbody>
    </table>
  </div>
);
