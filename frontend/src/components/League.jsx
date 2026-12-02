import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { fmtDate, fmtTime, shortName, sideName, sidePending, ROUND_STATE, num, GRADS } from "@/lib/fmt";
import { Icon } from "./Icon";
import { RichText } from "./RichText";

const MatchScore = ({ m }) => {
  const done = m.status === "finished";
  const cA = done && m.score_a > m.score_b ? "#0B5E45" : "#8A938E";
  const cB = done && m.score_b > m.score_a ? "#0B5E45" : "#8A938E";
  return (
    <div className="card rounded-[24px] px-[22px] py-5" data-testid={`public-match-${m.id}`}>
      <div className="flex justify-between text-[13px] text-[#5B6660]">
        <span>{fmtDate(m.scheduled_at)} · {fmtTime(m.scheduled_at)}</span>
        <span className={`chip ${m.forfeit ? "chip-gold" : done ? "chip-mint" : "chip-gray"}`}>{m.forfeit ? "فوز بالانسحاب" : done ? "انتهت" : "مجدولة"}</span>
      </div>
      <div className="flex items-center justify-between mt-4 gap-2">
        <span className={sidePending(m, "a") ? "text-[14px] font-semibold text-[#8A938E]" : "font-bold text-[17px]"}>{sideName(m, "a")}</span>
        {done ? (
          <span className="text-[26px] font-extrabold whitespace-nowrap"><span style={{ color: cA }}>{num(m.score_a)}</span><span className="text-[#C9962E]"> – </span><span style={{ color: cB }}>{num(m.score_b)}</span></span>
        ) : (
          <span className="w-9 h-9 rounded-xl grid place-items-center text-[13px] font-bold shrink-0" style={{ background: GRADS[1] }}>ضد</span>
        )}
        <span className={sidePending(m, "b") ? "text-[14px] font-semibold text-[#8A938E]" : "font-bold text-[17px]"}>{sideName(m, "b")}</span>
      </div>
      {m.stage && <div className="mt-3 text-[12.5px] font-semibold text-[#8A6216]">المباراة {m.no} · {m.stage}</div>}
    </div>
  );
};

export const RoundsTabs = ({ rounds = [], defaultRound }) => {
  const [active, setActive] = useState(defaultRound || rounds[0]?.round);
  useEffect(() => { if (defaultRound) setActive(defaultRound); }, [defaultRound]);
  const current = rounds.find((r) => r.round === active);
  return (
    <section>
      <div className="flex justify-between items-center mb-5">
        <h2 className="text-[28px] lg:text-[40px] font-extrabold m-0 leading-tight">الجولات</h2>
        <div className="flex gap-1.5 bg-white p-1.5 rounded-full shadow-[0_8px_24px_rgba(16,40,30,0.06)] overflow-x-auto max-w-[62vw] lg:max-w-none" style={{ scrollbarWidth: "none" }}>
          {rounds.map((r) => (
            <button key={r.round} type="button" onClick={() => setActive(r.round)} data-testid={`round-tab-${r.round}`}
              className="shrink-0 whitespace-nowrap text-sm rounded-full px-3 lg:px-4 py-2 border-0 cursor-pointer transition-colors"
              style={r.round === active ? { background: GRADS[0], color: "#fff", fontWeight: 700 } : { background: "transparent", color: "#2B332F" }}>
              الجولة {r.round}
            </button>
          ))}
        </div>
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={active} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-[18px]">
          {current?.matches.map((m) => <MatchScore key={m.id} m={m} />)}
        </motion.div>
      </AnimatePresence>
      {current?.byes?.length > 0 && <div className="mt-3 text-sm text-[#5B6660]">تستريح في هذه الجولة: {current.byes.map((b) => b.name).join("، ")}</div>}
      {!rounds.length && <div className="card p-10 text-center text-[#5B6660]">لم يُولَّد الجدول بعد</div>}
    </section>
  );
};

