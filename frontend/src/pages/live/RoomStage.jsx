import { RichText } from "@/components/RichText";
import { TYPE_LABEL, initial, shortName } from "@/lib/fmt";
import { useCountdown, STATUS_LABEL, VERDICT_LABEL } from "@/lib/live";
import { VideoTile, MediaToggles, MicEnforcer, MeetPanel, VideoStatus, isMeet } from "@/components/live/LiveVideo";
import { AnswerWidget, AnswerText } from "@/components/live/AnswerWidget";
import { TopBar, TimerRing, Celebration, PauseBanner, ReconnectButton, G, GOLD } from "@/components/live/LiveBits";

const pts = (p) => (p === 1 ? "نقطة واحدة" : p === 2 ? "نقطتان" : `${p} نقاط`);

function chipFor(st, side) {
  const r = st.results?.[side];
  if (st.qmode === "buzz" && !st.owner) return st.results?.skipped ? ["أُغلق السؤال", "#F1F4F2", "#2B332F"] : ["بانتظار الضغط", "#FBF1DA", "#6B5320"];
  if (st.qmode && st.qmode !== "both" && st.owner !== side) return [st.qmode === "buzz" ? "سبقتها الأخرى" : "ليس دورها", "#F1F4F2", "#8A938E"];
  if (r) return r.points ? [`${VERDICT_LABEL[r.verdict]} +${r.points}`, "#E3F4EC", "#0B5E45"] : ["لعل الخير في القادم", "#F1F4F2", "#2B332F"];
  const s = st.status?.[side] || "waiting";
  if (s === "submitted") return ["تم الاختيار", "#E3F4EC", "#0B5E45"];
  if (s === "typing") return ["يفكّر الآن…", "#FBF1DA", "#6B5320"];
  return [STATUS_LABEL[s] || "بانتظار السؤال", "#F1F4F2", "#2B332F"];
}

function TeamCol({ st, side, self }) {
  const school = st.match[`school_${side}`];
  const cel = st.celebrate && st.celebrate.side === side && !st.celebrate.final;
  const [label, bg, fg] = st.question ? chipFor(st, side) : ["بانتظار السؤال", "#F1F4F2", "#2B332F"];
  const frame = cel ? "linear-gradient(135deg, #F0CF7A, #16A37A)" : side === "a" ? G : GOLD;
  const meet = isMeet(st);
  return (
    <div className="min-w-0 lg:w-[330px] flex flex-col gap-2.5 lg:gap-3.5 shrink-0" data-testid={`team-col-${side}`}>
      <div className={`${meet ? "h-[150px] lg:h-[230px]" : "h-[190px] sm:h-[280px] lg:h-[500px]"} rounded-[22px] lg:rounded-[30px] p-1 transition-shadow`} style={{ background: frame, boxShadow: cel ? "0 0 0 8px rgba(240,207,122,0.35), 0 0 60px rgba(240,207,122,0.6)" : "none" }}>
        {meet ? (
          // في وضع جوجل ميت: بطاقة الفريق بدل مربع الفيديو، ويبقى توهج الاحتفال حولها
          <div className="w-full h-full rounded-[26px] bg-white flex flex-col items-center justify-center gap-2.5 text-center px-4" data-testid={`team-card-${side}`}>
            <span className="w-16 h-16 rounded-[20px] grid place-items-center font-extrabold text-3xl" style={{ background: side === "a" ? G : GOLD, color: side === "a" ? "#fff" : "#101412" }}>{initial(school?.name)}</span>
            <span className="block font-extrabold text-xl leading-snug">{school?.name}</span>
            <span className="text-sm text-[#5B6660]">{school?.governorate}</span>
            {!st.online[side] && <span className="chip chip-gray">غير متصل</span>}
          </div>
        ) : (
        <VideoTile match={(id, s) => s === side} offline={!st.online[side]} testId={`video-${side}`}>
          {self && <MediaToggles muted={st.muted[side]} />}
          {!self && st.muted[side] && <span className="absolute top-3.5 right-3.5 text-xs text-white bg-[#E5484D] px-2.5 py-1 rounded-full">مكتوم</span>}
          <div className="absolute bottom-2 inset-x-2 lg:bottom-3 lg:inset-x-3 p-1.5 lg:p-2.5 bg-white/95 rounded-[14px] lg:rounded-[18px] flex items-center gap-2 lg:gap-2.5">
            <span className="w-7 h-7 lg:w-10 lg:h-10 rounded-lg lg:rounded-xl grid place-items-center font-extrabold text-sm lg:text-lg shrink-0" style={{ background: side === "a" ? G : GOLD, color: side === "a" ? "#fff" : "#101412" }}>{initial(school?.name)}</span>
            <span className="min-w-0"><span className="block font-bold text-xs lg:text-base truncate">{school?.name}</span><span className="hidden lg:block text-xs text-[#5B6660]">{school?.governorate}</span></span>
          </div>
        </VideoTile>
        )}
      </div>
      <div className="bg-white rounded-[16px] lg:rounded-[20px] px-2.5 py-2 lg:px-4 lg:py-3.5 shadow-[0_10px_26px_rgba(16,40,30,0.06)]">
        <div className="flex flex-wrap justify-between items-center gap-1"><span className="hidden lg:inline text-sm text-[#5B6660]">حالة الإجابة</span><span className="text-[13px] font-bold px-3 py-1 rounded-full" style={{ background: bg, color: fg }} data-testid={`status-${side}`}>{label}</span></div>
        <div className="hidden lg:block text-sm text-[#2B332F] mt-1.5">{(school?.students || []).map((s) => s.name).filter(Boolean).join(" · ") || "—"}</div>
      </div>
    </div>
  );
}

