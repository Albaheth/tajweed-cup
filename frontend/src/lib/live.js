import { useCallback, useEffect, useRef, useState } from "react";
import { getToken } from "@/lib/api";

const WS_BASE = process.env.REACT_APP_BACKEND_URL.replace(/^http/, "ws");

export function useMatchSocket(mid, { displayKey, onAlert, onError } = {}) {
  const [state, setState] = useState(null);
  const [conn, setConn] = useState("connecting");
  const [denied, setDenied] = useState(null);
  const [rtt, setRtt] = useState(null);
  const ws = useRef(null);
  const rttRef = useRef(null);
  const cbs = useRef({});
  cbs.current = { onAlert, onError };

  useEffect(() => {
    let closed = false;
    let retry = 0;
    let timer;
    const open = () => {
      const q = displayKey ? `key=${encodeURIComponent(displayKey)}` : `token=${getToken()}`;
      const s = new WebSocket(`${WS_BASE}/api/ws/match/${mid}?${q}`);
      ws.current = s;
      s.onopen = () => { retry = 0; setConn("open"); };
      s.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.t === "state") setState({ ...m.state, _offset: m.state.now - Date.now() });
        else if (m.t === "pong") { rttRef.current = Date.now() - m.ts; setRtt(rttRef.current); }
        else if (m.t === "denied") { closed = true; setDenied(m.text); }
        else if (m.t === "alert") cbs.current.onAlert?.(m);
        else if (m.t === "error") cbs.current.onError?.(m.text);
        else if (m.t === "answer") setState((st) => st && { ...st, answers: { ...st.answers, [m.side]: { value: m.value, auto: m.auto } }, status: { ...st.status, [m.side]: "typing" } });
        else if (m.t === "status") setState((st) => st && { ...st, status: { ...st.status, [m.side]: m.status } });
      };
      s.onclose = () => {
        setConn("closed");
        if (!closed) timer = setTimeout(open, Math.min(5000, 500 * 2 ** retry++));
      };
    };
    open();
    const ping = setInterval(() => {
      if (ws.current?.readyState === 1) ws.current.send(JSON.stringify({ t: "ping", ts: Date.now(), rtt: rttRef.current }));
    }, 3000);
    return () => { closed = true; clearTimeout(timer); clearInterval(ping); ws.current?.close(); };
  }, [mid, displayKey]);

  const send = useCallback((msg) => {
    if (ws.current?.readyState === 1) { ws.current.send(JSON.stringify(msg)); return true; }
    return false;
  }, []);
  return { state, conn, denied, rtt, send };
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

export const STATUS_LABEL = { waiting: "بانتظار الإجابة", typing: "يكتب الآن…", submitted: "أُرسلت الإجابة", locked: "أُغلقت الإجابات" };
export const VERDICT_LABEL = { correct: "صحيحة", half: "نصف الدرجة", wrong: "خاطئة" };

export function useLocalDraft(mid, qid) {
  const key = `tj_draft_${mid}_${qid}`;
  const read = () => { try { const v = localStorage.getItem(key); return v == null ? undefined : JSON.parse(v); } catch { return undefined; } };
  const write = (v) => localStorage.setItem(key, JSON.stringify(v));
  return { read, write };
}
