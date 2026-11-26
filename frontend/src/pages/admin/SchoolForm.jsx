import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { genPassword, fmtDate, fmtTime } from "@/lib/fmt";
import { Modal, Credentials } from "@/components/Modal";
import { ImageSlot } from "@/components/Upload";
import { Icon } from "@/components/Icon";
import { AuditList } from "./AuditList";

const EMPTY = { name: "", governorate: "مسقط", logo: null, students: [{ name: "", photo: null }, { name: "", photo: null }], supervisor_name: "", supervisor_phone: "", username: "", password: "" };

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
    await api.delete(`/schools/${school.id}`);
    toast.success("تم تعطيل المدرسة");
    refresh();
    onClose();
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
            <label className="label">المعلم المشرف<input className="field" value={f.supervisor_name} onChange={(e) => set("supervisor_name", e.target.value)} data-testid="school-supervisor-input" /></label>
            <label className="label">رقم التواصل<input className="field" dir="ltr" value={f.supervisor_phone} onChange={(e) => set("supervisor_phone", e.target.value)} data-testid="school-phone-input" /></label>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {f.students.map((s, i) => (
            <div key={i} className="flex items-center gap-3 bg-[#F7F9F8] rounded-2xl p-3">
              <ImageSlot path={s.photo} kind="student_photo" size={60} onChange={(v) => setStudent(i, "photo", v)} testId={`student-${i}-photo`} />
              <label className="label flex-1">اسم الطالب {i === 0 ? "الأول" : "الثاني"}<input className="field bg-white" value={s.name} onChange={(e) => setStudent(i, "name", e.target.value)} data-testid={`student-${i}-name-input`} /></label>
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
        {school && <AuditList schoolId={school.id} />}
      </form>
    </Modal>
  );
}

export const auditTime = (iso) => `${fmtDate(iso)} · ${fmtTime(iso)}`;
