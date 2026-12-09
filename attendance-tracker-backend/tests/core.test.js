import test from "node:test";
import assert from "node:assert/strict";
import { parseISTDateTime, getISTDateKey, createClass } from "../controllers/classController.js";
import { markAttendance, getOverallAttendanceSummary } from "../controllers/attendanceController.js";
import { matchParticipantsToAttendance } from "../services/googleMeetTelemetry.js";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";
import Class from "../models/Class.js";
import Attendance from "../models/Attendance.js";
import Branch from "../models/Branch.js";
import collegeRoutes from "../routes/collegeRoutes.js";
import branchRoutes from "../routes/branchRoutes.js";
import classRoutes from "../routes/classRoutes.js";
import attendanceRoutes from "../routes/attendanceRoutes.js";
import teacherRoutes from "../routes/teacherRoutes.js";
import branchAnalyticsRoutes from "../routes/branchAnalyticsRoutes.js";
import adminRoutes from "../routes/adminRoutes.js";

const getRoutePaths = (router) =>
  router.stack
    .filter((layer) => layer.route)
    .flatMap((layer) =>
      Object.keys(layer.route.methods).map((m) => `${m.toUpperCase()} ${layer.route.path}`)
    );

test("parseISTDateTime parses date and time in IST (+05:30)", () => {
  const dt = parseISTDateTime("2026-11-25", "14:30");
  // 14:30 IST = 09:00 UTC
  assert.equal(dt.toISOString(), "2026-11-25T09:00:00.000Z");
});

test("Student email schema enforces lowercase and trim", () => {
  const emailPath = Student.schema.path("email");
  assert.equal(emailPath.options.lowercase, true);
  assert.equal(emailPath.options.trim, true);
});

test("collegeRoutes exposes both RESTful and legacy endpoints", () => {
  const routes = getRoutePaths(collegeRoutes);
  assert.ok(routes.includes("GET /"));
  assert.ok(routes.includes("POST /"));
  assert.ok(routes.includes("POST /create"));
  assert.ok(routes.includes("DELETE /:id"));
  assert.ok(routes.includes("DELETE /delete/:id"));
});

test("branchRoutes exposes both RESTful and legacy endpoints", () => {
  const routes = getRoutePaths(branchRoutes);
  assert.ok(routes.includes("POST /"));
  assert.ok(routes.includes("POST /create"));
  assert.ok(routes.includes("GET /my"));
  assert.ok(routes.includes("PUT /:id"));
  assert.ok(routes.includes("DELETE /:id"));
  assert.ok(routes.includes("DELETE /delete/:id"));
  assert.ok(routes.includes("GET /:id"));
});

test("core routes load without missing controller exports", () => {
  assert.ok(getRoutePaths(classRoutes).includes("POST /create"));
  assert.ok(getRoutePaths(attendanceRoutes).includes("POST /mark"));
  assert.ok(getRoutePaths(attendanceRoutes).includes("GET /overall/export/:branchId"));
  assert.ok(getRoutePaths(teacherRoutes).includes("POST /login"));
  assert.ok(getRoutePaths(branchAnalyticsRoutes).includes("GET /:branchId/analytics"));
  assert.ok(getRoutePaths(adminRoutes).includes("POST /login"));
  assert.ok(getRoutePaths(adminRoutes).includes("GET /overview"));
  assert.ok(getRoutePaths(adminRoutes).includes("GET /branches/:branchId/analytics"));
  assert.ok(getRoutePaths(adminRoutes).includes("GET /classes/:classId"));
  assert.ok(getRoutePaths(adminRoutes).includes("DELETE /facilitators/:id"));
  assert.ok(getRoutePaths(adminRoutes).includes("GET /recycle-bin"));
  assert.ok(getRoutePaths(adminRoutes).includes("POST /recycle-bin/:id/restore"));
  assert.ok(getRoutePaths(adminRoutes).includes("DELETE /recycle-bin/:id"));
});

test("getISTDateKey converts UTC timestamps to IST date", () => {
  // 2026-11-30 19:00 UTC is 2026-12-01 00:30 IST
  assert.equal(getISTDateKey("2026-11-30T19:00:00.000Z"), "2026-12-01");
  assert.equal(getISTDateKey(""), "");
});

test("Student and Teacher email schemas enforce unique, lowercase, and trim", () => {
  const sEmail = Student.schema.path("email");
  assert.equal(sEmail.options.unique, true);
  assert.equal(sEmail.options.lowercase, true);
  assert.equal(sEmail.options.trim, true);

  const tEmail = Teacher.schema.path("email");
  assert.equal(tEmail.options.unique, true);
  assert.equal(tEmail.options.lowercase, true);
  assert.equal(tEmail.options.trim, true);
});

const mockRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data) => {
    res.body = data;
    return res;
  };
  return res;
};

test("markAttendance handles missing fields, expired class, and atomic upsert", async (t) => {
  const resMissing = mockRes();
  await markAttendance({ body: { fullName: "A" } }, resMissing);
  assert.equal(resMissing.statusCode, 400);

  t.mock.method(Class, "findOne", async () => ({
    _id: "c1",
    expiresAt: new Date(Date.now() - 60_000),
  }));
  const resExpired = mockRes();
  await markAttendance(
    { body: { fullName: "A", email: "a@b.com", group: "BSC", college: "BJR", classCode: "123456" } },
    resExpired
  );
  assert.equal(resExpired.statusCode, 410);

  t.mock.method(Class, "findOne", async () => ({
    _id: "c2",
    branch: "b1",
    teacher: "t1",
    meetLink: "https://meet.google.com/abc-defg-hij",
    expiresAt: new Date(Date.now() + 60_000),
  }));
  t.mock.method(Student, "findOneAndUpdate", async (query) => ({
    _id: "s1",
    fullName: "A",
    email: query.email,
    group: "BSC",
    college: "BJR",
  }));
  t.mock.method(Attendance, "findOne", async () => null);
  t.mock.method(Attendance, "create", async () => ({ _id: "att1" }));
  t.mock.method(Branch, "findById", async () => null);

  const resOk = mockRes();
  await markAttendance(
    { body: { fullName: "A", email: "  A@B.COM ", group: "BSC", college: "BJR", classCode: "123456" } },
    resOk
  );
  assert.equal(resOk.statusCode, 200);
  assert.equal(resOk.body.meetLink, "https://meet.google.com/abc-defg-hij");
});

test("getOverallAttendanceSummary counts duplicate className sessions by classId", async (t) => {
  t.mock.method(Class, "find", () => ({
    select: async () => [
      { _id: "c1", className: "React Doubt Solving", classDate: "2026-12-01" },
      { _id: "c2", className: "React Doubt Solving", classDate: "2026-12-02" },
    ],
  }));
  t.mock.method(Attendance, "find", () => ({
    populate: async () => [
      { class: "c1", student: { fullName: "A", email: "a@b.com", group: "BSC", college: "BJR" } },
      { class: "c2", student: { fullName: "A", email: "a@b.com", group: "BSC", college: "BJR" } },
    ],
  }));

  const res = mockRes();
  await getOverallAttendanceSummary(
    { user: { _id: "t1" }, params: { branchId: "b1" }, query: {} },
    res
  );
  assert.equal(res.statusCode, 200);
  assert.equal(res.body[0].totalClassesJoined, 2);
  assert.equal(res.body[0].percentage, 100);
});

test("matchParticipantsToAttendance merges overlapping Meet sessions instead of double-counting", () => {
  const t0 = new Date("2026-12-07T09:29:00.000Z"); // 02:59 PM IST
  const t1 = new Date("2026-12-07T09:48:00.000Z"); // 03:18 PM IST
  const t2 = new Date("2026-12-07T10:50:00.000Z"); // 04:20 PM IST (81m after t0)

  const updates = matchParticipantsToAttendance(
    [{ _id: "att1", student: { fullName: "Bhaskar. Ch", email: "bhaskarchaple59@gmail.com" } }],
    [
      {
        displayName: "Bhaskar. Ch",
        userEmail: "bhaskarchaple59@gmail.com",
        earliestStartTime: t0,
        latestEndTime: t2,
        sessions: [
          { joinedAt: t0, leftAt: t2, durationSeconds: 81 * 60 },
          { joinedAt: t1, leftAt: t2, durationSeconds: 62 * 60 },
        ],
      },
    ],
    t2
  );

  assert.equal(updates.length, 1);
  assert.equal(updates[0].durationMins, 81);
});

test("createClass rejects instead of falling back to meet.google.com/new when Google is disconnected", async (t) => {
  t.mock.method(Branch, "findOne", async () => ({ _id: "b1", name: "Web Dev" }));

  const resDisconnected = mockRes();
  await createClass(
    {
      user: { _id: "t1", googleAccessToken: null },
      body: { className: "React", subject: "Hooks", branchId: "b1" },
    },
    resDisconnected
  );
  assert.equal(resDisconnected.statusCode, 400);
  assert.match(resDisconnected.body.message, /Google account is disconnected/i);

  const resNewLink = mockRes();
  await createClass(
    {
      user: { _id: "t1", googleAccessToken: null },
      body: { className: "React", subject: "Hooks", branchId: "b1", meetLink: "https://meet.google.com/new" },
    },
    resNewLink
  );
  assert.equal(resNewLink.statusCode, 400);
  assert.match(resNewLink.body.message, /separate room/i);
});
