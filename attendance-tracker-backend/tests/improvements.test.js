import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import nodemailer from "nodemailer";
import { google } from "googleapis";
import XLSX from "xlsx";

import { app } from "../server.js";
import { resetRateLimiters } from "../middleware/rateLimitMiddleware.js";
import {
  isValidObjectId,
  isValidEmail,
  isSafeHttpUrl,
  sanitizeSpreadsheetCell,
  isValidDateString,
  isValidTimeString,
} from "../utils/validation.js";
import Teacher from "../models/Teacher.js";
import Branch from "../models/Branch.js";
import Class from "../models/Class.js";
import Attendance from "../models/Attendance.js";
import Student from "../models/Student.js";
import College from "../models/College.js";
import { deleteCollege } from "../controllers/collegeController.js";
import {
  createClass,
  updateClass,
  getClassByCode,
  getISTDateKey,
} from "../controllers/classController.js";
import { markAttendance } from "../controllers/attendanceController.js";
import {
  exportAttendance,
  exportOverallAttendanceExcel,
} from "../controllers/exportController.js";
import {
  matchParticipantsToAttendance,
  aggregateParticipantsFromRecords,
} from "../services/googleMeetTelemetry.js";
import { cleanAttendanceWithLLM } from "../services/llmAttendanceCleaner.js";
import {
  sendStakeholderExcelEmail,
  sendLowAttendanceMail,
} from "../services/mailer.js";
import { enqueueSheetWrite } from "../services/googleSheets.js";
import { aiCleanAndDispatchAttendance } from "../controllers/aiReportController.js";

process.env.NODE_ENV = "test";
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = "test-jwt-secret-key";
}

const VALID_OID_1 = "507f1f77bcf86cd799439011";
const VALID_OID_2 = "507f1f77bcf86cd799439012";
const VALID_OID_3 = "507f1f77bcf86cd799439013";

const makeTeacherToken = (id = VALID_OID_1) =>
  jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: "1h" });

const makeAdminToken = (email = "admin@test.com") =>
  jwt.sign({ role: "admin", email }, process.env.JWT_SECRET, { expiresIn: "1h" });

const mockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
  };
  res.setHeader = (name, val) => {
    res.headers[name.toLowerCase()] = val;
  };
  res.getHeader = (name) => res.headers[name.toLowerCase()];
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data) => {
    res.body = data;
    return res;
  };
  res.send = (data) => {
    res.body = data;
    return res;
  };
  return res;
};

const startTestServer = async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
};

