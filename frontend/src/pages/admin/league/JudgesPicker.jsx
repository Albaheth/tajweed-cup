import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { ROLE_LABEL } from "@/lib/fmt";

export const useStaff = () => useQuery({ queryKey: ["staff"], queryFn: () => api.get("/staff").then((r) => r.data) });

export function JudgesPicker({ value = [], onChange, testId = "judges-picker" }) {
  const { data = [] } = useStaff();
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="flex flex-wrap gap-2" data-testid={testId}>
      {data.map((u) => {
        const on = value.includes(u.id);
        return (
          <button key={u.id} type="button" onClick={() => toggle(u.id)} data-testid={`${testId}-${u.username}`}
            className="rounded-full px-3.5 py-2 text-sm border-0 cursor-pointer transition-colors"
            style={on ? { background: "linear-gradient(135deg, #0B5E45, #16A37A)", color: "#fff", fontWeight: 700 } : { background: "#F1F4F2" }}>
            {u.full_name} <span className="opacity-70 text-xs">· {ROLE_LABEL[u.role]}</span>
          </button>
        );
      })}
      {!data.length && <span className="text-sm text-[#5B6660]">لا توجد حسابات إدارية أو تحكيم</span>}
    </div>
  );
}
