import { parse24, format24 } from "../utils/dateTimeHelpers";

const HOURS_LIST = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
const BASE_MINUTES = ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"];

export default function TimePickerInput({ label, value, onChange }) {
  const { hour, minute, period } = parse24(value);

  // Preserve non-5-minute values (e.g. "03" from expiresAt fallback) in sorted options
  const minutesList = BASE_MINUTES.includes(minute)
    ? BASE_MINUTES
    : [...BASE_MINUTES, minute].sort((a, b) => Number(a) - Number(b));

  const handleHourChange = (newHour) => {
    onChange(format24(newHour, minute, period));
  };

  const handleMinuteChange = (newMin) => {
    onChange(format24(hour, newMin, period));
  };

  const handlePeriodChange = (newPeriod) => {
    onChange(format24(hour, minute, newPeriod));
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text)]">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
        {label}
      </span>
      <div className="flex items-center gap-1 bg-[var(--bg)] border-[1.5px] border-[var(--border)] rounded-lg p-1 transition-all focus-within:border-[var(--border-focus)] focus-within:bg-[var(--card)] focus-within:ring-2 focus-within:ring-[var(--primary-light)]">
        {/* Hour */}
        <select
          aria-label={`${label} hour`}
          className="flex-1 bg-transparent border-0 outline-none text-sm font-bold text-[var(--text)] py-1.5 px-0.5 text-center cursor-pointer rounded hover:bg-[var(--bg-secondary)] focus:bg-[var(--bg-secondary)]"
          value={hour}
          onChange={(e) => handleHourChange(e.target.value)}
        >
          {HOURS_LIST.map((h) => (
            <option key={h} value={h} className="bg-[var(--card)] text-[var(--text)]">
              {h}
            </option>
          ))}
        </select>

        <span className="text-sm font-extrabold text-[var(--subtext)] select-none" aria-hidden="true">
          :
        </span>

        {/* Minute */}
        <select
          aria-label={`${label} minute`}
          className="flex-1 bg-transparent border-0 outline-none text-sm font-bold text-[var(--text)] py-1.5 px-0.5 text-center cursor-pointer rounded hover:bg-[var(--bg-secondary)] focus:bg-[var(--bg-secondary)]"
          value={minute}
          onChange={(e) => handleMinuteChange(e.target.value)}
        >
          {minutesList.map((m) => (
            <option key={m} value={m} className="bg-[var(--card)] text-[var(--text)]">
              {m}
            </option>
          ))}
        </select>

        {/* AM / PM Pills */}
        <div
          className="inline-flex bg-[var(--bg-secondary)] rounded-md p-0.5 gap-0.5"
          role="group"
          aria-label={`${label} AM or PM`}
        >
          <button
            type="button"
            aria-label={`${label} AM`}
            aria-pressed={period === "AM"}
            className={`border-0 text-[11px] font-bold py-1 px-1.5 rounded cursor-pointer transition-all leading-none ${
              period === "AM"
                ? "bg-[var(--primary)] text-white shadow-[0_1px_4px_rgba(99,102,241,0.4)]"
                : "bg-transparent text-[var(--subtext)]"
            }`}
            onClick={() => handlePeriodChange("AM")}
          >
            AM
          </button>
          <button
            type="button"
            aria-label={`${label} PM`}
            aria-pressed={period === "PM"}
            className={`border-0 text-[11px] font-bold py-1 px-1.5 rounded cursor-pointer transition-all leading-none ${
              period === "PM"
                ? "bg-[var(--primary)] text-white shadow-[0_1px_4px_rgba(99,102,241,0.4)]"
                : "bg-transparent text-[var(--subtext)]"
            }`}
            onClick={() => handlePeriodChange("PM")}
          >
            PM
          </button>
        </div>
      </div>
    </div>
  );
}
