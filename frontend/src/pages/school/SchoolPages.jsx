import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { MSG_TYPES, MSG_STATUS, fmtDate, num, shortName } from "@/lib/fmt";
import { DropZone } from "@/components/Upload";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/DashLayout";
import { StandingsTable } from "@/components/StandingsTable";
import { Bracket } from "@/components/Bracket";
import { NewsList } from "@/components/League";
import { useAuth } from "@/lib/auth";

export function MessageForm() {
  const qc = useQueryClient();
  const [f, setF] = useState({ type: MSG_TYPES[0], title: "", body: "" });
  const [images, setImages] = useState([]);
  const [busy, setBusy] = useState(false);
  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/messages", { ...f, images: images.map((i) => i.path) });
      toast.success("تم إرسال رسالتكم إلى الإدارة");
      setF({ type: MSG_TYPES[0], title: "", body: "" });
      setImages([]);
      qc.invalidateQueries({ queryKey: ["my-messages"] });
    } catch (ex) { toast.error(errMsg(ex)); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={send} className="flex-1 min-w-0 card rounded-[28px] px-4 lg:px-[26px] py-5 lg:py-6 flex flex-col gap-3.5" data-testid="message-form">
      <div className="text-[19px] font-bold">مراسلة إدارة البرنامج</div>
      <div className="flex flex-col sm:flex-row gap-3.5">
        <label className="label sm:w-[220px]">نوع الرسالة<select className="field font-normal" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} data-testid="message-type-select">{MSG_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="label flex-1">العنوان<input className="field font-normal" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={2} data-testid="message-title-input" /></label>
      </div>
      <label className="label">التفاصيل<textarea rows={2} className="field font-normal resize-none" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} data-testid="message-body-input" /></label>
      <div className="flex gap-3 items-center flex-wrap">
        <DropZone kind="message" multiple onUploaded={(list) => setImages((p) => [...p, ...list])} testId="message-dropzone" />
        {images.map((img, i) => (
          <span key={img.path} className="text-[13px] bg-[#F1F4F2] px-3.5 py-2.5 rounded-xl flex items-center gap-1.5" data-testid="message-attachment-chip">
            {img.name || `صورة ${i + 1}`}<button type="button" onClick={() => setImages(images.filter((x) => x.path !== img.path))} className="bg-transparent border-0 cursor-pointer p-0 text-[#B42318]" aria-label="إزالة"><Icon name="x" size={14} /></button>
          </span>
        ))}
        <button type="submit" className="btn btn-primary px-[30px] py-3.5 text-base" disabled={busy} data-testid="message-send-button">إرسال</button>
      </div>
    </form>
  );
}

export function MessageThreads({ limit }) {
  const { data = [] } = useQuery({ queryKey: ["my-messages"], queryFn: () => api.get("/messages/mine").then((r) => r.data), refetchInterval: 30_000 });
  const list = limit ? data.slice(0, limit) : data;
  return (
    <section className="w-full lg:w-[470px] card rounded-[28px] px-4 lg:px-[26px] py-5 lg:py-6" data-testid="message-threads">
      <div className="text-[19px] font-bold mb-2">رسائلكم السابقة</div>
      {list.map((t) => (
        <div key={t.id} className="py-3 border-t border-[#F0F3F1]" data-testid={`thread-${t.id}`}>
          <div className="flex justify-between gap-2"><span className="font-bold text-[15px]">{t.title}</span><span className={`chip ${MSG_STATUS[t.status]?.cls}`}>{MSG_STATUS[t.status]?.label}</span></div>
          <div className="text-sm text-[#5B6660] mt-1">{t.reply ? `الإدارة: ${t.reply}` : "لم يُرد بعد"}</div>
          <div className="text-xs text-[#8A938E] mt-0.5">{t.type} · {fmtDate(t.created_at)}</div>
        </div>
      ))}
      {!list.length && <div className="text-sm text-[#5B6660] py-4">لا توجد رسائل سابقة</div>}
    </section>
  );
}

export const useMyDashboard = () => useQuery({ queryKey: ["my-dashboard"], queryFn: () => api.get("/me/dashboard").then((r) => r.data) });

export function ResultsList({ results = [], winPoints = 3 }) {
  return (
    <>
      {results.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 py-3 border-t border-[#F0F3F1]" data-testid={`result-${r.id}`}>
          <span className="w-[42px] h-[42px] rounded-[14px] bg-[#E3F4EC] text-[#0B5E45] grid place-items-center font-extrabold text-sm">ج{r.round}</span>
          <span className="flex-1 min-w-[150px]"><span className="block font-bold">ضد {r.opponent?.name || r.opponent_slot || "يُحدد لاحقاً"}</span><span className="text-[13px] text-[#5B6660]">{fmtDate(r.scheduled_at)}</span></span>
          <span className="text-[22px] font-extrabold">{num(r.my_score)} – {num(r.opp_score)}</span>
          <span className={`chip ${r.won ? "chip-mint" : "chip-cream"}`}>{r.won ? `فوز +${winPoints}` : "لعل الخير في القادم"}</span>
        </div>
      ))}
      {!results.length && <div className="text-sm text-[#5B6660] py-4">لم تُلعب مباريات بعد</div>}
    </>
  );
}

export function SchoolResults() {
  const { data } = useMyDashboard();
  return (
    <>
      <PageHeader title="نتائج جولاتكم" sub={data?.school?.name} />
      <section className="card rounded-[28px] px-4 lg:px-[26px] py-4"><ResultsList results={data?.results} winPoints={data?.win_points} /></section>
    </>
  );
}

export function SchoolStandings() {
  const { user } = useAuth();
  const { data = [] } = useQuery({ queryKey: ["standings"], queryFn: () => api.get("/league/standings").then((r) => r.data) });
  const { data: rounds = [] } = useQuery({ queryKey: ["rounds"], queryFn: () => api.get("/league/rounds").then((r) => r.data) });
  const mine = data.find((r) => r.id === user.school_id);
  const lane = mine?.range && mine.range[0] !== mine.range[1] ? ` · تتنافسون على المراكز ${mine.range[0]}–${mine.range[1]}` : "";
  return (
    <>
      <PageHeader title="جدول الترتيب" sub={`لا أحد مغلوب في العلم، ولكل مدرسة مركزها${mine ? ` · مركز ${shortName(mine.name)}: ${mine.position}` : ""}${lane}`} />
      <StandingsTable rows={data} highlightId={user.school_id} />
      {rounds.some((r) => r.matches.some((m) => m.bracket)) && (
        <section><h2 className="text-2xl font-extrabold mb-3.5">شجرة التصفيات</h2><div className="overflow-x-auto pb-2"><div className="min-w-[980px] lg:min-w-0"><Bracket rounds={rounds} standings={data} /></div></div></section>
      )}
    </>
  );
}

export function SchoolNews() {
  const { data = [] } = useQuery({ queryKey: ["news"], queryFn: () => api.get("/news").then((r) => r.data) });
  return (
    <>
      <PageHeader title="الأخبار" sub="آخر إعلانات إدارة البرنامج" />
      <div className="max-w-[820px]"><NewsList items={data} /></div>
    </>
  );
}

export function SchoolMessagesPage() {
  return (
    <>
      <PageHeader title="مراسلة الإدارة" sub="أرسلوا استفساراتكم أو المشكلات التقنية، وتابعوا رد الإدارة" />
      <div className="flex flex-col lg:flex-row gap-4 lg:gap-[18px] items-stretch lg:items-start"><MessageForm /><MessageThreads /></div>
    </>
  );
}
