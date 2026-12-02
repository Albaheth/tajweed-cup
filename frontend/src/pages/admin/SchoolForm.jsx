import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { genPassword, fmtDate, fmtTime } from "@/lib/fmt";
import { Modal, Credentials } from "@/components/Modal";
import { ImageSlot } from "@/components/Upload";
import { Icon } from "@/components/Icon";
import { AuditList } from "./AuditList";

const EMPTY = { name: "", governorate: "مسقط", logo: null, students: [{ name: "", photo: null, gender: "m" }, { name: "", photo: null, gender: "m" }], supervisor_name: "", supervisor_gender: "m", supervisor_phone: "", username: "", password: "" };

export function SchoolForm({ open, school, onClose }) {
  const qc = useQueryClient();
  const { data: meta } = useQuery({ queryKey: ["meta"], queryFn: () => api.get("/meta").then((r) => r.data) });
  const [f, setF] = useState(EMPTY);
  const [created, setCreated] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setF(school ? { ...EMPTY, ...school, password: "" } : { ...EMPTY, password: genPassword() });
      setCreated(null);
    }
  }, [open, school]);
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const setStudent = (i, k, v) => setF((p) => ({ ...p, students: p.students.map((s, j) => (j === i ? { ...s, [k]: v } : s)) }));
  const refresh = () => qc.invalidateQueries();

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { ...f, password: f.password || null };
      if (school) {
        await api.put(`/schools/${school.id}`, body);
        toast.success("تم حفظ بيانات المدرسة");
        onClose();
      } else {
        const { data } = await api.post("/schools", body);
        setCreated({ username: data.username, password: data.card_password });
        toast.success("تمت إضافة المدرسة");
      }
      refresh();
    } catch (ex) {
      toast.error(errMsg(ex));
    } finally {
      setBusy(false);
    }
  };
  const reset = async () => {
    try {
      const { data } = await api.post(`/schools/${school.id}/reset-password`, {});
      setCreated({ username: f.username, password: data.password });
      refresh();
    } catch (ex) { toast.error(errMsg(ex)); }
  };
  const remove = async () => {
    if (!window.confirm(`تعطيل ${school.name}؟ تبقى نتائجها السابقة محفوظة، وتُلغى مبارياتها غير الملعوبة ويُوقف دخولها.`)) return;
    try {
      await api.delete(`/schools/${school.id}`);
      toast.success("تم تعطيل المدرسة");
      refresh();
      onClose();
    } catch (ex) { toast.error(errMsg(ex), { duration: 10000 }); }
  };
  const activate = async () => {
    await api.post(`/schools/${school.id}/activate`);
    toast.success("تم تفعيل المدرسة، ولتوليد مبارياتها استخدم «إضافة المباريات الناقصة»");
    refresh();
    onClose();
  };

  if (created) {
    return (
      <Modal open={open} onClose={onClose} title="بيانات الدخول" sub="احفظها أو اطبع بطاقة الدخول، ويمكن إعادة التعيين لاحقاً" testId="school-credentials-modal">
        <Credentials {...created} />
        <div className="flex gap-3 mt-2"><a href="/print/cards" target="_blank" rel="noreferrer" className="btn btn-gold" data-testid="print-card-link"><Icon name="print" />طباعة البطاقات</a><button type="button" className="btn btn-white" onClick={onClose} data-testid="credentials-close">تم</button></div>
      </Modal>
    );
  }

  return (
    <Modal open={open} onClose={onClose} width={820} title={school ? `تعديل ${school.name}` : "إضافة مدرسة"} testId="school-form-modal">
      <form onSubmit={save} className="flex flex-col gap-4">
        <div className="flex gap-4 items-start">
          <ImageSlot path={f.logo} kind="school_logo" onChange={(v) => set("logo", v)} label="الشعار (اختياري)" testId="school-logo-upload" />
          <div className="flex-1 grid grid-cols-2 gap-3">
            <label className="label">اسم المدرسة<input className="field" value={f.name} onChange={(e) => set("name", e.target.value)} required data-testid="school-name-input" /></label>
            <label className="label">المحافظة
              <select className="field" value={f.governorate} onChange={(e) => set("governorate", e.target.value)} data-testid="school-governorate-select">
                {(meta?.governorates || []).map((g) => <option key={g}>{g}</option>)}
              </select>
            </label>
            <label className="label">المعلم المشرف
              <span className="flex gap-2"><input className="field" value={f.supervisor_name} onChange={(e) => set("supervisor_name", e.target.value)} data-testid="school-supervisor-input" />
                <select className="field w-[110px]" value={f.supervisor_gender || "m"} onChange={(e) => set("supervisor_gender", e.target.value)} aria-label="معلم أم معلمة" data-testid="school-supervisor-gender"><option value="m">معلم</option><option value="f">معلمة</option></select></span>
            </label>
            <label className="label">رقم التواصل<input className="field" dir="ltr" value={f.supervisor_phone} onChange={(e) => set("supervisor_phone", e.target.value)} data-testid="school-phone-input" /></label>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {f.students.map((s, i) => (
            <div key={i} className="flex items-center gap-3 bg-[#F7F9F8] rounded-2xl p-3">
              <ImageSlot path={s.photo} kind="student_photo" size={60} onChange={(v) => setStudent(i, "photo", v)} testId={`student-${i}-photo`} />
              <label className="label flex-1">اسم الطالب {i === 0 ? "الأول" : "الثاني"}
                <span className="flex gap-2"><input className="field bg-white" value={s.name} onChange={(e) => setStudent(i, "name", e.target.value)} data-testid={`student-${i}-name-input`} />
                  <select className="field bg-white w-[96px]" value={s.gender || "m"} onChange={(e) => setStudent(i, "gender", e.target.value)} aria-label="طالب أم طالبة" data-testid={`student-${i}-gender`}><option value="m">طالب</option><option value="f">طالبة</option></select></span>
              </label>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 bg-[#FBF1DA]/60 rounded-2xl p-4">
          <label className="label">اسم المستخدم<input className="field bg-white" dir="ltr" value={f.username} onChange={(e) => set("username", e.target.value)} required data-testid="school-username-input" /></label>
          <label className="label">{school ? "كلمة مرور جديدة (اتركها فارغة لعدم التغيير)" : "كلمة المرور"}
            <div className="flex gap-2"><input className="field bg-white" dir="ltr" value={f.password} onChange={(e) => set("password", e.target.value)} data-testid="school-password-input" /><button type="button" className="btn btn-white whitespace-nowrap" onClick={() => set("password", genPassword())} data-testid="school-generate-password">توليد تلقائي</button></div>
          </label>
        </div>
        <div className="flex gap-3 items-center">
          <button type="submit" className="btn btn-primary" disabled={busy} data-testid="school-save-button">{school ? "حفظ التعديلات" : "إضافة المدرسة"}</button>
          {school && <button type="button" className="btn btn-soft" onClick={reset} data-testid="school-reset-password"><Icon name="key" size={18} />إعادة تعيين كلمة المرور</button>}
          {school && school.active !== false && <button type="button" className="btn btn-danger mr-auto" onClick={remove} data-testid="school-deactivate-button"><Icon name="lock" size={18} />تعطيل المدرسة</button>}
          {school && school.active === false && <button type="button" className="btn btn-soft mr-auto" onClick={activate} data-testid="school-activate-button"><Icon name="check" size={18} />إعادة التفعيل</button>}
        </div>
        {school && <Withdraw school={school} onDone={() => { refresh(); onClose(); }} />}
        {school && <AuditList schoolId={school.id} />}
      </form>
    </Modal>
  );
}

// انسحاب المدرسة من المسابقة: مبارياتها القادمة فوز بالانسحاب لخصومها، وهي في المركز الأخير
function Withdraw({ school, onDone }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ reason: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const { data: pv } = useQuery({ queryKey: ["withdraw-preview", school.id], enabled: open, queryFn: () => api.get(`/schools/${school.id}/withdraw-preview`).then((r) => r.data) });
  if (school.withdrawn) {
    const w = school.withdrawn;
    return (
      <div className="rounded-2xl px-4 py-3 text-sm bg-[#FDECEC] text-[#7A1A12]" data-testid="school-withdrawn-note">
        <b>منسحبة من المسابقة</b> منذ {fmtDate(w.at)} · السبب: {w.reason} · سجّلها: {w.by}. مبارياتها القادمة تُحتسب فوزاً بالانسحاب لخصومها.
      </div>
    );
  }
  const go = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/schools/${school.id}/withdraw`, f);
      toast.success(`سُجّل الانسحاب · احتُسبت ${r.data.forfeited} مباراة فوزاً بالانسحاب الآن، والباقي يُحتسب تلقائياً حين يُعرف الخصم`, { duration: 9000 });
      onDone();
    } catch (ex) { toast.error(errMsg(ex)); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-2xl px-4 py-3.5 flex flex-col gap-3" style={{ background: "#FBF1DA" }} data-testid="withdraw-section">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm"><b className="text-[#8A6216]">انسحاب المدرسة من المسابقة</b> · نتائجها السابقة تبقى، ومبارياتها القادمة فوز بالانسحاب لخصومها، وتوضع في المركز الأخير.</span>
        {!open && <button type="button" className="btn btn-danger text-sm shrink-0" onClick={() => setOpen(true)} data-testid="withdraw-open-button">إعلان الانسحاب</button>}
      </div>
      {open && (
        <>
          <div className="text-sm bg-white rounded-xl px-3.5 py-2.5" data-testid="withdraw-preview">
            {pv ? <>مبارياتها التي لم تُلعب الآن: <b>{pv.matches}</b>{pv.points != null && <> · يأخذ خصمها في كل منها <b>{pv.points}</b> نقطة (مباراة كاملة)</>}. وفي التصفيات: كل مباراة تالية تصل إليها تُحتسب لخصمها تلقائياً.</> : "جارٍ الحساب…"}
            {pv?.live > 0 && <div className="text-[#B42318] font-bold mt-1">لها مباراة جارية الآن: أنهِها أولاً.</div>}
          </div>
          <label className="label">سبب الانسحاب (يُسجَّل)<input className="field bg-white" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="مثال: اعتذار رسمي من إدارة المدرسة" data-testid="withdraw-reason" /></label>
          <label className="label">للتأكيد اكتب: انسحاب<input className="field bg-white" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} data-testid="withdraw-confirm-input" /></label>
          <div className="flex gap-2">
            <button type="button" className="btn btn-danger" disabled={busy || f.confirm.trim() !== "انسحاب" || f.reason.trim().length < 3} onClick={go} data-testid="withdraw-confirm-button">تسجيل الانسحاب</button>
            <button type="button" className="btn btn-soft" onClick={() => setOpen(false)}>إلغاء</button>
          </div>
        </>
      )}
    </div>
  );
}

export const auditTime = (iso) => `${fmtDate(iso)} · ${fmtTime(iso)}`;
