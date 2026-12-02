import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LiveKitRoom, RoomAudioRenderer, VideoTrack, useTracks, useLocalParticipant, useConnectionState, useRemoteParticipants } from "@livekit/components-react";
import { Track } from "livekit-client";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { media, sideOf } from "@/lib/live";

const LkOn = createContext(false);
const LkCtl = createContext({ state: "off", peers: 0, retry: () => {} });

export const isMeet = (st) => st?.video?.mode === "meet";

// يبلّغ حالة الفيديو الفعلية: متصل، أو يعيد الاتصال، وكم طرفاً يرى هذا الجهاز
function LkReporter({ onState }) {
  const cs = useConnectionState();
  const peers = useRemoteParticipants().length;
  useEffect(() => { media.lk = cs; media.peers = peers; onState(cs, peers); }, [cs, peers, onState]);
  return null;
}

// meet = true: المباراة تعمل عبر رابط جوجل ميت، فلا نتصل بفيديو المنصة ولا نشغّل الكاميرا مرتين
export function LiveVideo({ mid, displayKey, publish = true, meet = false, children }) {
  const [auth, setAuth] = useState(null);
  const [n, setN] = useState(0);              // رقم المحاولة: تغييره يبني اتصال الفيديو من جديد برمز جديد
  const [lk, setLk] = useState({ state: "connecting", peers: 0 });
  const nRef = useRef(0);
  const retryT = useRef(null);
  const alive = useRef(true);
  const retry = useCallback(() => {
    clearTimeout(retryT.current);
    nRef.current += 1;
    setN(nRef.current);
  }, []);
  const later = useCallback((ms) => { clearTimeout(retryT.current); retryT.current = setTimeout(() => alive.current && retry(), ms); }, [retry]);
  useEffect(() => {
    alive.current = true;
    window.addEventListener("tj-revive-video", retry);
    return () => { alive.current = false; clearTimeout(retryT.current); window.removeEventListener("tj-revive-video", retry); media.lk = null; media.peers = 0; };
  }, [retry]);
  useEffect(() => {
    if (meet) { setAuth({ enabled: false }); media.lk = "meet"; media.peers = 0; return; }
    let gone = false;
    setAuth(null);
    setLk({ state: "connecting", peers: 0 });
    const url = displayKey ? `/display/${mid}/lk-token?key=${encodeURIComponent(displayKey)}` : `/live/${mid}/lk-token`;
    api.get(url).then((r) => { if (!gone) setAuth(r.data); }).catch(() => {
      if (gone) return;
      setAuth({ enabled: false, failed: true });
      setLk({ state: "failed", peers: 0 });
      media.lk = "failed";
      later(5000);
    });
    return () => { gone = true; };
  }, [mid, displayKey, meet, n, later]);
  const onState = useCallback((state, peers) => setLk({ state, peers }), []);
  const mine = n;
  if (meet || !auth?.enabled) {
    const state = meet ? "meet" : auth === null ? "connecting" : auth.failed ? "failed" : "off";
    return <LkCtl.Provider value={{ state, peers: 0, retry }}><LkOn.Provider value={false}>{children}</LkOn.Provider></LkCtl.Provider>;
  }
  return (
    <LiveKitRoom key={n} token={auth.token} serverUrl={auth.url} connect video={publish} audio={publish}
      options={{ adaptiveStream: true, dynacast: true }}
      onDisconnected={() => { if (alive.current && nRef.current === mine) { setLk({ state: "disconnected", peers: 0 }); later(3000); } }}
      onError={() => { if (alive.current && nRef.current === mine) setLk((x) => ({ ...x, state: "failed" })); }}
      onMediaDeviceFailure={() => toast.error("تعذّر تشغيل الكاميرا أو الميكروفون: اسمح للمتصفح بهما، وتأكد أنهما غير مستخدمين في برنامج آخر")}
      style={{ display: "contents" }}>
      <LkOn.Provider value={true}><LkCtl.Provider value={{ ...lk, retry }}>{children}</LkCtl.Provider></LkOn.Provider>
      <RoomAudioRenderer />
      <LkReporter onState={onState} />
    </LiveKitRoom>
  );
}

const LK_LABEL = { connected: "الفيديو متصل", connecting: "يتصل الفيديو…", reconnecting: "يعيد الفيديو الاتصال…", disconnected: "انقطع الفيديو", failed: "تعذّر اتصال الفيديو" };

// حالة الفيديو مع زر إعادة اتصاله: يظهر لكل طرف في غرفته
export function VideoStatus({ dark = false }) {
  const { state, peers, retry } = useContext(LkCtl);
  if (state === "meet" || state === "off") return null;
  const ok = state === "connected";
  return (
    <span className="flex items-center gap-1.5" data-testid="video-status">
      <span className={`chip ${ok ? "chip-mint" : state === "connecting" || state === "reconnecting" ? "chip-gold" : "chip-red"}`}>
        {LK_LABEL[state] || state}{ok ? ` · يرى ${peers}` : ""}
      </span>
      <button type="button" className={`chip border-0 cursor-pointer ${dark ? "bg-white/15 text-white" : "chip-gray"}`} onClick={retry} title="يعيد بناء اتصال الفيديو والصوت دون تحديث الصفحة" data-testid="video-retry-button">إعادة اتصال الفيديو</button>
    </span>
  );
}