/* =====================================================
   1. EXPRESS APP HTTP INTEGRATION & RATE LIMITING
===================================================== */
test("HTTP integration: root, health, JSON 404, malformed JSON 400, security headers", async (t) => {
  const { baseUrl, close } = await startTestServer();
  t.after(close);

  const rootRes = await fetch(`${baseUrl}/`);
  assert.equal(rootRes.status, 200);
  const rootText = await rootRes.text();
  assert.match(rootText, /Attendance Tracker Backend Running/);
  assert.equal(rootRes.headers.get("x-content-type-options"), "nosniff");
  assert.equal(rootRes.headers.get("x-frame-options"), "DENY");
  assert.equal(rootRes.headers.get("referrer-policy"), "strict-origin-when-cross-origin");

  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.status, "ok");
  assert.equal(typeof healthJson.uptime, "number");

  const notFoundRes = await fetch(`${baseUrl}/api/nonexistent-endpoint`);
  assert.equal(notFoundRes.status, 404);
  assert.match(notFoundRes.headers.get("content-type") || "", /application\/json/);
  const notFoundJson = await notFoundRes.json();
  assert.equal(notFoundJson.message, "API endpoint not found");

  const badJsonRes = await fetch(`${baseUrl}/api/teachers/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid json",
  });
  assert.equal(badJsonRes.status, 400);
  const badJsonBody = await badJsonRes.json();
  assert.equal(badJsonBody.message, "Invalid JSON payload");
});

test("HTTP integration: rate limiter enforces 429 with Retry-After and resets via resetRateLimiters()", async (t) => {
  resetRateLimiters();
  t.after(() => resetRateLimiters());

  const { baseUrl, close } = await startTestServer();
  t.after(close);

  const headers = {
    "Content-Type": "application/json",
    "x-test-rate-limit": "1",
    "x-forwarded-for": "198.51.100.42",
  };

  // authRateLimiter max is 30 per window; invalid payloads return 400 without touching DB
  for (let i = 0; i < 30; i++) {
    const res = await fetch(`${baseUrl}/api/teachers/login`, {
      method: "POST",
      headers,
      body: JSON.stringify({ email: "bad", password: "" }),
    });
    assert.equal(res.status, 400, `Request ${i + 1} should not be rate-limited yet`);
  }

  const blockedRes = await fetch(`${baseUrl}/api/teachers/login`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email: "bad", password: "" }),
  });
  assert.equal(blockedRes.status, 429);
  const retryAfter = Number(blockedRes.headers.get("retry-after"));
  assert.ok(retryAfter >= 1, "Retry-After header should be >= 1");
  const blockedBody = await blockedRes.json();
  assert.match(blockedBody.message, /too many/i);

  resetRateLimiters();
  const afterResetRes = await fetch(`${baseUrl}/api/teachers/login`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email: "bad", password: "" }),
  });
  assert.equal(afterResetRes.status, 400);
});

/* =====================================================
   2. AUTH, VALIDATION & OBJECTID RBAC
===================================================== */
test("validation helpers check ObjectId, email, URL, date, time, and spreadsheet cells", () => {
  assert.equal(isValidObjectId(VALID_OID_1), true);
  assert.equal(isValidObjectId("not-an-object-id"), false);
  assert.equal(isValidObjectId("123456789012"), false);
  assert.equal(isValidObjectId(null), false);

  assert.equal(isValidEmail("student@example.com"), true);
  assert.equal(isValidEmail("invalid-email"), false);
  assert.equal(isValidEmail("  "), false);

  assert.equal(isSafeHttpUrl("https://meet.google.com/abc-defg-hij"), true);
  assert.equal(isSafeHttpUrl("http://localhost:5173"), true);
  assert.equal(isSafeHttpUrl("javascript:alert(1)"), false);
  assert.equal(isSafeHttpUrl("data:text/html,<script>alert(1)</script>"), false);

  assert.equal(isValidDateString("2026-02-28"), true);
  assert.equal(isValidDateString("2026-02-30"), false);
  assert.equal(isValidTimeString("23:59"), true);
  assert.equal(isValidTimeString("24:00"), false);

  assert.equal(sanitizeSpreadsheetCell("=CMD()"), "'=CMD()");
  assert.equal(sanitizeSpreadsheetCell("+1+1"), "'+1+1");
  assert.equal(sanitizeSpreadsheetCell("-2+3"), "'-2+3");
  assert.equal(sanitizeSpreadsheetCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(sanitizeSpreadsheetCell("\t=1"), "'\t=1");
  assert.equal(sanitizeSpreadsheetCell("\r=1"), "'\r=1");
  assert.equal(sanitizeSpreadsheetCell("Alice"), "Alice");
  assert.equal(sanitizeSpreadsheetCell(42), 42);
});

test("HTTP auth: registerTeacher validates email & password length; adminLogin uses timing-safe check", async (t) => {
  const prevEmail = process.env.ADMIN_EMAIL;
  const prevPass = process.env.ADMIN_PASSWORD;
  process.env.ADMIN_EMAIL = "Admin@Barabari.org";
  process.env.ADMIN_PASSWORD = "SuperSecretAdminPassword!";
  t.after(() => {
    if (prevEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevEmail;
    if (prevPass === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevPass;
  });

  const { baseUrl, close } = await startTestServer();
  t.after(close);

  // Whitespace-only name
  const resBlank = await fetch(`${baseUrl}/api/teachers/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "   ", email: "t@test.com", password: "password123" }),
  });
  assert.equal(resBlank.status, 400);

  // Invalid email
  const resBadEmail = await fetch(`${baseUrl}/api/teachers/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Teacher", email: "not-an-email", password: "password123" }),
  });
  assert.equal(resBadEmail.status, 400);
  assert.match((await resBadEmail.json()).message, /valid email/i);

  // Short password (< 6)
  const resShortPass = await fetch(`${baseUrl}/api/teachers/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Teacher", email: "t@test.com", password: "12345" }),
  });
  assert.equal(resShortPass.status, 400);
  assert.match((await resShortPass.json()).message, /at least 6/i);

  // Admin login: wrong password
  const resAdminBad = await fetch(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@barabari.org", password: "wrong-password" }),
  });
  assert.equal(resAdminBad.status, 401);

  // Admin login: wrong email
  const resAdminBadEmail = await fetch(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "other@barabari.org", password: "SuperSecretAdminPassword!" }),
  });
  assert.equal(resAdminBadEmail.status, 401);

  // Admin login: valid credentials (case-insensitive email)
  const resAdminOk = await fetch(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "  admin@barabari.org ", password: "SuperSecretAdminPassword!" }),
  });
  assert.equal(resAdminOk.status, 200);
  const adminJson = await resAdminOk.json();
  assert.ok(adminJson.token);
  assert.equal(adminJson.admin.role, "admin");
  assert.equal(adminJson.admin.email, "admin@barabari.org");
});

