import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDateTime, shortName, GRADS } from "@/lib/fmt";
import { PageHeader, Stagger } from "@/components/DashLayout";
import { SchoolBadge } from "@/components/Brand";
import { Icon } from "@/components/Icon";

const STATUS = { live: ["مباشر الآن", "chip-red"], scheduled: ["مجدولة", "chip-mint"] };

const LiveCard = ({ m, i }) => {
  const [label, cls] = STATUS[m.status] || [m.status, "chip-gray"];
  return (
    <Stagger i={i} className="card rounded-[24px] p-5 flex flex-col gap-3">
      <div className="flex justify-between items-center" data-testid={`live-match-${m.id}`}>
        <span className="text-sm text-[#5B6660]">الجولة {m.round} · {fmtDateTime(m.scheduled_at)}</span>
        <span className={`chip ${cls}`}>{label}</span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 font-bold text-lg"><SchoolBadge school={m.school_a} idx={0} size={36} />{shortName(m.school_a?.name)}</span>
        <span className="w-9 h-9 rounded-xl grid place-items-center text-[13px] font-bold shrink-0" style={{ background: GRADS[1] }}>ضد</span>
        <span className="flex items-center gap-2 font-bold text-lg">{shortName(m.school_b?.name)}<SchoolBadge school={m.school_b} idx={1} size={36} /></span>
      </div>
      <div className="text-xs text-[#5B6660] flex items-center gap-1.5"><Icon name="scale" size={14} />{m.effective_judges.length ? m.effective_judges.map((j) => j.name).join("، ") : "لم يُسند محكّمون"}{m.judges_inherited && m.effective_judges.length > 0 && " · من الجولة"}</div>
      <div className="flex items-center justify-between">
        <span className="text-xs text-[#8A938E]" dir="ltr">{m.room_name}</span>
        <button type="button" className="btn btn-primary py-2 px-4 text-sm" disabled title="تُفعَّل في المرحلة 3" data-testid={`enter-room-${m.id}`}>{m.can_enter ? "دخول الغرفة" : "غير مُسند إليك"}</button>
      </div>
    </Stagger>
  );
};

export default function LiveBoard() {
  const { user } = useAuth();
  const { data = [] } = useQuery({ queryKey: ["live-matches"], queryFn: () => api.get("/live/matches").then((r) => r.data), refetchInterval: 15_000 });
  const live = data.filter((m) => m.status === "live");
  const upcoming = data.filter((m) => m.status !== "live");
  return (
    <>
      <PageHeader title="المباريات المباشرة الآن" sub={user.role === "judge" ? "المباريات المُسندة إليك للتحكيم" : "كل المباريات الجارية والقادمة مع حالة كل منها · لكل مباراة غرفة مستقلة"} />
      <div className="rounded-2xl bg-[#FBF1DA] text-[#6B5320] text-sm px-4 py-3">غرف البث المباشر ولوحة التحكيم تُفعَّل في المرحلة 3.</div>
      <h2 className="text-xl font-extrabold m-0">جارية الآن · {live.length}</h2>
      {live.length ? <div className="grid grid-cols-3 gap-4">{live.map((m, i) => <LiveCard key={m.id} m={m} i={i} />)}</div> : <div className="card p-6 text-[#5B6660] text-center" data-testid="no-live-matches">لا توجد مباريات جارية الآن</div>}
      <h2 className="text-xl font-extrabold m-0">القادمة · {upcoming.length}</h2>
      <div className="grid grid-cols-3 gap-4" data-testid="upcoming-live-list">{upcoming.map((m, i) => <LiveCard key={m.id} m={m} i={i} />)}</div>
      {!upcoming.length && <div className="card p-6 text-[#5B6660] text-center">لا توجد مباريات قادمة {user.role === "judge" ? "مُسندة إليك" : ""}</div>}
    </>
  );
}