const nm = (st, side) => shortName(st.match[`school_${side}`]?.name);

// من يجيب عن السؤال الحالي: شريط واضح فوق السؤال
function WhoBar({ st, role }) {
  const mode = st.qmode;
  if (!mode || mode === "both") return null;
  const mine = st.owner && st.owner === role;
  let text;
  if (mode === "turn") text = mine ? "دوركم: أجيبوا عن هذا السؤال" : `دور ${nm(st, st.owner)} في هذا السؤال · تابعوه معهم`;
  else if (st.results?.skipped) text = "أُغلق السؤال: لم تضغط أي مدرسة";
  else if (!st.owner) text = "الأسبق بالضغط: من يضغط «نطلب الإجابة» أولاً يجيب وحده";
  else text = mine ? "ضغطتم أولاً: الإجابة لكم" : `ضغطت ${nm(st, st.owner)} أولاً، والإجابة لها`;
  const hot = mine || (mode === "buzz" && !st.owner && !st.results?.skipped && (role === "a" || role === "b"));
  return (
    <div className="rounded-2xl px-4 py-2.5 mb-4 text-lg font-extrabold text-center" style={hot ? { background: G, color: "#fff" } : { background: "#FBF1DA", color: "#6B5320" }} data-testid="who-bar">{text}</div>
  );
}

// للمدرسة التي ليس دورها ولشاشة العرض: إجابة صاحب الدور بعد تأكيدها، ثم حكم اللجنة
function OwnerAnswer({ st, q }) {
  const o = st.owner;
  const r = st.results?.[o];
  return (
    <div className="flex flex-col gap-3" data-testid="owner-answer">
      <div className="flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 bg-[#F7F9F8]">
        <span className="font-bold">إجابة {nm(st, o)}</span>
        {r ? <span className="chip chip-mint text-sm" data-testid="owner-verdict" style={r.points ? {} : { background: "#F1F4F2", color: "#2B332F" }}>حكم اللجنة: {VERDICT_LABEL[r.verdict]}{r.points ? ` +${r.points}` : ""}</span>
          : <span className="chip chip-gold text-sm">{st.owner_submitted ? "بانتظار حكم اللجنة" : `بانتظار إجابة ${nm(st, o)}…`}</span>}
      </div>
      {q.type === "oral" ? <div className="rounded-[20px] bg-[#FBF1DA] px-5 py-5 text-center text-lg font-bold">أداء شفهي لـ{nm(st, o)} · تستمع اللجنة وتقيّم</div>
        : st.owner_submitted ? <AnswerWidget q={{ ...q, answer: st.revealed ? q.answer : undefined }} value={st.owner_answer} onChange={() => {}} disabled mineLabel={`اختيار ${nm(st, o)}`} />
        : <AnswerWidget q={{ ...q, answer: undefined }} value={undefined} onChange={() => {}} disabled />}
    </div>
  );
}

