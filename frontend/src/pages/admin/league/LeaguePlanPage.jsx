import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { Modal } from "@/components/Modal";
import { Bracket } from "@/components/Bracket";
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
        <div className="grid grid-cols-3 gap-1.5">
          <button type="button" className="btn btn-white w-full flex-col justify-center whitespace-nowrap py-2 px-1 text-xs gap-1 rounded-xl" onClick={() => onPostpone(r)} data-testid={`postpone-round-${r.round}`}><Icon name="clock" size={14} />تأجيل</button>
          <button type="button" className="btn btn-soft w-full flex-col justify-center whitespace-nowrap py-2 px-1 text-xs gap-1 rounded-xl" onClick={() => onJudges(r)} data-testid={`judges-round-${r.round}`}><Icon name="users" size={14} />المحكّمون</button>
          <button type="button" className="btn btn-soft w-full flex-col justify-center whitespace-nowrap py-2 px-1 text-xs gap-1 rounded-xl" onClick={() => onMix(r)} data-testid={`mix-round-${r.round}`}><Icon name="list" size={14} />التشكيلة</button>
        </div>
      )}
    </div>
  );
};

const PLAYED_PHRASE = "حذف الجولات المنتهية";

function DeleteRoundsModal({ rounds, onClose, onDone }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const matches = rounds.reduce((a, r) => a + r.matches.length, 0);
  const played = rounds.reduce((a, r) => a + r.matches.filter((m) => m.status !== "scheduled").length, 0);
  const ok = !played || text.trim() === PLAYED_PHRASE;
  const go = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/rounds/delete", { rounds: rounds.map((r) => r.round), confirm: text });
      toast.success(`حُذفت ${data.rounds} جولات و${data.matches} مباراة`);
      qc.invalidateQueries();
      onDone();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`حذف ${rounds.length} من الجولات`} sub="تُحفظ نسخة احتياطية تلقائياً قبل الحذف، ويمكنك بعده «توليد الجدول» من جديد" testId="delete-rounds-modal">
      <div className="rounded-2xl bg-[#F7F9F8] p-4 text-sm leading-7" data-testid="delete-rounds-summary">
        الجولات: {rounds.map((r) => r.round).join("، ")} · {matches} مباراة
      </div>
      {played > 0 && (
        <>
          <div className="rounded-2xl bg-[#FDECEA] text-[#B42318] p-4 text-sm leading-7">
            بينها {played} مباراة منتهية، وستُحذف نتائجها من الترتيب، ويُمسح أثرها من سجل استخدام الأسئلة.
          </div>
          <label className="label">اكتب «{PLAYED_PHRASE}» للتأكيد<input className="field" value={text} onChange={(e) => setText(e.target.value)} data-testid="delete-rounds-confirm-input" /></label>
        </>
      )}
      <button type="button" className="btn btn-danger self-start" disabled={busy || !ok} onClick={go} data-testid="delete-rounds-confirm-button"><Icon name="trash" size={18} />حذف</button>
    </Modal>
  );
}

