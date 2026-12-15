import { google } from "googleapis";
import { createOAuth2Client } from "../config/googleOAuth.js";

/**
 * Clean and extract a Google Meet meeting code from any URL or raw code.
 * E.g., "https://meet.google.com/sat-fojq-pyt?authuser=0" -> "sat-fojq-pyt"
 */
export const extractMeetingCode = (meetLink = "") => {
  if (!meetLink) return "";
  const match = meetLink.match(/([a-z]{3}-[a-z]{4}-[a-z]{3})/i);
  if (match) return match[1].toLowerCase();

  // Fallback cleanup
  const clean = meetLink.split("/").pop().split("?")[0].trim().toLowerCase();
  return clean;
};

/**
 * Initialize Google Meet API client for a teacher.
 */
export const getMeetClient = (teacher) => {
  if (!teacher?.googleAccessToken && !teacher?.googleRefreshToken) {
    throw new Error("Teacher does not have a connected Google account");
  }
  const client = createOAuth2Client();
  client.setCredentials({
    access_token: teacher.googleAccessToken,
    refresh_token: teacher.googleRefreshToken,
  });
  return google.meet({ version: "v2", auth: client });
};

/**
 * Fetch conference records associated with a meeting space.
 * Inspects recent conference records and matches against the meeting code.
 */
export const fetchConferenceRecordsForMeeting = async (teacher, meetLink) => {
  const code = extractMeetingCode(meetLink);
  if (!code) return [];

  const meet = getMeetClient(teacher);
  let records = [];

  try {
    // Prefer direct server-side filter by meeting code (works for custom & auto Meet links)
    try {
      const filteredRes = await meet.conferenceRecords.list({
        filter: `space.meeting_code="${code}"`,
        pageSize: 100,
      });
      const filtered = filteredRes.data?.conferenceRecords || [];
      if (filtered.length > 0) {
        records = filtered;
      }
    } catch (filterErr) {
      const fStatus = filterErr?.status || filterErr?.code;
      if (fStatus === 401 || fStatus === 403) throw filterErr;
      // Fall back to paginated scan if filter syntax is unsupported
    }

    if (records.length === 0) {
      const spaceCache = new Map();
      let pageToken = undefined;

      for (let page = 0; page < 5; page++) {
        const res = await meet.conferenceRecords.list({ pageSize: 100, pageToken });
        const allRecords = res.data?.conferenceRecords || [];

        for (const r of allRecords) {
          if (!r.space) continue;
          let spaceCode = spaceCache.get(r.space);

          if (spaceCode === undefined) {
            try {
              const s = await meet.spaces.get({ name: r.space });
              spaceCode = (s.data?.meetingCode || "").toLowerCase().trim();
              spaceCache.set(r.space, spaceCode);
            } catch (spaceErr) {
              if (spaceErr?.status === 403 || spaceErr?.code === 403) throw spaceErr;
              spaceCache.set(r.space, "");
            }
          }

          if (spaceCode && spaceCode === code) {
            records.push(r);
          }
        }

        pageToken = res.data?.nextPageToken;
        if (!pageToken || records.length > 0) break;
      }
    }
  } catch (err) {
    const msg = `${err?.message || ""} ${err?.response?.data?.error || ""}`.toLowerCase();
    if (
      err?.status === 401 ||
      err?.code === 401 ||
      err?.status === 403 ||
      err?.code === 403 ||
      msg.includes("invalid_grant") ||
      msg.includes("invalid credentials") ||
      msg.includes("insufficient") ||
      msg.includes("permission") ||
      msg.includes("token")
    ) {
      throw err;
    }
    console.warn("Conference records lookup error:", err.message);
  }

  // Sort latest first
  records.sort((a, b) => new Date(b.startTime || 0) - new Date(a.startTime || 0));
  return records;
};

const mapWithConcurrency = async (items, concurrency, mapper) => {
  const results = new Array(items.length);
  let nextIndex = 0;

  const worker = async () => {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await mapper(items[idx], idx);
    }
  };

  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
};

/**
 * Fetch all participants and their granular join/leave sessions for a conference record.
 */