test("HTTP RBAC & ObjectId validation: invalid ObjectId params return 400 instead of 500 across routes", async (t) => {
  t.mock.method(Teacher, "findById", () => ({
    select: async () => ({
      _id: VALID_OID_1,
      name: "Teacher One",
      email: "t1@test.com",
      deletedAt: null,
    }),
  }));
  t.mock.method(Teacher, "find", () => ({
    select: async () => [],
  }));

  const { baseUrl, close } = await startTestServer();
  t.after(close);

  const teacherHeaders = {
    Authorization: `Bearer ${makeTeacherToken(VALID_OID_1)}`,
    "Content-Type": "application/json",
  };
  const adminHeaders = {
    Authorization: `Bearer ${makeAdminToken()}`,
    "Content-Type": "application/json",
  };

  const teacherInvalidIdRequests = [
    ["GET", "/api/branches/invalid-id"],
    ["PUT", "/api/branches/invalid-id", { name: "Renamed" }],
    ["DELETE", "/api/branches/invalid-id"],
    ["GET", "/api/branches/invalid-id/analytics"],
    ["GET", "/api/classes/single/invalid-id"],
    ["PUT", "/api/classes/update/invalid-id", { className: "Updated" }],
    ["DELETE", "/api/classes/delete/invalid-id"],
    ["GET", "/api/attendance/class/invalid-id"],
    ["GET", "/api/attendance/sync-meet/invalid-id"],
    ["POST", "/api/attendance/ai-preview/invalid-id", {}],
    ["POST", "/api/attendance/ai-dispatch/invalid-id", {}],
    ["GET", "/api/attendance/export/invalid-id"],
    ["POST", "/api/attendance/export-google-sheet/invalid-id", {}],
    ["POST", "/api/attendance/export-google-sheet-overall/invalid-id", {}],
    ["POST", "/api/attendance/branch/invalid-id/sync-recordings", {}],
    ["GET", "/api/attendance/summary/invalid-id"],
    ["GET", "/api/attendance/group-wise/invalid-id"],
    ["GET", "/api/attendance/college-group-wise/invalid-id"],
    ["GET", "/api/attendance/overall/export/invalid-id"],
    ["DELETE", "/api/colleges/invalid-id"],
    ["DELETE", "/api/colleges/delete/invalid-id"],
  ];

  for (const [method, path, body] of teacherInvalidIdRequests) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: teacherHeaders,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    assert.equal(res.status, 400, `${method} ${path} should return 400 for invalid ObjectId`);
  }

  const adminInvalidIdRequests = [
    ["GET", "/api/admin/branches/invalid-id/analytics"],
    ["GET", "/api/admin/classes/invalid-id"],
    ["DELETE", "/api/admin/facilitators/invalid-id"],
    ["POST", "/api/admin/recycle-bin/invalid-id/restore"],
    ["DELETE", "/api/admin/recycle-bin/invalid-id"],
    ["GET", "/api/admin/overview?facilitatorId=invalid-id"],
  ];

  for (const [method, path] of adminInvalidIdRequests) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: adminHeaders,
    });
    assert.equal(res.status, 400, `${method} ${path} should return 400 for invalid ObjectId`);
  }

  // Teacher token rejected on admin endpoints (403)
  const nonAdminRes = await fetch(`${baseUrl}/api/admin/recycle-bin`, {
    headers: teacherHeaders,
  });
  assert.equal(nonAdminRes.status, 403);
});

/* =====================================================
   3. COLLEGE CONTROLLER DELETE AUTHORIZATION & SOFT DELETE
===================================================== */
test("collegeController.deleteCollege blocks shared default and foreign colleges (403) and soft-deletes own college", async (t) => {
  const hardDeleteMock = t.mock.method(College, "findByIdAndDelete", async () => {
    throw new Error("Hard delete must not be called");
  });

  // 1. Default shared college (!createdBy) -> 403
  t.mock.method(College, "findById", async () => ({
    _id: VALID_OID_1,
    name: "City College",
    createdBy: undefined,
    isActive: true,
  }));
  const resDefault = mockRes();
  await deleteCollege({ params: { id: VALID_OID_1 }, user: { _id: VALID_OID_2 } }, resDefault);
  assert.equal(resDefault.statusCode, 403);
  assert.match(resDefault.body.message, /default shared/i);

  // 2. Foreign custom college -> 403
  t.mock.method(College, "findById", async () => ({
    _id: VALID_OID_1,
    name: "Other Teacher College",
    createdBy: VALID_OID_3,
    isActive: true,
  }));
  const resForeign = mockRes();
  await deleteCollege({ params: { id: VALID_OID_1 }, user: { _id: VALID_OID_2 } }, resForeign);
  assert.equal(resForeign.statusCode, 403);
  assert.match(resForeign.body.message, /not authorized/i);

  // 3. Own custom college -> soft-delete (isActive: false)
  let saved = false;
  const ownCollege = {
    _id: VALID_OID_1,
    name: "My Custom College",
    createdBy: VALID_OID_2,
    isActive: true,
    save: async () => {
      saved = true;
    },
  };
  t.mock.method(College, "findById", async () => ownCollege);
  const resOwn = mockRes();
  await deleteCollege({ params: { id: VALID_OID_1 }, user: { _id: VALID_OID_2 } }, resOwn);
  assert.equal(resOwn.statusCode, 200);
  assert.equal(ownCollege.isActive, false);
  assert.equal(saved, true);
  assert.equal(hardDeleteMock.mock.callCount(), 0);
});

