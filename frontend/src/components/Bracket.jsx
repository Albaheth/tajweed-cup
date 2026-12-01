import { useState } from "react";
import { fmtDate, fmtTime, sideName, sidePending, num, MEDALS, GRADS } from "@/lib/fmt";
import { Icon } from "./Icon";

// لون المسار: المراكز العليا ذهبية، ثم تتدرج إلى الأخضر
const laneColor = (group, n) => {
  const t = (group?.[0] - 1) / Math.max(1, n - 1);
  if (t < 0.25) return { bar: "linear-gradient(180deg,#F0CF7A,#C9962E)", soft: "#FBF1DA", text: "#8A6216" };
  if (t < 0.5) return { bar: "linear-gradient(180deg,#16A37A,#0B5E45)", soft: "#E3F4EC", text: "#0B5E45" };
  return { bar: "linear-gradient(180deg,#9AA6A0,#6F7B75)", soft: "#F1F4F2", text: "#4A5550" };
};

const Side = ({ m, side, editable, picked, onPick, onDropSwap }) => {
  const pending = sidePending(m, side);
  const done = m.status === "finished";
  const won = done && m.winner_id && m.winner_id === m[`school_${side}`]?.id;
  const lost = done && !won;
  const canEdit = editable && m.round === 1 && m.status === "scheduled" && !pending;
  const isPicked = picked && picked.mid === m.id && picked.side === side;
  const body = (
    <>
      <span className={`flex-1 truncate ${pending ? "text-[12.5px] text-[#8A938E] font-medium" : `text-[14.5px] ${won ? "font-extrabold text-[#0B5E45]" : "font-bold"}`} ${lost ? "opacity-55" : ""}`}>{sideName(m, side)}</span>
      {done && <span className={`text-[14px] font-extrabold ${won ? "text-[#0B5E45]" : "text-[#8A938E]"}`}>{num(m[`score_${side}`])}</span>}
      {won && <Icon name="check" size={15} color="#0B5E45" width={2.4} />}
    </>
  );
  const cls = "w-full flex items-center gap-2 px-3 py-2 rounded-xl text-right border-0 transition-colors";
  if (!canEdit) return <div className={cls} style={{ background: won ? "#F2FAF6" : "transparent" }}>{body}</div>;
  return (
    <button type="button" draggable data-testid={`bracket-side-${m.no}-${side}`}
      onClick={() => onPick({ mid: m.id, side })}
      onDragStart={(e) => e.dataTransfer.setData("text/plain", JSON.stringify({ mid: m.id, side }))}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); try { onDropSwap(JSON.parse(e.dataTransfer.getData("text/plain")), { mid: m.id, side }); } catch { /* سحب من خارج الشجرة */ } }}
      className={`${cls} cursor-grab`} style={{ background: isPicked ? "#FBF1DA" : "#F7F9F8", boxShadow: isPicked ? "inset 0 0 0 2px #C9962E" : "none" }}>
      <Icon name="drag" size={14} color="#9AA6A0" />{body}
    </button>
  );
};

const MatchBox = ({ m, n, ...rest }) => {
  const c = laneColor(m.bracket?.group, n);
  const final = m.bracket?.group?.[0] === 1 && m.bracket?.group?.[1] === 2;
  return (
    <div className="relative bg-white rounded-[20px] pr-4 pl-2 py-2.5 shadow-[0_10px_26px_rgba(16,40,30,0.07)]" data-testid={`bracket-match-${m.no}`}
      style={final ? { boxShadow: "0 0 0 2px #F0CF7A, 0 16px 34px rgba(201,150,46,0.22)" } : undefined}>
      <span className="absolute right-0 top-3 bottom-3 w-[5px] rounded-l-full" style={{ background: c.bar }} />
      <div className="flex items-center justify-between gap-2 px-1 mb-1">
        <span className="text-[11.5px] font-extrabold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0" style={{ background: c.soft, color: c.text }}>المباراة {m.no}</span>
        <span className="text-[11.5px] font-semibold truncate" style={{ color: c.text }}>{final ? "النهائي" : m.stage?.replace("مسار ", "")}</span>
      </div>
      <div className="px-1 mb-1 text-[11.5px] flex items-center gap-1.5" style={{ color: m.time_override ? "#8A6216" : "#5B6660", fontWeight: m.time_override ? 700 : 500 }} data-testid={`bracket-when-${m.no}`}>
        <Icon name="clock" size={13} color={m.time_override ? "#C9962E" : "#9AA6A0"} />{fmtDate(m.scheduled_at)} · {fmtTime(m.scheduled_at)}{m.time_override ? " · وقت خاص" : ""}
      </div>
      <Side m={m} side="a" {...rest} />
      <div className="h-px bg-[#F0F3F1] mx-3" />
      <Side m={m} side="b" {...rest} />
    </div>
  );
};

