import { useEffect, useState, useCallback } from "react";
import API from "../services/api";
import { useParams, useSearchParams, useNavigate } from "react-router-dom";
import Toast from "../components/Toast";
import {
  getISTDateKey,
  isSafeHttpUrl,
  extractApiErrorMessage,
} from "../utils/dateTimeHelpers";
import {
  Search,
  AlertCircle,
  RefreshCw,
  Layers,
  Calendar,
  Download,
  FileSpreadsheet,
  ExternalLink,
  X,
} from "lucide-react";

function OverallAttendance() {
  const [data, setData] = useState([]);
  const [collegeWise, setCollegeWise] = useState({});
  const [selectedCollege, setSelectedCollege] = useState("");
  const [availableMonths, setAvailableMonths] = useState([]);
  const [branches, setBranches] = useState([]);
  const [branchName, setBranchName] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [expandedRows, setExpandedRows] = useState({});

  const { branchId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedMonth, setSelectedMonth] = useState(() => searchParams.get("month") || "");

  const [exportingSheet, setExportingSheet] = useState(false);
  const [createdSheetUrl, setCreatedSheetUrl] = useState(null);
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = "success", title = "", actionUrl = null) => {
    setToast({ message, type, title, actionUrl, id: Date.now() });
  }, []);

  useEffect(() => {
    API.get("/branches/my")
      .then((res) => {
        if (Array.isArray(res.data)) setBranches(res.data);
      })
      .catch(() => {});
  }, []);

  /* ================= FETCH BRANCH & AVAILABLE MONTHS ================= */
  useEffect(() => {
    const fetchMonthsAndBranch = async () => {
      try {
        const [branchRes, classesRes] = await Promise.all([
          API.get(`/branches/${branchId}`).catch(() => ({ data: { name: "Branch" } })),
          API.get(`/classes/my?branchId=${branchId}`).catch(() => ({ data: [] })),
        ]);

        if (branchRes.data?.name) {
          setBranchName(branchRes.data.name);
        }

        const rawClasses = classesRes.data || [];
        const monthMap = {};
        rawClasses.forEach((cls) => {
          const raw = cls.classDate || getISTDateKey(cls.createdAt);
          if (raw && raw.length >= 7) {
            const key = raw.slice(0, 7); // "YYYY-MM"
            if (!monthMap[key]) {
              const [y, m] = key.split("-");
              const label = new Date(Date.UTC(Number(y), Number(m) - 1, 15)).toLocaleDateString("en-IN", {
                timeZone: "UTC",
                month: "long",
                year: "numeric",
              });
              monthMap[key] = { key, label };
            }
          }
        });

        const sorted = Object.values(monthMap).sort((a, b) => b.key.localeCompare(a.key));
        setAvailableMonths(sorted);
      } catch {
        // Non-blocking fallback
      }
    };

    if (branchId) fetchMonthsAndBranch();
  }, [branchId]);

  /* ================= FETCH DATA (WITH OPTIONAL MONTH) ================= */
  const fetchData = useCallback(async () => {
    if (!branchId) return;
    try {
      setLoading(true);
      setLoadError("");
      const query = selectedMonth ? `?month=${selectedMonth}` : "";
      const res = await API.get(`/attendance/overall/${branchId}${query}`);
      setData(res.data);

      // GROUP BY COLLEGE
      const map = {};
      res.data.forEach((s) => {
        const college = s.college || "UNKNOWN";
        if (!map[college]) map[college] = [];
        map[college].push(s);
      });

      setCollegeWise(map);
    } catch (err) {
      setLoadError(extractApiErrorMessage(err, "Failed to load overall attendance."));
    } finally {
      setLoading(false);
    }
  }, [branchId, selectedMonth]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Close Google Modal on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && showGoogleModal) {
        setShowGoogleModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showGoogleModal]);

  const handleMonthChange = (newMonth) => {
    setSelectedMonth(newMonth);
    if (newMonth) {
      setSearchParams({ month: newMonth });
    } else {
      setSearchParams({});
    }
  };

  /* ================= DOWNLOAD HELPER ================= */
  const downloadFile = (blob, filename) => {
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  };

  /* ================= EXPORT ALL (MONTH-AWARE) ================= */
  const exportExcel = async () => {
    try {
      const query = selectedMonth ? `?month=${selectedMonth}` : "";
      const res = await API.get(
        `/attendance/overall/export/${branchId}${query}`,
        { responseType: "blob", timeout: 60000 }
      );

      const monthLabel = availableMonths.find((m) => m.key === selectedMonth)?.label || selectedMonth;
      const cleanMonth = monthLabel ? `_${monthLabel.replace(/\s+/g, "_")}` : "";
      const filename = `${branchName || "branch"}${cleanMonth}_attendance.xlsx`;

      downloadFile(new Blob([res.data]), filename);
      showToast("Attendance register exported.", "success", "Download Complete");
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to export attendance register."), "error", "Export Failed");
    }
  };

  /* ================= EXPORT COLLEGE (MONTH-AWARE) ================= */
  const exportCollegeExcel = async () => {
    if (!selectedCollege) return;

    try {
      const params = new URLSearchParams();
      params.append("college", selectedCollege);
      if (selectedMonth) params.append("month", selectedMonth);

      const res = await API.get(
        `/attendance/overall/export/${branchId}?${params.toString()}`,
        { responseType: "blob", timeout: 60000 }
      );

      const monthLabel = availableMonths.find((m) => m.key === selectedMonth)?.label || selectedMonth;
      const cleanMonth = monthLabel ? `_${monthLabel.replace(/\s+/g, "_")}` : "";
      const filename = `${selectedCollege.replace(/\s+/g, "_")}${cleanMonth}_attendance.xlsx`;

      downloadFile(new Blob([res.data]), filename);
      showToast(`Exported ${selectedCollege} attendance.`, "success", "Download Complete");
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to export college data."), "error", "Export Failed");
    }
  };

  /* ================= EXPORT GOOGLE SHEET (MONTH-AWARE) ================= */
  const exportGoogleSheet = async () => {
    // Open a blank tab synchronously on click to bypass modern browser popup blockers
    let newTab = null;
    try {
      newTab = window.open("about:blank", "_blank");
    } catch { /* ignore popup block */ }

    try {
      setExportingSheet(true);
      const res = await API.post(
        `/attendance/export-google-sheet-overall/${branchId}`,
        { month: selectedMonth || undefined },
        { timeout: 90000 }
      );
      const safeUrl = isSafeHttpUrl(res.data?.sheetUrl) ? res.data.sheetUrl : null;
      if (safeUrl) {
        setCreatedSheetUrl(safeUrl);
        showToast("Google Sheet generated successfully!", "success", "Google Sheet", safeUrl);
        if (newTab && !newTab.closed) {
          newTab.location.href = safeUrl;
        }
      } else {
        if (newTab && !newTab.closed) newTab.close();
        showToast("Google Sheet created successfully!", "success", "Google Sheet");
      }
    } catch (err) {
      if (newTab && !newTab.closed) newTab.close();
      const msg = extractApiErrorMessage(err, "");
      const isGoogleAuthError =
        err.response?.data?.isGoogleAuthError ||
        err.response?.status === 401 ||
        err.response?.status === 400 ||
        msg.toLowerCase().includes("invalid_grant") ||
        msg.toLowerCase().includes("connect your google") ||
        msg.toLowerCase().includes("google account") ||
        msg.toLowerCase().includes("expired") ||
        msg.toLowerCase().includes("revoked");

      if (isGoogleAuthError) {
        showToast(
          msg || "Your Google session expired. Please reconnect your Google Account.",
          "warning",
          "Google Account"
        );
        setShowGoogleModal(true);
      } else {
        showToast(msg || "Failed to export to Google Sheets", "error", "Export Failed");
      }
    } finally {
      setExportingSheet(false);
    }
  };

  const handleConnectGoogle = async () => {
    try {
      setConnectingGoogle(true);
      const res = await API.get("/auth/google/url");
      if (isSafeHttpUrl(res.data?.url)) {
        window.location.href = res.data.url;
      } else {
        showToast("Received an invalid Google authorization URL.", "error");
      }
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to initiate Google connection"), "error");
    } finally {
      setConnectingGoogle(false);
    }
  };

  const normalizedSearch = searchTerm.toLowerCase().trim();
  const filteredData = data.filter((s) => {
    if (!normalizedSearch) return true;
    return (
      (s.fullName || "").toLowerCase().includes(normalizedSearch) ||
      (s.email || "").toLowerCase().includes(normalizedSearch) ||
      (s.group || "").toLowerCase().includes(normalizedSearch) ||
      (s.college || "").toLowerCase().includes(normalizedSearch)
    );
  });

  /* ================= UI ================= */
  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-7 sm:px-6 md:px-8 transition-colors duration-200">
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <h2 className="text-2xl font-bold text-[var(--text)] tracking-tight m-0">
            {branchName ? `${branchName} — ` : ""}Overall Student Attendance
          </h2>
          <p className="text-xs sm:text-sm text-[var(--subtext)] mt-1">
            {selectedMonth
              ? `Showing attendance records for ${
                  availableMonths.find((m) => m.key === selectedMonth)?.label || selectedMonth
                }`
              : "Showing attendance across all scheduled classes"}
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            aria-label="Search students by name, email, group, or college"
            placeholder="Search student, email, group, college..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-10 pl-9 pr-3 text-xs sm:text-sm bg-[var(--card)] border border-[var(--border)] rounded-xl text-[var(--text)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--border-focus)] transition-colors"
          />
        </div>
      </div>

      {/* UNIFIED FILTER & EXPORT TOOLBAR */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 mb-6 p-3.5 rounded-2xl bg-[var(--card)] border border-[var(--border)] shadow-xs">
        {/* LEFT: SCOPE FILTERS */}
        <div className="flex flex-wrap items-center gap-2.5">
          {branches.length > 0 && (
            <div className="relative flex items-center">
              <Layers
                className="w-3.5 h-3.5 text-[var(--primary)] absolute left-3 pointer-events-none"
                aria-hidden="true"
              />
              <select
                aria-label="Select branch"
                value={branchId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  if (nextId && nextId !== branchId) {
                    setSelectedCollege("");
                    setSelectedMonth("");
                    setCreatedSheetUrl(null);
                    navigate(`/overall-attendance/${nextId}`);
                  }
                }}
                className="min-w-[180px] h-9 pl-8 pr-7 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-xs font-semibold outline-none cursor-pointer transition-colors hover:border-[var(--border-focus)] focus:border-[var(--border-focus)]"
              >
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name}{b.year ? ` (${b.year})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="relative flex items-center">
            <Calendar
              className="w-3.5 h-3.5 text-[var(--subtext)] absolute left-3 pointer-events-none"
              aria-hidden="true"
            />
            <select
              aria-label="Filter attendance by month"
              value={selectedMonth}
              onChange={(e) => handleMonthChange(e.target.value)}
              className="min-w-[155px] h-9 pl-8 pr-7 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-xs font-semibold outline-none cursor-pointer transition-colors hover:border-[var(--border-focus)] focus:border-[var(--border-focus)]"
            >
              <option value="">All Months</option>
              {availableMonths.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {selectedMonth && (
            <button
              type="button"
              onClick={() => handleMonthChange("")}
              className="h-9 px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-[var(--subtext)] hover:text-rose-400 hover:border-rose-500/30 text-xs font-semibold cursor-pointer transition-colors inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {/* RIGHT: EXPORT ACTIONS */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="h-9 px-3.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold transition-all active:scale-95 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
            onClick={exportExcel}
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{selectedMonth ? "Export Month Excel" : "Export Excel"}</span>
          </button>

          <button
            type="button"
            className="h-9 px-3.5 rounded-xl bg-[#0f9d58] hover:bg-[#0b8043] text-white text-xs font-semibold transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            onClick={exportGoogleSheet}
            disabled={exportingSheet || data.length === 0}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {exportingSheet
                ? "Creating Sheet..."
                : selectedMonth
                ? "Export Month Sheet"
                : "Export to Sheets"}
            </span>
          </button>

          {isSafeHttpUrl(createdSheetUrl) && (
            <a
              href={createdSheetUrl}
              target="_blank"
              rel="noreferrer"
              className="h-9 px-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 hover:bg-emerald-500/25 text-emerald-400 text-xs font-semibold transition-colors inline-flex items-center gap-1.5 no-underline whitespace-nowrap"
            >
              <span>View Sheet</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </a>
          )}

          {/* PAIRED COLLEGE EXPORT CONTROL */}
          <div className="inline-flex items-center h-9 rounded-xl border border-[var(--border)] bg-[var(--bg)] overflow-hidden">
            <select
              aria-label="Select college to export"
              value={selectedCollege}
              onChange={(e) => setSelectedCollege(e.target.value)}
              className="h-full max-w-[175px] px-3 bg-transparent text-[var(--text)] text-xs font-semibold outline-none cursor-pointer"
            >
              <option value="">Select College</option>
              {Object.keys(collegeWise).sort().map((college) => (
                <option key={college} value={college}>{college}</option>
              ))}
            </select>
            <button
              type="button"
              className={`h-full px-3 border-l border-[var(--border)] text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                selectedCollege
                  ? "bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white cursor-pointer"
                  : "bg-transparent text-[var(--subtext)] opacity-55 cursor-not-allowed"
              }`}
              disabled={!selectedCollege}
              onClick={exportCollegeExcel}
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Export</span>
            </button>
          </div>
        </div>
      </div>

      {/* LOADING / ERROR STATES */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3 text-[var(--subtext)] text-sm">
          <div className="w-8 h-8 border-3 border-[var(--border)] border-t-[var(--primary)] rounded-full animate-spin" />
          <span>Loading overall attendance...</span>
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="rounded-3xl border border-rose-500/25 bg-[var(--card)] p-10 text-center max-w-md mx-auto my-8"
        >
          <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-400 flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[var(--text)] mb-1">
            Failed to load attendance
          </h3>
          <p className="text-xs sm:text-sm text-[var(--subtext)] mb-5">{loadError}</p>
          <button
            type="button"
            onClick={fetchData}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <>
          {/* MAIN TABLE */}
          <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] shadow-sm overflow-hidden transition-colors duration-200">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[650px] border-collapse text-left">
                <thead>
                  <tr>
                    <th className="sticky top-0 bg-[var(--primary-light)] z-10 px-4 py-3.5 text-xs font-bold uppercase tracking-wider text-[var(--primary)] border-b border-[var(--border)] text-left">Name</th>
                    <th className="sticky top-0 bg-[var(--primary-light)] z-10 px-4 py-3.5 text-xs font-bold uppercase tracking-wider text-[var(--primary)] border-b border-[var(--border)] text-left">Email</th>
                    <th className="sticky top-0 bg-[var(--primary-light)] z-10 px-4 py-3.5 text-xs font-bold uppercase tracking-wider text-[var(--primary)] border-b border-[var(--border)] text-left">Group</th>
                    <th className="sticky top-0 bg-[var(--primary-light)] z-10 px-4 py-3.5 text-xs font-bold uppercase tracking-wider text-[var(--primary)] border-b border-[var(--border)] text-left">College</th>
                    <th className="sticky top-0 bg-[var(--primary-light)] z-10 px-4 py-3.5 text-xs font-bold uppercase tracking-wider text-[var(--primary)] border-b border-[var(--border)] text-left">Total Joined</th>
                    <th className="sticky top-0 bg-[var(--primary-light)] z-10 px-4 py-3.5 text-xs font-bold uppercase tracking-wider text-[var(--primary)] border-b border-[var(--border)] text-left">Classes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredData.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="text-center text-[var(--subtext)] py-10 px-5 text-sm">
                        {normalizedSearch
                          ? `No students match "${searchTerm}"`
                          : "No attendance data available"}
                      </td>
                    </tr>
                  ) : (
                    filteredData.map((s, i) => {
                      const rowKey = s.email || String(i);
                      const classList = s.classes || [];
                      const isExpanded = !!expandedRows[rowKey];
                      const hasMore = classList.length > 2;
                      const visibleClasses = isExpanded ? classList : classList.slice(0, 2);

                      return (
                        <tr key={rowKey} className="hover:bg-[var(--bg-secondary)] transition-colors duration-150">
                          <td className="px-4 py-3.5 text-sm font-medium text-[var(--text)]">{s.fullName}</td>
                          <td className="px-4 py-3.5 text-sm text-[var(--subtext)]">{s.email}</td>
                          <td className="px-4 py-3.5 text-sm text-[var(--text)]">{s.group}</td>
                          <td className="px-4 py-3.5 text-sm text-[var(--text)]">{s.college}</td>
                          <td className="px-4 py-3.5 text-sm font-bold text-[var(--text)]">{s.totalClassesJoined}</td>
                          <td className="px-4 py-3.5 text-sm text-[var(--subtext)] max-w-md">
                            <span>{visibleClasses.join(", ")}</span>
                            {hasMore && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedRows((prev) => ({ ...prev, [rowKey]: !prev[rowKey] }))
                                }
                                aria-expanded={isExpanded}
                                className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--primary-light)] text-[var(--primary)] hover:bg-[var(--primary)] hover:text-white transition-colors cursor-pointer"
                              >
                                {isExpanded ? "Show less" : `+${classList.length - 2} more`}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* COLLEGE WISE */}
          <div className="mt-10">
            <h2 className="mb-4 text-xl font-bold text-[var(--text)] tracking-tight">
              College Wise Attendance
            </h2>

            {Object.keys(collegeWise).length === 0 ? (
              <p className="text-sm text-[var(--subtext)]">No data available</p>
            ) : (
              Object.keys(collegeWise).sort().map((college) => (
                <div key={college} className="mt-5 p-5 bg-[var(--card)] rounded-2xl border border-[var(--border)] shadow-sm transition-colors duration-200">
                  <h3 className="mb-4 border-l-4 border-[var(--primary)] pl-3 text-base font-bold text-[var(--text)]">
                    {college}
                  </h3>

                  <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
                    <table className="w-full min-w-[650px] border-collapse text-left">
                      <thead>
                        <tr>
                          <th className="bg-[var(--primary-light)] text-[var(--primary)] px-4 py-3 text-xs font-bold uppercase tracking-wider border-b border-[var(--border)] text-left">#</th>
                          <th className="bg-[var(--primary-light)] text-[var(--primary)] px-4 py-3 text-xs font-bold uppercase tracking-wider border-b border-[var(--border)] text-left">Name</th>
                          <th className="bg-[var(--primary-light)] text-[var(--primary)] px-4 py-3 text-xs font-bold uppercase tracking-wider border-b border-[var(--border)] text-left">Email</th>
                          <th className="bg-[var(--primary-light)] text-[var(--primary)] px-4 py-3 text-xs font-bold uppercase tracking-wider border-b border-[var(--border)] text-left">Group</th>
                          <th className="bg-[var(--primary-light)] text-[var(--primary)] px-4 py-3 text-xs font-bold uppercase tracking-wider border-b border-[var(--border)] text-left">Total Joined</th>
                          <th className="bg-[var(--primary-light)] text-[var(--primary)] px-4 py-3 text-xs font-bold uppercase tracking-wider border-b border-[var(--border)] text-left">Classes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {collegeWise[college].map((s, i) => (
                          <tr key={s.email || i} className="hover:bg-[var(--bg-secondary)] transition-colors duration-150">
                            <td className="px-4 py-3 text-sm text-[var(--text)]">{i + 1}</td>
                            <td className="px-4 py-3 text-sm font-medium text-[var(--text)]">{s.fullName}</td>
                            <td className="px-4 py-3 text-sm text-[var(--subtext)]">{s.email}</td>
                            <td className="px-4 py-3 text-sm text-[var(--text)]">{s.group}</td>
                            <td className="px-4 py-3 text-sm font-bold text-[var(--text)]">{s.totalClassesJoined}</td>
                            <td className="px-4 py-3 text-sm text-[var(--subtext)]">{(s.classes || []).join(", ")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                </div>
              ))
            )}
          </div>
        </>
      )}

      {/* GOOGLE CONNECT POPUP MODAL */}
      {showGoogleModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="overall-google-modal-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-[fadeIn_0.2s_ease-out]"
        >
          <div className="fixed inset-0" onClick={() => setShowGoogleModal(false)} />
          <div className="relative bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 sm:p-7 shadow-2xl max-w-md w-full z-10 transition-colors duration-200 text-center">
            <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-2xl shadow-inner">
              📊
            </div>
            <h3
              id="overall-google-modal-title"
              className="text-xl font-bold text-[var(--text)] tracking-tight mb-2"
            >
              Connect Google Account
            </h3>
            <p className="text-xs sm:text-sm text-[var(--subtext)] leading-relaxed mb-6">
              To export attendance registers and create live spreadsheets in your Google Drive, please connect your Google account.
            </p>
            <div className="flex flex-col sm:flex-row items-center gap-3">
              <button
                type="button"
                onClick={() => setShowGoogleModal(false)}
                className="w-full sm:w-1/2 py-2.5 px-4 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] hover:bg-[var(--card-hover)] text-[var(--text)] text-sm font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConnectGoogle}
                disabled={connectingGoogle}
                className="w-full sm:w-1/2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#4285F4] via-[#34A853] to-[#FBBC05] hover:opacity-95 text-white text-sm font-semibold shadow-md transition-all hover:-translate-y-0.5 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
              >
                {connectingGoogle ? (
                  "Connecting..."
                ) : (
                  <>
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#fff" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                      <path fill="#fff" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                      <path fill="#fff" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                      <path fill="#fff" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                    </svg>
                    Connect Now
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOAST NOTIFICATION */}
      {toast && (
        <Toast
          key={toast.id}
          message={toast.message}
          type={toast.type}
          title={toast.title}
          actionUrl={toast.actionUrl}
          actionLabel="Open Sheet ↗"
          duration={6000}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}

export default OverallAttendance;