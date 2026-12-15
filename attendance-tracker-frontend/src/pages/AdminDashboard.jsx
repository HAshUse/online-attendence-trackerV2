import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import API from "../services/api";
import Toast from "../components/Toast";
import { isSafeHttpUrl, extractApiErrorMessage } from "../utils/dateTimeHelpers";
import {
  ShieldCheck,
  Users,
  Layers,
  BookOpen,
  GraduationCap,
  TrendingUp,
  Search,
  LogOut,
  ExternalLink,
  BarChart3,
  Video,
  ArrowRight,
  Calendar,
  Trash2,
  RotateCcw,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

function AdminDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [activeTab, setActiveTab] = useState("overview"); // "overview" | "branches" | "recycle"
  const [selectedFacilitator, setSelectedFacilitator] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [branchSearch, setBranchSearch] = useState("");
  const [deletingFacilitatorId, setDeletingFacilitatorId] = useState(null);
  const [recycleItems, setRecycleItems] = useState([]);
  const [recycleLoading, setRecycleLoading] = useState(false);
  const [recycleError, setRecycleError] = useState("");
  const [toast, setToast] = useState(null);
  const navigate = useNavigate();

  const showToast = useCallback((message, type = "info", title = "") => {
    setToast({ message, type, title, id: Date.now() });
  }, []);

  const fetchOverview = useCallback(async (facId, month) => {
    try {
      setLoading(true);
      setLoadError("");
      const params = new URLSearchParams();
      if (facId) params.append("facilitatorId", facId);
      if (month) params.append("month", month);
      const q = params.toString();
      const res = await API.get(`/admin/overview${q ? `?${q}` : ""}`);
      setData(res.data);
    } catch (err) {
      if (err?.response?.status === 401) {
        navigate("/admin/login");
      } else {
        setLoadError(extractApiErrorMessage(err, "Failed to load Admin Control Tower overview."));
      }
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    fetchOverview(selectedFacilitator, selectedMonth);
  }, [selectedFacilitator, selectedMonth, fetchOverview]);

  const handleLogout = () => {
    localStorage.removeItem("adminToken");
    localStorage.removeItem("adminUser");
    window.dispatchEvent(new Event("adminAuthChange"));
    navigate("/admin/login");
  };

  const fetchRecycleBin = useCallback(async () => {
    try {
      setRecycleLoading(true);
      setRecycleError("");
      const res = await API.get("/admin/recycle-bin");
      setRecycleItems(res.data?.items || []);
    } catch (err) {
      setRecycleItems([]);
      setRecycleError(extractApiErrorMessage(err, "Failed to load recycle bin items."));
    } finally {
      setRecycleLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "recycle") fetchRecycleBin();
  }, [activeTab, fetchRecycleBin]);

  const handleDeleteFacilitator = async (f) => {
    const ok = window.confirm(
      `Move facilitator "${f.name}" and all ${f.branchesCount} of their branch(es) to the Recycle Bin?\nThey will be permanently deleted after 14 days.`
    );
    if (!ok) return;

    try {
      setDeletingFacilitatorId(f._id);
      await API.delete(`/admin/facilitators/${f._id}`);
      const nextFac = selectedFacilitator === f._id ? "" : selectedFacilitator;
      if (selectedFacilitator === f._id) setSelectedFacilitator("");
      await fetchOverview(nextFac, selectedMonth);
      showToast(`Moved "${f.name}" to the Recycle Bin.`, "info", "Moved to Recycle Bin");
    } catch (err) {
      showToast(
        extractApiErrorMessage(err, "Failed to move facilitator to recycle bin."),
        "error",
        "Action Failed"
      );
    } finally {
      setDeletingFacilitatorId(null);
    }
  };

  const handleRestoreFacilitator = async (item) => {
    try {
      setDeletingFacilitatorId(item._id);
      await API.post(`/admin/recycle-bin/${item._id}/restore`);
      await Promise.all([fetchRecycleBin(), fetchOverview(selectedFacilitator, selectedMonth)]);
      showToast(`Restored "${item.name}" and their branches.`, "success", "Restored");
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to restore facilitator."), "error", "Restore Failed");
    } finally {
      setDeletingFacilitatorId(null);
    }
  };

  const handlePermanentDelete = async (item) => {
    const ok = window.confirm(
      `Permanently delete "${item.name}" and all ${item.branchesCount} branch(es), classes, and attendance records from the database? This cannot be undone.`
    );
    if (!ok) return;

    try {
      setDeletingFacilitatorId(item._id);
      await API.delete(`/admin/recycle-bin/${item._id}`);
      await Promise.all([fetchRecycleBin(), fetchOverview(selectedFacilitator, selectedMonth)]);
      showToast(`Permanently deleted "${item.name}".`, "info", "Deleted Forever");
    } catch (err) {
      showToast(
        extractApiErrorMessage(err, "Failed to permanently delete facilitator."),
        "error",
        "Delete Failed"
      );
    } finally {
      setDeletingFacilitatorId(null);
    }
  };

  const kpis = data?.kpis || {};
  const facilitators = data?.facilitators || [];
  const branches = data?.branches || [];
  const dailyTrend = data?.dailyTrend || [];

  const filteredBranches = branches.filter((b) => {
    const term = branchSearch.toLowerCase().trim();
    if (!term) return true;
    return (
      b.name.toLowerCase().includes(term) ||
      (b.facilitator?.name || "").toLowerCase().includes(term) ||
      (b.year || "").toLowerCase().includes(term)
    );
  });

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex flex-col items-center justify-center gap-3 text-[var(--subtext)] text-sm">
        <div className="w-8 h-8 border-3 border-[var(--border)] border-t-[var(--primary)] rounded-full animate-spin" />
        <span>Loading Admin Control Tower...</span>
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-6">
        <div
          role="alert"
          className="rounded-3xl border border-rose-500/25 bg-[var(--card)] p-8 text-center max-w-md w-full"
        >
          <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-400 flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[var(--text-heading)] mb-1">
            Failed to load Control Tower
          </h2>
          <p className="text-xs sm:text-sm text-[var(--subtext)] mb-5">{loadError}</p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleLogout}
              className="px-4 py-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] text-xs sm:text-sm font-semibold cursor-pointer"
            >
              Sign Out
            </button>
            <button
              type="button"
              onClick={() => fetchOverview(selectedFacilitator, selectedMonth)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-8 sm:px-6 md:px-10 text-[var(--text)] transition-colors duration-200">
      <div className="max-w-7xl mx-auto">
        {/* TOP HEADER */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-8">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--primary-light)] border border-[var(--primary)]/20 text-[var(--primary)] text-xs font-semibold mb-2">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Read-Only Observer Mode</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-heading)] tracking-tight">
              Organization Control Tower
            </h1>
            <p className="text-xs sm:text-sm text-[var(--subtext)] mt-1">
              Third-person oversight across all facilitators, branches, classes, and attendance analytics.
            </p>
          </div>

          {/* GLOBAL FILTERS & LOGOUT */}
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter by facilitator"
              value={selectedFacilitator}
              onChange={(e) => setSelectedFacilitator(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[var(--card)] border border-[var(--border)] text-xs sm:text-sm text-[var(--text)] focus:outline-none focus:border-[var(--border-focus)] cursor-pointer"
            >
              <option value="">All Facilitators ({facilitators.length})</option>
              {facilitators.map((f) => (
                <option key={f._id} value={f._id}>
                  {f.name} ({f.branchesCount} branches)
                </option>
              ))}
            </select>

            <input
              type="month"
              aria-label="Filter by month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[var(--card)] border border-[var(--border)] text-xs sm:text-sm text-[var(--text)] focus:outline-none focus:border-[var(--border-focus)] cursor-pointer"
              title="Filter by month"
            />

            {selectedMonth && (
              <button
                onClick={() => setSelectedMonth("")}
                className="h-10 px-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-xs font-semibold text-[var(--subtext)] hover:text-[var(--text)] cursor-pointer"
              >
                All Time
              </button>
            )}

            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-400 hover:bg-rose-500/15 text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Admin Sign Out</span>
            </button>
          </div>
        </div>

        {/* 5-CARD KPI STRIP */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-8">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-sm)]">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--subtext)] mb-1">
              <span>Facilitators</span>
              <Users className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="text-2xl font-extrabold text-[var(--text-heading)]">
              {kpis.totalFacilitators || 0}
            </div>
            <div className="text-[11px] text-emerald-400 font-semibold mt-1">
              {kpis.googleConnectedCount || 0} Google Linked
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-sm)]">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--subtext)] mb-1">
              <span>Branches</span>
              <Layers className="w-4 h-4 text-violet-400" />
            </div>
            <div className="text-2xl font-extrabold text-[var(--text-heading)]">
              {kpis.totalBranches || 0}
            </div>
            <div className="text-[11px] text-[var(--subtext)] mt-1">Across workspace</div>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-sm)]">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--subtext)] mb-1">
              <span>Classes</span>
              <BookOpen className="w-4 h-4 text-sky-400" />
            </div>
            <div className="text-2xl font-extrabold text-[var(--text-heading)]">
              {kpis.totalClasses || 0}
            </div>
            <div className="text-[11px] text-[var(--subtext)] mt-1">
              {kpis.totalClasses > 0
                ? Math.round((kpis.totalAttendances || 0) / kpis.totalClasses)
                : 0}{" "}
              avg / class
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-sm)]">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--subtext)] mb-1">
              <span>Unique Students</span>
              <GraduationCap className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-2xl font-extrabold text-[var(--text-heading)]">
              {kpis.totalStudents || 0}
            </div>
            <div className="text-[11px] text-[var(--subtext)] truncate mt-1">
              Top: {kpis.topCollege || "N/A"}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-sm)] col-span-2 sm:col-span-1">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--subtext)] mb-1">
              <span>Org Attendance</span>
              <TrendingUp className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-2xl font-extrabold text-[var(--text-heading)]">
              {kpis.orgAttendanceRate || 0}%
            </div>
            <div className="text-[11px] text-[var(--subtext)] mt-1">Weighted across branches</div>
          </div>
        </div>

        {/* NAVIGATION TABS */}
        <div role="tablist" aria-label="Admin sections" className="flex items-center gap-2 mb-6 flex-wrap">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "overview"}
            onClick={() => setActiveTab("overview")}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              activeTab === "overview"
                ? "bg-[var(--primary)] text-white shadow-sm"
                : "bg-[var(--card)] border border-[var(--border)] text-[var(--subtext)] hover:text-[var(--text)]"
            }`}
          >
            Overview & Facilitators ({facilitators.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "branches"}
            onClick={() => setActiveTab("branches")}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              activeTab === "branches"
                ? "bg-[var(--primary)] text-white shadow-sm"
                : "bg-[var(--card)] border border-[var(--border)] text-[var(--subtext)] hover:text-[var(--text)]"
            }`}
          >
            All Branches Explorer ({branches.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "recycle"}
            onClick={() => setActiveTab("recycle")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              activeTab === "recycle"
                ? "bg-rose-500 text-white shadow-sm"
                : "bg-[var(--card)] border border-[var(--border)] text-[var(--subtext)] hover:text-[var(--text)]"
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Recycle Bin ({kpis.recycleBinCount || 0})</span>
          </button>
        </div>

        {/* TAB 1: OVERVIEW & FACILITATORS */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {/* 2-COL CHARTS */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-[var(--shadow-sm)]">
                <h3 className="text-sm font-bold text-[var(--text-heading)] mb-4">
                  Org-Wide Daily Attendance Velocity
                </h3>
                {dailyTrend.length === 0 ? (
                  <div className="h-56 flex items-center justify-center text-xs text-[var(--subtext)]">
                    No attendance activity in selected range.
                  </div>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={dailyTrend}>
                        <defs>
                          <linearGradient id="adminTrendFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--subtext)" }} />
                        <YAxis tick={{ fontSize: 11, fill: "var(--subtext)" }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "var(--card)",
                            borderColor: "var(--border)",
                            color: "var(--text)",
                            borderRadius: "12px",
                            fontSize: "12px",
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="joins"
                          stroke="#6366f1"
                          strokeWidth={2.5}
                          fill="url(#adminTrendFill)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* TOP BRANCHES BULLET LIST */}
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-[var(--shadow-sm)]">
                <h3 className="text-sm font-bold text-[var(--text-heading)] mb-4">
                  Branch Attendance Health
                </h3>
                <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                  {branches.slice(0, 8).map((b) => (
                    <div
                      key={b._id}
                      role="button"
                      tabIndex={0}
                      onClick={() => navigate(`/admin/branches/${b._id}`)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          navigate(`/admin/branches/${b._id}`);
                        }
                      }}
                      className="p-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] hover:border-[var(--border-focus)] cursor-pointer transition-colors"
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-[var(--text)] mb-1">
                        <span className="truncate">{b.name}</span>
                        <span>{b.avgRate}%</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[var(--border)] overflow-hidden mb-1">
                        <div
                          className={`h-full rounded-full ${
                            b.avgRate >= 80
                              ? "bg-emerald-500"
                              : b.avgRate >= 50
                              ? "bg-amber-500"
                              : "bg-rose-500"
                          }`}
                          style={{ width: `${b.avgRate}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[var(--subtext)]">
                        <span>{b.facilitator?.name}</span>
                        <span>
                          {b.classesCount} classes • {b.studentsCount} students
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* FACILITATORS TABLE */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-[var(--shadow-sm)]">
              <h3 className="text-base font-bold text-[var(--text-heading)] mb-4">
                All Facilitators ({facilitators.length})
              </h3>
              <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                <table className="w-full min-w-[700px] border-collapse text-left">
                  <thead>
                    <tr className="bg-[var(--primary-light)] text-[var(--primary)] text-xs font-bold uppercase tracking-wider">
                      <th className="px-4 py-3">Facilitator</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Google</th>
                      <th className="px-4 py-3">Branches</th>
                      <th className="px-4 py-3">Classes</th>
                      <th className="px-4 py-3">Total Joins</th>
                      <th className="px-4 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] text-xs sm:text-sm">
                    {facilitators.map((f) => (
                      <tr key={f._id} className="hover:bg-[var(--bg-secondary)] transition-colors">
                        <td className="px-4 py-3 font-bold text-[var(--text-heading)]">{f.name}</td>
                        <td className="px-4 py-3 text-[var(--subtext)]">{f.email}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              f.googleConnected
                                ? "bg-emerald-500/15 text-emerald-400"
                                : "bg-amber-500/15 text-amber-400"
                            }`}
                          >
                            {f.googleConnected ? "Connected" : "Not Linked"}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-semibold">{f.branchesCount}</td>
                        <td className="px-4 py-3 font-semibold">{f.classesCount}</td>
                        <td className="px-4 py-3 font-semibold">{f.totalAttendances}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <button
                              onClick={() => {
                                setSelectedFacilitator(f._id);
                                setActiveTab("branches");
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                            >
                              <span>View Branches</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${f.name} to Recycle Bin`}
                              onClick={() => handleDeleteFacilitator(f)}
                              disabled={deletingFacilitatorId === f._id}
                              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50"
                              title="Delete Facilitator"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ALL BRANCHES EXPLORER */}
        {activeTab === "branches" && (
          <div className="space-y-5">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
              <input
                type="text"
                aria-label="Search branches by name, facilitator, or year"
                placeholder="Search branches by name, facilitator, or year..."
                value={branchSearch}
                onChange={(e) => setBranchSearch(e.target.value)}
                className="w-full h-11 pl-10 pr-4 text-xs sm:text-sm bg-[var(--card)] border border-[var(--border)] rounded-2xl text-[var(--text)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--border-focus)]"
              />
            </div>

            {filteredBranches.length === 0 ? (
              <div className="p-10 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--card)] text-center text-xs text-[var(--subtext)]">
                No branches match the current filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredBranches.map((b) => (
                  <div
                    key={b._id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--card)] hover:border-[var(--border-focus)] p-5 shadow-[var(--shadow-sm)] flex flex-col justify-between transition-all"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--primary-light)] text-[var(--primary)] text-[11px] font-bold">
                          <Users className="w-3 h-3" />
                          <span>{b.facilitator?.name || "Facilitator"}</span>
                        </span>
                        {isSafeHttpUrl(b.sheetUrl) && (
                          <a
                            href={b.sheetUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:underline"
                          >
                            <span>Sheet</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      <h3 className="font-bold text-base text-[var(--text-heading)] truncate">
                        {b.name}
                      </h3>
                      <div className="inline-flex items-center gap-1 text-[11px] text-[var(--subtext)] mt-1">
                        <Calendar className="w-3 h-3" />
                        <span>{b.year || "Academic Batch"}</span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 mt-4 p-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-center">
                        <div>
                          <div className="text-sm font-extrabold text-[var(--text-heading)]">
                            {b.classesCount}
                          </div>
                          <div className="text-[10px] text-[var(--subtext)]">Classes</div>
                        </div>
                        <div>
                          <div className="text-sm font-extrabold text-[var(--text-heading)]">
                            {b.studentsCount}
                          </div>
                          <div className="text-[10px] text-[var(--subtext)]">Students</div>
                        </div>
                        <div>
                          <div className="text-sm font-extrabold text-[var(--text-heading)]">
                            {b.avgRate}%
                          </div>
                          <div className="text-[10px] text-[var(--subtext)]">Avg Rate</div>
                        </div>
                      </div>
                    </div>

                    <div className="pt-4 mt-4 border-t border-[var(--border)] flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--subtext)]">
                        <Video className="w-3.5 h-3.5 text-amber-400" />
                        <span>{b.recordingsCount} recordings</span>
                      </span>

                      <button
                        onClick={() => navigate(`/admin/branches/${b._id}`)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold cursor-pointer"
                      >
                        <BarChart3 className="w-3.5 h-3.5" />
                        <span>Inspect Analytics</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: RECYCLE BIN */}
        {activeTab === "recycle" && (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-[var(--shadow-sm)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-bold text-[var(--text-heading)]">
                  Recycle Bin (14-Day Auto-Purge)
                </h3>
                <p className="text-xs text-[var(--subtext)]">
                  Deleted facilitators and all of their branches are held here for 14 days before permanent removal.
                </p>
              </div>
            </div>

            {recycleLoading ? (
              <div className="py-10 text-center text-xs text-[var(--subtext)]">
                Loading recycle bin...
              </div>
            ) : recycleError ? (
              <div
                role="alert"
                className="py-8 px-4 text-center text-xs text-rose-400 border border-rose-500/25 rounded-xl bg-rose-500/5"
              >
                <p className="mb-3">{recycleError}</p>
                <button
                  type="button"
                  onClick={fetchRecycleBin}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            ) : recycleItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--subtext)] border border-dashed border-[var(--border)] rounded-xl">
                Recycle bin is empty.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                <table className="w-full min-w-[650px] border-collapse text-left">
                  <thead>
                    <tr className="bg-[var(--primary-light)] text-[var(--primary)] text-xs font-bold uppercase tracking-wider">
                      <th className="px-4 py-3">Facilitator</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Branches</th>
                      <th className="px-4 py-3">Auto-Purge In</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] text-xs sm:text-sm">
                    {recycleItems.map((item) => (
                      <tr key={item._id} className="hover:bg-[var(--bg-secondary)]">
                        <td className="px-4 py-3 font-bold text-[var(--text-heading)]">{item.name}</td>
                        <td className="px-4 py-3 text-[var(--subtext)]">{item.email}</td>
                        <td className="px-4 py-3">
                          <span className="font-semibold">{item.branchesCount}</span>
                          {item.branchNames?.length > 0 && (
                            <span className="text-[11px] text-[var(--subtext)] ml-1.5">
                              ({item.branchNames.slice(0, 2).join(", ")}
                              {item.branchNames.length > 2 ? ", ..." : ""})
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-400">
                            {item.daysRemaining} {item.daysRemaining === 1 ? "day" : "days"} left
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleRestoreFacilitator(item)}
                              disabled={deletingFacilitatorId === item._id}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Restore</span>
                            </button>
                            <button
                              onClick={() => handlePermanentDelete(item)}
                              disabled={deletingFacilitatorId === item._id}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete Forever</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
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
    </div>
  );
}

export default AdminDashboard;
