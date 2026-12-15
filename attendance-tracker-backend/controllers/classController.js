import mongoose from "mongoose";
import Class from "../models/Class.js";
import Attendance from "../models/Attendance.js";
import Branch from "../models/Branch.js";
import Teacher from "../models/Teacher.js";
import College from "../models/College.js";
import { createMeetLink } from "../services/googleCalendar.js";
import {
  isValidObjectId,
  isSafeHttpUrl,
  isValidDateString,
  isValidTimeString,
} from "../utils/validation.js";

/**
 * Helper to parse date & time strings into a Date object in IST (Asia/Kolkata, UTC+05:30)
 * @param {string} dateStr - "YYYY-MM-DD" e.g. "2026-09-29"
 * @param {string} timeStr - "HH:mm" e.g. "20:00"
 * @returns {Date}
 */
export const parseISTDateTime = (dateStr, timeStr) => {
  if (!dateStr) return new Date();
  const t = (timeStr || "23:59").trim();
  const parts = t.split(":");
  const hh = parts[0].padStart(2, "0");
  const mm = (parts[1] || "00").padStart(2, "0");
  const ss = (parts[2] || "00").padStart(2, "0");
  // Always attach +05:30 (IST) offset
  const isoWithIST = `${dateStr.trim()}T${hh}:${mm}:${ss}+05:30`;
  const dt = new Date(isoWithIST);
  return isNaN(dt.getTime()) ? new Date() : dt;
};

/**
 * Format a Date as YYYY-MM-DD in IST (Asia/Kolkata).
 * @param {Date|string} dateVal
 * @returns {string}
 */
export const getISTDateKey = (dateVal) => {
  if (!dateVal) return "";
  const dt = new Date(dateVal);
  if (isNaN(dt.getTime())) return "";
  return dt.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
};

