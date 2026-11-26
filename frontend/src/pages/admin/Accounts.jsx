import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ROLE_LABEL, genPassword, fmtDate } from "@/lib/fmt";
import { PageHeader } from "@/components/DashLayout";
import { Icon } from "@/components/Icon";
import { Modal, Credentials } from "@/components/Modal";
import { SuperTools } from "./SuperTools";

const ROLE_DESC = { super_admin: "كل الصلاحيات ومنها الحسابات الإدارية", admin: "المدارس والدوري والأسئلة والأخبار والرسائل والهوية", judge: "إدارة المباريات المباشرة وتحكيمها فقط" };

function AccountForm({ acc, onClose }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ full_name: acc?.full_name || "", username: acc?.username || "", role: acc?.role || "admin", active: acc?.active ?? true, password: acc?.id ? "" : genPassword() });
  const [creds, setCreds] = useState(null);
  const save = async (e) => {
    e.preventDefault();
    try {
      const body = { ...f, password: f.password || null };
      if (acc?.id) {
        await api.put(`/accounts/${acc.id}`, body);
        toast.success("تم حفظ الحساب");
        onClose();
      } else {
        const { data } = await api.post("/accounts", body);
        setCreds({ username: data.user.username, password: data.password });
      }
      qc.invalidateQueries({ queryKey: ["accounts"] });
    } catch (ex) { toast.error(errMsg(ex)); }
  };
  return (
    <Modal open onClose={onClose} title={acc?.id ? "تعديل حساب" : "حساب إداري جديد"} testId="account-form-modal">
      {creds ? (
        <><Credentials {...creds} /><button type="button" className="btn btn-white self-start" onClick={onClose} data-testid="account-creds-close">تم</button></>
      ) : (
        <form onSubmit={save} className="flex flex-col gap-3">
          <label className="label">الاسم الكامل<input className="field" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} required data-testid="account-fullname-input" /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="label">اسم المستخدم<input className="field" dir="ltr" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} required data-testid="account-username-input" /></label>
            <label className="label">الدور<select className="field" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} data-testid="account-role-select">{["admin", "judge", "super_admin"].map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></label>
          </div>
          <div className="text-xs text-[#5B6660]">{ROLE_DESC[f.role]}</div>
          <label className="label">{acc?.id ? "كلمة مرور جديدة (اختياري)" : "كلمة المرور"}
            <div className="flex gap-2"><input className="field" dir="ltr" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="account-password-input" /><button type="button" className="btn btn-white whitespace-nowrap" onClick={() => setF({ ...f, password: genPassword() })} data-testid="account-generate-password">توليد تلقائي</button></div>
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} data-testid="account-active-checkbox" />الحساب مفعّل</label>
          <button type="submit" className="btn btn-primary self-start" data-testid="account-save-button">حفظ</button>
        </form>
      )}
    </Modal>
  );
}

export default function Accounts() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data = [] } = useQuery({ queryKey: ["accounts"], queryFn: () => api.get("/accounts").then((r) => r.data) });
  const [edit, setEdit] = useState(null);
  const [creds, setCreds] = useState(null);
  const act = async (fn, ok) => {
    try { await fn(); qc.invalidateQueries({ queryKey: ["accounts"] }); if (ok) toast.success(ok); } catch (e) { toast.error(errMsg(e)); }
  };
  const reset = (a) => act(async () => { const { data: d } = await api.post(`/accounts/${a.id}/reset-password`, {}); setCreds({ username: a.username, password: d.password }); });
  const toggle = (a) => act(() => api.put(`/accounts/${a.id}`, { ...a, active: !a.active }), a.active ? "تم تعطيل الحساب" : "تم تفعيل الحساب");
  const remove = (a) => window.confirm(`حذف حساب ${a.full_name}؟`) && act(() => api.delete(`/accounts/${a.id}`), "تم الحذف");
  return (
    <>
      <PageHeader title="الحسابات الإدارية" sub="ينشئ المشرف العام حسابات الإداريين والمحكّمين باسم مستخدم وكلمة مرور" actions={<button type="button" className="btn btn-primary" onClick={() => setEdit({})} data-testid="add-account-button"><Icon name="plus" />حساب جديد</button>} />
      <div className="card p-2">
        <table className="w-full border-collapse text-[15px]" data-testid="accounts-table">
          <thead><tr className="text-[#5B6660] text-sm">{["الاسم", "اسم المستخدم", "الدور", "الحالة", "أُنشئ", ""].map((h, i) => <th key={i} className="text-right font-medium p-3.5">{h}</th>)}</tr></thead>
          <tbody>
            {data.map((a) => (
              <tr key={a.id} className="border-t border-[#F0F3F1]" data-testid={`account-row-${a.username}`}>
                <td className="p-3.5 font-bold">{a.full_name}{a.id === user.id && <span className="chip chip-cream mr-2">أنت</span>}</td>
                <td className="p-3.5" dir="ltr">{a.username}</td>
                <td className="p-3.5"><span className={`chip ${a.role === "super_admin" ? "chip-gold" : a.role === "judge" ? "chip-cream" : "chip-mint"}`}>{ROLE_LABEL[a.role]}</span></td>
                <td className="p-3.5"><span className={`chip ${a.active ? "chip-mint" : "chip-red"}`}>{a.active ? "مفعّل" : "معطّل"}</span></td>
                <td className="p-3.5 text-sm text-[#5B6660]">{fmtDate(a.created_at)}</td>
                <td className="p-3.5">
                  <div className="flex gap-1.5 justify-end">
                    <button type="button" className="btn btn-soft py-1.5 px-3 text-sm" onClick={() => setEdit(a)} data-testid={`account-edit-${a.username}`}><Icon name="edit" size={16} /></button>
                    <button type="button" className="btn btn-white py-1.5 px-3 text-sm" onClick={() => reset(a)} data-testid={`account-reset-${a.username}`}><Icon name="key" size={16} /></button>
                    {a.id !== user.id && <button type="button" className="btn btn-white py-1.5 px-3 text-sm" onClick={() => toggle(a)} data-testid={`account-toggle-${a.username}`}><Icon name="lock" size={16} /></button>}
                    {a.id !== user.id && <button type="button" className="btn btn-danger py-1.5 px-3 text-sm" onClick={() => remove(a)} data-testid={`account-delete-${a.username}`}><Icon name="trash" size={16} /></button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && <AccountForm acc={edit} onClose={() => setEdit(null)} />}
      <SuperTools />
      <Modal open={!!creds} onClose={() => setCreds(null)} title="كلمة المرور الجديدة" testId="account-reset-modal">{creds && <Credentials {...creds} />}</Modal>
    </>
  );
}
