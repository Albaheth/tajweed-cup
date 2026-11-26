import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { TYPE_LABEL, TYPE_COLOR } from "@/lib/fmt";
import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";

const step = "w-8 h-8 rounded-[10px] border-0 bg-[#F1F4F2] cursor-pointer text-lg font-bold disabled:opacity-40";

export function MixEditor({ mix, order, onChange, testId = "mix-editor" }) {
  const total = Object.values(mix).reduce((a, b) => a + b, 0);
  const move = (i, d) => {
    const o = [...order];
    [o[i], o[i + d]] = [o[i + d], o[i]];
    onChange(mix, o);
  };
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      {order.map((t, i) => (
        <div key={t} className="flex items-center gap-3 bg-[#F7F9F8] rounded-2xl px-3 py-2" data-testid={`${testId}-row-${t}`}>
          <span className="w-6 text-center font-extrabold text-[#5B6660]">{i + 1}</span>
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: TYPE_COLOR[t] }} />
          <span className="flex-1 font-semibold">{TYPE_LABEL[t]}</span>
          <button type="button" className={step} disabled={i === 0} onClick={() => move(i, -1)} aria-label="أعلى" data-testid={`${testId}-up-${t}`}>↑</button>
          <button type="button" className={step} disabled={i === order.length - 1} onClick={() => move(i, 1)} aria-label="أسفل" data-testid={`${testId}-down-${t}`}>↓</button>
          <span className="w-3" />
          <button type="button" className={step} disabled={!mix[t]} onClick={() => onChange({ ...mix, [t]: mix[t] - 1 }, order)} aria-label="إنقاص" data-testid={`${testId}-dec-${t}`}>−</button>
          <span className="w-8 text-center font-extrabold text-lg" data-testid={`${testId}-count-${t}`}>{mix[t] || 0}</span>
          <button type="button" className={step} onClick={() => onChange({ ...mix, [t]: (mix[t] || 0) + 1 }, order)} aria-label="زيادة" data-testid={`${testId}-inc-${t}`}>+</button>
        </div>
      ))}
      <div className="text-sm text-[#5B6660]">المجموع = عدد أسئلة المباراة: <b className="text-[#0B5E45] text-base" data-testid={`${testId}-total`}>{total}</b> · الترتيب من الأعلى هو ترتيب عرض الأنواع داخل المباراة</div>
    </div>
  );
}

export function RoundMixModal({ round, settings, onClose }) {
  const qc = useQueryClient();
  const custom = !!round.type_mix;
  const [mix, setMix] = useState(round.type_mix || settings.type_mix);
  const [order, setOrder] = useState(round.type_order || settings.type_order);
  const save = async (reset) => {
    try {
      await api.put(`/rounds/${round.round}/mix`, reset ? {} : { type_mix: mix, type_order: order });
      toast.success(reset ? "عادت الجولة إلى تشكيلة الدوري" : "حُفظت تشكيلة الجولة");
      qc.invalidateQueries();
      onClose();
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Modal open onClose={onClose} title={`تشكيلة الجولة ${round.round}`} sub={custom ? "لهذه الجولة تشكيلة خاصة" : "تتبع تشكيلة الدوري حالياً"} testId="round-mix-modal">
      <MixEditor mix={mix} order={order} onChange={(m, o) => { setMix(m); setOrder(o); }} testId="round-mix" />
      <div className="flex gap-2">
        <button type="button" className="btn btn-primary" onClick={() => save(false)} data-testid="round-mix-save"><Icon name="check" size={18} />حفظ تشكيلة خاصة</button>
        {custom && <button type="button" className="btn btn-soft" onClick={() => save(true)} data-testid="round-mix-reset">العودة لتشكيلة الدوري</button>}
      </div>
    </Modal>
  );
}
