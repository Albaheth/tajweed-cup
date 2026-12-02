import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { shortName, fmtDateTime } from "@/lib/fmt";
import { useMatchSocket } from "@/lib/live";
import { LiveVideo, VideoTile, VideoPopup, MeetPanel, VideoStatus, isMeet } from "@/components/live/LiveVideo";
import { QualityChip, ConnBadge, ReconnectButton, DrawOverlay, G, GOLD } from "@/components/live/LiveBits";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { WinCard } from "@/components/live/WinCard";
import { Queue, TiebreakCard, CurrentCard, NextPreview, TeamAnswer, MediaChip, ReviveButtons } from "./JudgeParts";

function FinishModal({ st, send, onClose }) {
  const [reason, setReason] = useState("");
  const go = () => { send({ t: "finish", reason }); onClose(); };
  return (
    <Modal open onClose={onClose} title="إنهاء المباراة" sub={st.early ? `إنهاء مبكر: عُرض ${st.idx + 1} من ${st.total} أسئلة · الأسئلة غير المعروضة لا تُحتسب مستخدمة` : "اعتماد النتيجة نهائياً"} testId="finish-modal">
      <div className="text-lg font-bold">النتيجة: {st.score.a} — {st.score.b}</div>
      {st.early && <label className="label">سبب الإنهاء المبكر (إلزامي · يُسجَّل في سجل المباراة مع اسمك)<textarea rows={3} className="field" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="finish-reason-input" /></label>}
      <button type="button" className="btn btn-gold self-start" disabled={st.early && reason.trim().length < 3} onClick={go} data-testid="finish-confirm-button">إنهاء واعتماد النتيجة</button>
    </Modal>
  );
}

function Header({ st, send, reconnect }) {
  const [a, b] = [st.match.school_a, st.match.school_b];
  const [fin, setFin] = useState(false);
  const link = `${window.location.origin}/display/${st.match.id}?key=${st.display.key}`;
  const finish = () => setFin(true);
  const online = (st.online.a ? 1 : 0) + (st.online.b ? 1 : 0) + st.online.judges.length;
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <div className="text-sm text-[#8A6216] font-semibold flex items-center gap-2"><Link to="/admin/live" className="no-underline text-[#8A6216]" data-testid="back-to-board">← المباريات</Link> · لوحة التحكيم · الجولة {st.match.round}</div>
        <h1 className="text-[32px] font-extrabold m-0 leading-tight" data-testid="judge-title">{shortName(a?.name)} ضد {shortName(b?.name)}</h1>
      </div>
      <div className="flex items-center gap-3.5 text-white rounded-[20px] px-[22px] py-2.5 shadow-[0_16px_34px_rgba(11,94,69,0.25)]" style={{ background: "linear-gradient(135deg, #08402F, #0B5E45 50%, #16A37A)" }} data-testid="judge-score">
        <span className="font-bold">{shortName(a?.name)}</span><span className="text-[30px] font-extrabold">{st.score.a}</span><span className="text-[#F0CF7A]">—</span><span className="text-[30px] font-extrabold">{st.score.b}</span><span className="font-bold">{shortName(b?.name)}</span>
      </div>
      <div className="flex gap-2.5 items-center flex-wrap justify-end">
        <ReconnectButton reconnect={reconnect} />
        <span className="flex items-center gap-2 bg-[#FDECEC] text-[#B42318] rounded-full px-3.5 py-2 text-[13px] font-bold" title={st.online.judges.join("، ")} data-testid="online-count"><span className="w-2 h-2 rounded-full bg-[#E5484D]" />{st.phase === "running" ? "مباشر" : st.phase === "lobby" ? "قاعة الانتظار" : "انتهت"} · {online} متصلون</span>
        <button type="button" className="btn btn-white text-sm" onClick={() => send({ t: "display", enabled: !st.display.enabled })} data-testid="display-toggle-button"><Icon name="eye" size={16} />شاشة العرض: {st.display.enabled ? "مفعّلة" : "معطّلة"}</button>
        {st.display.enabled && <button type="button" className="btn btn-soft text-sm" onClick={() => { navigator.clipboard?.writeText(link); toast.success("نُسخ رابط شاشة العرض"); }} data-testid="copy-display-link">نسخ الرابط</button>}
        {st.phase === "running" && <button type="button" className="btn btn-gold text-sm" onClick={finish} data-testid="finish-match-button">إنهاء المباراة</button>}
        {fin && <FinishModal st={st} send={send} onClose={() => setFin(false)} />}
      </div>
    </div>
  );
}

