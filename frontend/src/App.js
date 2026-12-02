import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { AuthProvider, RequireRole, useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { DashLayout } from "@/components/DashLayout";
import Home from "@/pages/Home";
import Login, { ChangePassword } from "@/pages/Login";
import Overview from "@/pages/admin/Overview";
import Schools from "@/pages/admin/Schools";
import LoginCards from "@/pages/admin/LoginCards";
import LeaguePlan from "@/pages/admin/league/LeaguePlanPage";
import LiveBoard from "@/pages/admin/LiveBoard";
import QuestionBank from "@/pages/admin/questions/QuestionBank";
import BulkPaste from "@/pages/admin/questions/BulkPaste";
import NewsAdmin from "@/pages/admin/NewsAdmin";
import MessagesAdmin from "@/pages/admin/MessagesAdmin";
import Branding from "@/pages/admin/Branding";
import Accounts from "@/pages/admin/Accounts";
import Backups from "@/pages/admin/Backups";
import MatchLog from "@/pages/admin/MatchLog";
import SchoolRoom, { SchoolRoomEntry } from "@/pages/live/SchoolRoom";
import JudgeRoom from "@/pages/live/JudgeRoom";
import DisplayScreen from "@/pages/live/DisplayScreen";
import Podium from "@/pages/Podium";
import Certificates from "@/pages/admin/Certificates";
import SchoolHome from "@/pages/school/SchoolHome";
import SchoolProfile from "@/pages/school/SchoolProfile";
import { SchoolResults, SchoolStandings, SchoolNews, SchoolMessagesPage } from "@/pages/school/SchoolPages";
import CameraTest from "@/pages/school/CameraTest";

const ADMIN = ["super_admin", "admin"];
const STAFF = ["super_admin", "admin", "judge"];

function AdminShell() {
  const { user } = useAuth();
  const isAdmin = ADMIN.includes(user?.role);
  const { data } = useQuery({ queryKey: ["unread"], queryFn: () => api.get("/messages/unread-count").then((r) => r.data), enabled: isAdmin, refetchInterval: 30_000 });
  const all = [
    { id: "overview", to: "/admin", end: true, label: "لوحة المعلومات", icon: "home", roles: ADMIN },
    { id: "schools", to: "/admin/schools", label: "المدارس", icon: "school", roles: ADMIN },
    { id: "league", to: "/admin/league", label: "خطة الدوري", icon: "trophy", roles: ADMIN },
    { id: "questions", to: "/admin/questions", label: "بنك الأسئلة", icon: "book", roles: ADMIN },
    { id: "live", to: "/admin/live", label: "المباريات المباشرة الآن", icon: "video", roles: STAFF },
    { id: "news", to: "/admin/news", label: "الأخبار", icon: "bell", roles: ADMIN },
    { id: "messages", to: "/admin/messages", label: "الرسائل", icon: "msg", roles: ADMIN, badge: data?.count },
    { id: "branding", to: "/admin/branding", label: "الهوية والشعارات", icon: "brush", roles: ADMIN },
    { id: "certificates", to: "/admin/certificates", label: "الشهادات", icon: "star", roles: ADMIN },
    { id: "accounts", to: "/admin/accounts", label: "الحسابات الإدارية", icon: "users", roles: ["super_admin"] },
    { id: "backups", to: "/admin/backups", label: "النسخ الاحتياطية", icon: "shield", roles: ["super_admin"] },
  ];
  return (
    <DashLayout nav={all.filter((n) => n.roles.includes(user?.role))} subtitle={user?.role === "judge" ? "لوحة التحكيم" : "لوحة الإدارة"}>
      <Outlet />
    </DashLayout>
  );
}

function SchoolShell() {
  const nav = [
    { id: "s-home", to: "/school", end: true, label: "الرئيسية", icon: "home" },
    { id: "s-room", to: "/school/room", label: "غرفة المسابقة", icon: "video" },
    { id: "s-results", to: "/school/results", label: "النتائج", icon: "chart" },
    { id: "s-standings", to: "/school/standings", label: "الترتيب", icon: "trophy" },
    { id: "s-news", to: "/school/news", label: "الأخبار", icon: "bell" },
    { id: "s-messages", to: "/school/messages", label: "مراسلة الإدارة", icon: "msg" },
    { id: "s-profile", to: "/school/profile", label: "ملف المدرسة", icon: "school" },
    { id: "s-camera", to: "/school/camera", label: "اختبار الكاميرا", icon: "cam" },
  ];
  return <DashLayout nav={nav} subtitle="حساب المدرسة" responsive><Outlet /></DashLayout>;
}

const guard = (roles, el) => <RequireRole roles={roles}>{el}</RequireRole>;

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/change-password" element={guard(null, <ChangePassword />)} />
          <Route path="/print/cards" element={guard(ADMIN, <LoginCards />)} />
          <Route path="/admin" element={guard(STAFF, <AdminShell />)}>
            <Route index element={guard(ADMIN, <Overview />)} />
            <Route path="schools" element={guard(ADMIN, <Schools />)} />
            <Route path="league" element={guard(ADMIN, <LeaguePlan />)} />
            <Route path="questions" element={guard(ADMIN, <QuestionBank />)} />
            <Route path="questions/paste" element={guard(ADMIN, <BulkPaste />)} />
            <Route path="live" element={<LiveBoard />} />
            <Route path="news" element={guard(ADMIN, <NewsAdmin />)} />
            <Route path="messages" element={guard(ADMIN, <MessagesAdmin />)} />
            <Route path="branding" element={guard(ADMIN, <Branding />)} />
            <Route path="accounts" element={guard(["super_admin"], <Accounts />)} />
            <Route path="backups" element={guard(["super_admin"], <Backups />)} />
            <Route path="certificates" element={guard(ADMIN, <Certificates />)} />
            <Route path="matches/:mid/log" element={<MatchLog />} />
          </Route>
          <Route path="/school" element={guard(["school"], <SchoolShell />)}>
            <Route index element={<SchoolHome />} />
            <Route path="room" element={<SchoolRoomEntry />} />
            <Route path="results" element={<SchoolResults />} />
            <Route path="standings" element={<SchoolStandings />} />
            <Route path="news" element={<SchoolNews />} />
            <Route path="messages" element={<SchoolMessagesPage />} />
            <Route path="profile" element={<SchoolProfile />} />
            <Route path="camera" element={<CameraTest />} />
          </Route>
          <Route path="/room/:mid" element={guard(["school"], <SchoolRoom />)} />
          <Route path="/judge/:mid" element={guard(STAFF, <JudgeRoom />)} />
          <Route path="/display/:mid" element={<DisplayScreen />} />
          <Route path="/podium" element={<Podium />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
      <Toaster position="top-center" dir="rtl" richColors toastOptions={{ style: { fontFamily: "Changa" } }} />
    </AuthProvider>
  );
}
