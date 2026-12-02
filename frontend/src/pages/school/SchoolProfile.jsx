import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { PageHeader } from "@/components/DashLayout";
import { SchoolBadge } from "@/components/Brand";
import { ImageSlot } from "@/components/Upload";

const ReadOnly = ({ label, value, ltr }) => (
  <div><div className="text-xs text-[#5B6660] font-semibold">{label}</div><div className="font-bold text-[17px]" dir={ltr ? "ltr" : undefined}>{value}</div></div>
);

function PasswordCard() {
  const [f, setF] = useState({ current_password: "", new_password: "", confirm: "" });
  const save = async (e) => {
    e.preventDefault();
    if (f.new_password !== f.confirm) return toast.error("كلمتا المرور غير متطابقتين");
    try {
      await api.post("/auth/change-password", { current_password: f.current_password, new_password: f.new_password });
      toast.success("تم تغيير كلمة المرور");
      setF({ current_password: "", new_password: "", confirm: "" });
    } catch (ex) { toast.error(errMsg(ex)); }
  };
  return (
    <form onSubmit={save} className="w-full lg:w-[400px] card rounded-[28px] p-5 lg:p-6 flex flex-col gap-3" data-testid="school-password-form">
      <div className="text-[19px] font-bold">تغيير كلمة المرور</div>
      {[["current_password", "كلمة المرور الحالية"], ["new_password", "كلمة المرور الجديدة"], ["confirm", "تأكيد كلمة المرور"]].map(([k, l]) => (
        <label key={k} className="label">{l}<input type="password" className="field" dir="ltr" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required minLength={k === "current_password" ? 1 : 6} data-testid={`sp-${k}`} /></label>
      ))}
      <button type="submit" className="btn btn-primary self-start" data-testid="sp-submit">تغيير</button>
    </form>
  );
}

export default function SchoolProfile() {
  const qc = useQueryClient();
  const { data: s } = useQuery({ queryKey: ["my-school"], queryFn: () => api.get("/me/school").then((r) => r.data) });
  const [f, setF] = useState(null);
  useEffect(() => { if (s) setF({ students: s.students?.length ? s.students : [{ name: "", photo: null }, { name: "", photo: null }], supervisor_name: s.supervisor_name || "", supervisor_phone: s.supervisor_phone || "" }); }, [s]);
  if (!s || !f) return null;
  const setStudent = (i, k, v) => setF({ ...f, students: f.students.map((x, j) => (j === i ? { ...x, [k]: v } : x)) });
  const save = async (e) => {
    e.preventDefault();
    try {
      await api.put("/me/school", f);
      toast.success("تم حفظ التعديلات وإشعار الإدارة");
      qc.invalidateQueries();
    } catch (ex) { toast.error(errMsg(ex)); }
  };
  return (
    <>
      <PageHeader title="ملف المدرسة" sub="كل تعديل يُسجَّل ويصل إشعاره إلى الإدارة" />
      <section className="card rounded-[28px] p-6 flex items-center gap-6" data-testid="school-readonly">
        <SchoolBadge school={s} size={64} />
        <ReadOnly label="اسم المدرسة" value={s.name} />
        <ReadOnly label="المحافظة" value={s.governorate} />
        <ReadOnly label="اسم المستخدم" value={s.username} ltr />
        <span className="chip chip-gray mr-auto">تعديل هذه البيانات من صلاحية الإدارة</span>
      </section>
      <div className="flex flex-col lg:flex-row gap-4 lg:gap-[18px] items-stretch lg:items-start">
        <form onSubmit={save} className="flex-1 min-w-0 card rounded-[28px] p-5 lg:p-6 flex flex-col gap-4" data-testid="school-profile-form">
          <div className="text-[19px] font-bold">الطالبان والمعلم المشرف</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {f.students.map((st, i) => (
              <div key={i} className="flex items-center gap-3 bg-[#F7F9F8] rounded-2xl p-3">
                <ImageSlot path={st.photo} kind="student_photo" size={64} onChange={(v) => setStudent(i, "photo", v)} testId={`profile-student-${i}-photo`} />
                <label className="label flex-1">اسم الطالب {i === 0 ? "الأول" : "الثاني"}<input className="field bg-white" value={st.name} onChange={(e) => setStudent(i, "name", e.target.value)} data-testid={`profile-student-${i}-name`} /></label>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="label">المعلم المشرف<input className="field" value={f.supervisor_name} onChange={(e) => setF({ ...f, supervisor_name: e.target.value })} data-testid="profile-supervisor" /></label>
            <label className="label">رقم التواصل<input className="field" dir="ltr" value={f.supervisor_phone} onChange={(e) => setF({ ...f, supervisor_phone: e.target.value })} data-testid="profile-phone" /></label>
          </div>
          <button type="submit" className="btn btn-primary self-start" data-testid="profile-save-button">حفظ التعديلات</button>
        </form>
        <PasswordCard />
      </div>
    </>
  );
}