/* =====================================================
   4. CLASS & ATTENDANCE: UNSAFE URL, SOFT-DELETE, E11000
===================================================== */
test("classController rejects javascript:/data: meetLink in createClass and updateClass (400)", async (t) => {
  t.mock.method(Branch, "findOne", async () => ({ _id: VALID_OID_2, name: "Web Dev" }));

  for (const unsafeLink of ["javascript:alert(1)", "data:text/html,<script>alert(1)</script>"]) {
    const resCreate = mockRes();
    await createClass(
      {
        user: { _id: VALID_OID_1 },
        body: {
          className: "React",
          subject: "Hooks",
          branchId: VALID_OID_2,
          meetLink: unsafeLink,
        },
      },
      resCreate
    );
    assert.equal(resCreate.statusCode, 400);
    assert.match(resCreate.body.message, /http:\/\/ or https:\/\//i);
  }

  t.mock.method(Class, "findOne", async () => ({
    _id: VALID_OID_3,
    teacher: VALID_OID_1,
    meetLink: "https://meet.google.com/abc-defg-hij",
    save: async () => {},
  }));

  for (const unsafeLink of ["javascript:alert(1)", "data:text/html,hi"]) {
    const resUpdate = mockRes();
    await updateClass(
      {
        params: { id: VALID_OID_3 },
        user: { _id: VALID_OID_1 },
        body: { meetLink: unsafeLink },
      },
      resUpdate
    );
    assert.equal(resUpdate.statusCode, 400);
    assert.match(resUpdate.body.message, /http:\/\/ or https:\/\//i);
  }
});

test("getClassByCode and markAttendance reject classes belonging to soft-deleted branches/teachers", async (t) => {
  // getClassByCode: populated soft-deleted branch
  t.mock.method(Class, "findOne", () => ({
    populate: async () => ({
      _id: VALID_OID_3,
      className: "NodeJS",
      branch: { _id: VALID_OID_2, name: "Web Dev", deletedAt: new Date() },
      teacher: VALID_OID_1,
      expiresAt: new Date(Date.now() + 60_000),
    }),
  }));
  const resDeletedBranch = mockRes();
  await getClassByCode({ params: { classCode: "123456" } }, resDeletedBranch);
  assert.equal(resDeletedBranch.statusCode, 404);

  // getClassByCode: active branch, soft-deleted teacher
  t.mock.method(Class, "findOne", () => ({
    populate: async () => ({
      _id: VALID_OID_3,
      className: "NodeJS",
      branch: { _id: VALID_OID_2, name: "Web Dev", deletedAt: null },
      teacher: VALID_OID_1,
      expiresAt: new Date(Date.now() + 60_000),
    }),
  }));
  t.mock.method(Teacher, "findById", async () => ({ _id: VALID_OID_1, deletedAt: new Date() }));
  const resDeletedTeacher = mockRes();
  await getClassByCode({ params: { classCode: "123456" } }, resDeletedTeacher);
  assert.equal(resDeletedTeacher.statusCode, 404);

  // markAttendance: soft-deleted branch
  t.mock.method(Class, "findOne", async () => ({
    _id: VALID_OID_3,
    branch: VALID_OID_2,
    teacher: VALID_OID_1,
    meetLink: "https://meet.google.com/abc-defg-hij",
    expiresAt: new Date(Date.now() + 60_000),
  }));
  t.mock.method(Branch, "findById", async () => ({ _id: VALID_OID_2, deletedAt: new Date() }));
  t.mock.method(Teacher, "findById", async () => ({ _id: VALID_OID_1, deletedAt: null }));

  const resMarkBranchDeleted = mockRes();
  await markAttendance(
    {
      body: {
        fullName: "Student A",
        email: "student@example.com",
        group: "BSC",
        college: "City College",
        classCode: "123456",
      },
    },
    resMarkBranchDeleted
  );
  assert.equal(resMarkBranchDeleted.statusCode, 404);

  // markAttendance: soft-deleted teacher
  t.mock.method(Branch, "findById", async () => ({ _id: VALID_OID_2, deletedAt: null }));
  t.mock.method(Teacher, "findById", async () => ({ _id: VALID_OID_1, deletedAt: new Date() }));

  const resMarkTeacherDeleted = mockRes();
  await markAttendance(
    {
      body: {
        fullName: "Student A",
        email: "student@example.com",
        group: "BSC",
        college: "City College",
        classCode: "123456",
      },
    },
    resMarkTeacherDeleted
  );
  assert.equal(resMarkTeacherDeleted.statusCode, 404);
});

test("markAttendance handles E11000 duplicate key race condition idempotently with 200 + meetLink", async (t) => {
  t.mock.method(Class, "findOne", async () => ({
    _id: VALID_OID_3,
    branch: VALID_OID_2,
    teacher: VALID_OID_1,
    meetLink: "https://meet.google.com/abc-defg-hij",
    expiresAt: new Date(Date.now() + 60_000),
  }));
  t.mock.method(Branch, "findById", async () => ({ _id: VALID_OID_2, deletedAt: null }));
  t.mock.method(Teacher, "findById", async () => ({ _id: VALID_OID_1, deletedAt: null }));
  t.mock.method(Student, "findOneAndUpdate", async () => ({
    _id: "s1",
    fullName: "Student A",
    email: "student@example.com",
    group: "BSC",
    college: "BJR",
  }));
  t.mock.method(Attendance, "findOne", async () => null);
  t.mock.method(Attendance, "create", async () => {
    const err = new Error("E11000 duplicate key error");
    err.code = 11000;
    throw err;
  });

  const res = mockRes();
  await markAttendance(
    {
      body: {
        fullName: "Student A",
        email: "student@example.com",
        group: "BSC",
        college: "BJR",
        classCode: "123456",
      },
    },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.message, "Attendance already marked for this class");
  assert.equal(res.body.meetLink, "https://meet.google.com/abc-defg-hij");
});

/* =====================================================
   5. EXPORT CONTROLLER: FORMULA SANITIZATION, ORPHANS, FILENAMES, IST
===================================================== */
test("exportAttendance skips orphaned records (!record.student) and sanitizes formula payloads", async (t) => {
  t.mock.method(Class, "findOne", async () => ({
    _id: VALID_OID_3,
    teacher: VALID_OID_1,
    className: "Node",
  }));
  t.mock.method(Attendance, "find", () => ({
    populate: () => ({
      sort: async () => [
        { student: null, createdAt: new Date("2026-03-31T20:00:00.000Z") },
        {
          student: {
            fullName: "=HYPERLINK(\"http://evil.com\")",
            email: "+evil@test.com",
            group: "-BSC",
            college: "@BJR",
          },
          createdAt: new Date("2026-03-31T20:00:00.000Z"),
          durationMins: 30,
          exitStatus: "completed",
        },
      ],
    }),
  }));

  const res = mockRes();
  await exportAttendance(
    { params: { classId: VALID_OID_3 }, query: {}, user: { _id: VALID_OID_1 } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.ok(Buffer.isBuffer(res.body));
  const wb = XLSX.read(res.body, { type: "buffer" });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets["Attendance"]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].FullName, "'=HYPERLINK(\"http://evil.com\")");
  assert.equal(rows[0].Email, "'+evil@test.com");
  assert.equal(rows[0].Group, "'-BSC");
  assert.equal(rows[0].College, "'@BJR");
  assert.equal(rows[0].DurationMins, 30);
});

test("exportOverallAttendanceExcel sanitizes Content-Disposition filename and IST date keys cross midnight", async (t) => {
  // IST boundary: 2026-03-31T20:00:00Z is 2026-04-01 01:30 IST
  assert.equal(getISTDateKey("2026-03-31T20:00:00.000Z"), "2026-04-01");
  assert.equal(getISTDateKey("2026-03-31T18:29:59.000Z"), "2026-03-31");
  assert.equal(getISTDateKey("2026-03-31T18:30:00.000Z"), "2026-04-01");

  t.mock.method(Branch, "findOne", async () => ({
    _id: VALID_OID_2,
    teacher: VALID_OID_1,
    name: 'CS "2026"\r\n; evil/branch',
    deletedAt: null,
  }));
  t.mock.method(Class, "find", () => ({
    sort: () => ({
      select: async () => [
        {
          _id: VALID_OID_3,
          className: "React",
          createdAt: new Date("2026-03-31T20:00:00.000Z"),
        },
      ],
    }),
  }));
  t.mock.method(Attendance, "find", () => ({
    populate: async () => [
      {
        class: VALID_OID_3,
        student: {
          fullName: "=Alice",
          email: "alice@test.com",
          group: "BSC",
          college: '=Evil"\r\nCollege',
        },
      },
    ],
  }));

  const res = mockRes();
  await exportOverallAttendanceExcel(
    {
      params: { branchId: VALID_OID_2 },
      query: { college: '=Evil"\r\nCollege', month: "2026-04" },
      user: { _id: VALID_OID_1 },
    },
    res
  );

  assert.equal(res.statusCode, 200);
  const disp = res.getHeader("content-disposition");
  assert.ok(disp.startsWith('attachment; filename="'));
  assert.doesNotMatch(disp, /[\r\n]/);
  const match = /^attachment; filename="([^"]+)"$/.exec(disp);
  assert.ok(match, "Content-Disposition should contain a single quoted safe filename");
  assert.match(match[1], /^[a-z0-9_.-]+\.xlsx$/i);

  const wb = XLSX.read(res.body, { type: "buffer" });
  const aoa = XLSX.utils.sheet_to_json(wb.Sheets["Attendance Register"], { header: 1 });
  assert.match(aoa[0][4], /^2026-04-01 \(React\)$/);
  assert.equal(aoa[1][1], "'=Alice");
  assert.equal(aoa[1][3], "'=Evil\"\r\nCollege");
  assert.equal(aoa[1][4], "P");
});

