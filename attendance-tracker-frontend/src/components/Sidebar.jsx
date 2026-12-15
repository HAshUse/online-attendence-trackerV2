import { useState, useEffect, createElement } from "react";
import { NavLink, useLocation } from "react-router-dom";
import API from "../services/api";
import {
  Layers,
  GraduationCap,
  BarChart3,
  ClipboardList,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  ChevronRight,
  ChevronDown,
  PlusCircle,
} from "lucide-react";

const AUTH_ROUTES = new Set(["/", "/register", "/admin/login"]);

function extractBranchId(pathname) {
  const patterns = [
    /^\/dashboard\/([a-f0-9]{24})/i,
    /^\/branch\/([a-f0-9]{24})/i,
    /^\/branches\/analytics\/([a-f0-9]{24})/i,
    /^\/branch\/analytics\/([a-f0-9]{24})/i,
    /^\/analytics\/([a-f0-9]{24})/i,
    /^\/create-class\/([a-f0-9]{24})/i,
    /^\/overall-attendance\/([a-f0-9]{24})/i,
  ];
  for (const re of patterns) {
    const m = pathname.match(re);
    if (m) return m[1];
  }
  return null;
}

function readUserMeta() {
  if (typeof localStorage === "undefined") {
    return { teacherName: "", googleConnected: false, adminEmail: "" };
  }
  let teacherName = "";
  let googleConnected = false;
  let adminEmail = "";
  try {
    const t = JSON.parse(localStorage.getItem("teacher"));
    teacherName = t?.name || "";
  } catch { /* ignore */ }
  try {
    const g = JSON.parse(localStorage.getItem("googleStatus"));
    googleConnected = !!g?.connected;
  } catch { /* ignore */ }
  try {
    const a = JSON.parse(localStorage.getItem("adminUser"));
    adminEmail = a?.email || "";
  } catch { /* ignore */ }
  return { teacherName, googleConnected, adminEmail };
}

