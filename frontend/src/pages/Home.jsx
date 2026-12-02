import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { api, fileUrl } from "@/lib/api";
import { useAuth, homeFor } from "@/lib/auth";
import { fmtDateTime, shortName, sideName, MEDALS, GRADS } from "@/lib/fmt";
import { Icon } from "@/components/Icon";
import { Halos, LogoTiles, StarPattern, AnimatedNumber } from "@/components/Brand";
import { StandingsTable } from "@/components/StandingsTable";
import { Bracket } from "@/components/Bracket";
import { RoundsTabs, NewsList } from "@/components/League";

const FEATURES = [["مباريات مباشرة بالصوت والصورة", "video"], ["ستة أنواع من الأسئلة التفاعلية", "quiz"], ["ترتيب يتحدّث بعد كل مباراة", "chart"]];
const ROUND_WORDS = ["", "الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة", "الثامنة", "التاسعة", "العاشرة"];

const Header = () => {
  const { user } = useAuth();
  return (
    <header className="relative px-4 lg:px-20 py-4 lg:py-[22px] flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <span className="hidden sm:block"><LogoTiles /></span><span className="sm:hidden"><LogoTiles size={30} radius={9} showLabel={false} /></span>
        <div className="mr-1 lg:mr-2"><div className="text-lg lg:text-[22px] font-extrabold leading-tight">دوري التجويد</div><div className="text-xs lg:text-[13px] text-[#5B6660]">نحو الإتقان السديد</div></div>
      </div>
      <nav className="order-3 lg:order-none w-full lg:w-auto flex items-center gap-1 lg:gap-2 bg-white rounded-full p-1.5 shadow-[0_8px_24px_rgba(16,40,30,0.06)] overflow-x-auto" style={{ scrollbarWidth: "none" }}>
        <a href="#top" className="no-underline shrink-0 bg-[#E3F4EC] text-[#0B5E45] px-4 lg:px-5 py-[9px] rounded-full font-semibold text-sm lg:text-[15px]" data-testid="public-nav-home">الرئيسية</a>
        {[["#standings", "الترتيب"], ["#rounds", "الجولات"], ["#news", "الأخبار"], ["/podium", "التتويج"]].map(([h, l]) => (
          <a key={h} href={h} className="no-underline shrink-0 text-[#101412] px-4 lg:px-5 py-[9px] text-sm lg:text-[15px] rounded-full hover:bg-[#F2FAF6] transition-colors" data-testid={`public-nav-${h.replace(/[#/]/, "")}`}>{l}</a>
        ))}
      </nav>
      <Link to={user ? homeFor(user.role) : "/login"} className="btn btn-primary rounded-full px-5 lg:px-7 py-2.5 lg:py-[13px]" data-testid="public-login-button">
        {user ? "لوحتي" : "تسجيل الدخول"}
      </Link>
    </header>
  );
};