export const createClass = async (req, res) => {
  try {
    const {
      className,
      subject,
      classDate,
      startTime,
      endTime,
      meetLink: customMeetLink,
      expiresAt,
      branchId,
      accessType,
      autoRecord,
      invitedGuests,
    } = req.body;

    if (!String(className || "").trim() || !String(subject || "").trim() || !branchId) {
      return res.status(400).json({ message: "Class name, subject, and branch are required" });
    }

    if (mongoose.connection.readyState === 1 && !isValidObjectId(branchId)) {
      return res.status(400).json({ message: "Invalid branch ID" });
    }

    if (classDate && !isValidDateString(classDate)) {
      return res.status(400).json({ message: "Invalid class date format (expected YYYY-MM-DD)" });
    }

    if (startTime && !isValidTimeString(startTime)) {
      return res.status(400).json({ message: "Invalid start time format (expected HH:mm)" });
    }

    if (endTime && !isValidTimeString(endTime)) {
      return res.status(400).json({ message: "Invalid end time format (expected HH:mm)" });
    }

    if (expiresAt && isNaN(new Date(expiresAt).getTime())) {
      return res.status(400).json({ message: "Invalid expiration date" });
    }

    // 🔐 validate branch ownership
    const branch = await Branch.findOne({
      _id: branchId,
      teacher: req.user._id,
      deletedAt: null
    });

    if (!branch) {
      return res.status(403).json({ message: "Invalid branch selected" });
    }

    // Determine start & end Datetime in IST (+05:30)
    let startDateTime, endDateTime;
    if (classDate && startTime && endTime) {
      startDateTime = parseISTDateTime(classDate, startTime);
      endDateTime = parseISTDateTime(classDate, endTime);
      if (endDateTime <= startDateTime) {
        endDateTime = new Date(endDateTime.getTime() + 24 * 60 * 60 * 1000);
      }
    } else if (classDate && startTime) {
      startDateTime = parseISTDateTime(classDate, startTime);
      endDateTime = new Date(startDateTime.getTime() + 2 * 60 * 60 * 1000);
    } else if (expiresAt) {
      startDateTime = new Date();
      endDateTime = new Date(expiresAt);
    } else {
      startDateTime = new Date();
      endDateTime = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2 hours default
    }

    // Determine Meet Link: Use custom link if provided, else auto-generate via Google Calendar if connected
    let finalMeetLink = (customMeetLink || "").trim();
    let recordingWarning = null;
    let actualAutoRecord = false;
    let googleAuthFailed = false;

    if (finalMeetLink.toLowerCase().includes("meet.google.com/new")) {
      return res.status(400).json({
        message: "Please provide a specific meeting link (meet.google.com/new creates a separate room for each person).",
      });
    }

    if (finalMeetLink && !isSafeHttpUrl(finalMeetLink)) {
      return res.status(400).json({
        message: "Meeting link must be a valid http:// or https:// URL.",
      });
    }

    const hasGoogleAuth = Boolean(req.user?.googleAccessToken || req.user?.googleRefreshToken);

    if (!finalMeetLink && hasGoogleAuth) {
      try {
        const meetResult = await createMeetLink(
          req.user,
          `${className} - ${subject}`,
          startDateTime,
          endDateTime,
          `Branch: ${branch.name}`,
          accessType || "open",
          {
            autoRecord: !!autoRecord,
            guests: Array.isArray(invitedGuests) ? invitedGuests : [],
          }
        );

        if (typeof meetResult === "object" && meetResult !== null) {
          finalMeetLink = meetResult.meetLink;
          recordingWarning = meetResult.recordingWarning;
          actualAutoRecord = !!meetResult.autoRecordSuccess;
        } else {
          finalMeetLink = meetResult;
        }
      } catch (calendarErr) {
        console.error("Google Calendar Meet link creation failed:", calendarErr.message);
        if (`${calendarErr.message}`.toLowerCase().includes("invalid_grant")) {
          googleAuthFailed = true;
          await Teacher.findByIdAndUpdate(req.user._id, {
            $unset: {
              googleAccessToken: 1,
              googleRefreshToken: 1,
              googleTokenExpiry: 1,
              googleEmail: 1,
              googleConnectedAt: 1,
            },
          }).catch(() => {});
        }
      }
    }

    // Never fall back to meet.google.com/new (it puts every student in a separate room)
    if (!finalMeetLink) {
      const msg = !hasGoogleAuth || googleAuthFailed
        ? "Google account is disconnected. Please reconnect your Google account or paste a meeting link manually."
        : "Could not auto-generate a Google Meet link. Please reconnect Google or paste a meeting link manually.";
      return res.status(400).json({ message: msg });
    }

    const normalizedAccessType = accessType || "open";
    if (!["open", "restricted"].includes(normalizedAccessType)) {
      return res.status(400).json({ message: "Invalid accessType. Must be 'open' or 'restricted'." });
    }

    // 🔢 ensure unique 6 digit code (retry on concurrent E11000 collision)
    let newClass;
    for (let attempt = 0; attempt < 3; attempt++) {
      let classCode;
      let exists = true;
      while (exists) {
        classCode = Math.floor(100000 + Math.random() * 900000).toString();
        exists = await Class.exists({ classCode });
      }

      try {
        newClass = await Class.create({
          className: String(className).trim(),
          subject: String(subject).trim(),
          meetLink: finalMeetLink,
          classCode,
          branch: branchId,
          classDate: classDate || "",
          startTime: startTime || "",
          endTime: endTime || "",
          expiresAt: endDateTime,
          accessType: normalizedAccessType,
          autoRecord: !!actualAutoRecord,
          invitedGuests: Array.isArray(invitedGuests) ? invitedGuests : [],
          teacher: req.user._id
        });
        break;
      } catch (createErr) {
        if (createErr?.code !== 11000 || attempt === 2) throw createErr;
      }
    }

    res.status(201).json({
      ...newClass.toObject(),
      recordingWarning: recordingWarning || (autoRecord && !actualAutoRecord ? "Auto-recording could not be enabled: You do not have a Google Workspace Pro or Education account." : null),
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getMyClasses = async (req, res) => {
  try {
    const teacherId = req.user._id;
    let { branchId } = req.query;

    // base filter → teacher only
    const filter = { teacher: teacherId };

    // ⭐ APPLY BRANCH FILTER ONLY IF VALID
    if (
      branchId &&
      branchId !== "undefined" &&
      branchId !== "null" &&
      isValidObjectId(branchId)
    ) {
      filter.branch = branchId;
    }

    const classes = await Class.find(filter)
      .populate("branch", "name")
      .sort({ createdAt: -1 })
      .lean();

    const classIds = classes.map((c) => c._id);
    const [attCounts, collegeStrength] = await Promise.all([
      classIds.length > 0
        ? Attendance.aggregate([
            { $match: { class: { $in: classIds } } },
            { $group: { _id: "$class", count: { $sum: 1 } } },
          ])
        : [],
      College.aggregate([
        { $match: { isActive: true } },
        { $group: { _id: null, total: { $sum: "$totalStudents" } } },
      ]),
    ]);

    const countMap = Object.fromEntries(attCounts.map((a) => [a._id.toString(), a.count]));
    const expectedStudents = collegeStrength[0]?.total || 0;

    const enriched = classes.map((c) => ({
      ...c,
      attendanceCount: countMap[c._id.toString()] || 0,
      expectedStudents,
    }));

    res.status(200).json(enriched);

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateClass = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      className,
      subject,
      meetLink,
      expiresAt,
      branchId,
      classDate,
      startTime,
      endTime,
      accessType,
      autoRecord,
      invitedGuests,
      regenerateMeet
    } = req.body;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid class ID" });
    }

    if (branchId && !isValidObjectId(branchId)) {
      return res.status(400).json({ message: "Invalid branch ID" });
    }

    if (classDate && !isValidDateString(classDate)) {
      return res.status(400).json({ message: "Invalid class date format (expected YYYY-MM-DD)" });
    }

    if (startTime && !isValidTimeString(startTime)) {
      return res.status(400).json({ message: "Invalid start time format (expected HH:mm)" });
    }

    if (endTime && !isValidTimeString(endTime)) {
      return res.status(400).json({ message: "Invalid end time format (expected HH:mm)" });
    }

    if (expiresAt && isNaN(new Date(expiresAt).getTime())) {
      return res.status(400).json({ message: "Invalid expiration date" });
    }

    const classDoc = await Class.findOne({
      _id: id,
      teacher: req.user._id
    });

    if (!classDoc)
      return res.status(404).json({ message: "Class not found or unauthorized" });

    // validate branch change
    if (branchId) {
      const branch = await Branch.findOne({
        _id: branchId,
        teacher: req.user._id,
        deletedAt: null
      });

      if (!branch)
        return res.status(403).json({ message: "Invalid branch selected" });

      classDoc.branch = branchId;
    }

    if (className && String(className).trim()) classDoc.className = String(className).trim();
    if (subject && String(subject).trim()) classDoc.subject = String(subject).trim();
    if (accessType !== undefined) {
      if (!["open", "restricted"].includes(accessType)) {
        return res.status(400).json({ message: "Invalid accessType. Must be 'open' or 'restricted'." });
      }
      classDoc.accessType = accessType;
    }
    if (autoRecord !== undefined) classDoc.autoRecord = !!autoRecord;
    if (Array.isArray(invitedGuests)) classDoc.invitedGuests = invitedGuests;

    // Handle Timings in IST (+05:30)
    let startDateTime = null;
    let endDateTime = null;

    if (classDate && startTime && endTime) {
      startDateTime = parseISTDateTime(classDate, startTime);
      endDateTime = parseISTDateTime(classDate, endTime);
      if (endDateTime <= startDateTime) {
        endDateTime = new Date(endDateTime.getTime() + 24 * 60 * 60 * 1000);
      }
      classDoc.classDate = classDate;
      classDoc.startTime = startTime;
      classDoc.endTime = endTime;
      classDoc.expiresAt = endDateTime;
    } else if (classDate && startTime) {
      startDateTime = parseISTDateTime(classDate, startTime);
      endDateTime = new Date(startDateTime.getTime() + 2 * 60 * 60 * 1000);
      classDoc.classDate = classDate;
      classDoc.startTime = startTime;
      classDoc.endTime = "";
      classDoc.expiresAt = endDateTime;
    } else if (expiresAt) {
      endDateTime = new Date(expiresAt);
      classDoc.expiresAt = endDateTime;
    }

    // Handle Google Meet Link regeneration if requested
    let updateRecordingWarning = null;
    const hasGoogleAuth = Boolean(req.user?.googleAccessToken || req.user?.googleRefreshToken);
    if (regenerateMeet && hasGoogleAuth) {
      try {
        const start = startDateTime || new Date();
        const end = endDateTime || classDoc.expiresAt || new Date(Date.now() + 60 * 60 * 1000);
        const meetResult = await createMeetLink(
          req.user,
          `${classDoc.className} - ${classDoc.subject}`,
          start,
          end,
          "Updated Class Session",
          classDoc.accessType || "open",
          {
            autoRecord: classDoc.autoRecord,
            guests: classDoc.invitedGuests || [],
          }
        );
        if (typeof meetResult === "object" && meetResult !== null) {
          if (meetResult.meetLink) classDoc.meetLink = meetResult.meetLink;
          updateRecordingWarning = meetResult.recordingWarning;
          classDoc.autoRecord = !!meetResult.autoRecordSuccess;
        } else if (meetResult) {
          classDoc.meetLink = meetResult;
        }
      } catch (calErr) {
        console.error("Failed to regenerate Google Meet link:", calErr.message);
        if (`${calErr.message}`.toLowerCase().includes("invalid_grant")) {
          await Teacher.findByIdAndUpdate(req.user._id, {
            $unset: {
              googleAccessToken: 1,
              googleRefreshToken: 1,
              googleTokenExpiry: 1,
              googleEmail: 1,
              googleConnectedAt: 1,
            },
          }).catch(() => {});
        }
      }
    } else if (meetLink !== undefined && String(meetLink).trim() !== "") {
      const trimmedMeet = String(meetLink).trim();
      if (trimmedMeet.toLowerCase().includes("meet.google.com/new")) {
        return res.status(400).json({
          message: "Please provide a specific meeting link (meet.google.com/new creates a separate room for each person).",
        });
      }
      if (!isSafeHttpUrl(trimmedMeet)) {
        return res.status(400).json({
          message: "Meeting link must be a valid http:// or https:// URL.",
        });
      }
      classDoc.meetLink = trimmedMeet;
    }

    await classDoc.save();

    res.json({
      message: "Class updated successfully",
      class: classDoc,
      recordingWarning: updateRecordingWarning || (classDoc.autoRecord ? null : null),
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const deleteClass = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid class ID" });
    }

    const classDoc = await Class.findOne({
      _id: id,
      teacher: req.user._id
    });

    if (!classDoc)
      return res.status(404).json({ message: "Class not found or unauthorized" });

    await Attendance.deleteMany({ class: id });
    await classDoc.deleteOne();

    res.json({ message: "Class deleted successfully" });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getClassByCode = async (req, res) => {
  try {
    const { classCode } = req.params;

    const foundClass = await Class.findOne({ classCode }).populate("branch", "name deletedAt");

    if (!foundClass) {
      return res.status(404).json({
        message: "Invalid or non-existent class link"
      });
    }

    if (foundClass.branch?.deletedAt) {
      return res.status(404).json({
        message: "Invalid or non-existent class link"
      });
    }

    if (
      foundClass.branch &&
      typeof foundClass.branch === "string" &&
      (mongoose.connection.readyState === 1 || Boolean(Branch.findById?.mock))
    ) {
      const branchDoc = await Branch.findById(foundClass.branch);
      if (branchDoc?.deletedAt) {
        return res.status(404).json({
          message: "Invalid or non-existent class link"
        });
      }
    }

    if (
      foundClass.teacher &&
      (mongoose.connection.readyState === 1 || Boolean(Teacher.findById?.mock))
    ) {
      const teacherDoc = await Teacher.findById(foundClass.teacher);
      if (teacherDoc?.deletedAt) {
        return res.status(404).json({
          message: "Invalid or non-existent class link"
        });
      }
    }

    const isExpired = new Date(foundClass.expiresAt) <= new Date();

    // Note: meetLink is intentionally NOT returned here (public endpoint).
    // It is only returned by POST /attendance/mark after attendance is recorded.
    res.status(200).json({ 
      className: foundClass.className,
      subject: foundClass.subject,
      branch: foundClass.branch?.name || "General",
      branchId: foundClass.branch?._id,
      classDate: foundClass.classDate,
      startTime: foundClass.startTime,
      endTime: foundClass.endTime,
      expiresAt: foundClass.expiresAt,
      isExpired
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getSingleClass = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid class ID" });
    }

    const cls = await Class.findById(req.params.id).populate("branch", "_id name");

    if (!cls) return res.status(404).json({ message: "Class not found" });

    if (cls.teacher.toString() !== req.user._id.toString())
      return res.status(403).json({ message: "Not authorized" });

    res.json(cls);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
