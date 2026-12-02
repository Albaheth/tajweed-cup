import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useAuth, homeFor } from "@/lib/auth";
import { errMsg, api } from "@/lib/api";
import { Icon } from "@/components/Icon";
import { LogoTiles, StarPattern, Halos } from "@/components/Brand";

const AuthShell = ({ title, sub, children }) => (
  <div dir="rtl" className="relative min-h-screen overflow-hidden bg-[#F4F7F5] grid place-items-center py-6 px-4 lg:py-12">
    <Halos />
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="relative card rounded-[28px] lg:rounded-[32px] w-full max-w-[1040px] lg:min-h-[600px] flex flex-col-reverse lg:flex-row overflow-hidden">
      <div className="flex-1 p-6 lg:p-14 flex flex-col justify-center">
        <Link to="/" className="text-sm text-[#5B6660] no-underline mb-8 flex items-center gap-1.5 hover:text-[#0B5E45]" data-testid="back-home-link"><Icon name="arrow" size={16} className="rotate-180" /> العودة للرئيسية</Link>
        <h1 className="text-[30px] lg:text-[40px] font-extrabold m-0 leading-tight">{title}</h1>
        <div className="text-[#5B6660] mt-1 mb-6 lg:mb-8">{sub}</div>
        {children}
      </div>
      <div className="lg:w-[440px] relative overflow-hidden text-white p-6 lg:p-12 flex flex-row lg:flex-col items-center lg:items-stretch gap-4 justify-between" style={{ background: "linear-gradient(160deg, #08402F, #0B5E45 50%, #16A37A)" }}>
        <StarPattern id="lp" />
        <div aria-hidden="true" className="absolute -top-20 -left-16 w-72 h-72 rounded-full" style={{ background: "radial-gradient(circle, rgba(240,207,122,0.45), rgba(240,207,122,0) 70%)" }} />
        <div className="relative hidden lg:block"><LogoTiles size={52} dashed="#F0CF7A" dark /></div>
        <div className="relative">
          <div className="text-[28px] lg:text-[44px] font-extrabold leading-tight">دوري التجويد</div>
          <div className="text-[20px] lg:text-[30px] font-extrabold text-[#F0CF7A]">نحو الإتقان السديد</div>
          <div className="text-[#CDEBDD] mt-3 leading-relaxed hidden lg:block">مدرسة الخوض للبنين (9–12) · قسم التربية الإسلامية · وزارة التعليم بسلطنة عُمان</div>
        </div>
      </div>
    </motion.div>
  </div>
);

const PwField = ({ value, onChange, testId, label, autoComplete }) => {
  const [show, setShow] = useState(false);
  return (
    <label className="label">{label}
      <div className="relative">
        <input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} className="field pl-12" dir="ltr" data-testid={testId} autoComplete={autoComplete} required />
        <button type="button" onClick={() => setShow(!show)} className="absolute left-3 top-1/2 -translate-y-1/2 bg-transparent border-0 cursor-pointer text-[#5B6660]" aria-label="إظهار كلمة المرور" data-testid={`${testId}-toggle`}><Icon name="eye" size={18} /></button>
      </div>
    </label>
  );
};

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState(() => sessionStorage.getItem("tj_kicked") || "");
  const [busy, setBusy] = useState(false);
  const [taken, setTaken] = useState(false);   // الحساب متصل من جهاز آخر
  const go = async (force) => {
    setBusy(true);
    setErr("");
    sessionStorage.removeItem("tj_kicked");
    try {
      const u = await login(username, password, force);
      nav(u.must_change_password ? "/change-password" : homeFor(u.role), { replace: true });
    } catch (ex) {
      setTaken(ex?.response?.status === 409);
      setErr(errMsg(ex));
    } finally {
      setBusy(false);
    }
  };
  const submit = (e) => { e.preventDefault(); go(false); };
  return (
    <AuthShell title="تسجيل الدخول" sub="أدخل اسم المستخدم وكلمة المرور الموجودين في بطاقة الدخول">
      <form onSubmit={submit} className="flex flex-col gap-4 w-full max-w-[420px]" data-testid="login-form">
        <label className="label">اسم المستخدم
          <input value={username} onChange={(e) => setUsername(e.target.value)} className="field" dir="ltr" data-testid="login-username-input" autoComplete="username" required />
        </label>
        <PwField label="كلمة المرور" value={password} onChange={setPassword} testId="login-password-input" autoComplete="current-password" />
        {err && <div className="text-sm text-[#B42318] bg-[#FDECEA] rounded-xl px-4 py-2.5" data-testid="login-error">{err}</div>}
        {taken && <button type="button" className="btn btn-gold" disabled={busy} onClick={() => go(true)} data-testid="login-force-button">أغلق الجلسة الأخرى وادخل هنا</button>}
        <button type="submit" className="btn btn-primary h-[52px] text-base mt-2" disabled={busy} data-testid="login-submit-button">{busy ? "جارٍ الدخول…" : "دخول"}</button>
        <div className="text-xs text-[#5B6660]">لا يوجد تسجيل ذاتي، تُنشأ الحسابات من إدارة البرنامج.</div>
      </form>
    </AuthShell>
  );
}

export function ChangePassword() {
  const { user, setUser } = useAuth();
  const nav = useNavigate();
  const [cur, setCur] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    if (pw !== pw2) return setErr("كلمتا المرور غير متطابقتين");
    try {
      await api.post("/auth/change-password", { current_password: cur, new_password: pw });
      setUser({ ...user, must_change_password: false });
      nav(homeFor(user.role), { replace: true });
    } catch (ex) {
      setErr(errMsg(ex));
    }
  };
  return (
    <AuthShell title="تغيير كلمة المرور" sub="لحماية حسابك، اختر كلمة مرور جديدة (6 أحرف على الأقل) قبل المتابعة">
      <form onSubmit={submit} className="flex flex-col gap-4 w-full max-w-[420px]" data-testid="change-password-form">
        <PwField label="كلمة المرور الحالية (المؤقتة)" value={cur} onChange={setCur} testId="cp-current-input" autoComplete="current-password" />
        <PwField label="كلمة المرور الجديدة" value={pw} onChange={setPw} testId="cp-new-input" autoComplete="new-password" />
        <PwField label="تأكيد كلمة المرور" value={pw2} onChange={setPw2} testId="cp-confirm-input" autoComplete="new-password" />
        {err && <div className="text-sm text-[#B42318] bg-[#FDECEA] rounded-xl px-4 py-2.5" data-testid="cp-error">{err}</div>}
        <button type="submit" className="btn btn-primary h-[52px] text-base mt-2" data-testid="cp-submit-button">حفظ والمتابعة</button>
      </form>
    </AuthShell>
  );
}
