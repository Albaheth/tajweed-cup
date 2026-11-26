import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { LogoTiles, SchoolBadge, StarPattern } from "@/components/Brand";
import { Icon } from "@/components/Icon";

const LoginCard = ({ s, i }) => (
  <div className="relative overflow-hidden rounded-[24px] bg-white border border-[#E3E8E5] break-inside-avoid" style={{ pageBreakInside: "avoid" }} data-testid={`login-card-${s.id}`}>
    <div className="relative overflow-hidden px-6 py-4 text-white flex items-center justify-between" style={{ background: "linear-gradient(135deg, #08402F, #0B5E45 50%, #16A37A)", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
      <StarPattern id={`lc${i}`} opacity={0.15} size={50} />
      <div className="relative"><div className="font-extrabold text-lg">دوري التجويد نحو الإتقان السديد</div><div className="text-xs text-[#CDEBDD]">بطاقة دخول المنصة</div></div>
      <div className="relative"><LogoTiles size={34} radius={10} dashed="#F0CF7A" showLabel={false} dark /></div>
    </div>
    <div className="p-6 flex gap-4 items-center">
      <SchoolBadge school={s} idx={i} size={56} />
      <div className="flex-1"><div className="font-extrabold text-xl">{s.name}</div><div className="text-sm text-[#5B6660]">محافظة {s.governorate}</div></div>
    </div>
    <div className="mx-6 mb-6 rounded-2xl p-4 grid grid-cols-2 gap-3" style={{ background: "#FBF1DA", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
      <div><div className="text-xs text-[#8A6216] font-semibold">اسم المستخدم</div><div className="text-lg font-extrabold" dir="ltr">{s.username}</div></div>
      <div><div className="text-xs text-[#8A6216] font-semibold">كلمة المرور</div><div className="text-lg font-extrabold" dir="ltr">{s.card_password || "— غيّرتها المدرسة —"}</div></div>
    </div>
    <div className="px-6 pb-5 text-xs text-[#5B6660]" dir="ltr">{window.location.origin}/login</div>
  </div>
);

export default function LoginCards() {
  const { data = [] } = useQuery({ queryKey: ["schools"], queryFn: () => api.get("/schools").then((r) => r.data) });
  return (
    <div dir="rtl" className="min-h-screen bg-[#F4F7F5] p-10 print:p-0 print:bg-white" data-testid="login-cards-page">
      <div className="no-print flex items-center justify-between mb-8">
        <div><h1 className="text-3xl font-extrabold m-0">بطاقات الدخول · {data.length}</h1><div className="text-[#5B6660]">إن غيّرت مدرسة كلمة مرورها، أعد تعيينها من صفحة المدارس لتظهر هنا</div></div>
        <button type="button" className="btn btn-primary" onClick={() => window.print()} data-testid="print-now-button"><Icon name="print" />طباعة</button>
      </div>
      <div className="grid grid-cols-2 gap-6">{data.map((s, i) => <LoginCard key={s.id} s={s} i={i} />)}</div>
    </div>
  );
}
