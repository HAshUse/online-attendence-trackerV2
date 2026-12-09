import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import API from "../services/api";
import Toast from "../components/Toast";
import TimePickerInput from "../components/TimePickerInput";
import {
  getISTDateKey,
  formatDateDisplay,
  applyDurationToTime,
  calcDurationMins,
  isSafeHttpUrl,
  extractApiErrorMessage,
} from "../utils/dateTimeHelpers";
import { AlertCircle, RefreshCw, ArrowLeft } from "lucide-react";

function EditClass() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [branches, setBranches] = useState([]);
  const [copiedLink, setCopiedLink] = useState(false);
  const [meetMode, setMeetMode] = useState("custom"); // "auto" | "custom"
  const [autoRecord, setAutoRecord] = useState(false);
  const [invitedGuests, setInvitedGuests] = useState([]);
  const [guestInput, setGuestInput] = useState("");
  const [guestRole, setGuestRole] = useState("GUEST");
  const [toast, setToast] = useState(null);
  const copyTimerRef = useRef(null);
  const redirectTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  const showToast = useCallback((message, type = "info", title = "") => {
    setToast({ message, type, title, id: Date.now() });
  }, []);

  const [form, setForm] = useState({
    className: "",
    subject: "",
    branchId: "",
    meetLink: "",
    classDate: "",
    startTime: "10:00",
    endTime: "11:30",
    accessType: "open",
    classCode: "",
  });

  const handleAddGuest = (e) => {
    if (e) e.preventDefault();
    const email = guestInput.trim().toLowerCase();
    if (!email || !/\S+@\S+\.\S+/.test(email)) {
      showToast("Please enter a valid email address.", "warning", "Invalid Email");
      return;
    }
    if (invitedGuests.some((g) => g.email === email)) {
      showToast("This guest is already added to the list.", "warning", "Already Added");
      return;
    }
    setInvitedGuests([...invitedGuests, { email, role: guestRole }]);
    setGuestInput("");
    showToast(`Added ${email} as ${guestRole === "COHOST" ? "Co-host" : "Guest"}.`, "success", "Guest Added");
  };

  const handleRemoveGuest = (emailToRemove) => {
    setInvitedGuests(invitedGuests.filter((g) => g.email !== emailToRemove));
  };

  /* ================= LOAD INITIAL DATA ================= */
  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError("");

      // 1. Fetch Class
      const res = await API.get(`/classes/single/${id}`);
      const cls = res.data;

      // Parse date and time from class or expiresAt in IST
      let classDate = "";
      let endTime = "11:30";
      let startTime = "10:00";

      if (cls.classDate && cls.startTime && cls.endTime) {
        classDate = cls.classDate;
        startTime = String(cls.startTime).slice(0, 5);
        endTime = String(cls.endTime).slice(0, 5);
      } else if (cls.expiresAt) {
        const expDate = new Date(cls.expiresAt);
        classDate = getISTDateKey(expDate);
        endTime = expDate.toLocaleTimeString("en-GB", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        });

        // estimate start time ~1.5 hours before end in IST
        const startDate = new Date(expDate.getTime() - 90 * 60 * 1000);
        startTime = startDate.toLocaleTimeString("en-GB", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        });
      } else {
        classDate = getISTDateKey(new Date());
      }

      setForm({
        className: cls.className || "",
        subject: cls.subject || "",
        branchId: cls.branch?._id || "",
        meetLink: cls.meetLink || "",
        classDate,
        startTime,
        endTime,
        accessType: cls.accessType || "open",
        classCode: cls.classCode || "",
      });

      setAutoRecord(Boolean(cls.autoRecord));
      setInvitedGuests(Array.isArray(cls.invitedGuests) ? cls.invitedGuests : []);

      if (cls.meetMode === "auto" || cls.meetLink?.includes("meet.google.com")) {
        setMeetMode("auto");
      } else if (cls.meetLink) {
        setMeetMode("custom");
      }

      // 2. Fetch Branches
      try {
        const branchRes = await API.get("/branches/my");
        setBranches(branchRes.data || []);
      } catch {
        // Non-blocking fallback
      }

      // 3. Fetch Google status
      try {
        const gRes = await API.get("/auth/google/status");
        setGoogleConnected(Boolean(gRes.data?.connected));
      } catch { /* ignore */ }
    } catch (err) {
      const msg = extractApiErrorMessage(err, "Failed to load class data. Please refresh.");
      setLoadError(msg);
      showToast(msg, "error", "Load Error");
    } finally {
      setLoading(false);
    }
  }, [id, showToast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  /* ================= QUICK HELPERS ================= */
  const setQuickDate = (type) => {
    const d = new Date();
    if (type === "tomorrow") {
      d.setDate(d.getDate() + 1);
    }
    const dateStr = getISTDateKey(d);
    setForm((prev) => ({ ...prev, classDate: dateStr }));
  };

  const currentDurationMins = calcDurationMins(form.startTime, form.endTime);

  const applyDuration = (mins) => {
    const endTimeStr = applyDurationToTime(form.startTime, mins);
    if (endTimeStr) {
      setForm((prev) => ({ ...prev, endTime: endTimeStr }));
    }
  };

  const extendTime = (mins) => {
    const endTimeStr = applyDurationToTime(form.endTime, mins);
    if (endTimeStr) {
      setForm((prev) => ({ ...prev, endTime: endTimeStr }));
    }
  };

  const handleStartTimeChange = (newStartTime) => {
    const duration = currentDurationMins || 60;
    const endTimeStr = applyDurationToTime(newStartTime, duration);
    setForm((prev) => ({
      ...prev,
      startTime: newStartTime,
      endTime: endTimeStr || prev.endTime,
    }));
  };

  const handleCopyJoinLink = () => {
    if (!form.classCode) return;
    const url = `${window.location.origin}/join/${form.classCode}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedLink(false), 2000);
  };

  /* ================= REGENERATE MEET ================= */
  const handleRegenerateMeet = async () => {
    if (!googleConnected) {
      showToast("Please connect your Google account from the profile dropdown in the top navbar first!", "warning", "Google Account");
      return;
    }

    try {
      setRegenerating(true);
      const res = await API.put(
        `/classes/update/${id}`,
        {
          ...form,
          autoRecord,
          invitedGuests,
          regenerateMeet: true,
        },
        { timeout: 60000 }
      );

      if (res.data?.class?.meetLink) {
        setForm((prev) => ({ ...prev, meetLink: res.data.class.meetLink }));
        showToast("Google Meet link successfully generated and attached!", "success", "Meet Linked");
      }
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to regenerate Meet link. Please try again."), "error");
    } finally {
      setRegenerating(false);
    }
  };

  /* ================= INPUT HANDLER ================= */
  const handleChange = (e) =>
    setForm({ ...form, [e.target.name]: e.target.value });

  /* ================= UPDATE ================= */
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (meetMode === "custom") {
      const trimmed = form.meetLink.trim();
      if (!trimmed) {
        showToast("Please enter a custom meeting link or switch to Auto-generate.", "warning", "Missing Link");
        return;
      }
      if (!isSafeHttpUrl(trimmed)) {
        showToast("Please enter a valid http:// or https:// meeting URL.", "warning", "Invalid Link");
        return;
      }
    }

    const startDateTime = new Date(`${form.classDate}T${form.startTime}:00+05:30`);
    let endDateTime = new Date(`${form.classDate}T${form.endTime}:00+05:30`);
    if (endDateTime <= startDateTime) {
      endDateTime = new Date(endDateTime.getTime() + 24 * 60 * 60 * 1000);
    }

    if (submitting) return;
    setSubmitting(true);

    try {
      const res = await API.put(
        `/classes/update/${id}`,
        {
          ...form,
          meetLink: form.meetLink.trim(),
          autoRecord,
          invitedGuests,
        },
        { timeout: 60000 }
      );

      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
      if (res.data?.recordingWarning) {
        showToast(res.data.recordingWarning, "warning", "Workspace Pro Required");
        redirectTimerRef.current = setTimeout(() => {
          navigate(form.branchId ? `/dashboard/${form.branchId}` : "/branches");
        }, 2800);
      } else if (autoRecord && !res.data?.class?.autoRecord) {
        showToast("Class updated! Note: Recording cannot start without a Google Workspace Pro account.", "warning", "Workspace Pro Required");
        redirectTimerRef.current = setTimeout(() => {
          navigate(form.branchId ? `/dashboard/${form.branchId}` : "/branches");
        }, 2800);
      } else {
        showToast("Class updated successfully!", "success", "Saved");
        redirectTimerRef.current = setTimeout(() => {
          navigate(form.branchId ? `/dashboard/${form.branchId}` : "/branches");
        }, 900);
      }
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to update class. Please try again."), "error");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-64px)] bg-[var(--bg)] flex justify-center items-center p-5 sm:p-9 transition-colors duration-200">
        <div className="flex flex-col items-center justify-center gap-3.5 p-10 text-[var(--subtext)] text-sm">
          <div className="w-8 h-8 border-3 border-[var(--border)] border-t-[var(--primary)] rounded-full animate-spin"></div>
          <p>Loading class details...</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-[calc(100vh-64px)] bg-[var(--bg)] flex justify-center items-center p-5 sm:p-9">
        <div
          role="alert"
          className="rounded-3xl border border-rose-500/25 bg-[var(--card)] p-8 text-center max-w-md w-full shadow-[var(--shadow-lg)]"
        >
          <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-400 flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[var(--text)] mb-1">
            Unable to load class
          </h2>
          <p className="text-xs sm:text-sm text-[var(--subtext)] mb-5">{loadError}</p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/branches")}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Branches</span>
            </button>
            <button
              type="button"
              onClick={fetchData}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs sm:text-sm font-semibold cursor-pointer"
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
    <div className="min-h-[calc(100vh-64px)] bg-[var(--bg)] flex justify-center items-center p-5 sm:p-9 transition-colors duration-200">
      <div className="bg-[var(--card)] p-6 sm:p-8.5 rounded-3xl w-full max-w-[500px] border border-[var(--border)] shadow-[var(--shadow-lg)] transition-all duration-200">
        {/* HEADER */}
        <h2 className="text-center mb-1 text-xl sm:text-[23px] font-extrabold text-[var(--text)] tracking-tight">
          Edit Class Session
        </h2>
        <p className="text-center text-[13px] text-[var(--subtext)] mb-6 leading-relaxed">
          Update class schedule, timings, Google Meet link, and access privacy
        </p>

        {/* CLASS CODE & SHARE BANNER */}
        {form.classCode && (
          <div className="flex items-center justify-between bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl p-2.5 sm:p-3.5 mb-5">
            <div className="flex flex-col gap-0.5">
              <span className="text-[10px] font-bold text-[var(--subtext)] tracking-wider">CLASS CODE</span>
              <span className="text-base font-extrabold text-[var(--primary)] tracking-widest">{form.classCode}</span>
            </div>
            <button
              type="button"
              className="bg-[var(--card)] border border-[var(--border)] text-[var(--text)] text-xs font-semibold py-1.5 px-3 rounded-lg cursor-pointer transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"
              onClick={handleCopyJoinLink}
            >
              {copiedLink ? "✓ Link Copied" : "📋 Copy Join Link"}
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {/* Class Name */}
          <div className="mb-4.5 flex flex-col gap-1.5">
            <label htmlFor="edit-className" className="text-[12.5px] font-bold text-[var(--text)] tracking-wide">Class Name</label>
            <input
              id="edit-className"
              name="className"
              placeholder="Ex: React Hooks & State Management"
              value={form.className}
              onChange={handleChange}
              className="w-full py-2.5 px-3.5 border-[1.5px] border-[var(--border)] rounded-lg text-[13.5px] bg-[var(--bg)] text-[var(--text)] outline-none transition-all duration-200 placeholder:text-[var(--text-muted)] focus:border-[var(--border-focus)] focus:bg-[var(--card)] focus:ring-2 focus:ring-[var(--primary-light)]"
              required
            />
          </div>

          {/* Subject */}
          <div className="mb-4.5 flex flex-col gap-1.5">
            <label htmlFor="edit-subject" className="text-[12.5px] font-bold text-[var(--text)] tracking-wide">Subject</label>
            <input
              id="edit-subject"
              name="subject"
              placeholder="Ex: Web Development"
              value={form.subject}
              onChange={handleChange}
              className="w-full py-2.5 px-3.5 border-[1.5px] border-[var(--border)] rounded-lg text-[13.5px] bg-[var(--bg)] text-[var(--text)] outline-none transition-all duration-200 placeholder:text-[var(--text-muted)] focus:border-[var(--border-focus)] focus:bg-[var(--card)] focus:ring-2 focus:ring-[var(--primary-light)]"
              required
            />
          </div>

          {/* Branch Switcher (if multiple exist) */}
          {branches.length > 0 && (
            <div className="mb-4.5 flex flex-col gap-1.5">
              <label htmlFor="edit-branchId" className="text-[12.5px] font-bold text-[var(--text)] tracking-wide">Branch</label>
              <select
                id="edit-branchId"
                name="branchId"
                className="w-full py-2.5 px-3.5 border-[1.5px] border-[var(--border)] rounded-lg text-[13.5px] bg-[var(--bg)] text-[var(--text)] outline-none transition-all duration-200 focus:border-[var(--border-focus)] focus:bg-[var(--card)] focus:ring-2 focus:ring-[var(--primary-light)] cursor-pointer"
                value={form.branchId}
                onChange={handleChange}
              >
                {branches.map((b) => (
                  <option key={b._id} value={b._id} className="bg-[var(--card)] text-[var(--text)]">
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Date of Class */}
          <div className="mb-4.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="edit-classDate" className="text-[12.5px] font-bold text-[var(--text)] tracking-wide">Date of Class</label>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  className="bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--subtext)] py-0.5 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer transition-all hover:bg-[var(--primary-light)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
                  onClick={() => setQuickDate("today")}
                >
                  Today
                </button>
                <button
                  type="button"
                  className="bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--subtext)] py-0.5 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer transition-all hover:bg-[var(--primary-light)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
                  onClick={() => setQuickDate("tomorrow")}
                >
                  Tomorrow
                </button>
              </div>
            </div>
            <div className="relative flex flex-col gap-1">
              <input
                id="edit-classDate"
                type="date"
                name="classDate"
                className="w-full py-2.5 px-3.5 border-[1.5px] border-[var(--border)] rounded-lg text-[13.5px] font-semibold bg-[var(--bg)] text-[var(--text)] outline-none cursor-pointer transition-all duration-200 focus:border-[var(--border-focus)] focus:bg-[var(--card)] focus:ring-2 focus:ring-[var(--primary-light)]"
                value={form.classDate}
                onChange={handleChange}
                required
              />
              <span className="text-[11.5px] font-medium text-[var(--primary)] pl-0.5">{formatDateDisplay(form.classDate)}</span>
            </div>
          </div>

          {/* Timings: Start & End Time */}
          <div className="mb-4.5 flex flex-col gap-1.5">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 min-w-0">
                <TimePickerInput
                  label="Start Time"
                  value={form.startTime}
                  onChange={handleStartTimeChange}
                />
              </div>

              <div className="flex-1 min-w-0">
                <TimePickerInput
                  label="End Time (Expiry)"
                  value={form.endTime}
                  onChange={(newTime) => setForm({ ...form, endTime: newTime })}
                />
              </div>
            </div>

            {/* Quick Duration & Extension Chips */}
            <div className="flex items-center gap-1.5 mt-2 flex-wrap">
              <span className="text-[11px] font-semibold text-[var(--subtext)]">Duration:</span>
              {[
                { label: "45m", mins: 45 },
                { label: "1h", mins: 60 },
                { label: "1.5h", mins: 90 },
                { label: "2h", mins: 120 },
              ].map((chip) => {
                const isActive = currentDurationMins === chip.mins;
                return (
                  <button
                    key={chip.mins}
                    type="button"
                    className={`text-[11.5px] font-bold py-1 px-3 rounded-full cursor-pointer transition-all duration-150 ${
                      isActive
                        ? "bg-[var(--primary)] text-white border border-[var(--primary)] shadow-[0_2px_8px_rgba(99,102,241,0.35)] scale-105"
                        : "bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] hover:bg-[var(--primary-light)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
                    }`}
                    onClick={() => applyDuration(chip.mins)}
                  >
                    {chip.label}
                  </button>
                );
              })}
              <span className="text-[var(--border)] text-[13px] mx-0.5">|</span>
              <span className="text-[11px] font-semibold text-[var(--subtext)]">Extend:</span>
              <button type="button" className="bg-emerald-500/10 text-[var(--success)] border border-emerald-500/30 text-[11.5px] font-semibold py-1 px-2.5 rounded-full cursor-pointer transition-all hover:bg-emerald-500/20 hover:border-[var(--success)] hover:-translate-y-0.5 active:scale-95" onClick={() => extendTime(30)}>
                +30m
              </button>
              <button type="button" className="bg-emerald-500/10 text-[var(--success)] border border-emerald-500/30 text-[11.5px] font-semibold py-1 px-2.5 rounded-full cursor-pointer transition-all hover:bg-emerald-500/20 hover:border-[var(--success)] hover:-translate-y-0.5 active:scale-95" onClick={() => extendTime(60)}>
                +1h
              </button>
            </div>
          </div>

          {/* Meeting Link Source Toggle */}
          <div className="mb-4.5 flex flex-col gap-1.5">
            <label className="text-[12.5px] font-bold text-[var(--text)] tracking-wide">
              Meeting Link Option
            </label>
            <div className="grid grid-cols-2 p-1 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl gap-1">
              <button
                type="button"
                onClick={() => setMeetMode("auto")}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer ${
                  meetMode === "auto"
                    ? "bg-[var(--card)] text-[var(--primary)] shadow-sm border border-[var(--border)]"
                    : "text-[var(--subtext)] hover:text-[var(--text)]"
                }`}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
                </svg>
                Auto-generate Meet
              </button>
              <button
                type="button"
                onClick={() => setMeetMode("custom")}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer ${
                  meetMode === "custom"
                    ? "bg-[var(--card)] text-[var(--primary)] shadow-sm border border-[var(--border)]"
                    : "text-[var(--subtext)] hover:text-[var(--text)]"
                }`}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
                </svg>
                Custom Meet Link
              </button>
            </div>
          </div>

          {/* AUTO-GENERATE MEET MODE: Access Type & Google Meet regenerator */}
          {meetMode === "auto" ? (
            <div className="flex flex-col gap-4 animate-[fadeIn_0.2s_ease-out]">
              {/* Meeting Access Mode: Visual Cards (Public vs Private) */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[12.5px] font-bold text-[var(--text)] tracking-wide">Meeting Privacy & Access Mode</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div
                    className={`border-[1.5px] border-[var(--border)] bg-[var(--bg)] rounded-xl p-3 cursor-pointer transition-all duration-200 flex flex-col gap-1 select-none hover:border-[var(--border-focus)] hover:bg-[var(--card-hover)] hover:-translate-y-0.5 ${
                      form.accessType === "open" ? "!border-[var(--primary)] !bg-[var(--primary-light)] ring-1 ring-[var(--primary)]" : ""
                    }`}
                    onClick={() => setForm({ ...form, accessType: "open" })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setForm({ ...form, accessType: "open" });
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    aria-pressed={form.accessType === "open"}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-base shrink-0">🌐</span>
                      <span className="text-[12.5px] font-bold text-[var(--text)] flex-1 leading-tight">Public / Open</span>
                      <span className={`w-4 h-4 rounded-full border-2 border-[var(--border)] flex items-center justify-center shrink-0 transition-all ${form.accessType === "open" ? "border-[var(--primary)] bg-[var(--primary)] after:content-[''] after:w-1.5 after:h-1.5 after:bg-white after:rounded-full" : ""}`}></span>
                    </div>
                    <p className="text-[11px] text-[var(--subtext)] leading-snug m-0">
                      Students join directly without host approval
                    </p>
                  </div>

                  <div
                    className={`border-[1.5px] border-[var(--border)] bg-[var(--bg)] rounded-xl p-3 cursor-pointer transition-all duration-200 flex flex-col gap-1 select-none hover:border-[var(--border-focus)] hover:bg-[var(--card-hover)] hover:-translate-y-0.5 ${
                      form.accessType === "restricted" ? "!border-[var(--primary)] !bg-[var(--primary-light)] ring-1 ring-[var(--primary)]" : ""
                    }`}
                    onClick={() => setForm({ ...form, accessType: "restricted" })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setForm({ ...form, accessType: "restricted" });
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    aria-pressed={form.accessType === "restricted"}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-base shrink-0">🔒</span>
                      <span className="text-[12.5px] font-bold text-[var(--text)] flex-1 leading-tight">Private / Restricted</span>
                      <span className={`w-4 h-4 rounded-full border-2 border-[var(--border)] flex items-center justify-center shrink-0 transition-all ${form.accessType === "restricted" ? "border-[var(--primary)] bg-[var(--primary)] after:content-[''] after:w-1.5 after:h-1.5 after:bg-white after:rounded-full" : ""}`}></span>
                    </div>
                    <p className="text-[11px] text-[var(--subtext)] leading-snug m-0">
                      Host approval required for each student
                    </p>
                  </div>
                </div>
              </div>

              {/* Regenerate Google Meet Button */}
              <div>
                <button
                  type="button"
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3.5 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg text-[var(--text)] text-[12.5px] font-semibold cursor-pointer transition-all hover:border-[#4285F4] hover:text-[#4285F4] hover:bg-[var(--card-hover)] disabled:opacity-60 disabled:cursor-not-allowed"
                  onClick={handleRegenerateMeet}
                  disabled={regenerating}
                >
                  {regenerating ? (
                    "🔄 Generating Meet Link..."
                  ) : (
                    <>
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                      </svg>
                      Generate Fresh Google Meet Link
                    </>
                  )}
                </button>
              </div>

              <div className="bg-[var(--primary-light)] border border-indigo-500/25 text-[var(--primary)] text-xs p-2.5 rounded-lg leading-relaxed">
                <span className="font-bold">📅 Google Calendar & Meet:</span> Generates an open Google Meet link and attaches it to your Google Calendar for seamless one-click joining.
              </div>

              {form.meetLink && (
                <div className="flex items-center justify-between p-2.5 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg text-xs">
                  <span className="text-[var(--subtext)] truncate mr-2">Attached: <strong className="text-[var(--text)]">{form.meetLink}</strong></span>
                  {isSafeHttpUrl(form.meetLink) && (
                    <a
                      href={form.meetLink}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[var(--primary)] font-semibold hover:underline shrink-0"
                    >
                      🚀 Test
                    </a>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* CUSTOM MEET LINK MODE: Paste link input */
            <div className="mb-4.5 flex flex-col gap-1.5 animate-[fadeIn_0.2s_ease-out]">
              <div className="flex items-center justify-between">
                <label htmlFor="edit-meetLink" className="text-[12.5px] font-bold text-[var(--text)] tracking-wide">
                  Paste Meeting Link <span className="text-red-500">*</span>
                </label>
                {isSafeHttpUrl(form.meetLink) && (
                  <a
                    href={form.meetLink.trim()}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11.5px] font-semibold text-[var(--primary)] hover:underline opacity-90 transition-opacity"
                  >
                    🚀 Test Link
                  </a>
                )}
              </div>
              <input
                id="edit-meetLink"
                name="meetLink"
                placeholder="https://meet.google.com/xyz-abc-def or Zoom / Teams link"
                value={form.meetLink}
                onChange={handleChange}
                required={meetMode === "custom"}
                autoFocus
                className="w-full py-2.5 px-3.5 border-[1.5px] border-[var(--border)] rounded-lg text-[13.5px] bg-[var(--bg)] text-[var(--text)] outline-none transition-all duration-200 placeholder:text-[var(--text-muted)] focus:border-[var(--border-focus)] focus:bg-[var(--card)] focus:ring-2 focus:ring-[var(--primary-light)]"
              />
              <p className="text-[11px] text-[var(--subtext)] m-0 leading-tight">
                Students will be redirected to this link immediately after submitting their attendance.
              </p>
            </div>
          )}

          {/* AUTO-RECORD (Workspace Pro) */}
          {meetMode === "auto" && (
            <div className={`mb-4.5 p-3.5 rounded-xl border transition-all ${
              autoRecord
                ? "border-amber-500/40 bg-amber-500/5"
                : "border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--card-hover)]"
            }`}>
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoRecord}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAutoRecord(checked);
                    if (checked) {
                      showToast(
                        "Google Workspace Pro or Education account required. Personal Google accounts (@gmail.com) cannot record meetings.",
                        "warning",
                        "Workspace Pro Required"
                      );
                    }
                  }}
                  className="mt-0.5 w-4 h-4 accent-amber-500 rounded cursor-pointer"
                />
                <div className="flex flex-col gap-1 w-full">
                  <div className="flex items-center gap-2">
                    <span className="text-[12.5px] font-bold text-[var(--text)]">🎥 Auto-record Meeting</span>
                    <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/20">
                      Workspace Pro
                    </span>
                  </div>
                  <span className="text-[11px] text-[var(--subtext)] leading-snug">
                    Recording starts automatically and the Drive link will be saved once the meeting concludes.
                  </span>
                  {autoRecord && (
                    <div className="mt-2 text-[11px] text-amber-400/90 bg-amber-500/10 border border-amber-500/20 rounded-lg p-2.5 flex items-start gap-1.5 leading-relaxed">
                      <span className="shrink-0 text-xs mt-0.5">⚠️</span>
                      <span>
                        <strong>Note:</strong> Standard personal Google accounts cannot record meetings. If your account is not Workspace Pro, the class will be updated without recording.
                      </span>
                    </div>
                  )}
                </div>
              </label>
            </div>
          )}

          {/* GUEST INVITATIONS (Calendar Invites & Co-hosts) */}
          <div className="mb-4.5 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label className="text-[12.5px] font-bold text-[var(--text)] tracking-wide flex items-center gap-1.5">
                <span>👥 Invite People</span>
                <span className="text-[11px] font-normal text-[var(--subtext)]">(Optional)</span>
              </label>
              {invitedGuests.length > 0 && (
                <span className="text-[11px] font-semibold text-[var(--primary)]">
                  {invitedGuests.length} invited
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                id="edit-guestEmail"
                type="email"
                aria-label="Guest email address"
                placeholder="guest@example.com"
                value={guestInput}
                onChange={(e) => setGuestInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddGuest();
                  }
                }}
                className="flex-1 py-2 px-3 border-[1.5px] border-[var(--border)] rounded-lg text-[13px] bg-[var(--bg)] text-[var(--text)] outline-none transition-all placeholder:text-[var(--text-muted)] focus:border-[var(--border-focus)] focus:bg-[var(--card)]"
              />

              <select
                aria-label="Guest role"
                value={guestRole}
                onChange={(e) => setGuestRole(e.target.value)}
                className="py-2 px-2.5 border-[1.5px] border-[var(--border)] rounded-lg text-[12px] font-semibold bg-[var(--bg)] text-[var(--text)] outline-none cursor-pointer focus:border-[var(--border-focus)]"
              >
                <option value="GUEST">Guest</option>
                <option value="COHOST">Co-host</option>
              </select>

              <button
                type="button"
                onClick={handleAddGuest}
                className="py-2 px-3.5 bg-[var(--bg-secondary)] hover:bg-[var(--primary)] hover:text-white border border-[var(--border)] text-[var(--text)] rounded-lg text-xs font-bold transition-all cursor-pointer"
              >
                + Add
              </button>
            </div>

            {/* Guest Chips */}
            {invitedGuests.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {invitedGuests.map((g) => (
                  <div
                    key={g.email}
                    className="inline-flex items-center gap-1.5 py-1 px-2.5 rounded-full bg-[var(--bg-secondary)] border border-[var(--border)] text-xs text-[var(--text)]"
                  >
                    <span className="font-medium">{g.email}</span>
                    <span
                      className={`text-[9px] uppercase font-bold px-1 rounded ${
                        g.role === "COHOST"
                          ? "bg-purple-500/15 text-purple-400 border border-purple-500/20"
                          : "bg-blue-500/15 text-blue-400 border border-blue-500/20"
                      }`}
                    >
                      {g.role}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${g.email}`}
                      onClick={() => handleRemoveGuest(g.email)}
                      className="ml-0.5 text-[var(--subtext)] hover:text-red-400 font-bold transition-colors cursor-pointer"
                      title="Remove guest"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[11px] text-[var(--subtext)] m-0 leading-tight">
              Guests will receive a calendar invitation with the meeting link directly in their inbox.
            </p>
          </div>

          {/* BUTTONS */}
          <div className="flex flex-col-reverse sm:flex-row gap-3 mt-4">
            <button
              type="button"
              className="flex-1 py-3 px-4 bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] rounded-lg text-sm font-semibold cursor-pointer transition-all hover:bg-[var(--card-hover)] hover:border-[var(--subtext)]"
              onClick={() => navigate(form.branchId ? `/dashboard/${form.branchId}` : "/branches")}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-2 py-3 px-4 bg-gradient-to-br from-[var(--primary)] to-purple-600 text-white border-0 rounded-lg text-[14.5px] font-bold cursor-pointer transition-all duration-200 shadow-[0_4px_14px_rgba(99,102,241,0.35)] hover:-translate-y-0.5 hover:shadow-[0_6px_20px_rgba(99,102,241,0.5)] disabled:opacity-60 disabled:cursor-not-allowed"
              disabled={submitting}
            >
              {submitting ? "Saving Changes..." : "Save Changes"}
            </button>
          </div>
        </form>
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

export default EditClass;

