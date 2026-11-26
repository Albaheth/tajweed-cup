import { createContext, useContext, useEffect, useRef, useState } from "react";
import { LiveKitRoom, RoomAudioRenderer, VideoTrack, useTracks, useLocalParticipant } from "@livekit/components-react";
import { Track } from "livekit-client";
import { toast } from "sonner";
import { api } from "@/lib/api";

const LkOn = createContext(false);

export const isMeet = (st) => st?.video?.mode === "meet";

// meet = true: المباراة تعمل عبر رابط جوجل ميت، فلا نتصل بفيديو المنصة ولا نشغّل الكاميرا مرتين
export function LiveVideo({ mid, displayKey, publish = true, meet = false, children }) {
  const [auth, setAuth] = useState(null);
  useEffect(() => {
    if (meet) { setAuth({ enabled: false }); return; }
    const url = displayKey ? `/display/${mid}/lk-token?key=${encodeURIComponent(displayKey)}` : `/live/${mid}/lk-token`;
    api.get(url).then((r) => setAuth(r.data)).catch(() => setAuth({ enabled: false }));
  }, [mid, displayKey, meet]);
  if (meet || !auth?.enabled) return <LkOn.Provider value={false}>{children}</LkOn.Provider>;
  return (
    <LiveKitRoom token={auth.token} serverUrl={auth.url} connect video={publish} audio={publish} style={{ display: "contents" }}>
      <LkOn.Provider value={true}>{children}</LkOn.Provider>
      <RoomAudioRenderer />
    </LiveKitRoom>
  );
}

const Silhouette = ({ w = 84 }) => (
  <svg aria-hidden="true" width={w} height={w * 1.3} viewBox="0 0 84 110"><circle cx="42" cy="34" r="22" fill="#2F433C" /><path d="M4 110c0-28 17-46 38-46s38 18 38 46z" fill="#2F433C" /></svg>
);

function LkTile({ match }) {
  const refs = useTracks([Track.Source.Camera]);
  const ref = refs.find((r) => match(r.participant.identity));
  if (!ref || ref.publication?.isMuted) return null;
  return <VideoTrack trackRef={ref} className="absolute inset-0 w-full h-full object-cover" />;
}

export function VideoTile({ match, offline, pair = true, small = false, children, testId }) {
  const on = useContext(LkOn);
  return (
    <div className="w-full h-full relative overflow-hidden flex items-center justify-center gap-4" data-testid={testId}
      style={{ borderRadius: small ? 19 : 26, background: "linear-gradient(170deg, #1C2A25, #0F1814)" }}>
      <Silhouette w={small ? 54 : 84} />{pair && !small && <Silhouette />}
      {on && <LkTile match={match} />}
      {!on && !small && <span className="absolute top-12 inset-x-3.5 text-center text-[11px] text-white/70">الفيديو يُفعَّل بعد ربط LiveKit</span>}
      {offline && <span className="absolute inset-0 grid place-items-center bg-black/55 text-white font-bold">انقطع الاتصال</span>}
      {children}
    </div>
  );
}

export function MicEnforcer({ muted }) {
  const on = useContext(LkOn);
  return on ? <MicEnforcerInner muted={muted} /> : null;
}

function MicEnforcerInner({ muted }) {
  const { localParticipant } = useLocalParticipant();
  const was = useRef(false);
  useEffect(() => {
    if (muted) { was.current = true; localParticipant?.setMicrophoneEnabled(false); }
    else if (was.current) { was.current = false; localParticipant?.setMicrophoneEnabled(true); }
  }, [muted, localParticipant]);
  return null;
}

export function MediaToggles({ muted }) {
  const on = useContext(LkOn);
  return on ? <MediaTogglesInner muted={muted} /> : (
    <div className="absolute top-3.5 right-3.5 flex gap-1.5"><span className="text-xs text-white bg-white/15 px-2.5 py-1 rounded-full">الكاميرا</span><span className="text-xs text-white bg-white/15 px-2.5 py-1 rounded-full">{muted ? "الميكروفون مكتوم" : "الميكروفون"}</span></div>
  );
}

