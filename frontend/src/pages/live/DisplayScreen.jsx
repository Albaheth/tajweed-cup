import { toast } from "sonner";
import { useParams, useSearchParams } from "react-router-dom";
import { useMatchSocket } from "@/lib/live";
import { LiveVideo, isMeet } from "@/components/live/LiveVideo";
import { ConnBadge, Celebration, DrawOverlay } from "@/components/live/LiveBits";
import { WinCard } from "@/components/live/WinCard";
import { LogoTiles } from "@/components/Brand";
import { RoomStage } from "./RoomStage";

const Center = ({ children, testId }) => (
  <div dir="rtl" className="min-h-screen grid place-items-center bg-[#F4F7F5]" data-testid={testId}>
    <div className="card rounded-[32px] p-10 text-center flex flex-col gap-3 items-center"><LogoTiles size={50} showLabel={false} />{children}</div>
  </div>
);

export default function DisplayScreen() {
  const { mid } = useParams();
  const [params] = useSearchParams();
  const key = params.get("key") || "";
  const { state: st, conn, denied, reconnect } = useMatchSocket(mid, { displayKey: key, onAlert: (m) => toast.info(m.text, { duration: 10000 }) });
  if (denied) return <Center testId="display-denied"><div className="text-2xl font-extrabold">{denied}</div><div className="text-[#5B6660]">يفعّلها المحكّم من لوحة التحكيم</div></Center>;
  if (!st) return <Center testId="display-loading">جارٍ الاتصال…</Center>;
  if (st.phase === "lobby") return (
    <Center testId="display-lobby">
      <div className="text-3xl font-extrabold">دوري التجويد نحو الإتقان السديد</div>
      <div className="text-2xl">{st.match.school_a?.name} ضد {st.match.school_b?.name}</div>
      <div className="text-[#5B6660]">الجولة {st.match.round} · تبدأ المباراة قريباً</div>
      {st.starter && <div className="text-xl font-extrabold text-[#0B5E45]">نتيجة القرعة: تبدأ {st.match[`school_${st.starter}`]?.name}</div>}
      <DrawOverlay st={st} />
      <ConnBadge conn={conn} reconnect={reconnect} />
    </Center>
  );
  if (st.phase === "finished") return (
    <div dir="rtl" className="min-h-screen grid place-items-center bg-[#F4F7F5] py-10" data-testid="display-final">
      <WinCard st={st} />
      <Celebration cel={{ at: `final-${st.match.id}`, final: true, name: st.match.winner_id === st.match.school_a?.id ? st.match.school_a?.name : st.match.school_b?.name }} />
      <ConnBadge conn={conn} />
    </div>
  );
  return (
    <>
      <LiveVideo mid={mid} displayKey={key} publish={false} meet={isMeet(st)}><RoomStage st={st} role="display" reconnect={reconnect} /></LiveVideo>
      <DrawOverlay st={st} />
      <ConnBadge conn={conn} reconnect={reconnect} />
    </>
  );
}
