import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { fmtDateTime, shortName } from "@/lib/fmt";
import { useMatchSocket, useLocalDraft } from "@/lib/live";
import { LiveVideo, isMeet } from "@/components/live/LiveVideo";
import { QualityChip, ConnBadge, Celebration, ReconnectButton, DrawOverlay, G } from "@/components/live/LiveBits";
import { WinCard } from "@/components/live/WinCard";
import { PageHeader } from "@/components/DashLayout";
import { SchoolBadge } from "@/components/Brand";
import { Icon } from "@/components/Icon";
import { RoomStage } from "./RoomStage";

export function DeviceCheck() {
  const video = useRef(null);
  const stream = useRef(null);
  const [level, setLevel] = useState(0);
  const [state, setState] = useState("idle");
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);
  const start = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      stream.current = s;
      video.current.srcObject = s;
      setState("on");
      const ctx = new AudioContext();
      const an = ctx.createAnalyser();
      ctx.createMediaStreamSource(s).connect(an);
      const buf = new Uint8Array(an.frequencyBinCount);
      const tick = () => {
        if (!stream.current?.active) return ctx.close();
        an.getByteFrequencyData(buf);
        setLevel(Math.min(100, Math.round(buf.reduce((a, b) => a + b, 0) / buf.length * 2)));
        requestAnimationFrame(tick);
      };
      tick();
    } catch { setState("denied"); }
  };
  return (
    <div className="card rounded-[28px] p-5 flex flex-col gap-3" data-testid="device-check">
      <div className="font-extrabold text-lg">اختبار الكاميرا والميكروفون</div>
      <div className="relative h-[220px] lg:h-[300px] rounded-[22px] overflow-hidden" style={{ background: "linear-gradient(170deg, #1C2A25, #0F1814)" }}>
        <video ref={video} autoPlay muted playsInline className="w-full h-full object-cover" />
        {state !== "on" && <div className="absolute inset-0 grid place-items-center text-white/80">{state === "denied" ? "لم يُسمح بالوصول للكاميرا أو الميكروفون" : "اضغط «بدء الاختبار»"}</div>}
      </div>
      <div className="flex items-center gap-3">
        <Icon name="mic" size={18} />
        <div className="flex-1 h-2.5 rounded-full bg-[#EEF3F0] overflow-hidden"><div className="h-full rounded-full transition-[width]" style={{ width: `${level}%`, background: G }} data-testid="mic-level" /></div>
      </div>
      {state !== "on" && <button type="button" className="btn btn-soft self-start" onClick={start} data-testid="device-check-start"><Icon name="cam" size={18} />بدء الاختبار</button>}
    </div>
  );
}

function TeamReady({ st, side }) {
  const s = st.match[`school_${side}`];
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F7F9F8] rounded-2xl px-4 py-3" data-testid={`lobby-team-${side}`}>
      <span className="flex items-center gap-2.5 font-bold min-w-0"><SchoolBadge school={s} idx={side === "a" ? 0 : 1} size={36} />{s?.name}</span>
      <span className="flex gap-1.5">
        <span className={`chip ${st.online[side] ? "chip-mint" : "chip-gray"}`}>{st.online[side] ? "متصل" : "غير متصل"}</span>
        <span className={`chip ${st.ready[side] ? "chip-mint" : "chip-gold"}`} data-testid={`ready-chip-${side}`}>{st.ready[side] ? "جاهز" : "غير جاهز"}</span>
      </span>
    </div>
  );
}

function Lobby({ st, role, rtt, send, reconnect }) {
  const mine = st.ready[role];
  const starter = st.starter ? st.match[`school_${st.starter}`]?.name : null;
  return (
    <div dir="rtl" className="min-h-screen bg-[#F4F7F5] px-4 py-4 lg:px-10 lg:py-8 flex flex-col gap-4 lg:gap-6" data-testid="school-lobby">
      <PageHeader kicker={`الجولة ${st.match.round} · ${fmtDateTime(st.match.scheduled_at)}`} title="قاعة الانتظار" sub="جهّزوا الكاميرا والميكروفون، ثم اضغطوا «جاهز». يبدأ المحكّم المباراة بعد جاهزية الفريقين." actions={<span className="flex gap-2 items-center"><QualityChip rtt={rtt} testId="my-quality" /><ReconnectButton reconnect={reconnect} /></span>} />
      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-4 lg:gap-6">
        <DeviceCheck />
        <div className="card rounded-[28px] p-4 lg:p-6 flex flex-col gap-3">
          <div className="text-xl font-extrabold">{shortName(st.match.school_a?.name)} ضد {shortName(st.match.school_b?.name)}</div>
          <TeamReady st={st} side="a" />
          <TeamReady st={st} side="b" />
          <div className={`rounded-2xl px-4 py-3 font-bold ${starter ? "text-[#0B5E45] bg-[#E3F4EC]" : "text-[#6B5320] bg-[#FBF1DA]"}`} data-testid="lobby-draw">
            {starter ? `نتيجة القرعة: تبدأ ${starter}، ثم يتناوب الدور` : "القرعة: يجريها المحكّم لتحديد المدرسة التي تبدأ"}
          </div>
          <div className="text-sm text-[#5B6660]">لجنة التحكيم: {st.judges.join("، ") || "—"} · {st.online.judges.length ? "متصلة" : "لم تتصل بعد"}</div>
          <button type="button" className={`btn ${mine ? "btn-soft" : "btn-primary"} text-lg py-4 mt-2`} onClick={() => send({ t: "ready", value: !mine })} data-testid="ready-toggle-button">
            <Icon name={mine ? "x" : "check"} size={20} />{mine ? "إلغاء الجاهزية" : "نحن جاهزون"}
          </button>
        </div>
      </div>
    </div>
  );
}

