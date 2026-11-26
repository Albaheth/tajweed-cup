import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { GRADS } from "@/lib/fmt";
import { Icon } from "@/components/Icon";
import { Tile } from "@/components/Brand";
import { MixEditor } from "./MixEditor";

const SettingBox = ({ label, icon, grad, children }) => (
  <div className="card rounded-[22px] px-[18px] py-4">
    <div className="flex items-center gap-2.5"><Tile grad={grad} size={34} radius={11}><Icon name={icon} size={18} color="#fff" width={1.9} /></Tile><span className="text-sm text-[#5B6660]">{label}</span></div>
    <div className="mt-2.5">{children}</div>
  </div>
);
const NumIn = ({ value, onChange, testId, suffix }) => (
  <div className="relative"><input type="number" className="field font-bold" value={value ?? ""} onChange={(e) => onChange(Number(e.target.value))} data-testid={testId} />{suffix && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#5B6660]">{suffix}</span>}</div>
);
const Static = ({ children }) => <div className="field font-bold flex items-center text-[15px]">{children}</div>;

export function useSettingsSave() {
  const qc = useQueryClient();
  return async (s) => {
    try {
      await api.put("/league/settings", s);
      toast.success("تم حفظ الإعدادات");
      qc.invalidateQueries();
    } catch (e) { toast.error(errMsg(e)); }
  };
}

export function SettingsGrid({ s, set, modes }) {
  return (
    <section className="grid grid-cols-4 gap-4" data-testid="league-settings">
      <SettingBox label="نظام البطولة" icon="trophy" grad={GRADS[0]}><Static>دوري نقاط · دور واحد</Static></SettingBox>
      <SettingBox label="أسئلة المباراة" icon="list" grad={GRADS[2]}><Static><span data-testid="setting-questions-per-match">{Object.values(s.type_mix || {}).reduce((a, b) => a + b, 0)} · حسب التشكيلة</span></Static></SettingBox>
      <SettingBox label="نقاط السؤال الافتراضية" icon="star" grad={GRADS[1]}><NumIn value={s.default_points} onChange={(v) => set("default_points", v)} testId="setting-default-points" /></SettingBox>
      <SettingBox label="زمن السؤال الافتراضي" icon="clock" grad={GRADS[3]}><NumIn value={s.default_time} onChange={(v) => set("default_time", v)} testId="setting-default-time" suffix="ثانية" /></SettingBox>
      <SettingBox label="نقاط الفوز / الخسارة" icon="chart" grad={GRADS[0]}>
        <div className="flex gap-2 items-center"><NumIn value={s.win_points} onChange={(v) => set("win_points", v)} testId="setting-win-points" /><span className="text-[#C9962E] font-bold">/</span><NumIn value={s.loss_points} onChange={(v) => set("loss_points", v)} testId="setting-loss-points" /></div>
      </SettingBox>
      <SettingBox label="عند التعادل" icon="scale" grad={GRADS[1]}><Static>أسئلة ترجيحية حتى يتقدّم فريق</Static></SettingBox>
      <SettingBox label="وضع استخدام الأسئلة" icon="book" grad={GRADS[2]}>
        <select className="field font-bold" value={s.question_mode} onChange={(e) => set("question_mode", e.target.value)} data-testid="setting-question-mode">
          {Object.entries(modes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </SettingBox>
      <SettingBox label="التكريم (عدد المراكز)" icon="star" grad={GRADS[3]}><NumIn value={s.honors} onChange={(v) => set("honors", v)} testId="setting-honors" suffix="+ شهادة للجميع" /></SettingBox>
      <div className="card rounded-[22px] px-[18px] py-4 col-span-4 flex items-center gap-4" data-testid="setting-video-mode">
        <Tile grad={GRADS[1]} size={34} radius={11}><Icon name="video" size={18} color="#fff" width={1.9} /></Tile>
        <div className="flex-1"><div className="font-bold">الفيديو في المباريات</div><div className="text-sm text-[#5B6660]">عند نفاد دقائق فيديو المنصة اختر «جوجل ميت»، ثم أضف رابط الاجتماع لكل مباراة من نافذتها في الجدول</div></div>
        <div className="flex gap-1.5 bg-[#F4F7F5] p-1 rounded-2xl">
          {[["livekit", "فيديو المنصة"], ["meet", "جوجل ميت (احتياطي)"]].map(([k, label]) => (
            <button key={k} type="button" onClick={() => set("video_mode", k)} data-testid={`video-mode-${k}`}
              className="border-0 cursor-pointer rounded-xl px-4 py-2 text-sm transition-colors"
              style={(s.video_mode || "livekit") === k ? { background: GRADS[0], color: "#fff", fontWeight: 700 } : { background: "transparent", color: "#2B332F" }}>{label}</button>
          ))}
        </div>
      </div>
      <div className="card rounded-[22px] px-[18px] py-4 col-span-4">
        <div className="flex items-center gap-2.5 mb-3"><Tile grad={GRADS[0]} size={34} radius={11}><Icon name="list" size={18} color="#fff" width={1.9} /></Tile><span className="font-bold">تشكيلة المباراة</span><span className="text-sm text-[#5B6660]">عدد الأسئلة من كل نوع وترتيبها · يمكن تخصيص تشكيلة لجولة من بطاقتها في الجدول</span></div>
        <MixEditor mix={s.type_mix} order={s.type_order} onChange={(m, o) => { set("type_mix", m); set("type_order", o); }} testId="league-mix" />
      </div>
    </section>
  );
}
