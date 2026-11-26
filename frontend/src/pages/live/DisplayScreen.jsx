import { useParams, useSearchParams } from "react-router-dom";
import { useMatchSocket } from "@/lib/live";
import { LiveVideo } from "@/components/live/LiveVideo";
import { ConnBadge } from "@/components/live/LiveBits";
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
  const { state: st, conn, denied } = useMatchSocket(mid, { displayKey: key });
  if (denied) return <Center testId="display-denied"><div className="text-2xl font-extrabold">{denied}</div><div className="text-[#5B6660]">يفعّلها المحكّم من لوحة التحكيم</div></Center>;
  if (!st) return <Center testId="display-loading">جارٍ الاتصال…</Center>;
  if (st.phase === "lobby") return (
    <Center testId="display-lobby">
      <div className="text-3xl font-extrabold">دوري التجويد نحو الإتقان السديد</div>
      <div className="text-2xl">{st.match.school_a?.name} ضد {st.match.school_b?.name}</div>
      <div className="text-[#5B6660]">الجولة {st.match.round} · تبدأ المباراة قريباً</div>
    </Center>
  );
  return (
    <>
      <LiveVideo mid={mid} displayKey={key} publish={false}><RoomStage st={st} role="display" /></LiveVideo>
      {st.phase === "finished" && <div className="fixed bottom-6 left-1/2 -translate-x-1/2 card rounded-3xl px-8 py-4 text-2xl font-extrabold z-40" data-testid="display-final">النتيجة النهائية: {st.score.a} — {st.score.b}</div>}
      <ConnBadge conn={conn} />
    </>
  );
}