function useSchoolAnswer(st, send, conn, mid) {
  const qid = st?.question?.id;
  const draft = useLocalDraft(mid, qid);
  const [value, setValue] = useState(undefined);
  const timer = useRef(null);
  useEffect(() => {
    if (!qid || conn !== "open") return;
    const local = draft.read();
    if (local !== undefined && JSON.stringify(local) !== JSON.stringify(st.mine) && !st.locked) {
      setValue(local);
      send({ t: "draft", value: local });
    } else setValue(st.mine);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qid, conn]);
  const onChange = (v) => {
    setValue(v);
    draft.write(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => send({ t: "draft", value: v }), 250);
  };
  const onSubmit = () => {
    clearTimeout(timer.current);
    if (send({ t: "submit", value })) toast.success("أُرسلت الإجابة");
    else toast.error("لا يوجد اتصال، ستُحفظ إجابتكم وتُرسل عند عودة الاتصال");
  };
  return { value, onChange, onSubmit };
}

function Finished({ st }) {
  return (
    <div dir="rtl" className="min-h-screen grid place-items-center bg-[#F4F7F5] py-10" data-testid="match-finished">
      <WinCard st={st} footer={<Link to="/school" className="btn btn-primary no-underline" data-testid="back-to-school">العودة للوحة المدرسة</Link>} />
      <Celebration cel={st.match.winner_id ? { at: `final-${st.match.id}`, final: true, name: st.match.winner_id === st.match.school_a?.id ? st.match.school_a?.name : st.match.school_b?.name } : null} />
    </div>
  );
}

export default function SchoolRoom() {
  const { mid } = useParams();
  const { state: st, conn, denied, rtt, send, reconnect } = useMatchSocket(mid, { onError: (t) => toast.error(t), onAlert: (m) => (m.level === "error" ? toast.error : toast.info)(m.text, { duration: 10000 }) });
  const ans = useSchoolAnswer(st, send, conn, mid);
  if (denied) return <div dir="rtl" className="min-h-screen grid place-items-center text-xl font-bold" data-testid="room-denied">{denied}</div>;
  if (!st) return <div dir="rtl" className="min-h-screen grid place-items-center text-[#5B6660]">جارٍ الاتصال بالغرفة…<ConnBadge conn={conn} reconnect={reconnect} /></div>;
  const role = st.role;
  return (
    <>
      {st.phase === "lobby" && <Lobby st={st} role={role} rtt={rtt} send={send} reconnect={reconnect} />}
      {st.phase === "running" && <LiveVideo mid={mid} meet={isMeet(st)}><RoomStage st={st} role={role} {...ans} send={send} reconnect={reconnect} /></LiveVideo>}
      {st.phase === "finished" && <Finished st={st} />}
      <DrawOverlay st={st} />
      <ConnBadge conn={conn} reconnect={reconnect} />
    </>
  );
}

export function SchoolRoomEntry() {
  const { data: m, isLoading } = useQuery({ queryKey: ["next-match"], queryFn: () => api.get("/me/next-match").then((r) => r.data), refetchInterval: 20_000 });
  return (
    <>
      <PageHeader title="غرفة المسابقة" sub="تُفتح قاعة الانتظار قبل موعد مباراتكم بـ 15 دقيقة" />
      {isLoading ? null : !m ? (
        <div className="card p-8 text-center text-[#5B6660]" data-testid="no-next-match">لا توجد مباراة قادمة لمدرستكم حالياً</div>
      ) : (
        <div className="card rounded-[28px] p-7 flex items-center justify-between gap-6" data-testid="next-match-card">
          <div>
            <div className="text-sm text-[#8A6216] font-semibold">الجولة {m.round} · {fmtDateTime(m.scheduled_at)}</div>
            <div className="text-2xl font-extrabold mt-1">{m.school_a?.name} ضد {m.school_b?.name}</div>
            <div className="text-[#5B6660] mt-1">{m.open ? (m.status === "live" ? "المباراة جارية الآن" : "قاعة الانتظار مفتوحة") : `تُفتح القاعة ${fmtDateTime(m.opens_at)}`}</div>
          </div>
          {m.open ? <Link to={`/room/${m.id}`} className="btn btn-primary text-lg no-underline" data-testid="enter-lobby-button"><Icon name="video" size={20} />{m.status === "live" ? "دخول الغرفة" : "دخول قاعة الانتظار"}</Link>
            : <button type="button" className="btn btn-soft" disabled data-testid="enter-lobby-button">لم تُفتح بعد</button>}
        </div>
      )}
    </>
  );
}
