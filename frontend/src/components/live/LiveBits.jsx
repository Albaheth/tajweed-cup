import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { fmtClock, quality } from "@/lib/live";
import { shortName } from "@/lib/fmt";
import { LogoTiles } from "@/components/Brand";

export const G = "linear-gradient(135deg, #0B5E45, #16A37A)";
export const GOLD = "linear-gradient(135deg, #F0CF7A, #C9962E)";

export function TimerRing({ left, total, size = 76 }) {
  const c = 201;
  const off = total ? c * (1 - left / total) : c;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} data-testid="timer-ring">
      <svg width={size} height={size} viewBox="0 0 76 76" aria-hidden="true">
        <defs><linearGradient id="tg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#16A37A" /><stop offset="1" stopColor="#0B5E45" /></linearGradient></defs>
        <circle cx="38" cy="38" r="32" fill="none" stroke="#EEF3F0" strokeWidth="7" />
        <circle cx="38" cy="38" r="32" fill="none" stroke={left ? (left <= 10 ? "#E5484D" : "url(#tg)") : "#D5DDD9"} strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={off} transform="rotate(-90 38 38)" style={{ transition: "stroke-dashoffset .3s linear" }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center font-extrabold text-[21px]" data-testid="timer-value">{fmtClock(left)}</div>
    </div>
  );
}

