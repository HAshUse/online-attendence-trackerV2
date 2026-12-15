import { useState, useEffect, useRef } from "react";
import API from "../services/api";
import { useNavigate, useParams } from "react-router-dom";
import Toast from "../components/Toast";
import TimePickerInput from "../components/TimePickerInput";
import {
  ArrowLeft,
  Calendar,
  Clock,
  Globe,
  Lock,
  Video,
  Users,
  AlertTriangle,
  ExternalLink,
  Link2,
} from "lucide-react";
import {
  getInitialTimes,
  getISTDateKey,
  formatDateDisplay,
  applyDurationToTime,
  calcDurationMins,
  isSafeHttpUrl,
  extractApiErrorMessage,
} from "../utils/dateTimeHelpers";

function CreateClass() {
  const navigate = useNavigate();
  const { branchId } = useParams();
  const [loading, setLoading] = useState(false);

  const initial = getInitialTimes();

  const [meetMode, setMeetMode] = useState("auto"); // "auto" | "custom"
  const [autoRecord, setAutoRecord] = useState(false);
  const [invitedGuests, setInvitedGuests] = useState([]);
  const [guestInput, setGuestInput] = useState("");
  const [guestRole, setGuestRole] = useState("GUEST");
  const [toast, setToast] = useState(null);
  const redirectTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  const showToast = (message, type = "info", title = "") => {
    setToast({ message, type, title, id: Date.now() });
  };

  const [form, setForm] = useState({
    className: "",
    subject: "",
    classDate: initial.todayStr,
    startTime: initial.startTimeStr,
    endTime: initial.endTimeStr,
    accessType: "open",
    meetLink: "",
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

  const handleStartTimeChange = (newStartTime) => {
    const duration = currentDurationMins || 60;
    const endTimeStr = applyDurationToTime(newStartTime, duration);
    setForm((prev) => ({
      ...prev,
      startTime: newStartTime,
      endTime: endTimeStr || prev.endTime,
    }));
  };

  /* ================= INPUT HANDLER ================= */
  const handleChange = (e) =>
    setForm({ ...form, [e.target.name]: e.target.value });

  /* ================= CREATE CLASS ================= */
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (meetMode === "custom") {
      const trimmedLink = form.meetLink.trim();
      if (!trimmedLink) {
        showToast("Please enter your custom meeting link or switch to Auto-generate.", "warning", "Missing Link");
        return;
      }
      if (!isSafeHttpUrl(trimmedLink)) {
        showToast("Please enter a valid http:// or https:// meeting URL.", "warning", "Invalid Link");
        return;
      }
    }

    const startDateTime = new Date(`${form.classDate}T${form.startTime}:00+05:30`);
    let endDateTime = new Date(`${form.classDate}T${form.endTime}:00+05:30`);
    if (endDateTime <= startDateTime) {
      endDateTime = new Date(endDateTime.getTime() + 24 * 60 * 60 * 1000);
    }

    if (endDateTime <= new Date()) {
      showToast("The class end time has already passed! Please select a future time or date.", "warning", "Time Expired");
      return;
    }

    if (loading) return;
    setLoading(true);

    try {
      const res = await API.post(
        "/classes/create",
        {
          ...form,
          meetLink: meetMode === "custom" ? form.meetLink.trim() : "",
          autoRecord: meetMode === "auto" ? autoRecord : false,
          invitedGuests,
          branchId,
        },
        { timeout: 60000 }
      );

      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
      if (res.data?.recordingWarning) {
        showToast(res.data.recordingWarning, "warning", "Workspace Pro Required");
        redirectTimerRef.current = setTimeout(() => {
          navigate(`/dashboard/${branchId}`);
        }, 2800);
      } else if (autoRecord && !res.data?.autoRecord) {
        showToast(
          "Class scheduled! Note: Recording cannot start because your Google account does not have a Workspace Pro subscription.",
          "warning",
          "Workspace Pro Required"
        );
        redirectTimerRef.current = setTimeout(() => {
          navigate(`/dashboard/${branchId}`);
        }, 2800);
      } else {
        showToast("Class scheduled successfully!", "success", "Scheduled");
        redirectTimerRef.current = setTimeout(() => {
          navigate(`/dashboard/${branchId}`);
        }, 900);
      }
    } catch (err) {
      showToast(extractApiErrorMessage(err, "Failed to create class. Please try again."), "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-64px)] bg-[var(--bg)] px-4 py-7 sm:px-6 md:px-8 transition-colors duration-200">
      <div className="max-w-5xl mx-auto">
        {/* PAGE HEADER */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <button
              type="button"
              onClick={() => navigate(`/dashboard/${branchId}`)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--subtext)] hover:text-[var(--primary)] transition-colors mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Classes</span>
            </button>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-heading)] tracking-tight m-0">
              Schedule New Class
            </h2>
            <p className="text-xs sm:text-sm text-[var(--subtext)] mt-1 mb-0">
              Set up class details, timing, and Google Meet preferences.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN: DETAILS, TIMING & INVITES */}
          <div className="lg:col-span-7 space-y-5">
            {/* CARD 1: CLASS DETAILS & SCHEDULE */}
            <div className="bg-[var(--card)] p-5 sm:p-6 rounded-2xl border border-[var(--border)] shadow-[var(--shadow-sm)] space-y-5">
              <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--border)]">
                <div className="w-8 h-8 rounded-lg bg-[var(--primary-light)] text-[var(--primary)] flex items-center justify-center">
                  <Calendar className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-heading)] m-0">Class Details & Schedule</h3>
                  <p className="text-[11px] text-[var(--subtext)] m-0">Basic info and IST session window</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Class Name */}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="create-className" className="text-xs font-bold text-[var(--subtext)] uppercase tracking-wider">
                    Class Name
                  </label>
                  <input
                    id="create-className"
                    name="className"
                    placeholder="Ex: React Hooks & State"
                    value={form.className}
                    onChange={handleChange}
                    className="w-full h-10 px-3.5 border-[1.5px] border-[var(--border)] rounded-xl text-[13.5px] bg-[var(--bg)] text-[var(--text)] outline-none transition-all duration-200 placeholder:text-[var(--text-muted)] focus:border-[var(--border-focus)] focus:bg-[var(--card)] focus:ring-2 focus:ring-[var(--primary-light)]"
                    required
                  />
                </div>

                {/* Subject */}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="create-subject" className="text-xs font-bold text-[var(--subtext)] uppercase tracking-wider">
                    Subject
                  </label>
                  <input
                    id="create-subject"
                    name="subject"
                    placeholder="Ex: Web Development"
                    value={form.subject}
                    onChange={handleChange}
                    className="w-full h-10 px-3.5 border-[1.5px] border-[var(--border)] rounded-xl text-[13.5px] bg-[var(--bg)] text-[var(--text)] outline-none transition-all duration-200 placeholder:text-[var(--text-muted)] focus:border-[var(--border-focus)] focus:bg-[var(--card)] focus:ring-2 focus:ring-[var(--primary-light)]"
                    required
                  />
                </div>
              </div>

              {/* Date of Class */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="create-classDate" className="text-xs font-bold text-[var(--subtext)] uppercase tracking-wider">
                    Date of Class
                  </label>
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
                <div className="flex flex-col gap-1">
                  <input
                    id="create-classDate"
                    type="date"
                    name="classDate"
                    className="w-full h-10 px-3.5 border-[1.5px] border-[var(--border)] rounded-xl text-[13.5px] font-semibold bg-[var(--bg)] text-[var(--text)] outline-none cursor-pointer transition-all duration-200 focus:border-[var(--border-focus)] focus:bg-[var(--card)] focus:ring-2 focus:ring-[var(--primary-light)]"
                    value={form.classDate}
                    onChange={handleChange}
                    required
                  />
                  <span className="text-[11.5px] font-medium text-[var(--primary)] pl-0.5">{formatDateDisplay(form.classDate)}</span>
                </div>
              </div>

              {/* Class Timings: Start & End Time */}
              <div className="flex flex-col gap-2.5 pt-1 border-t border-[var(--border)]">
                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <div className="flex-1 min-w-0">
                    <TimePickerInput
                      label="Start Time"
                      value={form.startTime}
                      onChange={handleStartTimeChange}
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <TimePickerInput
                      label="End Time"
                      value={form.endTime}
                      onChange={(newTime) => setForm({ ...form, endTime: newTime })}
                    />
                  </div>
                </div>

                {/* Quick Duration Chips */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-semibold text-[var(--subtext)] inline-flex items-center gap-1 mr-1">
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    Duration:
                  </span>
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
                            ? "bg-[var(--primary)] text-white border border-[var(--primary)] shadow-[0_2px_8px_rgba(99,102,241,0.35)]"
                            : "bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text)] hover:bg-[var(--primary-light)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
                        }`}
                        onClick={() => applyDuration(chip.mins)}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* CARD 2: GUEST INVITATIONS */}
            <div className="bg-[var(--card)] p-5 sm:p-6 rounded-2xl border border-[var(--border)] shadow-[var(--shadow-sm)] flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <label className="text-sm font-bold text-[var(--text-heading)] flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-[var(--primary-light)] text-[var(--primary)] flex items-center justify-center">
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                  <span>Invite People</span>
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
                  id="create-guestEmail"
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
                  className="flex-1 h-10 px-3 border-[1.5px] border-[var(--border)] rounded-xl text-[13px] bg-[var(--bg)] text-[var(--text)] outline-none transition-all placeholder:text-[var(--text-muted)] focus:border-[var(--border-focus)] focus:bg-[var(--card)]"
                />

                <select
                  aria-label="Guest role"
                  value={guestRole}
                  onChange={(e) => setGuestRole(e.target.value)}
                  className="h-10 px-2.5 border-[1.5px] border-[var(--border)] rounded-xl text-[12px] font-semibold bg-[var(--bg)] text-[var(--text)] outline-none cursor-pointer focus:border-[var(--border-focus)]"
                >
                  <option value="GUEST">Guest</option>
                  <option value="COHOST">Co-host</option>
                </select>

                <button
                  type="button"
                  onClick={handleAddGuest}
                  className="h-10 px-3.5 bg-[var(--bg-secondary)] hover:bg-[var(--primary)] hover:text-white border border-[var(--border)] text-[var(--text)] rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0"
                >
                  + Add
                </button>
              </div>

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
          </div>

          {/* RIGHT COLUMN: MEETING LINK, ACCESS & SUBMIT */}
          <div className="lg:col-span-5 bg-[var(--card)] p-5 sm:p-6 rounded-2xl border border-[var(--border)] shadow-[var(--shadow-sm)] space-y-4 lg:sticky lg:top-24">
            <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--border)]">
              <div className="w-8 h-8 rounded-lg bg-[var(--primary-light)] text-[var(--primary)] flex items-center justify-center">
                <Video className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[var(--text-heading)] m-0">Meeting & Access</h3>
                <p className="text-[11px] text-[var(--subtext)] m-0">Link generation and student entry rules</p>
              </div>
            </div>

            {/* Meeting Link Source Toggle */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-[var(--subtext)] uppercase tracking-wider">
                Meeting Link Option
              </label>
              <div className="grid grid-cols-2 p-1 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setMeetMode("auto");
                    setForm({ ...form, meetLink: "" });
                  }}
                  className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer ${
                    meetMode === "auto"
                      ? "bg-[var(--card)] text-[var(--primary)] shadow-sm border border-[var(--border)]"
                      : "text-[var(--subtext)] hover:text-[var(--text)]"
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Auto-generate</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMeetMode("custom")}
                  className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer ${
                    meetMode === "custom"
                      ? "bg-[var(--card)] text-[var(--primary)] shadow-sm border border-[var(--border)]"
                      : "text-[var(--subtext)] hover:text-[var(--text)]"
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Custom Link</span>
                </button>
              </div>
            </div>

            {/* AUTO-GENERATE MEET MODE: Access Type & Google Calendar info */}
            {meetMode === "auto" ? (
              <div className="flex flex-col gap-4 animate-[fadeIn_0.2s_ease-out]">
                {/* Meeting Access Mode: Visual Cards */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-[var(--subtext)] uppercase tracking-wider">Meeting Access Mode</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div
                      className={`border-[1.5px] border-[var(--border)] bg-[var(--bg)] rounded-xl p-3 cursor-pointer transition-all duration-200 flex flex-col gap-1.5 select-none hover:border-[var(--border-focus)] hover:bg-[var(--card-hover)] ${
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
                        <Globe className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                        <span className="text-xs font-bold text-[var(--text)] flex-1 leading-tight">Open to Everyone</span>
                        <span className={`w-4 h-4 rounded-full border-2 border-[var(--border)] flex items-center justify-center shrink-0 transition-all ${form.accessType === "open" ? "border-[var(--primary)] bg-[var(--primary)] after:content-[''] after:w-1.5 after:h-1.5 after:bg-white after:rounded-full" : ""}`}></span>
                      </div>
                      <p className="text-[11px] text-[var(--subtext)] leading-snug m-0">
                        Students join directly without waiting for host approval
                      </p>
                    </div>

                    <div
                      className={`border-[1.5px] border-[var(--border)] bg-[var(--bg)] rounded-xl p-3 cursor-pointer transition-all duration-200 flex flex-col gap-1.5 select-none hover:border-[var(--border-focus)] hover:bg-[var(--card-hover)] ${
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
                        <Lock className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                        <span className="text-xs font-bold text-[var(--text)] flex-1 leading-tight">Host Approval</span>
                        <span className={`w-4 h-4 rounded-full border-2 border-[var(--border)] flex items-center justify-center shrink-0 transition-all ${form.accessType === "restricted" ? "border-[var(--primary)] bg-[var(--primary)] after:content-[''] after:w-1.5 after:h-1.5 after:bg-white after:rounded-full" : ""}`}></span>
                      </div>
                      <p className="text-[11px] text-[var(--subtext)] leading-snug m-0">
                        Teacher must admit each student manually before entering
                      </p>
                    </div>
                  </div>
                </div>

                <div className="bg-[var(--primary-light)] border border-indigo-500/25 text-[var(--primary)] text-xs p-3 rounded-xl leading-relaxed flex items-start gap-2">
                  <Calendar className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong>Google Calendar & Meet:</strong> An open Google Meet link will be automatically generated and synced to your Google Calendar.
                  </span>
                </div>
              </div>
            ) : (
              /* CUSTOM MEET LINK MODE: Paste link input */
              <div className="flex flex-col gap-1.5 animate-[fadeIn_0.2s_ease-out]">
                <div className="flex items-center justify-between">
                  <label htmlFor="create-meetLink" className="text-xs font-bold text-[var(--subtext)] uppercase tracking-wider">
                    Paste Meeting Link <span className="text-red-500">*</span>
                  </label>
                  {isSafeHttpUrl(form.meetLink) && (
                    <a
                      href={form.meetLink.trim()}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--primary)] hover:underline"
                    >
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      <span>Test Link</span>
                    </a>
                  )}
                </div>
                <input
                  id="create-meetLink"
                  name="meetLink"
                  placeholder="https://meet.google.com/xyz-abc-def or Zoom / Teams link"
                  value={form.meetLink}
                  onChange={handleChange}
                  required={meetMode === "custom"}
                  autoFocus
                  className="w-full h-10 px-3.5 border-[1.5px] border-[var(--border)] rounded-xl text-[13px] bg-[var(--bg)] text-[var(--text)] outline-none transition-all duration-200 placeholder:text-[var(--text-muted)] focus:border-[var(--border-focus)] focus:bg-[var(--card)] focus:ring-2 focus:ring-[var(--primary-light)]"
                />
                <p className="text-[11px] text-[var(--subtext)] m-0 leading-tight">
                  Students will be redirected to this link immediately after submitting their attendance.
                </p>
              </div>
            )}

            {/* AUTO-RECORD (Workspace Pro) */}
            {meetMode === "auto" && (
              <div className={`p-3.5 rounded-xl border transition-all ${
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
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-[var(--text)] inline-flex items-center gap-1.5">
                        <Video className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                        Auto-record Meeting
                      </span>
                      <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/20">
                        Workspace Pro
                      </span>
                    </div>
                    <span className="text-[11px] text-[var(--subtext)] leading-snug">
                      Recording starts automatically and the Drive link will be saved once the meeting concludes.
                    </span>
                    {autoRecord && (
                      <div className="mt-2 text-[11px] text-amber-400/90 bg-amber-500/10 border border-amber-500/20 rounded-lg p-2.5 flex items-start gap-1.5 leading-relaxed">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                          <strong>Note:</strong> Standard personal Google accounts cannot record meetings. If your account is not Workspace Pro, the class will be scheduled normally without recording.
                        </span>
                      </div>
                    )}
                  </div>
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 bg-gradient-to-br from-[var(--primary)] to-purple-600 text-white border-0 rounded-xl text-sm font-bold cursor-pointer transition-all duration-200 shadow-[0_4px_14px_rgba(99,102,241,0.35)] tracking-wide hover:-translate-y-0.5 hover:shadow-[0_6px_20px_rgba(99,102,241,0.5)] active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed disabled:transform-none"
            >
              {loading ? "Scheduling Class..." : meetMode === "auto" ? "Schedule Class & Auto-Create Meet" : "Schedule Class with Custom Link"}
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

export default CreateClass;