export const RoundCard = ({ r, onMatchClick, actions }) => {
  const st = ROUND_STATE[r.state];
  const next = r.state === "upcoming";
  return (
    <div className="bg-white rounded-[24px] px-5 py-[18px]" data-testid={`round-card-${r.round}`}
      style={{ boxShadow: next ? "0 0 0 2px #F0CF7A, 0 18px 40px rgba(201,150,46,0.2)" : "0 12px 32px rgba(16,40,30,0.07)" }}>
      <div className="flex justify-between items-center"><span className="font-extrabold text-[17px]">الجولة {r.round}</span><span className={`chip ${st.cls}`}>{st.label}</span></div>
      <div className="text-[13px] text-[#5B6660] mt-0.5 mb-2">{fmtDate(r.date)} · {fmtTime(r.date)}{(() => { const last = r.matches.reduce((a, m) => (m.scheduled_at > a ? m.scheduled_at : a), r.date); return last.slice(0, 10) !== r.date.slice(0, 10) ? ` ← حتى ${fmtDate(last)}` : ""; })()}</div>
      {r.matches.map((m) => (
        <button key={m.id} type="button" disabled={!onMatchClick} onClick={() => onMatchClick?.(m)} data-testid={`match-row-${m.id}`}
          className="w-full flex justify-between items-center gap-1 text-sm py-1.5 border-0 border-t border-solid border-[#F0F3F1] bg-transparent cursor-pointer disabled:cursor-default hover:bg-[#F7F9F8] rounded-md px-1 transition-colors">
          {m.no && <span className="text-[11px] font-bold text-[#8A6216] w-7 text-right shrink-0">م{m.no}</span>}
          {m.scheduled_at !== r.date && (
            <span className="text-[10.5px] font-semibold shrink-0 rounded-full px-1.5" style={{ color: m.time_override ? "#8A6216" : "#2A6FB8", background: m.time_override ? "#FBF1DA" : "#EAF3FC" }} data-testid={`match-when-${m.id}`}>
              {m.scheduled_at.slice(0, 10) !== r.date.slice(0, 10) ? fmtDate(m.scheduled_at) : ""}{m.scheduled_at.slice(0, 10) !== r.date.slice(0, 10) && fmtTime(m.scheduled_at) !== fmtTime(r.date) ? " · " : ""}{fmtTime(m.scheduled_at) !== fmtTime(r.date) ? fmtTime(m.scheduled_at) : ""}
            </span>
          )}
          <span className={`flex-1 text-right ${sidePending(m, "a") ? "text-[11.5px] text-[#8A938E]" : "font-semibold"}`}>{sideName(m, "a")}</span>
          {m.forfeit ? <span className="text-[11px] font-extrabold text-[#8A6216] bg-[#FBF1DA] rounded-full px-2 shrink-0" title={`فوز بالانسحاب ${num(m.score_a)} – ${num(m.score_b)}`} data-testid={`match-forfeit-${m.id}`}>انسحاب</span>
            : m.status === "finished" ? <span className="text-xs font-extrabold text-[#0B5E45] px-1.5 shrink-0">{num(m.score_a)} – {num(m.score_b)}</span> : <span className="text-xs text-[#8A6216] font-bold px-1.5 shrink-0">ضد</span>}
          <span className={`flex-1 text-left ${sidePending(m, "b") ? "text-[11.5px] text-[#8A938E]" : "font-semibold"}`}>{sideName(m, "b")}</span>
        </button>
      ))}
      {r.byes?.length > 0 && <div className="text-xs text-[#5B6660] pt-2 border-t border-[#F0F3F1]">استراحة: {r.byes.map((b) => shortName(b.name)).join("، ")}</div>}
      {actions}
    </div>
  );
};

const TAG_STYLE = { "إعلان": ["bell", GRADS[0]], "تنبيه تقني": ["wifi", GRADS[2]], "تكريم": ["star", GRADS[1]], "خبر": ["book", GRADS[3]] };

export const NewsList = ({ items = [] }) => (
  <div className="flex flex-col gap-3.5" data-testid="news-list">
    {items.map((n, i) => {
      const [icon, g] = TAG_STYLE[n.tag] || TAG_STYLE["خبر"];
      return (
        <motion.article key={n.id} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.06 }}
          className="card rounded-[22px] px-5 py-[18px] flex gap-3.5" data-testid={`news-item-${n.id}`}>
          <span className="tile w-[46px] h-[46px]" style={{ background: g }}><Icon name={icon} size={22} color="#fff" /></span>
          <div>
            <div className="text-[13px] text-[#8A6216] font-semibold">{n.tag} · {fmtDate(n.published_at)}</div>
            <div className="font-bold text-[17px] leading-normal mt-0.5">{n.title}</div>
            <RichText as="div" text={n.body} className="text-sm text-[#5B6660] leading-relaxed mt-0.5" />
          </div>
        </motion.article>
      );
    })}
    {!items.length && <div className="card p-8 text-center text-[#5B6660]">لا توجد أخبار بعد</div>}
  </div>
);
