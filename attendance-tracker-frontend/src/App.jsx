import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import JoinClass from "./pages/JoinClass";
import TeacherLayout from "./layout/TeacherLayout";
import ProtectedRoute from "./components/ProtectedRoute";
import AdminProtectedRoute from "./components/AdminProtectedRoute";
import ErrorBoundary from "./components/ErrorBoundary";

const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const CreateClass = lazy(() => import("./pages/CreateClass"));
const ClassAttendance = lazy(() => import("./pages/ClassAttendance"));
const OverallAttendance = lazy(() => import("./pages/OverallAttendance"));
const EditClass = lazy(() => import("./pages/EditClass"));
const BranchDashboard = lazy(() => import("./pages/BranchDashboard"));
const Branches = lazy(() => import("./pages/Branches"));
const Colleges = lazy(() => import("./pages/Colleges"));
const AdminLogin = lazy(() => import("./pages/AdminLogin"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const AdminBranchView = lazy(() => import("./pages/AdminBranchView"));

function RouteLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen bg-[var(--bg)] flex flex-col items-center justify-center gap-3 text-[var(--subtext)] text-sm transition-colors duration-200"
    >
      <div className="w-8 h-8 border-3 border-[var(--border)] border-t-[var(--primary)] rounded-full animate-spin" />
      <span>Loading...</span>
    </div>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Suspense fallback={<RouteLoader />}>
          <Routes>
            {/* PUBLIC ROUTES (NO NAVBAR) */}
            <Route path="/join/:classCode" element={<JoinClass />} />

            {/* TEACHER LAYOUT (WITH NAVBAR) */}
            <Route element={<TeacherLayout />}>
              {/* Public Auth Routes */}
              <Route path="/" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/admin/login" element={<AdminLogin />} />

              {/* Read-Only Admin Control Tower */}
              <Route element={<AdminProtectedRoute />}>
                <Route path="/admin" element={<AdminDashboard />} />
                <Route path="/admin/branches/:branchId" element={<AdminBranchView />} />
              </Route>

              {/* Protected Teacher Dashboard Routes (Requires Login) */}
              <Route element={<ProtectedRoute />}>
                <Route path="/branches" element={<Branches />} />
                <Route path="/dashboard" element={<Navigate to="/branches" replace />} />
                <Route path="/dashboard/:branchId" element={<Dashboard />} />
                <Route path="/branch/:branchId" element={<BranchDashboard />} />
                <Route path="/analytics" element={<Navigate to="/branches/analytics/all" replace />} />
                <Route path="/branches/analytics/:branchId" element={<BranchDashboard />} />
                <Route path="/branch/analytics/:branchId" element={<BranchDashboard />} />
                <Route path="/analytics/:branchId" element={<BranchDashboard />} />
                <Route path="/create-class/:branchId" element={<CreateClass />} />
                <Route path="/class/:id" element={<ClassAttendance />} />
                <Route path="/overall-attendance/:branchId" element={<OverallAttendance />} />
                <Route path="/edit-class/:id" element={<EditClass />} />
                <Route path="/colleges" element={<Colleges />} />
              </Route>

              {/* Catch-all Fallback */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
