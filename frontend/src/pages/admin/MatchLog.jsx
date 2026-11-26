import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { fmtDateTime, fmtTime, TYPE_LABEL } from "@/lib/fmt";
import { VERDICT_LABEL } from "@/lib/live";
import { PageHeader } from "@/components/DashLayout";
import { RichText } from "@/components/RichText";
import { AnswerText } from "@/components/live/AnswerWidget";

const Cell = ({ q, a }) => (
  <td className="align-top px-3 py-3 border-t border-[#F0F3F1]">
    <div className="text-sm"><AnswerText q={q} value={a.answer} /></div>
    <div className="flex flex-wrap gap-1.5 mt-1.5 text-xs">
      {a.verdict ? <span className={`chip ${a.verdict === "wrong" ? "chip-red" : "chip-mint"}`}>{VERDICT_LABEL[a.verdict]} · {a.points}</span> : <span className="chip chip-gray">لم تُعتمد</span>}
      {a.by && <span className="chip chip-cream">اعتمدها {a.by}{a.at ? ` · ${fmtTime(a.at)}` : ""}</span>}
      {a.seconds != null && <span className="chip chip-gray">{a.seconds} ث</span>}
    </div>
  </td>
);

export default function MatchLog() {
  const { mid } = useParams();
  const { data } = useQuery({ queryKey: ["match-log", mid], queryFn: () => api.get(`/matches/${mid}/log`).then((r) => r.data) });
  if (!data) return null;
  const { match: m, school_a: a, school_b: b, log } = data;
  return (
    <>
      <PageHeader kicker={`الجولة ${m.round} · ${fmtDateTime(m.scheduled_at)}`} title={`سجل المباراة: ${a?.name} ضد ${b?.name}`}
        sub={`النتيجة ${m.score_a ?? 0} — ${m.score_b ?? 0}${m.started_by ? ` · بدأها ${m.started_by}` : ""}${m.finished_by ? ` · أنهاها ${m.finished_by}` : ""}`} />
      {m.ended_early && (
        <div className="rounded-[22px] bg-[#FBF1DA] text-[#6B5320] p-4" data-testid="ended-early-note">
          <b>أُنهيت مبكراً</b> بعد عرض {m.ended_early.shown} من {m.ended_early.total} أسئلة · بواسطة {m.ended_early.by} · {fmtDateTime(m.ended_early.at)}
          <div className="mt-1">السبب: {m.ended_early.reason}</div>
        </div>
      )}
      <div className="card rounded-[28px] overflow-hidden" data-testid="match-log">
        <table className="w-full border-collapse text-right">
          <thead className="bg-[#F7F9F8] text-sm"><tr><th className="px-3 py-3 w-10">#</th><th className="px-3 py-3">السؤال</th><th className="px-3 py-3 w-[30%]">{a?.name}</th><th className="px-3 py-3 w-[30%]">{b?.name}</th></tr></thead>
          <tbody>
            {log.map((r) => (
              <tr key={r.id} data-testid={`log-row-${r.n}`}>
                <td className="align-top px-3 py-3 border-t border-[#F0F3F1] font-extrabold text-[#0B5E45]">{r.n}</td>
                <td className="align-top px-3 py-3 border-t border-[#F0F3F1]"><RichText text={r.text} className="font-semibold" /><div className="text-xs text-[#5B6660] mt-1">{TYPE_LABEL[r.type]} · {r.points} نقطة{r.tiebreak ? " · ترجيحي" : ""}</div></td>
                <Cell q={r.question} a={r.a} /><Cell q={r.question} a={r.b} />
              </tr>
            ))}
            {!log.length && <tr><td colSpan={4} className="p-8 text-center text-[#5B6660]">لا يوجد سجل لهذه المباراة (لم تُلعب داخل المنصة)</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
