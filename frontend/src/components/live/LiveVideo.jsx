import { createContext, useContext, useEffect, useRef, useState } from "react";
import { LiveKitRoom, RoomAudioRenderer, VideoTrack, useTracks, useLocalParticipant } from "@livekit/components-react";
import { Track } from "livekit-client";
import { api } from "@/lib/api";

const LkOn = createContext(false);

export function LiveVideo({ mid, displayKey, publish = true, children }) {
  const [auth, setAuth] = useState(null);
  useEffect(() => {
    const url = displayKey ? `/display/${mid}/lk-token?key=${encodeURIComponent(displayKey)}` : `/live/${mid}/lk-token`;
    api.get(url).then((r) => setAuth(r.data)).catch(() => setAuth({ enabled: false }));
  }, [mid, displayKey]);
  if (!auth?.enabled) return <LkOn.Provider value={false}>{children}</LkOn.Provider>;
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
