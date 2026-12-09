/**
 * Convert "HH:MM" (24h) to 12-hour object { hour, minute, period }.
 */
export function parse24(timeStr) {
  if (!timeStr || typeof timeStr !== "string") {
    return { hour: "12", minute: "00", period: "PM" };
  }
  const [hStr, mStr] = timeStr.split(":");
  let h = parseInt(hStr, 10);
  if (Number.isNaN(h)) h = 12;
  const mNum = parseInt(mStr, 10);
  const m = String(Number.isNaN(mNum) ? 0 : Math.min(59, Math.max(0, mNum))).padStart(2, "0");
  const period = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return { hour: String(h).padStart(2, "0"), minute: m, period };
}

/**
 * Convert { hour, minute, period } to "HH:MM" (24h).
 */
export function format24(hour, minute, period) {
  let h = parseInt(hour, 10);
  if (Number.isNaN(h)) h = 12;
  if (period === "PM" && h < 12) h += 12;
  if (period === "AM" && h === 12) h = 0;
  const mNum = parseInt(minute, 10);
  const mStr = String(Number.isNaN(mNum) ? 0 : Math.min(59, Math.max(0, mNum))).padStart(2, "0");
  return `${String(h).padStart(2, "0")}:${mStr}`;
}

/**
 * Format initial date and 5-minute rounded start/end times in IST.
 */
export function getInitialTimes(nowDate = new Date()) {
  const now =
    nowDate instanceof Date && !Number.isNaN(nowDate.getTime()) ? nowDate : new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const ist = new Date(utc + 330 * 60000);

  let mins = Math.ceil(ist.getMinutes() / 5) * 5;
  if (mins >= 60) {
    ist.setHours(ist.getHours() + 1);
    mins = 0;
  }
  ist.setMinutes(mins, 0, 0);

  const y = ist.getFullYear();
  const m = String(ist.getMonth() + 1).padStart(2, "0");
  const d = String(ist.getDate()).padStart(2, "0");
  const todayStr = `${y}-${m}-${d}`;

  const startH = String(ist.getHours()).padStart(2, "0");
  const startM = String(ist.getMinutes()).padStart(2, "0");
  const startTimeStr = `${startH}:${startM}`;

  const later = new Date(ist.getTime() + 60 * 60 * 1000);
  const endH = String(later.getHours()).padStart(2, "0");
  const endM = String(later.getMinutes()).padStart(2, "0");
  const endTimeStr = `${endH}:${endM}`;

  return { todayStr, startTimeStr, endTimeStr };
}

/**
 * Returns YYYY-MM-DD in Asia/Kolkata timezone (matches backend getISTDateKey).
 */
export function getISTDateKey(dateVal) {
  if (!dateVal) return "";
  const dt = dateVal instanceof Date ? dateVal : new Date(dateVal);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

/**
 * Returns YYYY-MM for a class object aligned to classDate / IST createdAt.
 */
export function getISTMonthKey(cls) {
  if (!cls) return "";
  const dateKey =
    typeof cls.classDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(cls.classDate)
      ? cls.classDate
      : getISTDateKey(cls.createdAt);
  return dateKey ? dateKey.slice(0, 7) : "";
}

/**
 * Format YYYY-MM-DD into readable display string (e.g., "Wed, Apr 15, 2026").
 */
export function formatDateDisplay(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return "";
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return "";
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Add duration in minutes to a 24h "HH:MM" time string, wrapping across midnight.
 */
export function applyDurationToTime(startTime, mins) {
  if (!startTime || typeof startTime !== "string") return "";
  const [hStr, mStr] = startTime.split(":");
  const h = parseInt(hStr || "0", 10);
  const m = parseInt(mStr || "0", 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return "";
  const delta = Number(mins) || 0;
  const totalMins = (((h * 60 + m + delta) % 1440) + 1440) % 1440;
  const endH = Math.floor(totalMins / 60);
  const endM = totalMins % 60;
  return `${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}`;
}

/**
 * Calculate positive duration in minutes between two 24h "HH:MM" strings.
 */
export function calcDurationMins(startTime, endTime) {
  if (!startTime || !endTime) return 0;
  const [sh, sm] = String(startTime).split(":").map(Number);
  const [eh, em] = String(endTime).split(":").map(Number);
  if ([sh, sm, eh, em].some(Number.isNaN)) return 0;
  const startMins = sh * 60 + sm;
  let endMins = eh * 60 + em;
  if (endMins <= startMins) endMins += 24 * 60;
  return endMins - startMins;
}

/**
 * Validate that a URL uses http: or https: protocol.
 */
export function isSafeHttpUrl(url) {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Extract a user-friendly error message from an Axios/API error object.
 */
export function extractApiErrorMessage(
  err,
  fallback = "Something went wrong. Please try again."
) {
  if (!err) return fallback;
  const dataMsg = err?.response?.data?.message;
  if (typeof dataMsg === "string" && dataMsg.trim()) return dataMsg.trim();
  if (typeof err?.response?.data === "string" && err.response.data.trim()) {
    return err.response.data.trim();
  }
  if (typeof err?.message === "string" && err.message.trim()) return err.message.trim();
  if (typeof err === "string" && err.trim()) return err.trim();
  return fallback;
}