const PhotoFrame = ({ data }) => {
  const photo = data?.branding?.school_photo;
  const nm = data?.next_match;
  return (
    <div className="hidden lg:block flex-1 relative h-[640px]">
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6 }}
        className="absolute top-[30px] left-10 w-[560px] h-[500px] rounded-[36px] p-1 shadow-[0_40px_80px_rgba(11,94,69,0.25)]"
        style={{ background: "linear-gradient(135deg, #16A37A, #F0CF7A)" }} data-testid="hero-photo-frame">
        <div className="w-full h-full rounded-[32px] relative overflow-hidden flex flex-col items-center justify-center gap-3 text-white" style={{ background: "linear-gradient(160deg, #0B5E45, #0E7A59)" }}>
          {photo ? (
            <>
              <img src={fileUrl(photo)} alt="صورة المدرسة" className="absolute inset-0 w-full h-full object-cover" data-testid="hero-school-photo" />
              <div className="absolute inset-0" style={{ background: "linear-gradient(160deg, rgba(11,94,69,0.55), rgba(14,122,89,0.25) 60%, rgba(201,150,46,0.25))" }} />
              <StarPattern id="hp-photo" opacity={0.18} />
            </>
          ) : (
            <>
              <StarPattern id="hp" />
              <span className="relative w-[72px] h-[72px] rounded-[22px] bg-white/15 grid place-items-center"><Icon name="cam" size={34} color="#fff" width={1.6} /></span>
              <div className="relative text-[22px] font-bold">مدرسة الخوض للبنين</div>
              <div className="relative text-[15px] text-[#CDEBDD] text-center w-[300px] leading-relaxed">قسم التربية الإسلامية · وزارة التعليم</div>
            </>
          )}
        </div>
      </motion.div>

      {nm && (
        <motion.div initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
          className="absolute top-0 right-0 w-[300px] bg-white/90 backdrop-blur-md rounded-[24px] px-5 py-[18px] shadow-[0_24px_50px_rgba(16,40,30,0.16)]" data-testid="hero-next-match-card">
          <div className="flex justify-between items-center"><span className="text-sm text-[#5B6660]">المباراة القادمة</span><span className="chip chip-mint">الجولة {nm.round}</span></div>
          <div className="flex items-center justify-between mt-3"><span className="text-xl font-bold">{sideName(nm, "a")}</span><span className="w-9 h-9 rounded-xl grid place-items-center text-[13px] font-bold" style={{ background: GRADS[1] }}>ضد</span><span className="text-xl font-bold">{sideName(nm, "b")}</span></div>
          <div className="text-[13px] text-[#5B6660] mt-2">{fmtDateTime(nm.scheduled_at)}</div>
        </motion.div>
      )}

      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }}
        className="absolute bottom-2.5 right-[30px] w-[290px] bg-white rounded-[24px] px-5 py-[18px] shadow-[0_24px_50px_rgba(16,40,30,0.16)]" data-testid="hero-top3-card">
        <div className="text-sm text-[#5B6660] mb-2.5">صدارة الترتيب</div>
        {(data?.standings || []).slice(0, 3).map((t, i) => (
          <div key={t.id} className="flex items-center gap-2.5 py-1.5">
            <span className="w-[34px] h-[34px] rounded-[11px] grid place-items-center font-extrabold text-[15px]" style={{ background: MEDALS[i] }}>{i + 1}</span>
            <span className="flex-1 font-semibold">{shortName(t.name)}</span>
            <span className="font-extrabold text-lg text-[#0B5E45]">{t.pts}</span>
          </div>
        ))}
      </motion.div>

      <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0, y: [0, -6, 0] }} transition={{ delay: 0.6, y: { repeat: Infinity, duration: 3.2, ease: "easeInOut" } }}
        className="absolute top-[260px] -right-2.5 flex items-center gap-2.5 bg-white rounded-[18px] py-2.5 pl-4 pr-3 shadow-[0_20px_40px_rgba(201,150,46,0.25)]">
        <span className="w-[38px] h-[38px] rounded-xl grid place-items-center font-extrabold text-[15px]" style={{ background: GRADS[1] }}>+1</span>
        <span><span className="block font-bold text-[15px]">أحسنتم</span><span className="text-xs text-[#5B6660]">بارك الله فيكم</span></span>
      </motion.div>
    </div>
  );
};