const Silhouette = ({ w = 84 }) => (
  <svg aria-hidden="true" width={w} height={w * 1.3} viewBox="0 0 84 110"><circle cx="42" cy="34" r="22" fill="#2F433C" /><path d="M4 110c0-28 17-46 38-46s38 18 38 46z" fill="#2F433C" /></svg>
);

function LkTile({ match }) {
  const refs = useTracks([Track.Source.Camera]);
  const ref = refs.find((r) => match(r.participant.identity, sideOf(r.participant.identity)));
  if (!ref || ref.publication?.isMuted) return null;
  return <VideoTrack trackRef={ref} className="absolute inset-0 w-full h-full object-cover" />;
}

export function VideoTile({ match, offline, pair = true, small = false, children, testId, onZoom, zoomLabel }) {
  const on = useContext(LkOn);
  return (
    <div className="w-full h-full relative overflow-hidden flex items-center justify-center gap-4" data-testid={testId}
      style={{ borderRadius: small ? 19 : 26, background: "linear-gradient(170deg, #1C2A25, #0F1814)" }}>
      <Silhouette w={small ? 54 : 84} />{pair && !small && <Silhouette />}
      {on && <LkTile match={match} />}
      {!on && !small && <span className="absolute top-12 inset-x-3.5 text-center text-[11px] text-white/70">الفيديو يُفعَّل بعد ربط LiveKit</span>}
      {offline && <span className="absolute inset-0 grid place-items-center bg-black/55 text-white font-bold">انقطع الاتصال</span>}
      {children}
      {onZoom && on && (
        <button type="button" onClick={onZoom} aria-label={zoomLabel || "تكبير الفيديو"} title={zoomLabel || "تكبير الفيديو"}
          className="absolute inset-0 border-0 bg-transparent cursor-zoom-in group" data-testid={`${testId}-zoom`}>
          <span className="absolute bottom-1.5 left-1.5 w-7 h-7 rounded-lg bg-black/55 grid place-items-center group-hover:bg-[#C9962E]">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
          </span>
        </button>
      )}
    </div>
  );
}

// نافذة تكبير فيديو مدرسة للمحكّم: تُسحب من شريطها إلى أي مكان، ويُغيَّر حجمها من زاويتها،
// وتعرض الإطار كاملاً دون قص (object-contain) حتى ترى اللجنة كل ما تلتقطه الكاميرا
function ZoomTrack({ match }) {
  const refs = useTracks([Track.Source.Camera]);
  const ref = refs.find((r) => match(r.participant.identity, sideOf(r.participant.identity)));
  if (!ref || ref.publication?.isMuted) return <div className="absolute inset-0 grid place-items-center text-white/80 font-bold">لا يصل فيديو هذه المدرسة الآن</div>;
  return <VideoTrack trackRef={ref} className="absolute inset-0 w-full h-full object-contain bg-black" />;
}

export function VideoPopup({ title, match, onClose, index = 0, testId }) {
  const on = useContext(LkOn);
  const box = useRef(null);
  const [pos, setPos] = useState(() => ({ x: 40 + index * 60, y: 90 + index * 60 }));
  const drag = useRef(null);
  const down = (e) => {
    if (e.target.closest("button")) return;
    drag.current = { sx: e.clientX, sy: e.clientY, x: pos.x, y: pos.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const w = box.current?.offsetWidth || 640;
    setPos({ x: Math.min(window.innerWidth - 120, Math.max(120 - w, d.x + e.clientX - d.sx)), y: Math.min(window.innerHeight - 50, Math.max(0, d.y + e.clientY - d.sy)) });
  };
  const up = () => { drag.current = null; };
  const full = () => box.current?.querySelector("[data-zoom-body]")?.requestFullscreen?.();
  if (!on) return null;
  return createPortal(
    <div ref={box} dir="rtl" className="fixed z-[60] flex flex-col rounded-[18px] overflow-hidden bg-[#0F1814] shadow-[0_30px_80px_rgba(0,0,0,0.45)]"
      style={{ left: pos.x, top: pos.y, width: 640, height: 440, resize: "both", minWidth: 320, minHeight: 220, maxWidth: "96vw", maxHeight: "92vh", outline: "3px solid #E8C46A" }}
      data-testid={testId}>
      <div className="flex items-center gap-2 px-3 py-2 text-white cursor-move select-none touch-none" style={{ background: "linear-gradient(135deg, #0B5E45, #16A37A)" }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-testid={`${testId}-bar`}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F0CF7A" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20" /></svg>
        <span className="font-bold text-sm flex-1 truncate">{title} · اسحب من هنا لتحريكها، ومن الزاوية لتغيير حجمها</span>
        <button type="button" onClick={full} className="text-xs font-bold bg-white/15 text-white border-0 rounded-lg px-2.5 py-1 cursor-pointer" data-testid={`${testId}-full`}>ملء الشاشة</button>
        <button type="button" onClick={onClose} aria-label="إغلاق" className="w-7 h-7 rounded-lg bg-white/15 text-white border-0 cursor-pointer grid place-items-center" data-testid={`${testId}-close`}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <div className="relative flex-1 bg-black" data-zoom-body><ZoomTrack match={match} /></div>
    </div>,
    document.body,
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
