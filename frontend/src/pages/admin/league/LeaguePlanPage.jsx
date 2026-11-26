import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { GRADS, QUESTION_MODES } from "@/lib/fmt";
import { PageHeader } from "@/components/DashLayout";
import { Icon } from "@/components/Icon";
import { RoundCard } from "@/components/League";
import { StandingsTable } from "@/components/StandingsTable";
import { Tile } from "@/components/Brand";
import { SchoolCard, AddSchoolCard, useSchoolEditor } from "../Schools";
import { SchedulePattern, GenerateModal, PostponeModal, RoundJudgesModal } from "./ScheduleTools";
import { MatchModal } from "./MatchModal";
import { QuestionAlerts } from "@/components/QuestionAlerts";
import { useStaff } from "./JudgesPicker";
import { SettingsGrid, useSettingsSave } from "./SettingsGrid";
import { RoundMixModal } from "./MixEditor";

const RoundActions = ({ r, staff, onPostpone, onJudges, onMix }) => {
  const names = (r.judges || []).map((id) => staff.find((u) => u.id === id)?.full_name).filter(Boolean);
  return (
    <div className="pt-2 mt-1 border-t border-[#F0F3F1] flex flex-col gap-2">
      <div className="text-xs text-[#5B6660] flex items-center gap-1.5"><Icon name="scale" size={14} />{names.length ? names.join("، ") : "لم يُسند محكّمون"}{r.fixed && <span className="chip chip-cream">موعد مخصص</span>}{r.type_mix && <span className="chip chip-mint">تشكيلة خاصة</span>}</div>
      {!r.played && (
        <div className="flex gap-1.5">
          <button type="button" className="btn btn-white py-1.5 px-3 text-xs" onClick={() => onPostpone(r)} data-testid={`postpone-round-${r.round}`}><Icon name="clock" size={14} />تأجيل</button>
          <button type="button" className="btn btn-soft py-1.5 px-3 text-xs" onClick={() => onJudges(r)} data-testid={`judges-round-${r.round}`}><Icon name="users" size={14} />المحكّمون</button>
          <button type="button" className="btn btn-soft py-1.5 px-3 text-xs" onClick={() => onMix(r)} data-testid={`mix-round-${r.round}`}><Icon name="list" size={14} />التشكيلة</button>
        </div>
      )}
    </div>
  );
};

export default function LeaguePlanPage() {
  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: () => api.get("/league/settings").then((r) => r.data) });
  const { data: rounds = [] } = useQuery({ queryKey: ["rounds"], queryFn: () => api.get("/league/rounds").then((r) => r.data) });
  const { data: schools = [] } = useQuery({ queryKey: ["schools"], queryFn: () => api.get("/schools").then((r) => r.data) });
  const { data: standings = [] } = useQuery({ queryKey: ["standings"], queryFn: () => api.get("/league/standings").then((r) => r.data) });
  const { data: staff = [] } = useStaff();
  const [s, setS] = useState(null);
  const [gen, setGen] = useState(false);
  const [match, setMatch] = useState(null);
  const [postpone, setPostpone] = useState(null);
  const [judgesRound, setJudgesRound] = useState(null);
  const [mixRound, setMixRound] = useState(null);
  const ed = useSchoolEditor();
  const save = useSettingsSave();
  useEffect(() => { if (settings) setS(settings); }, [settings]);
  const total = rounds.reduce((a, r) => a + r.matches.length, 0);
  return (
    <>
      <PageHeader title="خطة الدوري والمدارس" sub="دوري نقاط: تلتقي كل مدرسة بجميع المدارس، ولكل مدرسة مركز في الترتيب النهائي"
        actions={<button type="button" className="btn btn-primary" onClick={() => save(s)} disabled={!s} data-testid="save-settings-button">حفظ الإعدادات</button>} />
      <QuestionAlerts />
      {s && <SettingsGrid s={s} set={(k, v) => setS((p) => ({ ...p, [k]: v }))} modes={QUESTION_MODES} />}
      {settings?.schedule && <SchedulePattern key={JSON.stringify(settings.schedule)} initial={settings.schedule} />}
      <section>
        <div className="flex justify-between items-center mb-3.5">
          <div><h2 className="text-2xl font-extrabold m-0">المدارس المشاركة · {schools.filter((x) => x.active !== false).length}</h2><div className="text-sm text-[#5B6660]">بعد إضافة مدرسة أثناء الدوري استخدم «توليد الجدول ← إضافة المباريات الناقصة»</div></div>
          <a href="/print/cards" target="_blank" rel="noreferrer" className="btn btn-white text-sm" data-testid="league-print-cards">طباعة بطاقات الدخول</a>
        </div>
        <div className="grid grid-cols-5 gap-3.5">{schools.map((x, i) => <SchoolCard key={x.id} s={x} i={i} onEdit={ed.edit} />)}<AddSchoolCard onClick={ed.add} /></div>
      </section>
      <section>
        <div className="flex justify-between items-center mb-3.5">
          <div className="flex items-center gap-3"><Tile grad={GRADS[1]} size={40} radius={12}><Icon name="calendar" color="#fff" /></Tile>
            <div><h2 className="text-2xl font-extrabold m-0" data-testid="schedule-title">جدول الجولات · {rounds.length} جولات · {total} مباراة</h2><div className="text-sm text-[#5B6660]">اضغط أي مواجهة لتعديلها وإسناد محكّميها وأسئلتها · المباريات المنتهية محمية</div></div></div>
          <button type="button" className="btn btn-gold text-sm" onClick={() => setGen(true)} data-testid="regenerate-schedule-button"><Icon name="refresh" size={18} />توليد الجدول</button>
        </div>
        <div className="grid grid-cols-4 gap-4">
          {rounds.map((r) => <RoundCard key={r.round} r={r} onMatchClick={setMatch} actions={<RoundActions r={r} staff={staff} onPostpone={setPostpone} onJudges={setJudgesRound} onMix={setMixRound} />} />)}
        </div>
        {!rounds.length && <div className="card p-10 text-center text-[#5B6660]">لم يُولَّد الجدول بعد</div>}
      </section>
      <section>
        <h2 className="text-2xl font-extrabold mb-1">الترتيب الحالي</h2>
        <div className="text-sm text-[#5B6660] mb-3">لا أحد مغلوب في العلم، ولكل مدرسة مركزها</div>
        <StandingsTable rows={standings} />
      </section>
      <GenerateModal open={gen} onClose={() => setGen(false)} />
      <MatchModal match={match} schools={schools} onClose={() => setMatch(null)} />
      {postpone && <PostponeModal round={postpone} onClose={() => setPostpone(null)} />}
      {judgesRound && <RoundJudgesModal round={judgesRound} onClose={() => setJudgesRound(null)} />}
      {mixRound && settings && <RoundMixModal round={mixRound} settings={settings} onClose={() => setMixRound(null)} />}
      {ed.el}
    </>
  );
}