// للهاتف: المباراة القادمة وصدارة الترتيب بطاقتين متتاليتين بدل لوحة الصورة
const MobileCards = ({ data }) => {
  const nm = data?.next_match;
  return (
    <div className="lg:hidden flex flex-col gap-3 mt-6" data-testid="hero-mobile-cards">
      {nm && (
        <div className="bg-white rounded-[22px] px-4 py-4 shadow-[0_16px_34px_rgba(16,40,30,0.1)]">
          <div className="flex justify-between items-center"><span className="text-sm text-[#5B6660]">المباراة القادمة</span><span className="chip chip-mint">الجولة {nm.round}</span></div>
          <div className="flex items-center justify-between mt-3 gap-2"><span className="text-lg font-bold">{sideName(nm, "a")}</span><span className="w-9 h-9 shrink-0 rounded-xl grid place-items-center text-[13px] font-bold" style={{ background: GRADS[1] }}>ضد</span><span className="text-lg font-bold text-left">{sideName(nm, "b")}</span></div>
          <div className="text-[13px] text-[#5B6660] mt-2">{fmtDateTime(nm.scheduled_at)}</div>
        </div>
      )}
      {(data?.standings || []).length > 0 && (
        <div className="bg-white rounded-[22px] px-4 py-4 shadow-[0_16px_34px_rgba(16,40,30,0.1)]">
          <div className="text-sm text-[#5B6660] mb-2">صدارة الترتيب</div>
          {data.standings.slice(0, 3).map((t, i) => (
            <div key={t.id} className="flex items-center gap-2.5 py-1.5">
              <span className="w-[32px] h-[32px] rounded-[10px] grid place-items-center font-extrabold text-[15px]" style={{ background: MEDALS[i] }}>{i + 1}</span>
              <span className="flex-1 font-semibold">{shortName(t.name)}</span>
              <span className="font-extrabold text-lg text-[#0B5E45]">{t.pts}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const Hero = ({ data }) => (
  <section className="relative px-4 lg:px-20 pt-4 lg:pt-12 pb-8 lg:pb-10 flex gap-14 items-center">
    <motion.div initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5 }} className="w-full lg:w-[610px]">
      <div className="inline-flex items-center gap-2.5 bg-white rounded-full px-[14px] lg:px-[18px] py-2 text-xs lg:text-sm font-medium shadow-[0_6px_18px_rgba(16,40,30,0.06)]"><span className="w-2 h-2 rounded-full bg-[#16A37A]" />مدرسة الخوض للبنين (9–12) · قسم التربية الإسلامية</div>
      <h1 className="text-[50px] lg:text-[88px] font-extrabold leading-[1.3] mt-4 lg:mt-[22px] mb-0" data-testid="hero-title">دوري التجويد</h1>
      <div className="text-[34px] lg:text-[58px] font-extrabold leading-[1.5] mt-[6px] pb-[4px] grad-text" data-testid="hero-subtitle">نحو الإتقان السديد</div>
      <div className="flex items-center gap-3 text-base lg:text-xl font-medium mt-3.5 text-[#2B332F]">مباشر <span className="w-1.5 h-1.5 rounded-full bg-[#16A37A]" /> تفاعلي <span className="w-1.5 h-1.5 rounded-full bg-[#16A37A]" /> ولكل مدرسة مركزها</div>
      <div className="flex flex-col gap-3 mt-[26px]">
        {FEATURES.map(([t, icon], i) => (
          <motion.div key={t} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.1 }}
            className="flex items-center gap-3.5 bg-white rounded-[18px] px-4 py-3 shadow-[0_8px_22px_rgba(16,40,30,0.06)] w-full lg:w-[470px]">
            <span className="tile w-10 h-10 rounded-xl" style={{ background: GRADS[0] }}><Icon name="check" color="#fff" width={2.6} /></span>
            <span className="flex-1 text-base lg:text-lg font-semibold">{t}</span>
            <Icon name={icon} size={28} color="#C9962E" width={1.6} />
          </motion.div>
        ))}
      </div>
      <a href="#standings" className="inline-flex items-center gap-3.5 mt-7 no-underline text-white rounded-[20px] py-2.5 pr-2.5 pl-[30px] shadow-[0_18px_40px_rgba(11,94,69,0.3)] transition-transform hover:-translate-y-0.5" style={{ background: GRADS[0] }} data-testid="hero-standings-cta">
        <span className="w-12 h-12 rounded-[14px] bg-white grid place-items-center"><Icon name="trophy" size={24} color="#0B5E45" width={2} /></span>
        <span className="text-lg lg:text-[22px] font-bold">تابع الترتيب <span className="text-[#F0CF7A]">الآن</span></span>
      </a>
      <MobileCards data={data} />
    </motion.div>
    <PhotoFrame data={data} />
  </section>
);

const StatsStrip = ({ s }) => {
  const items = [[s?.schools, "مدارس من محافظات مختلفة", "school"], [s?.matches, "مباراة مباشرة", "video"], [s?.questions_per_match, "أسئلة في كل مباراة", "quiz"], [s?.honors, "مراكز مكرَّمة وشهادة لكل مدرسة", "trophy"]];
  return (
    <section className="relative mx-4 lg:mx-20 card grid grid-cols-2 lg:grid-cols-4" data-testid="stats-strip">
      {items.map(([v, l, icon], i) => (
        <div key={l} className={`flex items-center gap-2.5 lg:gap-3.5 px-3.5 lg:px-7 py-4 lg:py-6 ${i < 3 ? "lg:border-l lg:border-[#EEF1EF]" : ""}`}>
          <span className="tile w-10 h-10 lg:w-[52px] lg:h-[52px] rounded-2xl bg-[#E3F4EC] shrink-0"><Icon name={icon} size={22} color="#0B5E45" /></span>
          <div className="min-w-0"><div className="text-[22px] lg:text-[28px] font-extrabold leading-tight"><AnimatedNumber value={v || 0} /></div><div className="text-xs lg:text-sm text-[#5B6660] leading-snug">{l}</div></div>
        </div>
      ))}
    </section>
  );
};

const Footer = () => (
  <footer className="relative overflow-hidden bg-[#08402F] text-[#CDEBDD] px-4 lg:px-20 py-7 lg:py-9 flex flex-col-reverse lg:flex-row gap-4 justify-between items-start lg:items-center">
    <StarPattern id="fp" opacity={0.1} />
    <div className="relative"><div className="text-xl lg:text-2xl font-extrabold text-[#F0CF7A]">دوري التجويد نحو الإتقان السديد</div><div className="text-sm lg:text-[15px] mt-1">وزارة التعليم · مدرسة الخوض للبنين (9–12) · قسم التربية الإسلامية</div></div>
    <div className="relative"><LogoTiles size={46} radius={14} dashed="#F0CF7A" showLabel={false} dark /></div>
  </footer>
);

export default function Home() {
  const { data } = useQuery({ queryKey: ["public-home"], queryFn: () => api.get("/public/home").then((r) => r.data) });
  const after = data?.last_finished_round;
  const defaultRound = data?.rounds?.find((r) => r.state === "upcoming")?.round || after || 1;
  const isBracket = (data?.rounds || []).some((r) => r.matches.some((m) => m.bracket));
  return (
    <div id="top" dir="rtl" className="relative overflow-hidden bg-[#F4F7F5]" data-testid="public-home">
      <Halos />
      <Header />
      <Hero data={data} />
      <StatsStrip s={data?.stats} />
      <section id="standings" className="relative px-4 lg:px-20 pt-10 lg:pt-16 flex flex-col lg:flex-row gap-7">
        <div className="flex-1 min-w-0">
          <div className="flex flex-col lg:flex-row justify-between lg:items-end gap-2 mb-[18px]">
            <div><h2 className="text-[28px] lg:text-[40px] font-extrabold m-0 leading-tight">جدول الترتيب</h2><div className="text-sm lg:text-base text-[#5B6660]">لا أحد مغلوب في العلم، ولكل مدرسة مركزها{after ? ` · بعد الجولة ${ROUND_WORDS[after] || after}` : ""}</div></div>
            <span className="self-start text-xs lg:text-sm text-[#5B6660] bg-white px-4 py-2 rounded-full">{isBracket ? "مسار التصفيات ← نقاط الدوري ← نقاط الأسئلة" : "نقاط الدوري ← نقاط الأسئلة ← المواجهة المباشرة"}</span>
          </div>
          <StandingsTable rows={data?.standings || []} />
        </div>
        <aside id="news" className="w-full lg:w-[380px]">
          <h2 className="text-[26px] lg:text-[32px] font-extrabold mt-2 mb-4 lg:mb-[22px] leading-tight">الأخبار</h2>
          <NewsList items={(data?.news || []).slice(0, 4)} />
        </aside>
      </section>
      {isBracket && (
        <section id="bracket" className="relative px-4 lg:px-20 pt-10 lg:pt-16" data-testid="public-bracket">
          <h2 className="text-[28px] lg:text-[40px] font-extrabold m-0 leading-tight">شجرة التصفيات</h2>
          <div className="text-sm lg:text-base text-[#5B6660] mb-5">الفائز يلاقي الفائز والخاسر يلاقي الخاسر، وتُحسم المراكز كلها في الجولة الأخيرة</div>
          <div className="overflow-x-auto -mx-4 px-4 lg:mx-0 lg:px-0 pb-2"><div className="min-w-[980px] lg:min-w-0"><Bracket rounds={data?.rounds || []} standings={data?.standings || []} /></div></div>
        </section>
      )}
      <div id="rounds" className="relative px-4 lg:px-20 pt-10 lg:pt-16 pb-12 lg:pb-[72px]"><RoundsTabs rounds={data?.rounds || []} defaultRound={defaultRound} /></div>
      <Footer />
    </div>
  );
}