function QuestionCard({ st, role, value, onChange, onSubmit, send }) {
  const left = useCountdown(st);
  const q = st.question;
  if (!q) return (
    <div className="w-full bg-white rounded-[24px] lg:rounded-[32px] shadow-[0_30px_70px_rgba(16,40,30,0.12)] px-5 py-10 lg:px-8 lg:py-16 text-center" data-testid="waiting-question">
      <div className="text-2xl lg:text-3xl font-extrabold">بسم الله نبدأ</div>
      <div className="text-[#5B6660] mt-2">بانتظار عرض السؤال الأول من لجنة التحكيم</div>
    </div>
  );
  const isTeam = role === "a" || role === "b";
  const myTurn = !st.qmode || st.qmode === "both" || st.owner === role;
  const canBuzz = isTeam && st.qmode === "buzz" && !st.owner && !st.results?.skipped && !st.locked;
  const final = st.qmode && st.qmode !== "both" && st.status?.[role] === "submitted";  // بالدور أو الأسبق: لا تعديل بعد التأكيد
  const disabled = !isTeam || !myTurn || final || st.locked || st.phase !== "running";
  const other = isTeam ? st.other : undefined;
  return (
    <div className="w-full bg-white rounded-[24px] lg:rounded-[32px] shadow-[0_30px_70px_rgba(16,40,30,0.12)] px-4 py-5 lg:px-8 lg:py-7" data-testid="question-card">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <span className="flex items-center gap-2 bg-[#F2FAF6] text-[#0B5E45] font-bold text-sm py-1.5 pl-3.5 pr-1.5 rounded-full"><span className="w-[26px] h-[26px] rounded-[9px] grid place-items-center" style={{ background: G }}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4"><path d="M4 6h16M4 12h16M4 18h10" /></svg></span>{TYPE_LABEL[q.type]}</span>
          <span className="bg-[#FBF1DA] text-[#6B5320] font-bold text-sm px-3.5 py-1.5 rounded-full">{pts(q.points)}</span>
        </div>
        <TimerRing left={left} total={q.time} />
      </div>
      <RichText as="div" text={q.text} className="text-[22px] lg:text-[32px] font-bold leading-[1.6] lg:leading-[1.55] mt-3 lg:mt-[18px] mb-4" data-testid="question-text" />
      <WhoBar st={st} role={role} />
      {canBuzz && (
        <button type="button" className="w-full mb-5 text-white text-[26px] font-extrabold rounded-[22px] py-5 border-0 cursor-pointer shadow-[0_18px_40px_rgba(201,150,46,0.45)] animate-pulse"
          style={{ background: "linear-gradient(135deg, #C9962E, #F0CF7A)", color: "#101412" }} onClick={() => send?.({ t: "buzz" })} data-testid="buzz-button">نطلب الإجابة</button>
      )}
      {st.qmode && st.qmode !== "both" && st.owner && st.owner !== role ? (
        <OwnerAnswer st={st} q={q} />
      ) : role === "display" ? (
        st.revealed && st.answers ? (
          <div className="grid grid-cols-2 gap-3">
            {["a", "b"].map((s) => <div key={s} className="bg-[#F7F9F8] rounded-2xl p-3 text-lg"><b>{st.match[`school_${s}`]?.name}:</b> <AnswerText q={q} value={st.answers[s]} /></div>)}
          </div>
        ) : <AnswerWidget q={{ ...q, answer: st.revealed ? q.answer : undefined }} value={undefined} disabled />
      ) : (
        <AnswerWidget q={q} value={value} onChange={onChange} disabled={disabled} other={other} />
      )}
      {isTeam && myTurn && !st.revealed && q.type !== "oral" && (
        <div className="flex items-center justify-between mt-[22px]">
          <span className="text-[15px] text-[#5B6660]">{st.locked ? "أُغلقت الإجابات" : final ? "أُرسلت إجابتكم وهي نهائية · تراها المدرسة الأخرى · بانتظار حكم اللجنة" : st.status?.[role] === "submitted" ? "أُرسلت إجابتكم · يمكنكم تعديلها حتى انتهاء الوقت" : st.qmode && st.qmode !== "both" ? "اختاروا ثم اضغطوا «تأكيد الإجابة» · بعد التأكيد لا تُعدَّل" : "يمكنكم تغيير الاختيار حتى انتهاء الوقت"}</span>
          <button type="button" className="btn btn-primary text-lg px-10 py-3.5" disabled={disabled} onClick={onSubmit} data-testid="submit-answer-button">تأكيد الإجابة</button>
        </div>
      )}
      {st.revealed && q.explanation && <div className="mt-5 bg-[#FBF1DA] rounded-[18px] px-4 py-3 text-base leading-8"><b>الإيضاح:</b> <RichText text={q.explanation} /></div>}
    </div>
  );
}