const SelectableRound = ({ selected, onToggle, children, round }) => (
  <div className="relative cursor-pointer rounded-[24px] transition-shadow" onClick={onToggle} role="checkbox" aria-checked={selected} tabIndex={0}
    onKeyDown={(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), onToggle())} data-testid={`select-round-${round}`}
    style={{ boxShadow: selected ? "0 0 0 3px #B42318" : "none" }}>
    <div className="pointer-events-none">{children}</div>
    <span className="absolute top-3.5 left-3.5 w-6 h-6 rounded-lg grid place-items-center border-2 border-solid"
      style={selected ? { background: "#B42318", borderColor: "#B42318" } : { background: "#fff", borderColor: "#C9D1CC" }}>
      {selected && <Icon name="check" size={16} color="#fff" width={2.6} />}
    </span>
  </div>
);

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
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState([]);
  const [confirmDel, setConfirmDel] = useState(false);
  const togglePick = (n) => setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]));
  const stopSelecting = () => { setSelecting(false); setPicked([]); setConfirmDel(false); };
  const ed = useSchoolEditor();
  const save = useSettingsSave();
  useEffect(() => { if (settings) setS(settings); }, [settings]);
  const total = rounds.reduce((a, r) => a + r.matches.length, 0);
  const isBracket = rounds.some((r) => r.matches.some((m) => m.bracket));
  const qc = useQueryClient();
  const swap = async (a, b) => {
    if (a.mid === b.mid && a.side === b.side) return;
    try {
      await api.post("/bracket/swap", { match_a: a.mid, side_a: a.side, match_b: b.mid, side_b: b.side });
      toast.success("بُدّل مكانا المدرستين");
      qc.invalidateQueries();
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <>
      <PageHeader title="خطة الدوري والمدارس" sub={isBracket ? "تصفيات: الفائز يلاقي الفائز والخاسر يلاقي الخاسر حتى تُحسم كل المراكز" : "دوري نقاط: تلتقي كل مدرسة بجميع المدارس، ولكل مدرسة مركز في الترتيب النهائي"}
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
      {isBracket && (
        <section data-testid="bracket-section">
          <div className="flex items-center gap-3 mb-3.5"><Tile grad={GRADS[0]} size={40} radius={12}><Icon name="trophy" color="#fff" /></Tile>
            <div><h2 className="text-2xl font-extrabold m-0">شجرة التصفيات</h2><div className="text-sm text-[#5B6660]">تمتلئ المباريات التالية تلقائياً بعد اعتماد كل نتيجة</div></div></div>
          <Bracket rounds={rounds} standings={standings} editable onSwap={swap} />
        </section>
      )}
      <section>
        <div className="flex justify-between items-center mb-3.5">
          <div className="flex items-center gap-3"><Tile grad={GRADS[1]} size={40} radius={12}><Icon name="calendar" color="#fff" /></Tile>
            <div><h2 className="text-2xl font-extrabold m-0" data-testid="schedule-title">جدول الجولات · {rounds.length} جولات · {total} مباراة</h2><div className="text-sm text-[#5B6660]">اضغط أي مواجهة لتعديلها وإسناد محكّميها وأسئلتها · المباريات المنتهية محمية</div></div></div>
          <div className="flex items-center gap-2">
            {selecting ? (
              <>
                <button type="button" className="btn btn-white text-sm" onClick={() => setPicked(picked.length === rounds.length ? [] : rounds.map((r) => r.round))} data-testid="select-all-rounds">{picked.length === rounds.length ? "إلغاء تحديد الكل" : "تحديد الكل"}</button>
                <button type="button" className="btn btn-danger text-sm" disabled={!picked.length} onClick={() => setConfirmDel(true)} data-testid="delete-selected-rounds"><Icon name="trash" size={18} />حذف المحدد{picked.length ? ` (${picked.length})` : ""}</button>
                <button type="button" className="btn btn-soft text-sm" onClick={stopSelecting} data-testid="cancel-select-rounds">إلغاء</button>
              </>
            ) : (
              <>
                {rounds.length > 0 && <button type="button" className="btn btn-white text-sm" onClick={() => setSelecting(true)} data-testid="start-select-rounds"><Icon name="check" size={18} />تحديد وحذف</button>}
                <button type="button" className="btn btn-gold text-sm" onClick={() => setGen(true)} data-testid="regenerate-schedule-button"><Icon name="refresh" size={18} />توليد الجدول</button>
              </>
            )}
          </div>
        </div>
        <div className="grid grid-cols-4 gap-4">
          {rounds.map((r) => selecting
            ? <SelectableRound key={r.round} round={r.round} selected={picked.includes(r.round)} onToggle={() => togglePick(r.round)}><RoundCard r={r} /></SelectableRound>
            : <RoundCard key={r.round} r={r} onMatchClick={setMatch} actions={<RoundActions r={r} staff={staff} onPostpone={setPostpone} onJudges={setJudgesRound} onMix={setMixRound} />} />)}
        </div>
        {!rounds.length && <div className="card p-10 text-center text-[#5B6660]">لم يُولَّد الجدول بعد</div>}
      </section>
      <section>
        <h2 className="text-2xl font-extrabold mb-1">الترتيب الحالي</h2>
        <div className="text-sm text-[#5B6660] mb-3">لا أحد مغلوب في العلم، ولكل مدرسة مركزها</div>
        <StandingsTable rows={standings} />
      </section>
      {confirmDel && <DeleteRoundsModal rounds={rounds.filter((r) => picked.includes(r.round))} onClose={() => setConfirmDel(false)} onDone={stopSelecting} />}
      <GenerateModal open={gen} onClose={() => setGen(false)} />
      <MatchModal match={match} schools={schools} onClose={() => setMatch(null)} />
      {postpone && <PostponeModal round={postpone} onClose={() => setPostpone(null)} />}
      {judgesRound && <RoundJudgesModal round={judgesRound} onClose={() => setJudgesRound(null)} />}
      {mixRound && settings && <RoundMixModal round={mixRound} settings={settings} onClose={() => setMixRound(null)} />}
      {ed.el}
    </>
  );
}