/* =====================================================
   6. GOOGLE MEET TELEMETRY: EMAIL, ZERO DURATION, ANONYMOUS KEYING
===================================================== */
test("matchParticipantsToAttendance rejects substring email matches and logs 0 mins on 0 seconds", () => {
  const sameTs = new Date("2026-12-07T10:00:00.000Z");
  const tStart = new Date("2026-12-07T09:00:00.000Z");
  const tEnd = new Date("2026-12-07T09:30:00.000Z");

  // Substring email: "raj@example.com" vs "yuvaraj@example.com" with unrelated names
  const noMatch = matchParticipantsToAttendance(
    [{ _id: "att1", student: { fullName: "Student One", email: "raj@example.com" } }],
    [
      {
        displayName: "Different Person",
        userEmail: "yuvaraj@example.com",
        earliestStartTime: tStart,
        latestEndTime: tEnd,
        sessions: [{ joinedAt: tStart, leftAt: tEnd, durationSeconds: 1800 }],
      },
    ],
    tEnd
  );
  assert.equal(noMatch.length, 0);

  // Exact email match with 0-second session -> durationMins === 0
  const zeroDur = matchParticipantsToAttendance(
    [{ _id: "att2", student: { fullName: "Student Two", email: "exact@example.com" } }],
    [
      {
        displayName: "Exact User",
        userEmail: "EXACT@example.com",
        earliestStartTime: sameTs,
        latestEndTime: sameTs,
        sessions: [{ joinedAt: sameTs, leftAt: sameTs, durationSeconds: 0 }],
      },
    ],
    sameTs
  );
  assert.equal(zeroDur.length, 1);
  assert.equal(zeroDur[0].durationMins, 0);
});

