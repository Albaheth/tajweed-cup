import { useCallback, useEffect, useRef, useState } from "react";
import { getToken } from "@/lib/api";

const WS_BASE = process.env.REACT_APP_BACKEND_URL.replace(/^http/, "ws");

// حالة فيديو هذا الجهاز: تُرسل مع النبض حتى يراها المحكّم (متصل؟ ويرى كم طرفاً؟)
export const media = { lk: null, peers: 0 };

// إعادة اتصال الفيديو من أي مكان في الصفحة
export const reviveVideo = () => window.dispatchEvent(new Event("tj-revive-video"));

const SILENCE_MS = 10000; // لا رسالة من الخادم 10 ثوانٍ = اتصال ميت، فنعيد الاتصال

export function useMatchSocket(mid, { displayKey, onAlert, onError } = {}) {
  const [state, setState] = useState(null);
  const [conn, setConn] = useState("connecting");
  const [denied, setDenied] = useState(null);
  const [rtt, setRtt] = useState(null);
  const ws = useRef(null);
  const rttRef = useRef(null);
  const cbs = useRef({});
  const ctl = useRef({});
  cbs.current = { onAlert, onError };

  useEffect(() => {
    let closed = false;
    let retry = 0;
    let timer;
    let lastMsg = Date.now();
    let notice = null;   // آخر تنبيه عُرض
    let revive = null;   // آخر طلب إحياء من المحكّم
    const open = () => {
      clearTimeout(timer);
      const q = displayKey ? `key=${encodeURIComponent(displayKey)}` : `token=${getToken()}`;
      const s = new WebSocket(`${WS_BASE}/api/ws/match/${mid}?${q}`);
      ws.current = s;
      lastMsg = Date.now();
      setConn("connecting");
      s.onopen = () => { retry = 0; lastMsg = Date.now(); setConn("open"); };
      s.onmessage = (e) => {
        if (ws.current !== s) return;
        lastMsg = Date.now();
        const m = JSON.parse(e.data);
        if (m.t === "state") {
          const st = m.state;
          setState({ ...st, _offset: st.now - Date.now() });
          const n = st.notice;
          if (n && n.id !== notice && st.now - n.at < 20000) cbs.current.onAlert?.(n);
          notice = n?.id ?? notice;
          if (revive === null) revive = st.revive || 0;
          else if ((st.revive || 0) > revive) {
            revive = st.revive;
            if (st.revive_kind === "reload") { window.location.reload(); return; }
            cbs.current.onAlert?.({ text: "طلب المحكّم إعادة الاتصال، جارٍ ذلك…", level: "info" });
            reviveVideo();
            setTimeout(() => ctl.current.reconnect?.(), 300);
          }
        }
        else if (m.t === "pong") { rttRef.current = Date.now() - m.ts; setRtt(rttRef.current); }
        else if (m.t === "denied") { closed = true; setDenied(m.text); }
        else if (m.t === "alert") cbs.current.onAlert?.(m);
        else if (m.t === "error") cbs.current.onError?.(m.text);
        else if (m.t === "answer") setState((st) => st && { ...st, answers: { ...st.answers, [m.side]: { value: m.value, auto: m.auto } }, status: { ...st.status, [m.side]: "typing" } });
        else if (m.t === "status") setState((st) => st && { ...st, status: { ...st.status, [m.side]: m.status } });
      };
      s.onclose = () => {
        if (ws.current !== s) return;
        setConn("closed");
        if (!closed) timer = setTimeout(open, Math.min(5000, 500 * 2 ** retry++));
      };
    };
    ctl.current.reconnect = () => {
      if (closed) return;
      retry = 0;
      const old = ws.current;
      ws.current = null;
      try { old?.close(); } catch { /* ignore */ }
      open();
    };
    open();
    const ping = setInterval(() => {
      const s = ws.current;
      if (s?.readyState === 1) {
        if (Date.now() - lastMsg > SILENCE_MS) { ctl.current.reconnect(); return; }
        s.send(JSON.stringify({ t: "ping", ts: Date.now(), rtt: rttRef.current, lk: media.lk, peers: media.peers }));
      } else if (s?.readyState === 0 && Date.now() - lastMsg > SILENCE_MS) ctl.current.reconnect();
    }, 3000);
    const wake = () => { if (document.visibilityState !== "hidden" && ws.current?.readyState !== 1) ctl.current.reconnect(); };
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      closed = true; clearTimeout(timer); clearInterval(ping);
      window.removeEventListener("online", wake); document.removeEventListener("visibilitychange", wake);
      ws.current?.close();
    };
  }, [mid, displayKey]);

  const send = useCallback((msg) => {
    if (ws.current?.readyState === 1) { ws.current.send(JSON.stringify(msg)); return true; }
    return false;
  }, []);
  // إعادة الاتصال يدوياً: بالغرفة وبالفيديو معاً
  const reconnect = useCallback(() => { reviveVideo(); ctl.current.reconnect?.(); }, []);
  return { state, conn, denied, rtt, send, reconnect };
}

export function useCountdown(state) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const t = state?.timer;
  if (!t) return 0;
  if (!t.running) return t.remaining || 0;
  return Math.max(0, Math.ceil((t.deadline - (Date.now() + (state._offset || 0))) / 1000));
}

export const fmtClock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function quality(rtt) {
  if (rtt == null) return { label: "يقيس…", cls: "chip-gray", bars: 0 };
  if (rtt <= 150) return { label: "ممتاز", cls: "chip-mint", bars: 3 };
  if (rtt <= 400) return { label: "جيد", cls: "chip-gold", bars: 2 };
  return { label: "ضعيف", cls: "chip-red", bars: 1 };
}

export const MODE_LABEL = { turn: "بالدور", buzz: "الأسبق بالضغط", both: "للمدرستين معاً" };
export const sideOf = (id = "") => (id === "school-a" || id.startsWith("school-a-") ? "a" : id === "school-b" || id.startsWith("school-b-") ? "b" : id.startsWith("judge-") ? "judge" : null);

export const STATUS_LABEL = { waiting: "بانتظار الإجابة", typing: "يكتب الآن…", submitted: "أُرسلت الإجابة", locked: "أُغلقت الإجابات" };
export const VERDICT_LABEL = { correct: "صحيحة", half: "نصف الدرجة", wrong: "خاطئة", partial: "درجة جزئية" };

export function useLocalDraft(mid, qid) {
  const key = `tj_draft_${mid}_${qid}`;
  const read = () => { try { const v = localStorage.getItem(key); return v == null ? undefined : JSON.parse(v); } catch { return undefined; } };
  const write = (v) => localStorage.setItem(key, JSON.stringify(v));
  return { read, write };
}