function MediaTogglesInner({ muted }) {
  const { localParticipant, isCameraEnabled, isMicrophoneEnabled } = useLocalParticipant();
  const chip = (active) => `text-xs px-2.5 py-1 rounded-full border-0 cursor-pointer ${active ? "bg-white/15 text-white" : "bg-[#E5484D] text-white"}`;
  return (
    <div className="absolute top-3.5 right-3.5 flex gap-1.5 z-10">
      <button type="button" className={chip(isCameraEnabled)} onClick={() => localParticipant.setCameraEnabled(!isCameraEnabled)} data-testid="toggle-camera">الكاميرا</button>
      <button type="button" className={chip(isMicrophoneEnabled)} disabled={muted} onClick={() => localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)} data-testid="toggle-mic">{muted ? "كتمه المحكّم" : "الميكروفون"}</button>
    </div>
  );
}

/* لوحة جوجل ميت: جوجل لا تسمح بعرض ميت داخل صفحة أخرى، فنفتحه في نافذة صغيرة
   توضع فوق هذا المستطيل تماماً، فيبدو الفيديو جزءاً من الغرفة. */
const meetWin = { current: null }; // على مستوى الصفحة حتى لا يُفتح الاجتماع مرتين عند تبدّل الشاشات

export function MeetPanel({ video, className = "", testId = "meet-panel", note }) {
  const box = useRef(null);
  const win = meetWin;
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setOpened(!!(meetWin.current && !meetWin.current.closed)), 1500);
    return () => clearInterval(t);
  }, []);
  const open = () => {
    if (win.current && !win.current.closed) { win.current.focus(); return; }
    const r = box.current.getBoundingClientRect();
    const barX = Math.max(0, (window.outerWidth - window.innerWidth) / 2);
    const barY = Math.max(0, window.outerHeight - window.innerHeight - barX);
    const w = Math.max(360, Math.round(r.width)), h = Math.max(240, Math.round(r.height));
    const left = Math.round(window.screenX + barX + r.left), top = Math.round(window.screenY + barY + r.top);
    win.current = window.open(video.url, "tajweed-meet", `popup=yes,width=${w},height=${h},left=${left},top=${top}`);
    if (!win.current) toast.error("اسمح للمتصفح بفتح النوافذ المنبثقة لهذا الموقع ثم أعد المحاولة");
    else setOpened(true);
  };
  return (
    <div ref={box} className={`relative overflow-hidden rounded-[26px] flex flex-col items-center justify-center gap-3 text-center text-white px-6 ${className}`}
      style={{ background: "linear-gradient(170deg, #1C2A25, #0F1814)" }} data-testid={testId}>
      <span className="w-14 h-14 rounded-2xl grid place-items-center" style={{ background: "linear-gradient(135deg, #0B5E45, #16A37A)" }}>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round"><path d="M3 7h12v10H3zM15 10l6-3v10l-6-3" /></svg>
      </span>
      {video?.url ? (
        <>
          <div className="text-lg font-bold">{opened ? "الاجتماع مفتوح في نافذة جوجل ميت" : "الفيديو والصوت عبر جوجل ميت"}</div>
          <button type="button" className="btn btn-gold py-2.5 px-6 text-base" onClick={open} data-testid={`${testId}-open`}>{opened ? "إظهار نافذة الاجتماع" : "افتح الاجتماع هنا"}</button>
          <div className="text-xs text-white/70 max-w-[420px]">{note || "تُفتح النافذة فوق هذا المستطيل، ويمكنك تحريكها. افتح الاجتماع مرة واحدة فقط على كل جهاز حتى لا يتكرر الصوت."}</div>
        </>
      ) : (
        <div className="text-base font-bold">لم يُضف رابط جوجل ميت لهذه المباراة بعد · تضيفه الإدارة من نافذة المباراة في الجدول</div>
      )}
    </div>
  );
}