function JudgeLobby({ st, send }) {
  const both = st.ready.a && st.ready.b;
  const drawn = !!st.starter;
  const starterName = drawn ? st.match[`school_${st.starter}`]?.name : null;
  const row = (side) => (
    <div key={side} className="flex flex-col gap-2 bg-[#F7F9F8] rounded-2xl px-4 py-3.5" data-testid={`judge-lobby-${side}`}>
      <div className="flex items-center justify-between">
        <span className="font-bold flex items-center gap-2">{st.match[`school_${side}`]?.name}{st.starter === side && <span className="chip chip-gold">تبدأ</span>}</span>
        <span className="flex gap-1.5">
          <span className={`chip ${st.online[side] ? "chip-mint" : "chip-gray"}`}>{st.online[side] ? "متصل" : "غير متصل"}</span>
          {st.online[side] && <QualityChip rtt={st.quality?.[side]} />}
          <span className={`chip ${st.ready[side] ? "chip-mint" : "chip-gold"}`} data-testid={`judge-ready-${side}`}>{st.ready[side] ? "جاهز" : "غير جاهز"}</span>
        </span>
      </div>
      {st.online[side] && <div className="flex items-center justify-between gap-2"><MediaChip st={st} side={side} /><ReviveButtons st={st} side={side} send={send} /></div>}
    </div>
  );
  return (
    <div className="card rounded-[28px] p-6 flex flex-col gap-3 max-w-[820px]" data-testid="judge-lobby">
      <div className="text-xl font-extrabold">قاعة الانتظار · {fmtDateTime(st.match.scheduled_at)}</div>
      {row("a")}{row("b")}
      <div className="text-sm text-[#5B6660]">أسئلة المباراة: {st.total} · المحكّمون المتصلون: {st.online.judges.join("، ") || "—"}</div>
      <div className="rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3" style={{ background: "linear-gradient(160deg, #FFF8E6, #FBF1DA)" }} data-testid="draw-box">
        <span><span className="block font-extrabold">القرعة: من يبدأ؟</span>
          <span className="text-sm text-[#5B6660]">{drawn ? `تبدأ ${starterName}، ثم يتناوب الدور على أسئلة «بالدور»` : "تُجرى مرة واحدة، وتظهر نتيجتها للمدرستين وشاشة العرض"}</span></span>
        {drawn ? <span className="chip chip-mint text-base" data-testid="draw-result">تبدأ: {starterName}</span>
          : <button type="button" className="btn btn-gold" onClick={() => send({ t: "draw" })} data-testid="draw-button">إجراء القرعة</button>}
      </div>
      <div className="flex gap-3 mt-2">
        <button type="button" className="btn btn-primary" disabled={!both || !drawn} title={drawn ? "" : "أجرِ القرعة أولاً"} onClick={() => send({ t: "start" })} data-testid="start-match-button"><Icon name="video" size={18} />بدء المباراة</button>
        {!both && <button type="button" className="btn btn-soft" disabled={!drawn} onClick={() => window.confirm("بدء المباراة رغم عدم جاهزية الفريقين؟") && send({ t: "start", override: true })} data-testid="start-override-button">بدء بتجاوز يدوي</button>}
      </div>
    </div>
  );
}

// تحويل الاتصال أثناء المباراة: لا يمس المؤقت ولا الأسئلة ولا النقاط
function VideoSwitch({ st, send }) {
  const meet = isMeet(st);
  const go = (mode) => {
    if (mode === "meet" && !st.video?.has_link) { toast.error("أضف رابط جوجل ميت الاحتياطي في إعدادات الدوري أولاً"); return; }
    if (window.confirm(mode === "meet" ? "تحويل المدرستين وشاشة العرض إلى جوجل ميت الآن؟ يستمر المؤقت والأسئلة كما هي." : "العودة إلى فيديو المنصة الآن؟")) send({ t: "video", mode });
  };
  return (
    <div className="flex items-center justify-between gap-2 bg-white rounded-2xl px-3.5 py-2.5 shadow-[0_8px_20px_rgba(16,40,30,0.05)]" data-testid="video-switch">
      <span className="text-sm"><span className="text-[#5B6660]">الاتصال: </span><b>{meet ? "جوجل ميت" : "فيديو المنصة"}</b></span>
      {meet
        ? <button type="button" className="btn btn-soft text-xs py-2 px-3" onClick={() => go("livekit")} data-testid="switch-to-livekit">العودة إلى فيديو المنصة</button>
        : <button type="button" className="btn btn-gold text-xs py-2 px-3" onClick={() => go("meet")} data-testid="switch-to-meet">التحويل إلى جوجل ميت</button>}
    </div>
  );
}

