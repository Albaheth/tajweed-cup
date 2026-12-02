import { useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/DashLayout";
import { Icon } from "@/components/Icon";

export default function CameraTest() {
  const video = useRef(null);
  const stream = useRef(null);
  const [level, setLevel] = useState(0);
  const [state, setState] = useState("idle");

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setState("idle");
    setLevel(0);
  };
  useEffect(() => stop, []);

  const start = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      stream.current = s;
      if (video.current) video.current.srcObject = s;
      setState("on");
      const ctx = new AudioContext();
      const an = ctx.createAnalyser();
      ctx.createMediaStreamSource(s).connect(an);
      const buf = new Uint8Array(an.frequencyBinCount);
      const tick = () => {
        if (!stream.current) return ctx.close();
        an.getByteFrequencyData(buf);
        setLevel(Math.min(100, (buf.reduce((a, b) => a + b, 0) / buf.length) * 1.6));
        requestAnimationFrame(tick);
      };
      tick();
    } catch {
      setState("error");
    }
  };

  return (
    <>
      <PageHeader title="اختبار الكاميرا والصوت" sub="تأكدوا من ظهور الصورة وتحرك مؤشر الصوت قبل موعد المباراة" />
      <div className="flex flex-col lg:flex-row gap-4 lg:gap-[18px] items-stretch lg:items-start">
        <div className="rounded-[28px] lg:rounded-[32px] p-1 shadow-[0_24px_50px_rgba(11,94,69,0.2)]" style={{ background: "linear-gradient(135deg, #0B5E45, #16A37A)" }}>
          <div className="w-full lg:w-[640px] aspect-[4/3] lg:aspect-auto lg:h-[420px] rounded-[24px] lg:rounded-[28px] overflow-hidden bg-[#08402F] grid place-items-center relative">
            <video ref={video} autoPlay muted playsInline className="w-full h-full object-cover" style={{ transform: "scaleX(-1)", display: state === "on" ? "block" : "none" }} data-testid="camera-preview" />
            {state !== "on" && <div className="text-[#CDEBDD] flex flex-col items-center gap-3 absolute"><Icon name="cam" size={42} color="#F0CF7A" />{state === "error" ? "تعذّر الوصول للكاميرا أو الميكروفون، تحققوا من أذونات المتصفح" : "اضغطوا «بدء الاختبار»"}</div>}
          </div>
        </div>
        <div className="flex-1 card rounded-[28px] p-5 lg:p-6 flex flex-col gap-4">
          <div className="text-[19px] font-bold">مستوى الصوت</div>
          <div className="h-4 rounded-full bg-[#EEF3F0] overflow-hidden"><div className="h-full rounded-full transition-[width] duration-100" style={{ width: `${level}%`, background: "linear-gradient(90deg, #16A37A, #C9962E)" }} data-testid="mic-level" /></div>
          <div className="text-sm text-[#5B6660]">تحدّثوا قليلاً، يجب أن يتحرك المؤشر.</div>
          {state === "on"
            ? <button type="button" className="btn btn-danger self-start" onClick={stop} data-testid="camera-stop-button">إيقاف</button>
            : <button type="button" className="btn btn-primary self-start" onClick={start} data-testid="camera-start-button"><Icon name="mic" />بدء الاختبار</button>}
        </div>
      </div>
    </>
  );
}
