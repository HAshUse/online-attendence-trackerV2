import { useNavigate, useLocation } from "react-router-dom";
import { useState, useEffect, useRef } from "react";
import logo from "../assets/logo.png";
import { useTheme } from "../context/ThemeContext";
import API from "../services/api";
import {
  Home,
  GraduationCap,
  Sun,
  Moon,
  ChevronDown,
  LogOut,
  Link2,
  Unlink,
  ShieldCheck,
} from "lucide-react";
import Toast from "../components/Toast";
import { extractApiErrorMessage } from "../utils/dateTimeHelpers";

function readAuthSnapshot() {
  const hasToken = !!localStorage.getItem("token");
  const hasAdminToken = !!localStorage.getItem("adminToken");
  let authTeacher = null;
  try {
    authTeacher = JSON.parse(localStorage.getItem("teacher"));
  } catch {
    authTeacher = null;
  }
  return { hasToken, hasAdminToken, authTeacher };
}

function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [authState, setAuthState] = useState(() => readAuthSnapshot());
  const [googleStatusState, setGoogleStatus] = useState(() => {
    try {
      const saved = localStorage.getItem("googleStatus");
      if (saved) return JSON.parse(saved);
    } catch {
      /* ignore */
    }
    return { connected: false, googleEmail: null };
  });
  const [googleLoading, setGoogleLoading] = useState(null); // "connect" | "disconnect" | null
  const { dark, setDark } = useTheme();
  const profileRef = useRef(null);
  const [toast, setToast] = useState(null);

  const { hasToken, hasAdminToken, authTeacher } = authState;
  const isAdminRoute = location.pathname.startsWith("/admin") && hasAdminToken;
  const googleStatus = hasToken
    ? googleStatusState
    : { connected: false, googleEmail: null };

  const showToast = (message, type = "info", title = "") => {
    setToast({ message, type, title, id: Date.now() });
  };

  // Sync auth snapshot on route change
  useEffect(() => {
    setAuthState(readAuthSnapshot());
  }, [location.pathname]);

  // Listen to both teacher authChange and adminAuthChange events
  useEffect(() => {
    const handleAuthChange = () => {
      const next = readAuthSnapshot();
      setAuthState(next);
      if (!next.hasToken) {
        localStorage.removeItem("teacher");
        localStorage.removeItem("googleStatus");
        setOpen(false);
        setGoogleStatus({ connected: false, googleEmail: null });
        navigate("/");
      }
    };

    const handleAdminAuthChange = () => {
      const next = readAuthSnapshot();
      setAuthState(next);
      if (!next.hasAdminToken) {
        localStorage.removeItem("adminUser");
        setOpen(false);
        if (location.pathname.startsWith("/admin")) {
          navigate("/admin/login");
        }
      }
    };

    window.addEventListener("authChange", handleAuthChange);
    window.addEventListener("adminAuthChange", handleAdminAuthChange);
    return () => {
      window.removeEventListener("authChange", handleAuthChange);
      window.removeEventListener("adminAuthChange", handleAdminAuthChange);
    };
  }, [navigate, location.pathname]);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  // Google status check
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      localStorage.removeItem("googleStatus");
      return;
    }
    API.get("/auth/google/status")
      .then((res) => {
        if (res.data) {
          setGoogleStatus(res.data);
          localStorage.setItem("googleStatus", JSON.stringify(res.data));
        }
      })
      .catch(() => {});
  }, [hasToken, location.pathname]);

  // Google connect callback handling
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("google") === "success") {
      API.get("/auth/google/status")
        .then((res) => {
          if (res.data) {
            setGoogleStatus(res.data);
            localStorage.setItem("googleStatus", JSON.stringify(res.data));
            showToast("Google account connected successfully!", "success", "Google Connected");
          }
        })
        .catch(() => {});
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("teacher");
    localStorage.removeItem("googleStatus");
    localStorage.removeItem("lastBranchId");
    setOpen(false);
    setGoogleStatus({ connected: false, googleEmail: null });
    setAuthState(readAuthSnapshot());
    navigate("/");
  };

  const handleAdminLogout = () => {
    localStorage.removeItem("adminToken");
    localStorage.removeItem("adminUser");
    setOpen(false);
    setAuthState(readAuthSnapshot());
    navigate("/admin/login");
  };

  const handleConnectGoogle = async () => {
    if (googleLoading) return;
    try {
      setGoogleLoading("connect");
      const res = await API.get("/auth/google/url");
      if (res.data?.url) {
        window.location.href = res.data.url;
      } else {
        setGoogleLoading(null);
      }
    } catch (err) {
      showToast(
        extractApiErrorMessage(
          err,
          "Google Authentication service is updating. Please try again."
        ),
        "warning",
        "Connection Error"
      );
      setGoogleLoading(null);
    }
  };

  const handleDisconnectGoogle = async () => {
    if (googleLoading) return;
    try {
      setGoogleLoading("disconnect");
      await API.delete("/auth/google/disconnect");
      const nextStatus = { connected: false, googleEmail: null };
      setGoogleStatus(nextStatus);
      localStorage.setItem("googleStatus", JSON.stringify(nextStatus));
      showToast("Google account disconnected.", "info", "Disconnected");
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to disconnect Google account."), "error");
    } finally {
      setGoogleLoading(null);
    }
  };

  const handleBrandNavigate = () => {
    navigate(hasToken ? "/branches" : hasAdminToken ? "/admin" : "/");
  };

  return (
    <nav
      aria-label="Primary Navigation"
      className="h-16 w-full bg-[var(--navbar-bg)] backdrop-blur-xl flex items-center justify-between px-3.5 sm:px-6 border-b border-[var(--border)] shadow-[var(--shadow-navbar)] sticky top-0 z-[200] transition-colors duration-200"
    >
      {/* BRANDING */}
      <div
        className="flex items-center gap-3 min-w-0 cursor-pointer select-none group rounded-xl focus-visible:outline-2 focus-visible:outline-[var(--border-focus)]"
        onClick={handleBrandNavigate}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleBrandNavigate();
          }
        }}
        role="button"
        tabIndex={0}
        aria-label="Attendance Tracker home"
      >
        <div className="relative">
          <img
            src={logo}
            alt="Barabari Logo"
            className="w-9 h-9 rounded-xl object-cover shrink-0 ring-1 ring-[var(--border)] group-hover:scale-105 transition-transform duration-200"
          />
          <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[var(--card)]" />
        </div>
        <div className="flex flex-col justify-center">
          <span className="text-[14px] sm:text-[15px] font-bold text-[var(--text-heading)] tracking-tight whitespace-nowrap leading-tight group-hover:text-[var(--primary)] transition-colors">
            Attendance Tracker
          </span>
          <span className="text-[10px] sm:text-[11px] font-medium text-[var(--subtext)] whitespace-nowrap leading-tight">
            by <span className="font-semibold text-[var(--primary)]">Barabari</span> Collectives
          </span>
        </div>
      </div>

      {/* ACTIONS */}
      <div className="relative flex items-center gap-2 sm:gap-2.5" ref={profileRef}>
        {/* Navigation links if authenticated */}
        {hasToken && !isAdminRoute && (
          <>
            <button
              type="button"
              onClick={() => navigate("/branches")}
              className="md:hidden inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] text-xs font-semibold hover:border-[var(--border-focus)] hover:bg-[var(--card-hover)] transition-all cursor-pointer active:scale-95"
              title="Branches Overview"
              aria-label="Branches Overview"
            >
              <Home className="w-3.5 h-3.5 text-[var(--subtext)]" aria-hidden="true" />
              <span className="hidden sm:inline">Branches</span>
            </button>

            <button
              type="button"
              onClick={() => navigate("/colleges")}
              className="md:hidden inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] text-xs font-semibold hover:border-[var(--border-focus)] hover:bg-[var(--card-hover)] transition-all cursor-pointer active:scale-95"
              title="Colleges List"
              aria-label="Colleges List"
            >
              <GraduationCap className="w-3.5 h-3.5 text-[var(--subtext)]" aria-hidden="true" />
              <span className="hidden sm:inline">Colleges</span>
            </button>
          </>
        )}

        {/* Theme Toggle Button */}
        <button
          type="button"
          onClick={() => setDark(!dark)}
          className="h-9 w-9 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--subtext)] hover:text-[var(--text)] hover:border-[var(--border-focus)] hover:bg-[var(--card-hover)] flex items-center justify-center transition-all cursor-pointer active:scale-95"
          title={dark ? "Switch to Light Mode" : "Switch to Dark Mode"}
          aria-label={dark ? "Switch to Light Mode" : "Switch to Dark Mode"}
        >
          {dark ? (
            <Sun className="w-4 h-4 text-amber-400 transition-transform rotate-0 hover:rotate-45" aria-hidden="true" />
          ) : (
            <Moon className="w-4 h-4 text-indigo-500 transition-transform -rotate-12 hover:rotate-0" aria-hidden="true" />
          )}
        </button>

        {/* User Profile, Admin Controls, or Login */}
        {!isAdminRoute && hasToken && authTeacher ? (
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-haspopup="menu"
              aria-label="Account menu"
              className="inline-flex items-center gap-2 h-9 pl-2 pr-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] hover:border-[var(--border-focus)] text-[var(--text)] text-xs font-semibold transition-all cursor-pointer select-none active:scale-95"
            >
              <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-indigo-600 to-violet-500 text-white font-bold flex items-center justify-center text-[11px] shadow-xs">
                {authTeacher.name ? authTeacher.name.charAt(0).toUpperCase() : "T"}
              </div>
              <span className="max-w-[90px] sm:max-w-[130px] truncate">
                {authTeacher.name || "Account"}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[var(--subtext)] transition-transform duration-200 ${
                  open ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>

            {/* Dropdown Menu */}
            {open && (
              <div
                role="menu"
                aria-label="Teacher account options"
                className="absolute right-0 top-11 w-64 rounded-2xl border border-[var(--border)] bg-[var(--card)]/95 backdrop-blur-xl shadow-2xl p-2 z-[300] animate-[dropdownIn_0.15s_ease-out]"
              >
                {/* User Info Header */}
                <div className="px-3 py-2.5 border-b border-[var(--border)] mb-1">
                  <div className="text-xs font-bold text-[var(--text-heading)] truncate">
                    {authTeacher.name}
                  </div>
                  <div className="text-[11px] text-[var(--subtext)] truncate">
                    {authTeacher.email}
                  </div>
                </div>

                {/* Google Workspace status */}
                <div className="p-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] mb-1">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] uppercase font-bold text-[var(--subtext)] tracking-wider">
                      Google Account
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        googleStatus.connected
                          ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                          : "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                      }`}
                    >
                      {googleStatus.connected ? "Connected" : "Disconnected"}
                    </span>
                  </div>
                  {googleStatus.connected ? (
                    <div className="space-y-1">
                      <div className="text-[11px] text-[var(--text)] truncate font-medium">
                        {googleStatus.googleEmail}
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={Boolean(googleLoading)}
                        onClick={handleDisconnectGoogle}
                        className="w-full text-left text-[11px] text-rose-400 hover:text-rose-300 font-medium inline-flex items-center gap-1.5 cursor-pointer pt-0.5 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Unlink className="w-3 h-3" aria-hidden="true" />
                        <span>
                          {googleLoading === "disconnect" ? "Disconnecting..." : "Disconnect"}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={Boolean(googleLoading)}
                      onClick={handleConnectGoogle}
                      className="w-full text-left text-[11px] text-[var(--primary)] hover:text-[var(--primary-hover)] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Link2 className="w-3 h-3" aria-hidden="true" />
                      <span>
                        {googleLoading === "connect" ? "Connecting..." : "Connect Google Account"}
                      </span>
                    </button>
                  )}
                </div>

                {/* Logout Button */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        ) : hasAdminToken ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/admin")}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[var(--primary-light)] border border-[var(--primary)]/25 text-[var(--primary)] text-xs font-semibold cursor-pointer hover:opacity-90 transition-opacity"
              aria-label="Admin Control Tower"
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Admin</span>
            </button>
            <button
              type="button"
              onClick={handleAdminLogout}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/30 text-xs font-semibold transition-all cursor-pointer active:scale-95"
              title="Admin Sign Out"
              aria-label="Admin Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => navigate("/")}
            className="h-9 px-3.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold transition-all cursor-pointer shadow-xs active:scale-95"
          >
            Login
          </button>
        )}
      </div>

      {toast && (
        <Toast
          key={toast.id}
          message={toast.message}
          type={toast.type}
          title={toast.title}
          onClose={() => setToast(null)}
        />
      )}
    </nav>
  );
}

export default Navbar;
