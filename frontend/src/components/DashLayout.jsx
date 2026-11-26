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

export const DashLayout = ({ nav, subtitle, children }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="flex min-h-screen bg-[#F4F7F5]" dir="rtl">
      <nav className="no-print w-[276px] shrink-0 bg-white px-[18px] py-7 flex flex-col gap-1.5 shadow-[-4px_0_30px_rgba(16,40,30,0.04)] sticky top-0 h-screen overflow-y-auto">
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
            <button type="button" aria-label="تسجيل الخروج" data-testid="logout-button" onClick={() => { logout(); navigate("/login"); }}
              className="w-9 h-9 rounded-xl border-0 bg-white cursor-pointer grid place-items-center text-[#B42318] hover:bg-[#FDECEA] transition-colors">
              <Icon name="logout" size={18} />
            </button>
          </div>
        </div>
      </nav>
      <main className="flex-1 min-w-0 px-9 pt-7 pb-12 flex flex-col gap-6">{children}</main>
    </div>
  );
};

export const PageHeader = ({ kicker, title, sub, actions }) => (
  <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-between gap-6">
    <div>
      {kicker && <div className="text-[15px] text-[#8A6216] font-semibold">{kicker}</div>}
      <h1 className="text-4xl font-extrabold m-0 leading-tight" data-testid="page-title">{title}</h1>
      {sub && <div className="text-[15px] text-[#5B6660]">{sub}</div>}
    </div>
    {actions && <div className="flex items-center gap-3">{actions}</div>}
  </motion.div>
);

export const Stagger = ({ children, className, i = 0 }) => (
  <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, duration: 0.4 }} className={className}>
    {children}
  </motion.div>
);