export const fetchAllParticipantSessions = async (teacher, conferenceRecordName) => {
  const meet = getMeetClient(teacher);
  const rawParticipants = [];
  let pageToken = undefined;

  do {
    const participantsRes = await meet.conferenceRecords.participants.list({
      parent: conferenceRecordName,
      pageSize: 100,
      pageToken,
    });
    const batch = participantsRes.data?.participants || [];
    rawParticipants.push(...batch);
    pageToken = participantsRes.data?.nextPageToken;
  } while (pageToken);

  const detailedParticipants = await mapWithConcurrency(rawParticipants, 5, async (p) => {
    const displayName =
      p.signedinUser?.displayName ||
      p.anonymousUser?.displayName ||
      p.phoneUser?.displayName ||
      "Unknown";

    const userEmail = p.signedinUser?.user || ""; // user resource string or email

    const sessions = [];
    try {
      let sessPageToken = undefined;
      do {
        const sessRes = await meet.conferenceRecords.participants.participantSessions.list({
          parent: p.name,
          pageSize: 100,
          pageToken: sessPageToken,
        });
        sessions.push(...(sessRes.data?.participantSessions || []));
        sessPageToken = sessRes.data?.nextPageToken;
      } while (sessPageToken);
    } catch (sessErr) {
      console.warn(`Failed to fetch sessions for participant ${p.name}:`, sessErr.message);
    }

    const parsedSessions = sessions.map((s) => {
      const joinedAt = s.startTime ? new Date(s.startTime) : null;
      const leftAt = s.endTime ? new Date(s.endTime) : null;
      let durationSeconds = 0;
      if (joinedAt && leftAt) {
        durationSeconds = Math.max(0, Math.round((leftAt.getTime() - joinedAt.getTime()) / 1000));
      }
      return {
        joinedAt,
        leftAt,
        durationSeconds,
      };
    });

    return {
      name: p.name,
      displayName,
      userEmail,
      earliestStartTime: p.earliestStartTime ? new Date(p.earliestStartTime) : null,
      latestEndTime: p.latestEndTime ? new Date(p.latestEndTime) : null,
      sessions: parsedSessions,
    };
  });

  return detailedParticipants;
};

/**
 * Aggregate participant sessions across multiple conference records of the same meeting space.
 */
export const aggregateParticipantsFromRecords = async (teacher, conferenceRecords) => {
  const participantsMap = {};

  const allRecordParticipants = await mapWithConcurrency(conferenceRecords, 5, (rec) =>
    fetchAllParticipantSessions(teacher, rec.name)
  );

  for (const parts of allRecordParticipants) {
    for (const p of parts) {
      const normalizedEmail = (p.userEmail || "").toLowerCase().trim();
      const key = normalizedEmail
        ? `email:${normalizedEmail}`
        : `anon:${p.name || p.displayName || "unknown"}`;
      if (!participantsMap[key]) {
        participantsMap[key] = {
          displayName: p.displayName,
          userEmail: p.userEmail,
          sessions: [...p.sessions],
          earliestStartTime: p.earliestStartTime,
          latestEndTime: p.latestEndTime,
        };
      } else {
        participantsMap[key].sessions.push(...p.sessions);
        if (p.earliestStartTime && (!participantsMap[key].earliestStartTime || p.earliestStartTime < participantsMap[key].earliestStartTime)) {
          participantsMap[key].earliestStartTime = p.earliestStartTime;
        }
        if (p.latestEndTime && (!participantsMap[key].latestEndTime || p.latestEndTime > participantsMap[key].latestEndTime)) {
          participantsMap[key].latestEndTime = p.latestEndTime;
        }
      }
    }
  }

  return Object.values(participantsMap);
};

/**
 * Fetch recording Drive links from the conference records if available.
 */
export const fetchMeetingRecordings = async (teacher, conferenceRecordName) => {
  const meet = getMeetClient(teacher);
  try {
    let pageToken = undefined;
    do {
      const recRes = await meet.conferenceRecords.recordings.list({
        parent: conferenceRecordName,
        pageSize: 100,
        pageToken,
      });
      const recordings = recRes.data?.recordings || [];
      for (const rec of recordings) {
        if (rec.state === "ACTIVE" || rec.state === "RECORDING_STATE_UNSPECIFIED" || rec.driveDestination) {
          const driveFileId = rec.driveDestination?.file || "";
          const exportUri = rec.driveDestination?.exportUri || "";
          const recordingUrl = exportUri || (driveFileId ? `https://drive.google.com/file/d/${driveFileId}/view` : "");
          if (recordingUrl) {
            return {
              recordingUrl,
              recordingFileId: driveFileId,
            };
          }
        }
      }
      pageToken = recRes.data?.nextPageToken;
    } while (pageToken);
  } catch (err) {
    console.warn("Failed to fetch conference recordings:", err.message);
  }
  return null;
};