function Running({ st, send }) {
  const [zoom, setZoom] = useState({ a: false, b: false });
  const toggle = (side) => setZoom((z) => ({ ...z, [side]: !z[side] }));
  const nm = (side) => st.match[`school_${side}`]?.name;
  return (
    <div className="flex gap-5 items-start">
      <aside className="w-[280px] flex flex-col gap-4 shrink-0"><Queue st={st} send={send} /><TiebreakCard st={st} send={send} /></aside>
      <section className="flex-1 min-w-0 flex flex-col gap-[18px]"><CurrentCard st={st} send={send} /><NextPreview st={st} send={send} /></section>
      <section className="w-[400px] flex flex-col gap-4 shrink-0">
        <VideoSwitch st={st} send={send} />
        {!isMeet(st) && st.lk && <div className="flex justify-end"><VideoStatus /></div>}
        {isMeet(st) ? <MeetPanel video={st.video} className="h-[240px]" testId="judge-meet-panel" note="كتم الفرق من لوحة التحكيم لا يعمل في ميت؛ استخدم أدوات ميت نفسها عند الحاجة." /> : (
        <div className="grid grid-cols-3 gap-2 h-[96px]">
          <div className="rounded-2xl p-[3px]" style={{ background: G }}><VideoTile match={(id, s) => s === "a"} small pair={false} offline={!st.online.a} testId="judge-video-a" onZoom={() => toggle("a")} zoomLabel={`تكبير فيديو ${nm("a")}`} /></div>
          <div className="rounded-2xl p-[3px]" style={{ background: GOLD }}><VideoTile match={(id) => id.startsWith("judge-")} small pair={false} testId="judge-video-self" /></div>
          <div className="rounded-2xl p-[3px]" style={{ background: GOLD }}><VideoTile match={(id, s) => s === "b"} small pair={false} offline={!st.online.b} testId="judge-video-b" onZoom={() => toggle("b")} zoomLabel={`تكبير فيديو ${nm("b")}`} /></div>
        </div>
        )}
        {!isMeet(st) && ["a", "b"].map((side, i) => zoom[side] && (
          <VideoPopup key={side} index={i} title={nm(side)} match={(id, s) => s === side} onClose={() => toggle(side)} testId={`zoom-${side}`} />
        ))}
        {!isMeet(st) && st.lk && <div className="text-xs text-[#5B6660] -mt-2">انقر فيديو أي مدرسة لتكبيره في نافذة تُسحب حيث تشاء، بالإطار كاملاً دون قص.</div>}
        <div className="font-bold text-[17px]">إجابات الفرق · مباشرة</div>
        <TeamAnswer st={st} side="a" send={send} />
        <TeamAnswer st={st} side="b" send={send} />
      </section>
    </div>
  );
}

export default function JudgeRoom() {
  const { mid } = useParams();
  const [banner, setBanner] = useState(null);
  const { state: st, conn, denied, send, reconnect } = useMatchSocket(mid, {
    onError: (t) => toast.error(t),
    onAlert: (m) => { setBanner(m); m.level === "error" ? toast.error(m.text, { duration: 8000 }) : toast.info(m.text); },
  });
  if (denied) return <div dir="rtl" className="min-h-screen grid place-items-center text-xl font-bold" data-testid="room-denied">{denied}</div>;
  if (!st) return <div dir="rtl" className="min-h-screen grid place-items-center text-[#5B6660]">جارٍ الاتصال بالغرفة…<ConnBadge conn={conn} reconnect={reconnect} /></div>;
  const paused = st.phase === "running" && !st.timer.running && st.pause_reason;
  return (
    <LiveVideo mid={mid} meet={isMeet(st)}>
      <div dir="rtl" className="min-h-screen min-w-[1280px] bg-[#F4F7F5] px-7 py-6 flex flex-col gap-5" data-testid="judge-room">
        <Header st={st} send={send} reconnect={reconnect} />
        {paused && <div className="rounded-2xl bg-[#FDECEC] text-[#B42318] font-bold px-5 py-3 flex justify-between items-center" data-testid="judge-alert">{st.pause_reason}{banner?.level === "info" ? ` · ${banner.text}` : ""}<button type="button" className="btn btn-primary text-sm py-2" onClick={() => send({ t: "resume" })} data-testid="alert-resume-button">استئناف المؤقت</button></div>}
        {st.phase === "lobby" && <JudgeLobby st={st} send={send} />}
        {st.phase === "running" && <Running st={st} send={send} />}
        {st.phase === "finished" && (
          <div className="flex justify-center" data-testid="judge-finished">
            <WinCard st={st} footer={<Link to={`/admin/matches/${mid}/log`} className="btn btn-primary no-underline" data-testid="open-log-button">سجل المباراة</Link>} />
          </div>
        )}
      </div>
      <ConnBadge conn={conn} reconnect={reconnect} />
      <DrawOverlay st={st} />
    </LiveVideo>
  );
}
