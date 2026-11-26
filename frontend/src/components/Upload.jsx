import { useRef, useState } from "react";
import { toast } from "sonner";
import { Icon } from "./Icon";
import { uploadImage, errMsg, fileUrl } from "@/lib/api";

export const DropZone = ({ kind, multiple = false, onUploaded, label = "إرفاق صور", hint = "اسحبها هنا أو اضغط للاختيار", testId = "dropzone" }) => {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  const handle = async (files) => {
    const list = Array.from(files || []).filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    setBusy(true);
    try {
      const out = [];
      for (const f of multiple ? list : list.slice(0, 1)) out.push(await uploadImage(f, kind));
      onUploaded(multiple ? out : out[0]);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <label
      data-testid={testId}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); handle(e.dataTransfer.files); }}
      className="flex-1 flex items-center gap-3 rounded-2xl px-4 py-3.5 cursor-pointer transition-colors"
      style={{ border: "1.5px dashed #16A37A", background: over ? "#E3F4EC" : "#F2FAF6" }}>
      <span className="tile w-10 h-10 rounded-xl" style={{ background: "linear-gradient(135deg, #0B5E45, #16A37A)" }}>
        <Icon name="upload" color="#fff" width={2} />
      </span>
      <span className="text-sm"><b>{busy ? "جارٍ الرفع…" : label}</b> · {hint}</span>
      <input ref={input} type="file" accept="image/*" multiple={multiple} className="hidden" onChange={(e) => handle(e.target.files)} />
    </label>
  );
};

export const ImageSlot = ({ path, kind, onChange, size = 88, label, testId }) => {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = async (f) => {
    if (!f) return;
    setBusy(true);
    try {
      onChange((await uploadImage(f, kind)).path);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col items-center gap-1.5">
      <button type="button" data-testid={testId} onClick={() => input.current?.click()}
        className="relative rounded-2xl overflow-hidden grid place-items-center cursor-pointer bg-[#F2FAF6] hover:bg-[#E3F4EC] transition-colors"
        style={{ width: size, height: size, border: "1.5px dashed #16A37A" }}>
        {path ? <img src={fileUrl(path)} alt="" className="w-full h-full object-cover" /> : <Icon name={busy ? "clock" : "image"} color="#0B5E45" />}
      </button>
      {label && <span className="text-xs text-[#5B6660]">{label}</span>}
      {path && <button type="button" onClick={() => onChange(null)} className="text-xs text-[#B42318] bg-transparent border-0 cursor-pointer" data-testid={`${testId}-remove`}>إزالة</button>}
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
};