export function RoomStage({ st, role, value, onChange, onSubmit, send, reconnect }) {
  const you = role === "a" || role === "b" ? st.match[`school_${role}`]?.name : null;
  return (
    <div dir="rtl" className={`min-h-screen relative overflow-hidden bg-[#F4F7F5] ${role === "display" ? "min-w-[1280px]" : ""}`} data-testid="room-stage">
      <div aria-hidden="true" className="absolute -top-[260px] left-[360px] w-[720px] h-[720px] rounded-full" style={{ background: "radial-gradient(circle, rgba(22,163,122,0.18), rgba(22,163,122,0) 70%)" }} />
      <div aria-hidden="true" className="absolute -bottom-[260px] right-[300px] w-[640px] h-[640px] rounded-full" style={{ background: "radial-gradient(circle, rgba(240,207,122,0.3), rgba(240,207,122,0) 70%)" }} />
      {(role === "a" || role === "b") && <MicEnforcer muted={st.muted[role]} />}
      <TopBar st={st} you={you} extra={<>{!isMeet(st) && st.lk && <VideoStatus />}{reconnect && <ReconnectButton reconnect={reconnect} />}</>} />
      <PauseBanner st={st} />
      {/* على الهاتف: السؤال أولاً، ثم مربعا الفريقين متجاورين تحته */}
      <div className="relative grid grid-cols-2 gap-3 px-3 pt-3 pb-6 lg:flex lg:gap-6 lg:px-6 lg:pt-[22px] lg:pb-8">
        <TeamCol st={st} side="a" self={role === "a"} />
        <div className="col-span-2 order-first lg:order-none flex-1 min-w-0 flex flex-col items-center gap-3 lg:gap-3.5">
          {isMeet(st) ? (
            <div className="w-full rounded-[30px] p-1 shadow-[0_14px_30px_rgba(201,150,46,0.25)]" style={{ background: GOLD }}>
              <MeetPanel video={st.video} className="h-[300px]" note={role === "display" ? "شاشة العرض: اكتم الميكروفون والكاميرا في نافذة ميت حتى لا يتكرر الصوت." : undefined} />
            </div>
          ) : (
          <div className="w-[230px] h-[116px] rounded-[22px] p-[3px] shadow-[0_14px_30px_rgba(201,150,46,0.25)]" style={{ background: GOLD }}>
            <VideoTile match={(id) => id.startsWith("judge-")} small pair={false} testId="video-judge">
              <span className="absolute bottom-2 right-2.5 text-xs font-semibold text-[#101412] bg-[#F0CF7A] px-2.5 py-0.5 rounded-full">لجنة التحكيم</span>
            </VideoTile>
          </div>
          )}
          <QuestionCard st={st} role={role} value={value} onChange={onChange} onSubmit={onSubmit} send={send} />
          <div className="flex flex-wrap justify-center gap-1.5 lg:gap-2" data-testid="question-dots">
            {(st.dots || []).map((d, i) => (
              <span key={i} className="w-7 h-7 lg:w-[34px] lg:h-[34px] rounded-[9px] lg:rounded-[11px] inline-flex items-center justify-center text-sm font-bold"
                style={d === "done" ? { background: G, color: "#fff" } : d === "now" ? { background: GOLD, color: "#101412", boxShadow: "0 8px 18px rgba(201,150,46,0.35)" } : { background: "#fff", color: "#5B6660", boxShadow: "0 4px 12px rgba(16,40,30,0.06)" }}>{i + 1}</span>
            ))}
          </div>
        </div>
        <TeamCol st={st} side="b" self={role === "b"} />
      </div>
      <Celebration cel={st.celebrate} />
    </div>
  );
}
