import { motion } from "framer-motion";
import { shortName } from "@/lib/fmt";
import { SchoolBadge } from "@/components/Brand";
import { G, GOLD } from "@/components/live/LiveBits";

const Stat = ({ label, a, b, testId }) => (
  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-2 border-t border-[#F0F3F1]" data-testid={testId}>
    <span className="text-xl font-extrabold text-[#0B5E45] text-center">{a ?? "—"}</span>
    <span className="text-sm text-[#5B6660] w-40 text-center">{label}</span>
    <span className="text-xl font-extrabold text-[#8A6216] text-center">{b ?? "—"}</span>
  </div>
);

export function WinCard({ st, footer }) {
  const m = st.match;
  const winSide = m.winner_id === m.school_a?.id ? "a" : "b";
  const winner = m[`school_${winSide}`];
  const s = st.stats || {};
  const sa = s.a || {}, sb = s.b || {};
  return (
    <motion.div initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", damping: 18 }}
      className="relative bg-white rounded-[36px] shadow-[0_40px_90px_rgba(11,94,69,0.22)] w-[760px] overflow-hidden" data-testid="win-card">
      <div className="relative text-white text-center px-10 pt-9 pb-16" style={{ background: "linear-gradient(135deg, #08402F, #0B5E45 50%, #16A37A)" }}>
        <div aria-hidden="true" className="absolute -top-24 left-1/2 -translate-x-1/2 w-[420px] h-[420px] rounded-full" style={{ background: "radial-gradient(circle, rgba(240,207,122,0.45), rgba(240,207,122,0) 70%)" }} />
        <div className="relative text-sm text-[#CDEBDD]">الجولة {m.round} · النتيجة النهائية</div>
        <div className="relative text-[52px] font-extrabold leading-[1.3] mt-1" style={{ background: "linear-gradient(90deg, #F0CF7A, #fff 50%, #F0CF7A)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>مبارك الفوز!</div>
        <div className="relative text-xl font-bold mt-1" data-testid="win-card-winner">{winner?.name}</div>
      </div>
      <div className="relative -mt-11 mx-8 bg-white rounded-[26px] shadow-[0_16px_40px_rgba(16,40,30,0.1)] px-6 py-4 flex items-center justify-between">
        <span className="flex items-center gap-3 font-bold text-lg"><SchoolBadge school={m.school_a} idx={0} size={46} />{shortName(m.school_a?.name)}</span>
        <span className="flex items-center gap-3" data-testid="win-card-score">
          <span className="w-14 h-14 rounded-2xl grid place-items-center text-3xl font-extrabold" style={winSide === "a" ? { background: GOLD } : { background: "#F1F4F2" }}>{st.score.a}</span>
          <span className="text-[#C9962E] font-bold">—</span>
          <span className="w-14 h-14 rounded-2xl grid place-items-center text-3xl font-extrabold" style={winSide === "b" ? { background: GOLD } : { background: "#F1F4F2" }}>{st.score.b}</span>
        </span>
        <span className="flex items-center gap-3 font-bold text-lg">{shortName(m.school_b?.name)}<SchoolBadge school={m.school_b} idx={1} size={46} /></span>
      </div>
      <div className="px-10 pt-4 pb-7">
        <Stat label="إجابات صحيحة" a={sa.correct} b={sb.correct} testId="stat-correct" />
        <Stat label="نصف الدرجة" a={sa.half} b={sb.half} testId="stat-half" />
        <Stat label="متوسط زمن الإجابة (ث)" a={sa.avg_seconds} b={sb.avg_seconds} testId="stat-avg" />
        <div className="flex justify-center gap-2 mt-3 text-sm">
          <span className="chip chip-mint">{s.questions || 0} سؤالاً</span>
          {s.minutes && <span className="chip chip-cream">مدة المباراة {s.minutes} دقيقة</span>}
          {st.ended_early && <span className="chip chip-gold">أُنهيت مبكراً</span>}
        </div>
        <div className="text-center text-[#5B6660] mt-3">لا أحد مغلوب في العلم · بارك الله في الفريقين</div>
        {footer && <div className="flex justify-center mt-4">{footer}</div>}
      </div>
      <div className="h-2" style={{ background: G }} />
    </motion.div>
  );
}
