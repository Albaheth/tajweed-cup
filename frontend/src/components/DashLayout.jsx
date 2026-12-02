import { NavLink, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Icon } from "./Icon";
import { LogoTiles, Tile } from "./Brand";
import { useAuth } from "@/lib/auth";
import { ROLE_LABEL, initial } from "@/lib/fmt";

const NavItem = ({ item }) => (
  <NavLink to={item.to} end={item.end} data-testid={`nav-${item.id}`}
    className={({ isActive }) =>
      `flex items-center gap-3 no-underline px-4 py-3 rounded-[14px] text-[15px] transition-colors ${isActive ? "text-white font-bold shadow-[0_10px_24px_rgba(11,94,69,0.25)]" : "text-[#2B332F] hover:bg-[#F2FAF6]"}`
    }
    style={({ isActive }) => (isActive ? { background: "linear-gradient(135deg, #0B5E45, #16A37A)" } : undefined)}>
    <Icon name={item.icon} />
    {/* نسخة عريضة مخفية تحجز عرض الخط الغامق، فلا يتغير السطر عند التحديد */}
    <span className="flex-1 min-w-0 grid whitespace-nowrap">
      <span className="col-start-1 row-start-1 font-bold invisible" aria-hidden="true">{item.label}</span>
      <span className="col-start-1 row-start-1">{item.label}</span>
    </span>
    {item.badge > 0 && <span className="chip chip-gold" data-testid={`nav-${item.id}-badge`}>{item.badge}</span>}
  </NavLink>
);

// شريط علوي للهاتف: الشعار والمستخدم وتسجيل الخروج، والقائمة أزراراً أفقية تُمرَّر
const MobileBar = ({ nav, subtitle, user, onLogout }) => (
  <header className="no-print lg:hidden sticky top-0 z-30 bg-white shadow-[0_6px_20px_rgba(16,40,30,0.06)] px-4 pt-3 pb-2.5 flex flex-col gap-2.5" data-testid="mobile-bar">
    <div className="flex items-center gap-2.5">
      <LogoTiles size={30} radius={9} showLabel={false} />
      <div className="flex-1 min-w-0"><div className="font-extrabold leading-tight">دوري التجويد</div><div className="text-xs text-[#5B6660] truncate">{subtitle} · {user?.full_name}</div></div>
      <button type="button" aria-label="تسجيل الخروج" onClick={onLogout} className="w-10 h-10 rounded-xl border-0 bg-[#FDECEA] cursor-pointer grid place-items-center text-[#B42318]" data-testid="mobile-logout-button"><Icon name="logout" size={18} /></button>
    </div>
    <nav className="flex gap-1.5 overflow-x-auto -mx-4 px-4 pb-0.5" style={{ scrollbarWidth: "none" }}>
      {nav.map((n) => (
        <NavLink key={n.id} to={n.to} end={n.end} data-testid={`mnav-${n.id}`}
          className={({ isActive }) => `shrink-0 flex items-center gap-1.5 no-underline px-3.5 py-2 rounded-full text-sm whitespace-nowrap ${isActive ? "text-white font-bold" : "text-[#2B332F] bg-[#F2F5F3]"}`}
          style={({ isActive }) => (isActive ? { background: "linear-gradient(135deg, #0B5E45, #16A37A)" } : undefined)}>
          <Icon name={n.icon} size={16} />{n.label}{n.badge > 0 && <span className="chip chip-gold text-[11px] py-0">{n.badge}</span>}
        </NavLink>
      ))}
    </nav>
  </header>
);

// responsive: حساب المدرسة يعمل على الهاتف. وبدونه (الإدارة والتحكيم) يبقى للحاسوب بعرض أدنى 1280px
export const DashLayout = ({ nav, subtitle, children, responsive = false }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const out = () => { logout(); navigate("/login"); };
  return (
    <div className={`min-h-screen bg-[#F4F7F5] ${responsive ? "lg:flex" : "flex min-w-[1280px]"}`} dir="rtl">
      {responsive && <MobileBar nav={nav} subtitle={subtitle} user={user} onLogout={out} />}
      <nav className={`no-print ${responsive ? "hidden lg:flex" : "flex"} w-[276px] shrink-0 bg-white px-[18px] py-7 flex-col gap-1.5 shadow-[-4px_0_30px_rgba(16,40,30,0.04)] sticky top-0 h-screen overflow-y-auto`}>
        <div className="mb-2"><LogoTiles size={40} radius={12} showLabel={false} /></div>
        <div className="text-[21px] font-extrabold">دوري التجويد</div>
        <div className="text-[13px] text-[#5B6660] mb-5">{subtitle}</div>
        {nav.map((n) => <NavItem key={n.id} item={n} />)}
        <div className="mt-auto pt-6">
          <div className="flex items-center gap-2.5 bg-[#F7F9F8] rounded-2xl p-2.5">
            <Tile size={36} radius={12}><span className="font-extrabold">{initial(user?.full_name)}</span></Tile>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-sm truncate" data-testid="current-user-name">{user?.full_name}</div>
              <div className="text-xs text-[#5B6660]">{ROLE_LABEL[user?.role]} · <span dir="ltr">{user?.username}</span></div>
            </div>
            <button type="button" aria-label="تسجيل الخروج" data-testid="logout-button" onClick={out}
              className="w-9 h-9 rounded-xl border-0 bg-white cursor-pointer grid place-items-center text-[#B42318] hover:bg-[#FDECEA] transition-colors">
              <Icon name="logout" size={18} />
            </button>
          </div>
        </div>
      </nav>
      <main className={`flex-1 min-w-0 pb-12 flex flex-col ${responsive ? "px-4 pt-4 gap-4 lg:px-9 lg:pt-7 lg:gap-6" : "px-9 pt-7 gap-6"}`}>{children}</main>
    </div>
  );
};

export const PageHeader = ({ kicker, title, sub, actions }) => (
  <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 lg:gap-6">
    <div className="min-w-0">
      {kicker && <div className="text-[15px] text-[#8A6216] font-semibold">{kicker}</div>}
      <h1 className="text-[26px] lg:text-4xl font-extrabold m-0 leading-tight" data-testid="page-title">{title}</h1>
      {sub && <div className="text-sm lg:text-[15px] text-[#5B6660]">{sub}</div>}
    </div>
    {actions && <div className="flex items-center gap-3 flex-wrap">{actions}</div>}
  </motion.div>
);

export const Stagger = ({ children, className, i = 0 }) => (
  <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, duration: 0.4 }} className={className}>
    {children}
  </motion.div>
);