/**
 * Break string into normalized lowercase alphanumeric tokens.
 */
const getTokens = (str) => {
  return (str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 0);
};

/**
 * Calculate token overlap similarity between two names (order-independent).
 * E.g., "Ch.Bhaskar" and "Bhaskar. ch" produces a score of 1.0 (exact match).
 */
const tokenSimilarity = (name1, name2) => {
  const t1 = getTokens(name1);
  const t2 = getTokens(name2);
  if (t1.length === 0 || t2.length === 0) return 0;

  let matches = 0;
  for (const word1 of t1) {
    if (t2.some((word2) => word1 === word2 || (word1.length > 2 && word2.length > 2 && (word1.includes(word2) || word2.includes(word1))))) {
      matches++;
    }
  }
  return matches / Math.max(t1.length, t2.length);
};

const mergeIntervalsMs = (intervals) => {
  if (intervals.length === 0) return 0;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [curStart, curEnd] = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const [s, e] = sorted[i];
    if (s <= curEnd) {
      curEnd = Math.max(curEnd, e);
    } else {
      total += curEnd - curStart;
      curStart = s;
      curEnd = e;
    }
  }
  return total + (curEnd - curStart);
};

/**
 * Correlate attendance records against Meet participants telemetry.
 */
export const matchParticipantsToAttendance = (attendanceDocs, meetParticipants, meetingEndTime) => {
  const updates = [];
  const usedParticipantIndices = new Set();

  // Pass 1: Match by Email or Tokenized Name Similarity (>= 0.5)
  for (const doc of attendanceDocs) {
    const student = doc.student;
    if (!student) continue;

    const studentEmail = (student.email || "").toLowerCase().trim();
    const studentName = student.fullName || "";

    let bestMatchIdx = -1;
    let bestScore = 0;

    meetParticipants.forEach((p, idx) => {
      if (usedParticipantIndices.has(idx)) return;
      const pEmail = (p.userEmail || "").toLowerCase().trim();
      if (pEmail && studentEmail && pEmail === studentEmail) {
        bestMatchIdx = idx;
        bestScore = 2; // email exact match
        return;
      }

      const score = tokenSimilarity(studentName, p.displayName);
      if (score > bestScore && score >= 0.5) {
        bestScore = score;
        bestMatchIdx = idx;
      }
    });

    if (bestMatchIdx !== -1) {
      usedParticipantIndices.add(bestMatchIdx);
      const matched = meetParticipants[bestMatchIdx];

      const intervals = [];
      let latestLeave = matched.latestEndTime;
      let hasActiveSession = false;

      const meetingEndMs = meetingEndTime ? new Date(meetingEndTime).getTime() : null;
      const fallbackEndMs =
        meetingEndMs && !Number.isNaN(meetingEndMs) && meetingEndMs < Date.now()
          ? meetingEndMs
          : Date.now();

      matched.sessions.forEach((s) => {
        const startMs = s.joinedAt ? s.joinedAt.getTime() : null;
        if (!s.leftAt) {
          hasActiveSession = true;
          if (startMs && fallbackEndMs > startMs) {
            intervals.push([startMs, fallbackEndMs]);
          }
        } else {
          const endMs = s.leftAt.getTime();
          if (startMs && endMs > startMs) {
            intervals.push([startMs, endMs]);
          }
          if (!latestLeave || s.leftAt > latestLeave) {
            latestLeave = s.leftAt;
          }
        }
      });

      const totalSeconds = Math.round(mergeIntervalsMs(intervals) / 1000);

      const durationMins = totalSeconds === 0 ? 0 : Math.max(1, Math.round(totalSeconds / 60));
      let exitStatus = "completed";
      if (hasActiveSession) {
        exitStatus = "active";
      } else if (durationMins < 5) {
        exitStatus = "left_early";
      } else if (meetingEndTime && latestLeave) {
        const diffMins = Math.round((new Date(meetingEndTime) - new Date(latestLeave)) / 60000);
        if (diffMins > 15) {
          exitStatus = "left_early";
        }
      }

      updates.push({
        attendanceId: doc._id,
        joinedAt: matched.earliestStartTime,
        leftAt: latestLeave,
        durationMins,
        exitStatus,
        meetSessions: matched.sessions,
        lastSyncedAt: new Date(),
      });
    }
  }

  return updates;
};