test("aggregateParticipantsFromRecords keys by userEmail for signed-in users and p.name for anonymous callers", async (t) => {
  const fakeMeetClient = {
    conferenceRecords: {
      participants: {
        list: async ({ parent }) => {
          if (parent === "conferenceRecords/rec1") {
            return {
              data: {
                participants: [
                  {
                    name: "conferenceRecords/rec1/participants/p1",
                    signedinUser: { displayName: "Alice", user: "alice@example.com" },
                    earliestStartTime: "2026-12-07T09:00:00Z",
                    latestEndTime: "2026-12-07T09:20:00Z",
                  },
                  {
                    name: "conferenceRecords/rec1/participants/anon1",
                    anonymousUser: { displayName: "Guest" },
                    earliestStartTime: "2026-12-07T09:05:00Z",
                    latestEndTime: "2026-12-07T09:15:00Z",
                  },
                  {
                    name: "conferenceRecords/rec1/participants/anon2",
                    anonymousUser: { displayName: "Guest" },
                    earliestStartTime: "2026-12-07T09:10:00Z",
                    latestEndTime: "2026-12-07T09:25:00Z",
                  },
                ],
              },
            };
          }
          return {
            data: {
              participants: [
                {
                  name: "conferenceRecords/rec2/participants/p9",
                  signedinUser: { displayName: "Alice M", user: "  ALICE@example.com " },
                  earliestStartTime: "2026-12-07T09:30:00Z",
                  latestEndTime: "2026-12-07T09:45:00Z",
                },
              ],
            },
          };
        },
        participantSessions: {
          list: async ({ parent }) => ({
            data: {
              participantSessions: [
                {
                  startTime: "2026-12-07T09:00:00Z",
                  endTime: parent.includes("rec2")
                    ? "2026-12-07T09:15:00Z"
                    : "2026-12-07T09:10:00Z",
                },
              ],
            },
          }),
        },
      },
    },
  };

  t.mock.method(google, "meet", () => fakeMeetClient);

  const aggregated = await aggregateParticipantsFromRecords(
    { googleAccessToken: "fake-access-token" },
    [{ name: "conferenceRecords/rec1" }, { name: "conferenceRecords/rec2" }]
  );

  // Alice across rec1 + rec2 merged (1), plus 2 distinct anonymous "Guest" callers (2) => 3 total
  assert.equal(aggregated.length, 3);
  const alice = aggregated.find((p) => p.userEmail.trim().toLowerCase() === "alice@example.com");
  assert.ok(alice);
  assert.equal(alice.sessions.length, 2);

  const guests = aggregated.filter((p) => p.displayName === "Guest");
  assert.equal(guests.length, 2);
});

