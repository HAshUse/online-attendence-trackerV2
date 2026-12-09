import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import API from "../services/api";
import { extractApiErrorMessage } from "../utils/dateTimeHelpers";
import {
  Plus,
  Search,
  Trash2,
  Edit2,
  Sparkles,
  School,
  RefreshCw,
  X,
} from "lucide-react";
import Toast from "../components/Toast";

const DEFAULT_COLLEGES = [
  { _id: "default_brac", name: "BR Ambedkar College", code: "BRAC" },
  { _id: "default_city", name: "City College", code: "CC" },
  { _id: "default_vivek", name: "Vivekananda College", code: "VC" },
  { _id: "default_bjr", name: "BJR College", code: "BJR" },
  { _id: "default_malka", name: "Malkajigiri College", code: "MC" },
  { _id: "default_gol", name: "Golconda College", code: "GC" },
  { _id: "default_hussaini", name: "Hussaini Alam College", code: "HAC" },
  { _id: "default_begumpet", name: "Begumpet College", code: "BC" },
  { _id: "default_ams", name: "Andhra Mahila Sabha", code: "AMS" },
  { _id: "default_snc", name: "Sarojini Naidu College", code: "SNC" },
];

const isDeletableCollege = (col) =>
  Boolean(col?.createdBy) && /^[a-fA-F0-9]{24}$/.test(String(col?._id || ""));

const getInitialColleges = () => {
  try {
    const cached = localStorage.getItem("app_colleges");
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed)) {
        const valid = parsed.filter((c) => c && typeof c.name === "string");
        if (valid.length > 0) return valid;
      }
    }
  } catch { /* ignore */ }
  return DEFAULT_COLLEGES;
};