export function TopBar({ st, you, extra }) {
  const a = st.match.school_a, b = st.match.school_b;
  const cel = st.celebrate;
  const box = (gold) => ({ width: 46, height: 46, borderRadius: 14, display: "grid", placeItems: "center", fontSize: 26, fontWeight: 800, background: gold ? GOLD : "rgba(255,255,255,0.14)", color: gold ? "#101412" : "#fff" });
  return (
    <div className="relative mx-3 lg:mx-6 mt-3 lg:mt-[18px] lg:h-[76px] bg-white/90 rounded-3xl shadow-[0_10px_30px_rgba(16,40,30,0.07)] flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 px-3 py-2.5 lg:py-0 lg:px-5">
      <div className="hidden lg:flex items-center gap-2">
        <LogoTiles size={44} radius={14} showLabel={false} />
        <div className="mr-2"><div className="text-xl font-extrabold leading-tight">دوري التجويد نحو الإتقان السديد</div><div className="text-[13px] text-[#5B6660]">الجولة {st.match.round} · مباراة مباشرة</div></div>
      </div>
      <div className="w-full lg:w-auto flex items-center justify-between lg:justify-start gap-2 lg:gap-4 text-white rounded-[18px] py-2 pr-3 pl-2 lg:pr-5 lg:pl-2.5" style={{ background: "linear-gradient(135deg, #08402F, #0B5E45 50%, #16A37A)" }} data-testid="score-pill">
        <span className="font-bold text-sm lg:text-[17px] truncate">{shortName(a?.name)}</span>
        <span style={box(cel?.side === "a")} data-testid="score-a">{st.score.a}</span>
        <span className="text-[11px] lg:text-[13px] text-[#CDEBDD] whitespace-nowrap">السؤال {Math.max(0, st.idx + 1)} / {st.total}</span>
        <span style={box(cel?.side === "b")} data-testid="score-b">{st.score.b}</span>
        <span className="font-bold text-sm lg:text-[17px] truncate">{shortName(b?.name)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 lg:gap-2.5">
        {extra}
        {you && <span className="hidden lg:inline text-sm text-[#5B6660]">أنتم: <b className="text-[#101412]">{you}</b></span>}
        <span className="flex items-center gap-2 bg-[#FDECEC] text-[#B42318] rounded-full px-3.5 py-1.5 text-[13px] font-bold"><span className="w-2 h-2 rounded-full bg-[#E5484D] animate-pulse" />مباشر</span>
      </div>
    </div>
  );
}

const COLORS = ["#0B5E45", "#F0CF7A", "#16A37A", "#C9962E", "#FFFFFF", "#7FCFAF", "#E9B98C"];

export function Celebration({ cel }) {
  const [show, setShow] = useState(null);
  const last = useRef(null);
  useEffect(() => {
    if (cel && cel.at !== last.current) {
      last.current = cel.at;
      setShow(cel);
      const t = setTimeout(() => setShow(null), cel.final ? 9000 : 3800);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [cel]);
  return (
    <AnimatePresence>
      {show && (
        <motion.div key={show.at} className="fixed inset-0 pointer-events-none z-50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} data-testid="celebration">
          {/* قصاصات تتساقط باستمرار طوال مدة الاحتفال */}
          {Array.from({ length: show.final ? 90 : 60 }).map((_, i) => {
            const round = i % 6 === 0;
            const dur = 3.2 + ((i * 37) % 25) / 10;
            return (
              <span key={i} className="confetti-piece" aria-hidden="true"
                style={{ left: `${((i * 139) % 1400) / 14}%`, width: round ? 11 : 8 + (i % 3) * 3, height: round ? 11 : 14 + (i % 4) * 4,
                  background: COLORS[i % 7], borderRadius: round ? "50%" : 3,
                  animationDuration: `${dur}s, ${1.4 + (i % 5) * 0.3}s`, animationDelay: `-${((i * 53) % 100) / 100 * dur}s, 0s`,
                  "--sway": `${(i % 2 ? 1 : -1) * (18 + (i % 4) * 10)}px`, "--spin": `${(i % 2 ? 1 : -1) * (360 + (i % 3) * 180)}deg` }} />
            );
          })}
          <motion.div initial={{ scale: 0.7, y: -20 }} animate={{ scale: 1, y: 0 }} className="absolute top-[112px] left-1/2 -translate-x-1/2 flex items-center gap-4 bg-white rounded-[26px] py-3.5 pl-7 pr-4 shadow-[0_30px_60px_rgba(201,150,46,0.35)]">
            <span className="w-[60px] h-[60px] rounded-[18px] grid place-items-center" style={{ background: GOLD }}>
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#101412" strokeWidth="1.8" strokeLinejoin="round"><path d="M12 3l2.7 6 6.3.6-4.8 4.3 1.4 6.4L12 17l-5.6 3.3 1.4-6.4L3 9.6 9.3 9z" /></svg>
            </span>
            <span>
              <span className="block text-[34px] font-extrabold leading-tight" style={{ background: "linear-gradient(90deg, #0B5E45, #16A37A 60%, #C9962E)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>{show.final ? "مبارك الفوز!" : "أحسنتم!"}</span>
              <span className="text-base text-[#2B332F]">بارك الله فيكم · {show.name} {!show.final && <b className="text-[#0B5E45]">+{show.points}</b>}</span>
            </span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function QualityChip({ rtt, testId }) {
  const q = quality(rtt);
  return (
    <span className={`chip ${q.cls} flex items-center gap-1.5`} data-testid={testId}>
      <span className="flex items-end gap-0.5 h-3">{[1, 2, 3].map((b) => <span key={b} className="w-1 rounded-sm" style={{ height: b * 4, background: b <= q.bars ? "currentColor" : "rgba(0,0,0,0.15)" }} />)}</span>
      الاتصال: {q.label}{rtt != null && <span dir="ltr" className="opacity-70 text-[11px]">{rtt}ms</span>}
    </span>
  );
}

export function PauseBanner({ st }) {
  if (st.phase !== "running" || st.timer.running || !st.pause_reason) return null;
  return <div className="mx-6 mt-3 rounded-2xl bg-[#FBF1DA] text-[#6B5320] font-bold px-5 py-3 text-center" data-testid="pause-banner">المؤقت متوقف · {st.pause_reason}</div>;
}

export function ConnBadge({ conn, reconnect }) {
  if (conn === "open") return null;
  return (
    <div className="fixed bottom-4 left-4 z-50 rounded-2xl bg-[#101412] text-white pl-2 pr-4 py-2 text-sm font-bold flex items-center gap-3" data-testid="reconnecting-badge">
      {conn === "connecting" ? "جارٍ الاتصال بالغرفة…" : "انقطع الاتصال بالغرفة… جارٍ إعادة الاتصال"}
      {reconnect && <button type="button" className="btn btn-gold text-xs py-1.5 px-3" onClick={reconnect} data-testid="reconnect-now-button">أعد الاتصال الآن</button>}
    </div>
  );
}

// زر واحد يعيد الاتصال بالغرفة والفيديو معاً، دون تحديث الصفحة ودون فقد أي إجابة
export function ReconnectButton({ reconnect, className = "" }) {
  return (
    <button type="button" className={`btn btn-white text-sm py-2 px-3.5 ${className}`} onClick={() => { reconnect(); }} title="إعادة الاتصال بالغرفة والفيديو" data-testid="reconnect-button">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></svg>
      إعادة الاتصال
    </button>
  );
}

// عرض القرعة: تتناوب المدرستان ثم تستقر على من تبدأ
export function DrawOverlay({ st }) {
  const [show, setShow] = useState(null);
  const [hi, setHi] = useState(0);
  const seen = useRef(null);
  const d = st?.draw;
  useEffect(() => {
    if (!d || d.at === seen.current) return undefined;
    seen.current = d.at;
    if (st.now - d.at > 15000 || st.idx >= 0) return undefined;  // لمن حضر القرعة فقط، لا لمن يدخل أثناء الأسئلة
    setShow({ ...d, done: false });
    let i = 0, delay = 90, t;
    const step = () => {
      i += 1; setHi(i % 2);
      delay *= 1.13;
      if (delay < 420) t = setTimeout(step, delay);
      else { setHi(d.side === "a" ? 0 : 1); setShow({ ...d, done: true }); t = setTimeout(() => setShow(null), 5000); }
    };
    t = setTimeout(step, delay);
    return () => clearTimeout(t);
  }, [d?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = [st?.match?.school_a?.name, st?.match?.school_b?.name];
  return (
    <AnimatePresence>
      {show && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center bg-[#03170F]/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} data-testid="draw-overlay">
          <motion.div initial={{ scale: 0.85 }} animate={{ scale: 1 }} className="bg-white rounded-[32px] px-12 py-9 text-center shadow-[0_30px_80px_rgba(0,0,0,0.35)] min-w-[620px]">
            <div className="text-[#8A6216] font-bold text-lg">القرعة · من يبدأ؟</div>
            <div className="flex gap-4 mt-5">
              {names.map((n, i) => (
                <div key={i} className="flex-1 rounded-[22px] px-5 py-6 text-2xl font-extrabold transition-all duration-100"
                  style={hi === i ? { background: GOLD, color: "#101412", transform: "scale(1.05)", boxShadow: "0 18px 40px rgba(201,150,46,0.45)" } : { background: "#F1F4F2", color: "#5B6660" }}>{n}</div>
              ))}
            </div>
            <div className="h-12 mt-5 text-[28px] font-extrabold" style={{ color: "#0B5E45" }}>{show.done ? `تبدأ ${names[show.side === "a" ? 0 : 1]} · بالتوفيق للجميع` : ""}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