/* =====================================================
   7. GOOGLE AUTH ROUTES: ORIGIN SPOOFING PROTECTION
===================================================== */
test("googleAuthRoutes rejects prefix-spoofed FRONTEND_URL origins", async (t) => {
  const prevFrontend = process.env.FRONTEND_URL;
  process.env.FRONTEND_URL = "https://app.onrender.com";
  t.after(() => {
    if (prevFrontend === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = prevFrontend;
  });

  t.mock.method(Teacher, "findById", () => ({
    select: async () => ({
      _id: VALID_OID_1,
      name: "Teacher",
      email: "t@test.com",
      deletedAt: null,
    }),
  }));

  const { baseUrl, close } = await startTestServer();
  t.after(close);

  const token = makeTeacherToken(VALID_OID_1);

  // Prefix-spoofed origin must be rejected from OAuth state
  const spoofedRes = await fetch(`${baseUrl}/api/auth/google/url`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Origin: "https://app.onrender.com.evil.com",
    },
  });
  assert.equal(spoofedRes.status, 200);
  const spoofedData = await spoofedRes.json();
  const spoofedState = new URL(spoofedData.url).searchParams.get("state");
  const decodedSpoofed = jwt.verify(spoofedState, process.env.JWT_SECRET);
  assert.equal(decodedSpoofed.frontendOrigin, "");

  // Exact origin must be accepted
  const validRes = await fetch(`${baseUrl}/api/auth/google/url`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Origin: "https://app.onrender.com",
    },
  });
  assert.equal(validRes.status, 200);
  const validData = await validRes.json();
  const validState = new URL(validData.url).searchParams.get("state");
  const decodedValid = jwt.verify(validState, process.env.JWT_SECRET);
  assert.equal(decodedValid.frontendOrigin, "https://app.onrender.com");

  // Callback with spoofed origin in signed state redirects to FRONTEND_URL, never evil.com
  const tamperedState = jwt.sign(
    { teacherId: VALID_OID_1, frontendOrigin: "https://app.onrender.com.evil.com" },
    process.env.JWT_SECRET,
    { expiresIn: "5m" }
  );
  const cbRes = await fetch(
    `${baseUrl}/api/auth/google/callback?state=${encodeURIComponent(tamperedState)}`,
    { redirect: "manual" }
  );
  assert.equal(cbRes.status, 302);
  const location = cbRes.headers.get("location");
  assert.equal(location, "https://app.onrender.com?google=error");
});

/* =====================================================
   8. LLM ATTENDANCE CLEANER & MAILER
===================================================== */
test("llmAttendanceCleaner falls back to ruleBasedClean on invalid/malformed Gemini JSON", async (t) => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "fake-gemini-key";
  t.after(() => {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  });

  const sampleRecords = [
    {
      student: {
        fullName: "alice smith",
        email: "ALICE@EXAMPLE.COM",
        college: "city college",
        group: "bsc",
      },
      durationMins: 25,
    },
  ];

  // 1. Malformed JSON from Gemini
  t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: "{not valid json" }] } }],
    }),
  }));

  const malformedResult = await cleanAttendanceWithLLM({ records: sampleRecords });
  assert.match(malformedResult.engine, /Rule Engine/i);
  assert.equal(malformedResult.records.length, 1);
  assert.equal(malformedResult.records[0].fullName, "Alice Smith");
  assert.equal(malformedResult.records[0].college, "CITY COLLEGE");

  // 2. Valid JSON with invalid schema structure
  t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 123, records: "bad" }) }] } }],
    }),
  }));

  const invalidSchemaResult = await cleanAttendanceWithLLM({ records: sampleRecords });
  assert.match(invalidSchemaResult.engine, /Rule Engine/i);
  assert.equal(invalidSchemaResult.records[0].email, "alice@example.com");
});

