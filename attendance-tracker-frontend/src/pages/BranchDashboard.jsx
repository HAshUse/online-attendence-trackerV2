import { useEffect, useState, useCallback } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { extractApiErrorMessage } from "../utils/dateTimeHelpers";
import {
  ChevronRight,
  TrendingUp,
  Building2,
  BookOpen,
  Users,
  Zap,
  Flame,
  Calendar,
  BarChart3,
  AlertCircle,
  RefreshCw,
  Download,
  GraduationCap,
  Layers,
} from "lucide-react";
import API from "../services/api";
import Toast from "../components/Toast";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  XAxis,
  YAxis,
  CartesianGrid,
  BarChart,
  Bar,
  LineChart,
  Line,
} from "recharts";

const COLORS = ["#6366f1", "#22c55e", "#f97316", "#ef4444", "#14b8a6", "#eab308", "#8b5cf6", "#ec4899"];

/* Custom Tooltip for College Donut Chart */
function CustomPieTooltip({ active, payload, total }) {
  if (active && payload && payload.length) {
    const d = payload[0];
    const pct = total ? ((d.value / total) * 100).toFixed(1) : 0;
    return (
      <div className="bg-[var(--card)] border border-[var(--border)] p-3 rounded-xl shadow-2xl backdrop-blur-md min-w-[150px]">
        <p className="text-xs font-bold text-[var(--text)] mb-1.5 truncate border-b border-[var(--border)] pb-1">
          {d.name}
        </p>
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="text-[var(--subtext)]">Enrolled:</span>
          <span className="font-extrabold text-[var(--text)]">{d.value}</span>
        </div>
        <div className="flex items-center justify-between gap-3 text-xs mt-1">
          <span className="text-[var(--subtext)]">Share:</span>
          <span className="font-extrabold text-emerald-400">{pct}%</span>
        </div>
      </div>
    );
  }
  return null;
}

/* Custom Tooltip for Month-wise Bar Chart */
function CustomMonthlyTooltip({ active, payload, label }) {
  if (active && payload && payload.length) {
    const classTitle = payload[0]?.payload?.className;
    const headerText = classTitle ? `${classTitle} (${label})` : label;
    return (
      <div className="bg-[var(--card)] border border-[var(--border)] p-3.5 rounded-2xl shadow-2xl backdrop-blur-md min-w-[180px]">
        <p className="text-xs font-bold text-[var(--text)] mb-2.5 flex items-center gap-1.5 border-b border-[var(--border)] pb-2">
          <Calendar className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          <span className="truncate">{headerText}</span>
        </p>
        <div className="space-y-2">
          {payload.map((entry, idx) => (
            <div key={idx} className="flex items-center justify-between text-xs gap-3">
              <div className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color }}
                />
                <span className="text-[var(--subtext)]">{entry.name}:</span>
              </div>
              <span className="font-extrabold text-[var(--text)] text-sm">
                {entry.value}
              </span>
            </div>
          ))}
          {payload[0]?.payload?.classesCount !== undefined && (
            <div className="flex items-center justify-between text-xs gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-[#22c55e]" />
                <span className="text-[var(--subtext)]">Classes Conducted:</span>
              </div>
              <span className="font-extrabold text-[var(--text)] text-sm">
                {payload[0].payload.classesCount}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }
  return null;
}

/* Custom Tooltip for Branch Comparison Chart */
function CustomBranchTooltip({ active, payload }) {
  if (active && payload && payload.length) {
    const b = payload[0]?.payload;
    if (!b) return null;
    return (
      <div className="bg-[var(--card)] border border-[var(--border)] p-3.5 rounded-2xl shadow-2xl backdrop-blur-md min-w-[200px]">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-2 mb-2">
          <span className="text-xs font-bold text-[var(--text)] truncate">{b.branchName}</span>
          {b.isCurrent && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
              Current
            </span>
          )}
        </div>
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--subtext)]">Total Students:</span>
            <span className="font-extrabold text-indigo-400">{b.totalStudents}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--subtext)]">Avg / Class:</span>
            <span className="font-extrabold text-emerald-400">{b.avgClassAttendance}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[var(--subtext)]">Classes Conducted:</span>
            <span className="font-extrabold text-[var(--text)]">{b.totalClasses}</span>
          </div>
        </div>
      </div>
    );
  }
  return null;
}

