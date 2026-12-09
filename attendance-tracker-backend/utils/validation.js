import mongoose from "mongoose";

export const isValidObjectId = (id) =>
  id != null &&
  mongoose.isValidObjectId(id) &&
  /^[a-fA-F0-9]{24}$/.test(String(id || ""));

export const isValidEmail = (email) =>
  typeof email === "string" &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) &&
  email.trim().length <= 254;

export const isSafeHttpUrl = (url) => {
  if (typeof url !== "string" || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

export const sanitizeSpreadsheetCell = (val) => {
  if (typeof val === "string" && /^[=+\-@\t\r]/.test(val)) {
    return `'${val}`;
  }
  return val;
};

export const isValidDateString = (str) => {
  if (typeof str !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
};

export const isValidTimeString = (str) => {
  if (typeof str !== "string") return false;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(str.trim());
};