test("mailer rejects invalid email addresses and strips CR/LF from email subjects", async (t) => {
  const prevUser = process.env.EMAIL_USER;
  const prevPass = process.env.EMAIL_PASS;
  process.env.EMAIL_USER = "sender@example.com";
  process.env.EMAIL_PASS = "app-password";
  t.after(() => {
    if (prevUser === undefined) delete process.env.EMAIL_USER;
    else process.env.EMAIL_USER = prevUser;
    if (prevPass === undefined) delete process.env.EMAIL_PASS;
    else process.env.EMAIL_PASS = prevPass;
  });

  const dummyTransport = nodemailer.createTransport({ jsonTransport: true });
  let capturedMail = null;
  const sendMock = t.mock.method(
    dummyTransport.constructor.prototype,
    "sendMail",
    async (mailOptions) => {
      capturedMail = mailOptions;
      return { messageId: "test-id" };
    }
  );

  // Reject invalid recipient email
  await assert.rejects(
    () =>
      sendStakeholderExcelEmail(
        "not-an-email",
        "Report",
        "Summary",
        Buffer.from("xlsx"),
        "report.xlsx"
      ),
    /valid recipient email/i
  );
  assert.equal(sendMock.mock.callCount(), 0);

  // Strip CR/LF from subject
  await sendStakeholderExcelEmail(
    "stakeholder@example.com",
    "Weekly Report\r\nBcc: attacker@evil.com",
    "All good",
    Buffer.from("xlsx"),
    "report.xlsx"
  );
  assert.equal(sendMock.mock.callCount(), 1);
  assert.equal(capturedMail.subject, "Weekly Report Bcc: attacker@evil.com");
  assert.doesNotMatch(capturedMail.subject, /[\r\n]/);

  // sendLowAttendanceMail skips invalid email without calling sendMail
  await sendLowAttendanceMail("bad-email", "Bob", 40, "Web Dev");
  assert.equal(sendMock.mock.callCount(), 1);
});

/* =====================================================
   9. GATE 2 REGRESSION REPAIRS
===================================================== */
test("enqueueSheetWrite does not leak unhandledRejection on task failure and continues processing same spreadsheetId", async (t) => {
  const unhandled = [];
  const onUnhandled = (reason) => {
    unhandled.push(reason);
  };
  process.on("unhandledRejection", onUnhandled);
  t.after(() => {
    process.off("unhandledRejection", onUnhandled);
  });

  await assert.rejects(
    () =>
      enqueueSheetWrite("sheet-regression-1", async () => {
        throw new Error("Simulated Sheets write failure");
      }),
    /Simulated Sheets write failure/
  );

  // Allow any queued microtasks/rejection-tracking ticks to settle
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(unhandled.length, 0, "Cleanup chain must not emit unhandledRejection");

  const nextResult = await enqueueSheetWrite("sheet-regression-1", async () => "recovered");
  assert.equal(nextResult, "recovered");
  assert.equal(unhandled.length, 0);
});

test("aiCleanAndDispatchAttendance returns 400 on invalid stakeholderEmails for email dispatch", async (t) => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  t.after(() => {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  });

  t.mock.method(Class, "findOne", async () => ({
    _id: VALID_OID_3,
    teacher: VALID_OID_1,
    className: "React Hooks",
  }));
  t.mock.method(Attendance, "find", () => ({
    populate: () => ({
      sort: async () => [
        {
          student: {
            fullName: "Alice",
            email: "alice@example.com",
            group: "BSC",
            college: "City College",
          },
          durationMins: 30,
        },
      ],
    }),
  }));

  for (const badRecipients of ["not-an-email", "valid@example.com, bad@", "   "]) {
    const res = mockRes();
    await aiCleanAndDispatchAttendance(
      {
        params: { classId: VALID_OID_3 },
        user: { _id: VALID_OID_1 },
        body: {
          dispatchTarget: "email",
          stakeholderEmails: badRecipients,
        },
      },
      res
    );
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /valid.*email/i);
  }
});