function BranchDashboard() {
  const { branchId } = useParams();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [activeTab, setActiveTab] = useState("overview"); // "overview" | "monthly" | "students" | "branches"

  // Student filter controls
  const [studentSearch, setStudentSearch] = useState("");
  const [selectedCollegeFilter, setSelectedCollegeFilter] = useState("ALL");
  const [selectedTierFilter, setSelectedTierFilter] = useState("ALL");
  const [selectedMonthFilter, setSelectedMonthFilter] = useState("");
  const [branchMetric, setBranchMetric] = useState("totalStudents");
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (message, type = "info", title = "") => {
    setToast({ message, type, title, id: Date.now() });
  };

  const handleExtractAttendance = async () => {
    try {
      setExporting(true);
      const query = selectedMonthFilter ? `?month=${selectedMonthFilter}` : "";
      const res = await API.get(
        `/attendance/overall/export/${branchId}${query}`,
        { responseType: "blob", timeout: 60000 }
      );
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href = url;
      const suffix = selectedMonthFilter || "all";
      link.setAttribute("download", `${data?.branchName || "branch"}_${suffix}_attendance.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      showToast("Attendance register downloaded.", "success", "Extract Complete");
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to extract attendance."), "error");
    } finally {
      setExporting(false);
    }
  };

  /* ================= FETCH ANALYTICS ================= */
  const fetchAnalytics = useCallback(async (monthQuery = "") => {
    try {
      setLoading(true);
      setLoadError("");
      const url = `/branches/${branchId}/analytics${monthQuery ? `?month=${monthQuery}` : ""}`;
      const res = await API.get(url);

      setData({
        isAllBranches: Boolean(res.data.isAllBranches),
        branchName: res.data.branchName || "Branch",
        branchYear: res.data.branchYear || "",
        totalClasses: res.data.totalClasses || 0,
        totalStudents: res.data.totalStudents || 0,
        totalJoinings: res.data.totalJoinings || 0,
        collegeStats: res.data.collegeStats || [],
        topCollege: res.data.topCollege || null,
        mostActiveClass: res.data.mostActiveClass || null,
        mostActiveClassCount: res.data.mostActiveClassCount ?? 0,
        dailyTrend: res.data.dailyTrend || [],
        classStats: res.data.classStats || [],
        monthlyStats: res.data.monthlyStats || [],
        studentAnalytics: res.data.studentAnalytics || [],
        branchComparison: res.data.branchComparison || [],
      });
    } catch (err) {
      setLoadError(extractApiErrorMessage(err, "Failed to load branch analytics."));
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  useEffect(() => {
    if (branchId) fetchAnalytics(selectedMonthFilter);
  }, [branchId, selectedMonthFilter, fetchAnalytics]);

  if (loading && !data) {
    return (
      <div className="p-5 sm:p-8 bg-[var(--bg)] min-h-screen text-[var(--text)] transition-colors duration-200">
        <div className="flex flex-col items-center justify-center min-h-[50vh] gap-3.5 text-[var(--subtext)]">
          <div className="w-9 h-9 border-3 border-[var(--border)] border-t-[var(--primary)] rounded-full animate-spin"></div>
          <p>Loading analytics data...</p>
        </div>
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="p-5 sm:p-8 bg-[var(--bg)] min-h-screen text-[var(--text)] transition-colors duration-200 flex items-center justify-center">
        <div
          role="alert"
          className="rounded-3xl border border-rose-500/25 bg-[var(--card)] p-8 text-center max-w-md w-full"
        >
          <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-400 flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[var(--text)] mb-1">
            Could not load analytics
          </h2>
          <p className="text-xs sm:text-sm text-[var(--subtext)] mb-5">{loadError}</p>
          <button
            type="button"
            onClick={() => fetchAnalytics(selectedMonthFilter)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-5 sm:p-8 bg-[var(--bg)] min-h-screen text-[var(--text)] transition-colors duration-200">
        <h2 className="text-xl font-bold text-center mt-12">No analytics data found</h2>
      </div>
    );
  }

  const hasCollegeData = data.collegeStats && data.collegeStats.length > 0;
  const hasDailyData = data.dailyTrend && data.dailyTrend.length > 0;
  const hasStudentData = data.studentAnalytics && data.studentAnalytics.length > 0;
  const totalCollegeStudents = data.collegeStats.reduce((acc, curr) => acc + (curr.students || 0), 0) || 1;

  // Filter students based on search and dropdowns
  const filteredStudents = (data.studentAnalytics || []).filter((s) => {
    const term = studentSearch.toLowerCase().trim();
    const matchesSearch =
      !term ||
      s.fullName.toLowerCase().includes(term) ||
      s.email.toLowerCase().includes(term) ||
      s.college.toLowerCase().includes(term);

    const matchesCollege = selectedCollegeFilter === "ALL" || s.college === selectedCollegeFilter;
    const matchesTier = selectedTierFilter === "ALL" || s.tier === selectedTierFilter;

    return matchesSearch && matchesCollege && matchesTier;
  });

  return (
    <div className="p-5 sm:p-8 bg-[var(--bg)] min-h-screen text-[var(--text)] transition-colors duration-200">
      {/* BREADCRUMB */}
      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--subtext)] mb-4">
        <Link to="/branches" className="hover:text-[var(--primary)] transition-colors">
          Branches
        </Link>
        <ChevronRight className="w-3.5 h-3.5" />
        {data.isAllBranches ? (
          <span className="text-[var(--subtext)]">All Branches</span>
        ) : (
          <Link to={`/dashboard/${branchId}`} className="hover:text-[var(--primary)] transition-colors">
            {data.branchName}
          </Link>
        )}
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-[var(--text)]">Analytics Suite</span>
      </div>

      {/* HEADER */}
      <div className="flex items-start sm:items-center justify-between mb-6 gap-4 flex-col lg:flex-row flex-wrap">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-2xl sm:text-[26px] font-extrabold text-[var(--text)] tracking-tight m-0">
              {data.isAllBranches ? "All Branches Analytics" : `${data.branchName} Analytics`}
            </h2>
            {data.branchYear && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[var(--primary-light)] text-[var(--primary)] border border-indigo-500/20">
                {data.branchYear}
              </span>
            )}
          </div>
          <p className="text-[13px] text-[var(--subtext)] mt-1">
            {data.isAllBranches
              ? "Aggregated attendance trends, student engagement, and branch-level performance across your workspace"
              : "Month-wise attendance trends, student metrics, and cross-branch analytics"}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* BRANCH SCOPE SELECTOR */}
          <div className="relative flex items-center">
            <Layers
              className="w-3.5 h-3.5 text-[var(--primary)] absolute left-3 pointer-events-none"
              aria-hidden="true"
            />
            <select
              aria-label="Select branch analytics scope"
              value={branchId}
              onChange={(e) => {
                setSelectedCollegeFilter("ALL");
                navigate(`/branches/analytics/${e.target.value}`);
              }}
              className="pl-8 pr-8 py-2 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:border-[var(--border-focus)] text-xs font-semibold text-[var(--text)] outline-none cursor-pointer transition-colors"
            >
              <option value="all">
                All Branches ({data.branchComparison?.length || 0})
              </option>
              {[...(data.branchComparison || [])]
                .sort((a, b) => a.branchName.localeCompare(b.branchName))
                .map((b) => (
                  <option key={b.branchId} value={b.branchId}>
                    {b.branchName}{b.year ? ` (${b.year})` : ""}
                  </option>
                ))}
            </select>
          </div>

          {!data.isAllBranches && (
            <>
              <button
                type="button"
                disabled={exporting}
                className="py-2 px-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 text-xs font-semibold cursor-pointer transition-all inline-flex items-center gap-1.5 disabled:opacity-50"
                onClick={handleExtractAttendance}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{exporting ? "Extracting..." : "Extract Attendance"}</span>
              </button>

              <button
                type="button"
                className="py-2 px-4 rounded-xl cursor-pointer font-semibold text-xs sm:text-sm transition-all duration-200 inline-flex items-center gap-1.5 bg-gradient-to-br from-[var(--primary)] to-purple-600 text-white shadow-md hover:-translate-y-0.5"
                onClick={() => navigate(`/dashboard/${branchId}`)}
              >
                Manage Classes →
              </button>
            </>
          )}
        </div>
      </div>

      {/* TOP STATS CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-4 mb-6">
        <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] p-4 shadow-sm flex items-center gap-3.5 hover:border-[var(--border-focus)] transition-all">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 bg-indigo-500/15 border border-indigo-500/25 text-indigo-400">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-[11px] font-bold text-[var(--subtext)] uppercase tracking-wider mb-0.5">Classes</h3>
            <p className="text-xl font-black text-[var(--text)] m-0">{data.totalClasses}</p>
          </div>
        </div>

        <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] p-4 shadow-sm flex items-center gap-3.5 hover:border-[var(--border-focus)] transition-all">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 bg-emerald-500/15 border border-emerald-500/25 text-emerald-400">
            <Users className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-[11px] font-bold text-[var(--subtext)] uppercase tracking-wider mb-0.5">Students</h3>
            <p className="text-xl font-black text-[var(--text)] m-0">{data.totalStudents}</p>
          </div>
        </div>

        <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] p-4 shadow-sm flex items-center gap-3.5 hover:border-[var(--border-focus)] transition-all">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 bg-amber-500/15 border border-amber-500/25 text-amber-400">
            <Zap className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-[11px] font-bold text-[var(--subtext)] uppercase tracking-wider mb-0.5">Avg / Class</h3>
            <p className="text-xl font-black text-[var(--text)] m-0">
              {data.totalClasses > 0 ? Math.round(data.totalJoinings / data.totalClasses) : 0}
            </p>
          </div>
        </div>

        <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] p-4 shadow-sm flex items-center gap-3.5 hover:border-[var(--border-focus)] transition-all">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 bg-cyan-500/15 border border-cyan-500/25 text-cyan-400">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-[11px] font-bold text-[var(--subtext)] uppercase tracking-wider mb-0.5">Top College</h3>
            <p className="text-xs font-bold text-[var(--text)] m-0 truncate">{data.topCollege || "No Data"}</p>
          </div>
        </div>

        <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] p-4 shadow-sm flex items-center gap-3.5 hover:border-[var(--border-focus)] transition-all">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 bg-purple-500/15 border border-purple-500/25 text-purple-400">
            <Flame className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-[11px] font-bold text-[var(--subtext)] uppercase tracking-wider mb-0.5">Active Class</h3>
            <p className="text-xl font-black text-[var(--text)] m-0" title={data.mostActiveClass || undefined}>
              {data.mostActiveClassCount > 0 ? `${data.mostActiveClassCount} Students` : "No Activity"}
            </p>
          </div>
        </div>
      </div>

      {/* NAVIGATION TABS */}
      <div
        role="tablist"
        aria-label="Branch analytics sections"
        className="flex items-center gap-2 mb-6 border-b border-[var(--border)] pb-2 overflow-x-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "overview"}
          className={`py-2 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer border-0 inline-flex items-center gap-2 whitespace-nowrap ${activeTab === "overview"
            ? "bg-[var(--primary)] text-white shadow-md shadow-indigo-500/25"
            : "bg-transparent text-[var(--subtext)] hover:text-[var(--text)] hover:bg-[var(--card)]"
            }`}
          onClick={() => setActiveTab("overview")}
        >
          <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Overview & Trends</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "monthly"}
          className={`py-2 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer border-0 inline-flex items-center gap-2 whitespace-nowrap ${activeTab === "monthly"
            ? "bg-[var(--primary)] text-white shadow-md shadow-indigo-500/25"
            : "bg-transparent text-[var(--subtext)] hover:text-[var(--text)] hover:bg-[var(--card)]"
            }`}
          onClick={() => setActiveTab("monthly")}
        >
          <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Month-wise Analysis</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "students"}
          className={`py-2 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer border-0 inline-flex items-center gap-2 whitespace-nowrap ${activeTab === "students"
            ? "bg-[var(--primary)] text-white shadow-md shadow-indigo-500/25"
            : "bg-transparent text-[var(--subtext)] hover:text-[var(--text)] hover:bg-[var(--card)]"
            }`}
          onClick={() => setActiveTab("students")}
        >
          <GraduationCap className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Student-wise Analytics ({data.studentAnalytics?.length || 0})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "branches"}
          className={`py-2 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer border-0 inline-flex items-center gap-2 whitespace-nowrap ${activeTab === "branches"
            ? "bg-[var(--primary)] text-white shadow-md shadow-indigo-500/25"
            : "bg-transparent text-[var(--subtext)] hover:text-[var(--text)] hover:bg-[var(--card)]"
            }`}
          onClick={() => setActiveTab("branches")}
        >
          <Building2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Branch-wise Comparison ({data.branchComparison?.length || 0})</span>
        </button>
      </div>

      {/* ================= TAB 1: OVERVIEW & TRENDS ================= */}
      {activeTab === "overview" && (
        <div className="flex flex-col gap-6 animate-[fadeIn_0.2s_ease-out]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* DAILY ATTENDANCE AREA CHART */}
            <div className="bg-[var(--card)] rounded-3xl border border-[var(--border)] p-5 sm:p-6 shadow-sm lg:col-span-7 flex flex-col justify-between hover:border-[var(--border-focus)]/50 transition-all">
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-[var(--text)] m-0 tracking-tight">
                      Daily Attendance Velocity
                    </h3>
                    <p className="text-[11px] sm:text-xs text-[var(--subtext)] m-0 mt-0.5">
                      Session-by-session student check-ins over time
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-500/10 border border-indigo-500/25 text-indigo-400">
                    <span className="w-2 h-2 rounded-full bg-[#6366f1]" />
                    {data.totalJoinings} Students Joined
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/10 border border-emerald-500/25 text-emerald-400">
                    <span className="w-2 h-2 rounded-full bg-[#22c55e]" />
                    {data.totalClasses} Classes
                  </span>
                </div>
              </div>

              {!hasDailyData ? (
                <div className="py-20 text-center text-[var(--subtext)] text-sm flex flex-col items-center gap-2">
                  <TrendingUp className="w-8 h-8 opacity-40 text-indigo-400" />
                  <p>No daily attendance activity recorded yet</p>
                </div>
              ) : (
                <div className="w-full flex-1 flex items-end pt-2">
                  <ResponsiveContainer width="100%" height={290}>
                    <BarChart data={data.dailyTrend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis
                        dataKey="date"
                        stroke="var(--subtext)"
                        fontSize={11}
                        tickLine={false}
                        axisLine={{ stroke: "var(--border)" }}
                      />
                      <YAxis
                        stroke="var(--subtext)"
                        fontSize={11}
                        tickLine={false}
                        axisLine={false}
                        allowDecimals={false}
                      />
                      <Tooltip cursor={false} content={<CustomMonthlyTooltip />} />
                      <Bar
                        dataKey="joins"
                        name="Students Joined"
                        fill="#6366f1"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* COLLEGE DONUT & BREAKDOWN */}
            <div className="bg-[var(--card)] rounded-3xl border border-[var(--border)] p-5 sm:p-6 shadow-sm lg:col-span-5 flex flex-col justify-between hover:border-[var(--border-focus)]/50 transition-all">
              <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-[var(--text)] m-0 tracking-tight">
                      Student College Share
                    </h3>
                    <p className="text-[11px] sm:text-xs text-[var(--subtext)] m-0 mt-0.5">
                      Representation across enrolled colleges
                    </p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-500/10 border border-amber-500/25 text-amber-400">
                  {data.collegeStats.length} {data.collegeStats.length === 1 ? "College" : "Colleges"}
                </span>
              </div>

              {!hasCollegeData ? (
                <div className="py-20 text-center text-[var(--subtext)] text-sm flex flex-col items-center gap-2">
                  <Building2 className="w-8 h-8 opacity-40 text-amber-400" />
                  <p>No college distribution data available</p>
                </div>
              ) : (
                <div className="flex flex-col gap-4 flex-1 justify-between">
                  {/* Clean Donut with Centered KPI */}
                  <div className="relative w-full h-[185px] flex items-center justify-center">
                    <ResponsiveContainer width="100%" height={185}>
                      <PieChart>
                        <Pie
                          data={data.collegeStats}
                          dataKey="students"
                          nameKey="college"
                          cx="50%"
                          cy="50%"
                          innerRadius={56}
                          outerRadius={78}
                          paddingAngle={data.collegeStats.length > 1 ? 4 : 0}
                          stroke="var(--card)"
                          strokeWidth={3}
                        >
                          {data.collegeStats.map((entry, index) => (
                            <Cell key={index} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip content={<CustomPieTooltip total={totalCollegeStudents} />} />
                      </PieChart>
                    </ResponsiveContainer>
                    {/* Centered Metric in Donut Hole */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-2xl font-black text-[var(--text)] tracking-tight leading-none">
                        {totalCollegeStudents}
                      </span>
                      <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--subtext)] mt-1">
                        Students
                      </span>
                    </div>
                  </div>

                  {/* Integrated College Breakdown Cards */}
                  <div className="space-y-2 max-h-[145px] overflow-y-auto pr-1">
                    {data.collegeStats.map((item, idx) => {
                      const color = COLORS[idx % COLORS.length];
                      const pct = ((item.students / totalCollegeStudents) * 100).toFixed(0);
                      return (
                        <div
                          key={idx}
                          className="p-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] hover:border-indigo-500/30 transition-all flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <span
                              className="w-3 h-3 rounded-full shrink-0 shadow-sm"
                              style={{ backgroundColor: color }}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="font-bold text-[var(--text)] truncate m-0" title={item.college}>
                                {item.college}
                              </p>
                              {/* Inline mini progress bar */}
                              <div className="w-full bg-[var(--bg)] h-1 rounded-full mt-1 overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-500"
                                  style={{ width: `${pct}%`, backgroundColor: color }}
                                />
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-extrabold text-[var(--text)]">
                              {item.students}
                            </span>
                            <span className="text-[11px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                              {pct}%
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* COLLEGE BREAKDOWN TABLE */}
          <div className="bg-[var(--card)] rounded-3xl border border-[var(--border)] shadow-sm overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[var(--border)] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Building2 className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm sm:text-base font-bold text-[var(--text)] m-0">
                  College Distribution Summary
                </h3>
              </div>
              <span className="text-xs font-semibold text-[var(--subtext)] bg-[var(--bg-secondary)] px-2.5 py-1 rounded-full border border-[var(--border)]">
                {data.collegeStats.length} colleges enrolled
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[500px]">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                    <th className="py-3 px-5 text-xs font-bold text-[var(--subtext)] text-left uppercase tracking-wider">
                      College / Institution
                    </th>
                    <th className="py-3 px-5 text-xs font-bold text-[var(--subtext)] text-right uppercase tracking-wider">
                      Unique Students
                    </th>
                    <th className="py-3 px-5 text-xs font-bold text-[var(--subtext)] text-right uppercase tracking-wider">
                      Branch Share
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {data.collegeStats.map((item, idx) => {
                    const percent = ((item.students / totalCollegeStudents) * 100).toFixed(1);
                    const color = COLORS[idx % COLORS.length];
                    return (
                      <tr key={idx} className="hover:bg-[var(--card-hover)] transition-colors">
                        <td className="py-3.5 px-5 text-xs sm:text-sm font-semibold text-[var(--text)]">
                          <div className="flex items-center gap-2.5">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                            <span>{item.college}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-xs sm:text-sm font-extrabold text-right text-[var(--text)]">
                          {item.students}
                        </td>
                        <td className="py-3.5 px-5 text-xs sm:text-sm text-right">
                          <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                            {percent}%
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: MONTH-WISE ATTENDANCE ANALYSIS ================= */}
      {activeTab === "monthly" && (
        <div className="flex flex-col gap-6 animate-[fadeIn_0.2s_ease-out]">
          {/* MONTHLY SUMMARY METRICS */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] p-4 shadow-sm">
              <span className="text-xs text-[var(--subtext)] font-semibold uppercase">Total Active Months</span>
              <p className="text-2xl font-extrabold text-[var(--text)] mt-1 m-0">{data.monthlyStats?.length || 0}</p>
            </div>
            <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] p-4 shadow-sm">
              <span className="text-xs text-[var(--subtext)] font-semibold uppercase">Avg Attendance / Class</span>
              <p className="text-2xl font-extrabold text-[var(--primary)] mt-1 m-0">
                {data.totalClasses > 0 ? Math.round(data.totalJoinings / data.totalClasses) : 0}
              </p>
            </div>
            <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] p-4 shadow-sm">
              <span className="text-xs text-[var(--subtext)] font-semibold uppercase">Peak Month</span>
              <p className="text-base font-bold text-emerald-500 mt-1 m-0">
                {data.monthlyStats?.length > 0
                  ? [...data.monthlyStats].sort((a, b) => b.totalJoinings - a.totalJoinings)[0]?.monthLabel
                  : "N/A"}
              </p>
            </div>
          </div>

          {/* MONTHLY COMPARISON BAR CHART */}
          <div className="bg-[var(--card)] rounded-3xl border border-[var(--border)] p-5 sm:p-6 shadow-sm hover:border-[var(--border-focus)]/50 transition-all">
            <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-[var(--text)] m-0 tracking-tight">
                    Class-wise Student Attendance
                  </h3>
                  <p className="text-[11px] sm:text-xs text-[var(--subtext)] m-0 mt-0.5">
                    Number of students joined across each scheduled class
                  </p>
                </div>
              </div>

              {/* Chart Legend with pills */}
              <div className="flex items-center gap-3 text-xs">
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 font-semibold">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#6366f1]" />
                  <span>Students Joined</span>
                </div>
              </div>
            </div>

            {data.classStats.length === 0 ? (
              <div className="py-20 text-center text-[var(--subtext)] text-sm flex flex-col items-center gap-2">
                <TrendingUp className="w-8 h-8 opacity-40 text-indigo-400" />
                <p>No class attendance data recorded yet</p>
              </div>
            ) : (
              <div className="w-full pt-2">
                <ResponsiveContainer width="100%" height={320}>
                  <LineChart
                    data={data.classStats}
                    margin={{ top: 20, right: 20, left: 10, bottom: 26 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis
                      dataKey="date"
                      stroke="var(--subtext)"
                      fontSize={11}
                      tickLine={false}
                      axisLine={{ stroke: "var(--border)" }}
                      label={{
                        value: "Classes",
                        position: "insideBottom",
                        offset: -16,
                        fill: "var(--subtext)",
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    />
                    <YAxis
                      stroke="var(--subtext)"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                      label={{
                        value: "No. of Students",
                        angle: -90,
                        position: "insideLeft",
                        fill: "var(--subtext)",
                        fontSize: 11,
                        fontWeight: 600,
                        style: { textAnchor: "middle" },
                      }}
                    />
                    <Tooltip content={<CustomMonthlyTooltip />} />
                    <Line
                      type="monotone"
                      dataKey="students"
                      name="Students"
                      stroke="#6366f1"
                      strokeWidth={3}
                      dot={{ fill: "var(--card)", stroke: "#6366f1", strokeWidth: 2, r: 4 }}
                      activeDot={{ fill: "#6366f1", stroke: "var(--card)", strokeWidth: 2, r: 6 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* MONTHLY BREAKDOWN TABLE */}
          <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] shadow-sm overflow-hidden">
            <div className="p-4 border-b border-[var(--border)] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-indigo-400" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[var(--text)] m-0">Month-by-Month Attendance Register</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[650px]">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                    <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-left">Month</th>
                    <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-right">Classes</th>
                    <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-right">Attendances</th>
                    <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-right">Unique Students</th>
                    <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-right">Avg / Class</th>
                    <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-right">Meet Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {data.monthlyStats.map((m, idx) => (
                    <tr key={idx} className="hover:bg-[var(--card-hover)] transition-colors">
                      <td className="py-3 px-4 text-xs sm:text-sm font-semibold text-[var(--text)]">
                        {m.monthLabel}
                      </td>
                      <td className="py-3 px-4 text-xs sm:text-sm font-bold text-right text-[var(--text)]">
                        {m.classesCount}
                      </td>
                      <td className="py-3 px-4 text-xs sm:text-sm font-bold text-right text-[var(--primary)]">
                        {m.totalJoinings}
                      </td>
                      <td className="py-3 px-4 text-xs sm:text-sm text-right text-[var(--text)]">
                        {m.uniqueStudents}
                      </td>
                      <td className="py-3 px-4 text-xs sm:text-sm font-semibold text-right text-emerald-500">
                        {m.avgAttendance}
                      </td>
                      <td className="py-3 px-4 text-xs sm:text-sm text-right text-[var(--subtext)]">
                        {m.totalDurationMins > 0 ? `${m.totalDurationMins}m` : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 3: STUDENT-WISE ANALYTICS ================= */}
      {activeTab === "students" && (
        <div className="flex flex-col gap-5 animate-[fadeIn_0.2s_ease-out]">
          {/* CONTROLS: SEARCH & FILTERS */}
          <div className="bg-[var(--card)] p-4 rounded-2xl border border-[var(--border)] shadow-sm flex flex-col sm:flex-row gap-3 items-center justify-between flex-wrap">
            <div className="flex-1 w-full sm:w-auto min-w-[220px]">
              <input
                type="text"
                aria-label="Search student name, email, or college"
                placeholder="🔍 Search student name, email, or college..."
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                className="w-full py-2 px-3 border border-[var(--border)] rounded-xl text-xs sm:text-sm bg-[var(--bg)] text-[var(--text)] outline-none focus:border-[var(--primary)]"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
              {/* College Filter */}
              <select
                aria-label="Filter by college"
                value={selectedCollegeFilter}
                onChange={(e) => setSelectedCollegeFilter(e.target.value)}
                className="py-2 px-3 border border-[var(--border)] rounded-xl text-xs bg-[var(--bg)] text-[var(--text)] outline-none cursor-pointer"
              >
                <option value="ALL">All Colleges</option>
                {data.collegeStats.map((c) => (
                  <option key={c.college} value={c.college}>
                    {c.college}
                  </option>
                ))}
              </select>

              {/* Tier Filter */}
              <select
                aria-label="Filter by attendance tier"
                value={selectedTierFilter}
                onChange={(e) => setSelectedTierFilter(e.target.value)}
                className="py-2 px-3 border border-[var(--border)] rounded-xl text-xs bg-[var(--bg)] text-[var(--text)] outline-none cursor-pointer"
              >
                <option value="ALL">All Attendance Tiers</option>
                <option value="Champion">Champions (≥ 80%)</option>
                <option value="Regular">Regular (50% - 79%)</option>
                <option value="Needs Attention">At Risk (&lt; 50%)</option>
              </select>

              {/* Month Filter */}
              <select
                aria-label="Filter by month"
                value={selectedMonthFilter}
                onChange={(e) => setSelectedMonthFilter(e.target.value)}
                className="py-2 px-3 border border-[var(--border)] rounded-xl text-xs bg-[var(--bg)] text-[var(--text)] outline-none cursor-pointer"
              >
                <option value="">All Time</option>
                {data.monthlyStats.map((m) => (
                  <option key={m.month} value={m.month}>
                    {m.monthLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* STUDENT ANALYTICS TABLE */}
          <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] shadow-sm overflow-hidden">
            <div className="p-4 border-b border-[var(--border)] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--text)] m-0">
                Student Attendance Performance ({filteredStudents.length})
              </h3>
              <span className="text-xs text-[var(--subtext)]">Sorted by attendance rate</span>
            </div>

            <div className="overflow-x-auto">
              {!hasStudentData ? (
                <div className="py-12 text-center text-[var(--subtext)] text-sm">No student attendance records found</div>
              ) : (
                <table className="w-full border-collapse min-w-[750px]">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                      <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-left">#</th>
                      <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-left">Student Name</th>
                      <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-left">Email</th>
                      <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-left">College</th>
                      <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-center">Attended</th>
                      <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-left">Attendance Rate</th>
                      <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-right">Call Duration</th>
                      <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-center">Tier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {filteredStudents.map((s, idx) => (
                      <tr key={s.studentId} className="hover:bg-[var(--card-hover)] transition-colors">
                        <td className="py-3 px-4 text-xs text-[var(--subtext)]">{idx + 1}</td>
                        <td className="py-3 px-4 text-xs sm:text-sm font-semibold text-[var(--text)]">{s.fullName}</td>
                        <td className="py-3 px-4 text-xs text-[var(--subtext)]">{s.email}</td>
                        <td className="py-3 px-4 text-xs text-[var(--text)]">{s.college}</td>
                        <td className="py-3 px-4 text-xs sm:text-sm font-bold text-center text-[var(--text)]">
                          {s.attendedClasses} / {s.totalClasses}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs w-9 text-[var(--text)]">{s.attendanceRate}%</span>
                            <div className="flex-1 max-w-[100px] h-2 bg-[var(--border)] rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${s.attendanceRate >= 80
                                  ? "bg-emerald-500"
                                  : s.attendanceRate >= 50
                                    ? "bg-amber-500"
                                    : "bg-rose-500"
                                  }`}
                                style={{ width: `${s.attendanceRate}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-right font-medium text-[var(--text)]">
                          {s.totalDurationMins > 0 ? `${s.totalDurationMins}m` : "-"}
                        </td>
                        <td className="py-3 px-4 text-xs text-center whitespace-nowrap">
                          {s.tier === "Champion" && (
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                              Champion
                            </span>
                          )}
                          {s.tier === "Regular" && (
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/25">
                              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
                              Regular
                            </span>
                          )}
                          {s.tier === "Needs Attention" && (
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/25">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                              At Risk
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 4: BRANCH-WISE COMPARISON ================= */}
      {activeTab === "branches" && (() => {
        const sortedBranches = [...data.branchComparison].sort(
          (a, b) => (b[branchMetric] || 0) - (a[branchMetric] || 0)
        );
        const metricLabel =
          branchMetric === "totalStudents"
            ? "Total Students"
            : branchMetric === "avgClassAttendance"
            ? "Avg / Class"
            : "Classes Conducted";

        return (
        <div className="flex flex-col gap-6 animate-[fadeIn_0.2s_ease-out]">
          {/* SORTED HORIZONTAL BAR CHART */}
          <div className="bg-[var(--card)] rounded-3xl border border-[var(--border)] p-5 sm:p-6 shadow-sm">
            <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
                  <BarChart3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-[var(--text)] m-0 tracking-tight">
                    Branch-wise {metricLabel} Comparison
                  </h3>
                  <p className="text-[11px] sm:text-xs text-[var(--subtext)] m-0 mt-0.5">
                    Ranked highest to lowest — click any bar to open that branch&apos;s analytics
                  </p>
                </div>
              </div>

              <div className="inline-flex p-1 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] gap-1">
                {[
                  { key: "totalStudents", label: "Students" },
                  { key: "avgClassAttendance", label: "Avg / Class" },
                  { key: "totalClasses", label: "Classes" },
                ].map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setBranchMetric(m.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      branchMetric === m.key
                        ? "bg-[var(--primary)] text-white shadow-xs"
                        : "text-[var(--subtext)] hover:text-[var(--text)]"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {sortedBranches.length === 0 ? (
              <div className="py-16 text-center text-[var(--subtext)] text-sm">
                No branch comparison data available yet.
              </div>
            ) : (
              <div className="w-full pt-2">
                <ResponsiveContainer width="100%" height={Math.max(280, sortedBranches.length * 44)}>
                  <BarChart
                    data={sortedBranches}
                    layout="vertical"
                    margin={{ top: 10, right: 24, left: 10, bottom: 10 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                    <XAxis
                      type="number"
                      stroke="var(--subtext)"
                      fontSize={11}
                      tickLine={false}
                      axisLine={{ stroke: "var(--border)" }}
                      allowDecimals={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="branchName"
                      width={175}
                      stroke="var(--subtext)"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip cursor={{ fill: "var(--primary-light)" }} content={<CustomBranchTooltip />} />
                    <Bar
                      dataKey={branchMetric}
                      name={metricLabel}
                      radius={[0, 8, 8, 0]}
                      barSize={24}
                      onClick={(barData) => {
                        if (barData?.branchId && !barData.isCurrent) {
                          navigate(`/branches/analytics/${barData.branchId}`);
                        }
                      }}
                      className="cursor-pointer"
                    >
                      {sortedBranches.map((b) => (
                        <Cell
                          key={b.branchId}
                          fill={b.isCurrent ? "#22c55e" : "#6366f1"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* BRANCH COMPARISON TABLE */}
          <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] shadow-sm overflow-hidden">
            <div className="p-4 border-b border-[var(--border)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[var(--text)] m-0">All Branches Overview & Ranking</h3>
              </div>
              <span className="text-[11px] text-[var(--subtext)] hidden sm:inline">
                Click any branch to view its analytics
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[600px]">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                    <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-left">#</th>
                    <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-left">Branch Name</th>
                    <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-center">Year</th>
                    <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-right">Classes Held</th>
                    <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-right">Total Students</th>
                    <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-right">Total Attendances</th>
                    <th className="py-3 px-4 text-xs font-bold text-[var(--subtext)] text-right">Avg Attendance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {data.branchComparison.map((b, idx) => (
                    <tr
                      key={b.branchId}
                      onClick={() => navigate(`/branches/analytics/${b.branchId}`)}
                      className={`transition-colors cursor-pointer ${b.isCurrent ? "bg-[var(--primary-light)]/40" : "hover:bg-[var(--card-hover)]"}`}
                    >
                      <td className="py-3 px-4 text-xs text-[var(--subtext)]">{idx + 1}</td>
                      <td className="py-3 px-4 text-xs sm:text-sm font-bold text-[var(--text)] flex items-center gap-2">
                        <span>{b.branchName}</span>
                        {b.isCurrent && (
                          <span className="w-2 h-2 rounded-full bg-[var(--primary)]"></span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-center text-[var(--subtext)]">{b.year || "-"}</td>
                      <td className="py-3 px-4 text-xs sm:text-sm font-semibold text-right text-[var(--text)]">
                        {b.totalClasses}
                      </td>
                      <td className="py-3 px-4 text-xs sm:text-sm text-right text-[var(--text)]">{b.totalStudents}</td>
                      <td className="py-3 px-4 text-xs sm:text-sm font-bold text-right text-[var(--primary)]">
                        {b.totalAttendances}
                      </td>
                      <td className="py-3 px-4 text-xs sm:text-sm font-bold text-right text-emerald-500">
                        {b.avgClassAttendance}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        );
      })()}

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

export default BranchDashboard;