function Colleges() {
  const [colleges, setColleges] = useState(getInitialColleges);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [totalStudents, setTotalStudents] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const [editingCollege, setEditingCollege] = useState(null);
  const [showForm, setShowForm] = useState(() => searchParams.get("add") === "1");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = (message, type = "info", title = "") => {
    setToast({ message, type, title, id: Date.now() });
  };

  const fetchColleges = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError("");
      const res = await API.get("/colleges");
      if (res.data && Array.isArray(res.data) && res.data.length > 0) {
        setColleges(res.data);
        localStorage.setItem("app_colleges", JSON.stringify(res.data));
      }
    } catch (err) {
      setLoadError(
        extractApiErrorMessage(err, "Could not sync latest colleges from server.")
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchColleges();
  }, [fetchColleges]);

  useEffect(() => {
    if (searchParams.get("add") === "1") {
      setShowForm(true);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!showForm) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setEditingCollege(null);
        setName("");
        setCode("");
        setTotalStudents("");
        setError("");
        setShowForm(false);
        if (searchParams.get("add")) {
          setSearchParams({}, { replace: true });
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showForm, searchParams, setSearchParams]);

  const startEditing = (col) => {
    setEditingCollege(col);
    setName(col.name || "");
    setCode(col.code || "");
    setTotalStudents(col.totalStudents > 0 ? String(col.totalStudents) : "");
    setError("");
    setShowForm(true);
  };

  const cancelEditing = () => {
    setEditingCollege(null);
    setName("");
    setCode("");
    setTotalStudents("");
    setError("");
    setShowForm(false);
    if (searchParams.get("add")) {
      setSearchParams({}, { replace: true });
    }
  };

  const handleAddCollege = async (e) => {
    e.preventDefault();
    const collegeName = name.trim();
    const collegeCode = code.trim().toUpperCase();
    const parsedTotal = Math.max(0, parseInt(totalStudents, 10) || 0);

    if (!collegeName) {
      setError("Please enter the college name.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      if (editingCollege) {
        const res = await API.put(`/colleges/${editingCollege._id}`, {
          name: collegeName,
          code: collegeCode || collegeName.substring(0, 4).toUpperCase(),
          totalStudents: parsedTotal,
        });
        const updatedCollege = res.data?.college || res.data;
        const updated = colleges.map((c) =>
          c._id === editingCollege._id ? { ...c, ...updatedCollege } : c
        );
        setColleges(updated);
        localStorage.setItem("app_colleges", JSON.stringify(updated));
        cancelEditing();
        showToast(`Updated ${collegeName}.`, "success", "College Updated");
      } else {
        const res = await API.post("/colleges", {
          name: collegeName,
          code: collegeCode || collegeName.substring(0, 4).toUpperCase(),
          totalStudents: parsedTotal,
        });

        const newCollege = res.data?.college || res.data;
        const updated = newCollege?.name ? [newCollege, ...colleges] : colleges;
        setColleges(updated);
        localStorage.setItem("app_colleges", JSON.stringify(updated));
        setName("");
        setCode("");
        setTotalStudents("");
        setShowForm(false);
        if (searchParams.get("add")) {
          setSearchParams({}, { replace: true });
        }
        showToast(`Added ${collegeName} to colleges list.`, "success", "College Added");
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, editingCollege ? "Failed to update college." : "Failed to add college."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (collegeId, collegeName) => {
    const confirmed = window.confirm(`Remove "${collegeName}" from the colleges list?`);
    if (!confirmed) return;

    try {
      setDeletingId(collegeId);
      await API.delete(`/colleges/${collegeId}`);
      const updated = colleges.filter((c) => c._id !== collegeId);
      setColleges(updated);
      localStorage.setItem("app_colleges", JSON.stringify(updated));
      showToast(`Removed "${collegeName}".`, "info", "Removed");
    } catch (err) {
      showToast(
        extractApiErrorMessage(err, `Could not remove "${collegeName}".`),
        "error",
        "Delete Failed"
      );
    } finally {
      setDeletingId(null);
    }
  };

  const filteredColleges = colleges.filter(
    (c) =>
      (c?.name || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
      (c?.code && c.code.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-7 sm:px-6 md:px-8 transition-colors duration-200">
      <div className="max-w-7xl mx-auto">
        {/* HEADER */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--primary-light)] border border-[var(--primary)]/20 text-[var(--primary)] text-xs font-semibold mb-2">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Institutional Directory</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-heading)] tracking-tight">
              Colleges & Campuses
            </h1>
            <p className="text-xs sm:text-sm text-[var(--subtext)] mt-1">
              Colleges populated here appear as suggestions for students when joining classes.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setName("");
              setCode("");
              setTotalStudents("");
              setShowForm(true);
            }}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs sm:text-sm font-semibold shadow-md shadow-indigo-500/25 transition-all hover:-translate-y-0.5 active:scale-95 cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add College</span>
          </button>
        </div>

        {loadError && (
          <div
            role="alert"
            className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs sm:text-sm text-amber-400"
          >
            <span>{loadError} (Showing cached directory)</span>
            <button
              type="button"
              onClick={fetchColleges}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* MODAL POPUP: ADD / EDIT COLLEGE */}
        {showForm && (
          <div
            className="fixed inset-0 z-[260] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="college-modal-title"
          >
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
              onClick={cancelEditing}
            />
            <div className="relative z-10 w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-2xl animate-[fadeIn_0.15s_ease-out]">
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[var(--primary-light)] text-[var(--primary)] flex items-center justify-center">
                    {editingCollege ? <Edit2 className="w-4 h-4" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}
                  </div>
                  <h3 id="college-modal-title" className="text-base font-bold text-[var(--text-heading)]">
                    {editingCollege ? "Edit College" : "Add College"}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={cancelEditing}
                  aria-label="Close modal"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--subtext)] hover:text-[var(--text)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-400 text-xs"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleAddCollege} className="space-y-4">
                <div>
                  <label
                    htmlFor="college-name"
                    className="block text-xs font-bold text-[var(--subtext)] uppercase tracking-wider mb-1.5"
                  >
                    College / Campus Name
                  </label>
                  <input
                    id="college-name"
                    type="text"
                    required
                    autoFocus
                    disabled={Boolean(editingCollege && !editingCollege.createdBy)}
                    placeholder="e.g. Hyderabad Central College"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full h-10 px-3.5 text-xs sm:text-sm bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl text-[var(--text)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--border-focus)] transition-colors disabled:opacity-60"
                  />
                </div>

                <div>
                  <label
                    htmlFor="college-code"
                    className="block text-xs font-bold text-[var(--subtext)] uppercase tracking-wider mb-1.5"
                  >
                    Abbreviation / Code
                  </label>
                  <input
                    id="college-code"
                    type="text"
                    disabled={Boolean(editingCollege && !editingCollege.createdBy)}
                    placeholder="e.g. HCC (Optional)"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full h-10 px-3.5 text-xs sm:text-sm bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl text-[var(--text)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--border-focus)] uppercase transition-colors disabled:opacity-60"
                  />
                </div>

                <div>
                  <label
                    htmlFor="college-total-students"
                    className="block text-xs font-bold text-[var(--subtext)] uppercase tracking-wider mb-1.5"
                  >
                    Total Class Strength
                  </label>
                  <input
                    id="college-total-students"
                    type="number"
                    min="0"
                    placeholder="e.g. 60 (Optional)"
                    value={totalStudents}
                    onChange={(e) => setTotalStudents(e.target.value)}
                    className="w-full h-10 px-3.5 text-xs sm:text-sm bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl text-[var(--text)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--border-focus)] transition-colors"
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 h-10 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs sm:text-sm font-semibold shadow-md shadow-indigo-500/25 transition-all active:scale-95 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                  >
                    {editingCollege ? <Edit2 className="w-4 h-4" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}
                    <span>
                      {submitting
                        ? editingCollege ? "Saving..." : "Adding..."
                        : editingCollege ? "Save Changes" : "Add College"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={cancelEditing}
                    className="h-10 px-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--subtext)] hover:text-[var(--text)] text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* LIST & SEARCH */}
        <div className="space-y-4">
          {/* Search */}
          <div className="relative">
            <Search
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Search colleges by name or code"
              placeholder="Search colleges by name or code..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-11 pl-10 pr-4 text-xs sm:text-sm bg-[var(--card)] border border-[var(--border)] rounded-2xl text-[var(--text)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--border-focus)] transition-colors shadow-xs"
            />
          </div>

          {/* Cards List */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredColleges.length === 0 ? (
                <div className="md:col-span-2 p-8 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--card)] text-center text-xs text-[var(--subtext)]">
                  No colleges found matching "{searchTerm}".
                </div>
              ) : (
                filteredColleges.map((col, index) => {
                  const canDelete = isDeletableCollege(col);
                  return (
                    <div
                      key={col._id || index}
                      className="flex items-center justify-between p-3.5 sm:p-4 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:border-[var(--border-focus)] transition-all group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--primary)] flex items-center justify-center font-bold text-xs shrink-0 group-hover:bg-[var(--primary-light)] transition-colors">
                          {col.code ? col.code.slice(0, 3) : <School className="w-4 h-4" />}
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-[var(--text-heading)] truncate">
                            {col.name}
                          </h4>
                          <div className="flex items-center gap-2 flex-wrap">
                            {col.code && (
                              <span className="text-[11px] font-semibold text-[var(--subtext)]">
                                Code: {col.code}
                              </span>
                            )}
                            <span className="text-[11px] font-semibold text-[var(--primary)]">
                              {col.totalStudents > 0 ? `• ${col.totalStudents} students` : "• Strength not set"}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {col._id && !String(col._id).startsWith("default_") && (
                          <button
                            type="button"
                            onClick={() => startEditing(col)}
                            aria-label={`Edit ${col.name}`}
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--primary)] hover:bg-[var(--primary-light)] transition-colors cursor-pointer"
                            title="Edit College / Strength"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete ? (
                          <button
                            type="button"
                            onClick={() => handleDelete(col._id, col.name)}
                            disabled={deletingId === col._id}
                            aria-label={`Remove ${col.name}`}
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50"
                            title="Remove College"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : (
                          <span
                            title="Shared default college cannot be removed"
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-muted)]"
                          >
                            Default
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
        </div>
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

export default Colleges;
