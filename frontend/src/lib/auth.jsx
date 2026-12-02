import { createContext, useContext, useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api, getToken, setToken } from "./api";

const AuthCtx = createContext(null);

export const homeFor = (role) => (role === "school" ? "/school" : role === "judge" ? "/admin/live" : "/admin");

export function AuthProvider({ children }) {
  const qc = useQueryClient();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!getToken());

  useEffect(() => {
    if (!getToken()) return;
    api.get("/auth/me").then((r) => setUser(r.data)).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);

  // حساب المدرسة يعمل من جهاز واحد: نبض كل دقيقة يبقي الجلسة نشطة، ويكشف إن دخل الحساب من جهاز آخر
  useEffect(() => {
    if (user?.role !== "school") return undefined;
    const t = setInterval(() => api.post("/auth/ping").catch(() => {}), 60000);
    return () => clearInterval(t);
  }, [user?.role]);

  const login = async (username, password, force = false) => {
    const { data } = await api.post("/auth/login", { username, password, force, agent: navigator.userAgent });
    qc.clear();
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };
  const logout = () => {
    if (getToken()) api.post("/auth/logout").catch(() => {});
    setToken(null);
    qc.clear();
    setUser(null);
  };
  return <AuthCtx.Provider value={{ user, setUser, loading, login, logout }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);

export function RequireRole({ roles, children }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="min-h-screen grid place-items-center text-[#5B6660]" data-testid="auth-loading">جارٍ التحميل…</div>;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (user.must_change_password && loc.pathname !== "/change-password") return <Navigate to="/change-password" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return children;
}