export function Bracket({ rounds = [], standings = [], editable = false, onSwap }) {
  const [picked, setPicked] = useState(null);
  const bracketRounds = rounds.filter((r) => r.matches.some((m) => m.bracket));
  if (!bracketRounds.length) return null;
  const n = bracketRounds[0].matches.length * 2;
  const pick = (p) => {
    if (!picked) return setPicked(p);
    if (picked.mid === p.mid && picked.side === p.side) return setPicked(null);
    onSwap?.(picked, p);
    setPicked(null);
  };
  const places = Array.from({ length: n }, (_, i) => standings.find((s) => s.range && s.range[0] === i + 1 && s.range[1] === i + 1));
  const titles = ["الجولة الأولى", "الجولة الثانية", "الجولة الثالثة", "الجولة الرابعة"];
  return (
    <section data-testid="bracket">
      {editable && (
        <div className="mb-4 text-sm text-[#5B6660] bg-white rounded-2xl px-4 py-3 shadow-[0_8px_20px_rgba(16,40,30,0.05)]">
          لتبديل مدرستين في الجولة الأولى: اسحب إحداهما إلى مكان الأخرى، أو اضغط الأولى ثم الثانية.
        </div>
      )}
      <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${bracketRounds.length}, minmax(0, 1fr)) 230px` }}>
        {bracketRounds.map((r, ri) => (
          <div key={r.round} className="flex flex-col gap-3" data-testid={`bracket-round-${r.round}`}>
            <div className="flex items-baseline justify-between px-1">
              <span className="text-[18px] font-extrabold">{titles[ri] || `الجولة ${r.round}`}</span>

            </div>
            <div className="flex flex-col justify-around flex-1 gap-3">
              {r.matches.map((m) => <MatchBox key={m.id} m={m} n={n} editable={editable} picked={picked} onPick={pick} onDropSwap={(a, b) => onSwap?.(a, b)} />)}
            </div>
          </div>
        ))}
        <div className="flex flex-col gap-3" data-testid="bracket-places">
          <div className="text-[18px] font-extrabold px-1">المراكز النهائية</div>
          <div className="bg-white rounded-[20px] p-2.5 flex flex-col gap-1 shadow-[0_10px_26px_rgba(16,40,30,0.07)]">
            {places.map((s, i) => (
              <div key={i} className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl" style={{ background: i < 3 && s ? "#FBF8EE" : "transparent" }} data-testid={`bracket-place-${i + 1}`}>
                <span className="w-7 h-7 rounded-[9px] grid place-items-center font-extrabold text-[13px] shrink-0" style={i < 3 ? { background: MEDALS[i], color: "#101412" } : { background: "#F1F4F2", color: "#2B332F" }}>{i + 1}</span>
                <span className={`truncate ${s ? "font-bold text-[14px]" : "text-[12.5px] text-[#8A938E]"}`}>{s ? s.name : "يُحسم في الجولة الأخيرة"}</span>
              </div>
            ))}
          </div>
          <div className="rounded-[18px] p-3 text-[12.5px] leading-6 text-white" style={{ background: GRADS[0] }}>
            الفائز يلاقي الفائز، والخاسر يلاقي الخاسر، حتى تُحسم كل المراكز. ولكل مدرسة مركزها.
          </div>
        </div>
      </div>
    </section>
  );
}
