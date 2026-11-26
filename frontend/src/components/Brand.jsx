import { useEffect, useState } from "react";
import { animate } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { api, fileUrl } from "@/lib/api";
import { GRADS, initial } from "@/lib/fmt";

export const useBranding = () =>
  useQuery({ queryKey: ["branding"], queryFn: () => api.get("/branding").then((r) => r.data), staleTime: 300_000 });

export const StarPattern = ({ id = "sp", opacity = 0.22, size = 70 }) => (
  <svg aria-hidden="true" width="100%" height="100%" className="absolute inset-0 pointer-events-none">
    <defs>
      <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
        <path d={`M${size / 2} ${size * 0.09} L${size * 0.6} ${size * 0.4} L${size * 0.91} ${size / 2} L${size * 0.6} ${size * 0.6} L${size / 2} ${size * 0.91} L${size * 0.4} ${size * 0.6} L${size * 0.09} ${size / 2} L${size * 0.4} ${size * 0.4} Z`} fill="none" stroke="#F0CF7A" strokeOpacity={opacity} />
        <rect x={size * 0.3} y={size * 0.3} width={size * 0.4} height={size * 0.4} fill="none" stroke="#F0CF7A" strokeOpacity={opacity * 0.6} transform={`rotate(45 ${size / 2} ${size / 2})`} />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill={`url(#${id})`} />
  </svg>
);

export const Halos = () => (
  <>
    <div aria-hidden="true" className="absolute pointer-events-none rounded-full" style={{ top: -220, left: -160, width: 760, height: 760, background: "radial-gradient(circle, rgba(22,163,122,0.22), rgba(22,163,122,0) 70%)" }} />
    <div aria-hidden="true" className="absolute pointer-events-none rounded-full" style={{ top: 260, right: -200, width: 620, height: 620, background: "radial-gradient(circle, rgba(240,207,122,0.35), rgba(240,207,122,0) 70%)" }} />
  </>
);

const SLOTS = [["ministry_logo", "الوزارة"], ["school_logo", "المدرسة"], ["department_logo", "القسم"]];

export const LogoTiles = ({ size = 50, radius = 16, dashed = "#C9962E", showLabel = true, dark = false }) => {
  const { data: b } = useBranding();
  return (
    <div className="flex items-center gap-2" data-testid="logo-tiles">
      {SLOTS.map(([k, label]) =>
        b?.[k] ? (
          <img key={k} src={fileUrl(b[k])} alt={`شعار ${label}`} style={{ width: size, height: size, borderRadius: radius }} className="object-contain bg-white p-1 shadow-[0_6px_16px_rgba(16,40,30,0.06)]" />
        ) : (
          <div key={k} style={{ width: size, height: size, borderRadius: radius, border: `1.5px dashed ${dashed}` }} className={`grid place-items-center text-[10px] ${dark ? "text-[#F0CF7A]" : "text-[#6B5320] bg-white"} shadow-[0_6px_16px_rgba(16,40,30,0.06)]`}>
            {showLabel ? label : ""}
          </div>
        ),
      )}
    </div>
  );
};

export const Tile = ({ grad = GRADS[0], size = 46, radius = 14, children, className = "" }) => (
  <span className={`tile ${className}`} style={{ width: size, height: size, borderRadius: radius, background: grad }}>{children}</span>
);

export const SchoolBadge = ({ school, size = 40, idx, soft = false }) => {
  if (school?.logo) return <img src={fileUrl(school.logo)} alt="" style={{ width: size, height: size }} className="rounded-xl object-cover bg-white shrink-0" />;
  const style = soft
    ? { width: size, height: size, background: "#E3F4EC", color: "#0B5E45" }
    : { width: size, height: size, background: GRADS[(idx ?? 0) % 4], color: "#fff" };
  return <span className="rounded-[12px] grid place-items-center font-extrabold shrink-0" style={{ ...style, fontSize: size * 0.42 }}>{initial(school?.name)}</span>;
};

export const AnimatedNumber = ({ value, duration = 1.1 }) => {
  const target = Number(value) || 0;
  const [v, setV] = useState(0);
  useEffect(() => {
    const c = animate(0, target, { duration, ease: "easeOut", onUpdate: setV });
    return () => c.stop();
  }, [target, duration]);
  return <>{Number.isInteger(target) ? Math.round(v) : v.toFixed(1)}</>;
};