function Sidebar() {
  const { pathname, search } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collegesOpen, setCollegesOpen] = useState(true);
  const [, setAuthTick] = useState(0);
  const [defaultBranchId, setDefaultBranchId] = useState(() =>
    typeof localStorage !== "undefined" ? localStorage.getItem("lastBranchId") || "" : ""
  );

  useEffect(() => {
    const bump = () => {
      if (!localStorage.getItem("token")) {
        setDefaultBranchId("");
      }
      setAuthTick((t) => t + 1);
    };
    window.addEventListener("authChange", bump);
    window.addEventListener("adminAuthChange", bump);
    return () => {
      window.removeEventListener("authChange", bump);
      window.removeEventListener("adminAuthChange", bump);
    };
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const hasToken = typeof localStorage !== "undefined" && !!localStorage.getItem("token");
  const hasAdminToken = typeof localStorage !== "undefined" && !!localStorage.getItem("adminToken");
  const isAuthPage = AUTH_ROUTES.has(pathname);
  const isAdminView = pathname.startsWith("/admin") && hasAdminToken;
  const branchId = !isAdminView ? extractBranchId(pathname) : null;
  const analyticsBranchId = branchId || defaultBranchId;

  useEffect(() => {
    if (branchId && typeof localStorage !== "undefined") {
      localStorage.setItem("lastBranchId", branchId);
    }
  }, [branchId]);

  useEffect(() => {
    if (isAuthPage || !hasToken || isAdminView || branchId || defaultBranchId) return;
    let active = true;
    API.get("/branches/my")
      .then((res) => {
        const firstId = Array.isArray(res.data) && res.data[0]?._id ? res.data[0]._id : "";
        if (active && firstId) {
          setDefaultBranchId(firstId);
          if (typeof localStorage !== "undefined") {
            localStorage.setItem("lastBranchId", firstId);
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthPage, hasToken, isAdminView, branchId, defaultBranchId]);

  if (isAuthPage || (!hasToken && !hasAdminToken)) {
    return null;
  }

  const { teacherName, googleConnected, adminEmail } = readUserMeta();

  const mainLinks = isAdminView
    ? [{ id: "admin", to: "/admin", label: "Admin Overview", icon: ShieldCheck, end: true }]
    : [
        { id: "branches", to: "/branches", label: "Branches", icon: Layers, end: true },
        {
          id: "attendance",
          to: analyticsBranchId ? `/overall-attendance/${analyticsBranchId}` : "/branches",
          label: "Attendance",
          icon: ClipboardList,
          end: false,
          disabled: !analyticsBranchId,
        },
        {
          id: "analytics",
          to: "/branches/analytics/all",
          label: "Analytics",
          icon: BarChart3,
          end: false,
        },
        { id: "colleges", to: "/colleges", label: "Colleges", icon: GraduationCap, end: true },
      ];

  const isCollegesSection = pathname === "/colleges";

  const renderLink = ({ id, to, label, icon, end, disabled }, compact = false, hasDropdown = false) => (
    <NavLink
      key={id}
      to={to}
      end={end}
      onClick={(e) => {
        if (disabled) {
          e.preventDefault();
          return;
        }
        if (hasDropdown && isCollegesSection) {
          setCollegesOpen((prev) => !prev);
        } else if (id === "colleges") {
          setCollegesOpen(true);
        }
        setMobileOpen(false);
      }}
      title={collapsed ? label : undefined}
      aria-label={label}
      aria-disabled={disabled || undefined}
      className={({ isActive }) => {
        const isAddCollegeLink = id === "add-college";
        const active = isAddCollegeLink
          ? isCollegesSection && search.includes("add=1")
          : !disabled && isActive && !(id === "colleges" && search.includes("add=1"));
        return `group relative flex items-center gap-3 ${
          compact ? "min-h-[36px] py-1.5 text-xs" : "min-h-[40px] py-2 text-[13px]"
        } px-2.5 rounded-xl font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-[var(--border-focus)] focus-visible:outline-offset-2 ${
          disabled
            ? "opacity-45 cursor-not-allowed text-[var(--subtext)] border border-transparent"
            : active
            ? collapsed
              ? "text-[var(--primary)] border border-transparent"
              : "bg-[var(--primary-light)] text-[var(--primary)] border border-[var(--primary)]/20 shadow-xs"
            : collapsed
            ? "text-[var(--subtext)] border border-transparent hover:text-[var(--text)]"
            : "text-[var(--subtext)] border border-transparent hover:text-[var(--text)] hover:bg-[var(--bg-secondary)]"
        } ${collapsed ? "justify-center px-1.5" : ""}`;
      }}
    >
      {({ isActive }) => {
        const isAddCollegeLink = id === "add-college";
        const active = isAddCollegeLink
          ? isCollegesSection && search.includes("add=1")
          : !disabled && isActive && !(id === "colleges" && search.includes("add=1"));
        return (
          <>
            {active && !collapsed && (
              <span
                aria-hidden="true"
                className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--primary)]"
              />
            )}
            <span
              className={`${
                collapsed ? "w-9 h-9 rounded-xl" : compact ? "w-6 h-6 rounded-lg" : "w-7 h-7 rounded-lg"
              } flex items-center justify-center shrink-0 transition-colors ${
                active
                  ? "bg-[var(--primary)] text-white shadow-xs"
                  : collapsed
                  ? "bg-transparent text-[var(--subtext)] group-hover:bg-[var(--bg-secondary)] group-hover:text-[var(--text)]"
                  : "bg-[var(--bg-secondary)] text-[var(--subtext)] group-hover:text-[var(--text)]"
              }`}
            >
              {createElement(icon, { className: compact ? "w-3.5 h-3.5" : "w-4 h-4", "aria-hidden": true })}
            </span>
            {!collapsed && <span className="truncate flex-1">{label}</span>}
            {!collapsed && hasDropdown && (
              <ChevronDown
                className={`w-3.5 h-3.5 opacity-70 shrink-0 transition-transform duration-150 ${
                  isCollegesSection && collegesOpen ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            )}
            {!collapsed && !hasDropdown && !compact && active && (
              <ChevronRight className="w-3.5 h-3.5 opacity-70 shrink-0" aria-hidden="true" />
            )}
          </>
        );
      }}
    </NavLink>
  );

  const navContent = (
    <div className="flex flex-col h-full justify-between p-3 gap-4 select-none">
      <div className="space-y-4 overflow-y-auto">
        {/* TOP HEADER & COLLAPSE */}
        <div className={`flex items-center ${collapsed ? "justify-center" : "justify-between px-1.5"} pt-1`}>
          {!collapsed && (
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              {isAdminView ? "Control Tower" : "Workspace"}
            </span>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden md:flex w-8 h-8 rounded-lg items-center justify-center text-[var(--subtext)] hover:text-[var(--text)] hover:bg-[var(--bg-secondary)] border border-transparent hover:border-[var(--border)] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--border-focus)]"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="md:hidden w-9 h-9 rounded-xl flex items-center justify-center text-[var(--subtext)] hover:text-[var(--text)] hover:bg-[var(--bg-secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* PRIMARY LINKS */}
        <nav aria-label="Sidebar Navigation" className="space-y-1">
          {mainLinks.map((item) => (
            <div key={item.id} className="space-y-1">
              {renderLink(item, false, item.id === "colleges")}
              {item.id === "colleges" && isCollegesSection && collegesOpen && (
                <div
                  className={
                    collapsed
                      ? "space-y-1 pt-1"
                      : "ml-4 pl-2.5 border-l border-[var(--border)] space-y-1 pt-0.5"
                  }
                >
                  {renderLink(
                    { id: "add-college", to: "/colleges?add=1", label: "Add College", icon: PlusCircle },
                    true
                  )}
                </div>
              )}
            </div>
          ))}
        </nav>
      </div>

      {/* BOTTOM STATUS FOOTER */}
      <div className="pt-3 border-t border-[var(--border)]">
        <div
          className={`flex items-center gap-2.5 p-2 rounded-xl bg-[var(--bg-secondary)]/70 border border-[var(--border)] ${
            collapsed ? "justify-center" : ""
          }`}
          title={
            collapsed
              ? isAdminView
                ? adminEmail || "Admin"
                : `${teacherName || "Teacher"} • ${googleConnected ? "Google Connected" : "Google Disconnected"}`
              : undefined
          }
        >
          <div className="relative shrink-0">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-indigo-600 to-violet-500 text-white font-bold flex items-center justify-center text-[11px]">
              {isAdminView
                ? "A"
                : teacherName
                ? teacherName.charAt(0).toUpperCase()
                : "T"}
            </div>
            {!isAdminView && (
              <span
                aria-hidden="true"
                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[var(--card)] ${
                  googleConnected ? "bg-emerald-500" : "bg-amber-400"
                }`}
              />
            )}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[var(--text)] truncate leading-tight">
                {isAdminView ? adminEmail || "Administrator" : teacherName || "Facilitator"}
              </p>
              <p className="text-[10.5px] text-[var(--subtext)] truncate leading-tight mt-0.5">
                {isAdminView
                  ? "Admin Session"
                  : googleConnected
                  ? "Google Connected"
                  : "Google Not Connected"}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile floating menu button (44x44px touch target) */}
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-expanded={mobileOpen}
        aria-label="Open navigation menu"
        className="md:hidden fixed bottom-4 left-4 z-[180] w-11 h-11 rounded-2xl bg-[var(--primary)] text-white shadow-lg shadow-indigo-500/30 flex items-center justify-center cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-[var(--border-focus)] focus-visible:outline-offset-2"
      >
        <Menu className="w-5 h-5" />
      </button>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-[250] flex" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-[var(--card)] border-r border-[var(--border)] h-full shadow-2xl">
            {navContent}
          </aside>
        </div>
      )}

      {/* Desktop sticky sidebar (192px expanded / 64px collapsed) */}
      <aside
        className={`hidden md:block shrink-0 bg-[var(--card)]/90 backdrop-blur-md border-r border-[var(--border)] sticky top-16 h-[calc(100vh-4rem)] transition-[width] duration-200 ${
          collapsed ? "w-16" : "w-48"
        }`}
      >
        {navContent}
      </aside>
    </>
  );
}

export default Sidebar;
