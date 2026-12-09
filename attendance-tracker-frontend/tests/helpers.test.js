import test from "node:test";
import assert from "node:assert/strict";

import {
  parse24,
  format24,
  getInitialTimes,
  getISTDateKey,
  getISTMonthKey,
  formatDateDisplay,
  applyDurationToTime,
  calcDurationMins,
  isSafeHttpUrl,
  extractApiErrorMessage,
} from "../src/utils/dateTimeHelpers.js";
import {
  shouldRetryRequest,
  isPublicAuthEndpoint,
} from "../src/utils/apiHelpers.js";
import API from "../src/services/api.js";

test("parse24 and format24 roundtrip 12h/24h conversions including midnight, noon, and non-5-min values", () => {
  assert.deepEqual(parse24("00:00"), { hour: "12", minute: "00", period: "AM" });
  assert.deepEqual(parse24("12:00"), { hour: "12", minute: "00", period: "PM" });
  assert.deepEqual(parse24("13:05"), { hour: "01", minute: "05", period: "PM" });
  assert.deepEqual(parse24("23:03"), { hour: "11", minute: "03", period: "PM" });

  assert.equal(format24("12", "00", "AM"), "00:00");
  assert.equal(format24("12", "00", "PM"), "12:00");
  assert.equal(format24("01", "05", "PM"), "13:05");
  assert.equal(format24("11", "03", "PM"), "23:03");
});

test("applyDurationToTime and calcDurationMins handle normal intervals and midnight wrap", () => {
  assert.equal(applyDurationToTime("09:30", 90), "11:00");
  assert.equal(applyDurationToTime("23:30", 60), "00:30");
  assert.equal(applyDurationToTime("", 60), "");

  assert.equal(calcDurationMins("09:00", "10:30"), 90);
  assert.equal(calcDurationMins("23:00", "01:00"), 120);
  assert.equal(calcDurationMins("10:00", "10:00"), 1440);
  assert.equal(calcDurationMins("", "10:00"), 0);
});

test("getISTDateKey, getISTMonthKey, getInitialTimes, and formatDateDisplay handle IST boundaries", () => {
  // 2026-03-31 18:30 UTC is 2026-04-01 00:00 IST
  assert.equal(getISTDateKey("2026-03-31T18:29:59.000Z"), "2026-03-31");
  assert.equal(getISTDateKey("2026-03-31T18:30:00.000Z"), "2026-04-01");
  assert.equal(getISTDateKey("invalid"), "");
  assert.equal(getISTDateKey(null), "");

  assert.equal(
    getISTMonthKey({ classDate: "2026-05-10", createdAt: "2026-04-30T19:00:00.000Z" }),
    "2026-05"
  );
  assert.equal(
    getISTMonthKey({ createdAt: "2026-03-31T20:00:00.000Z" }),
    "2026-04"
  );
  assert.equal(getISTMonthKey(null), "");

  assert.equal(formatDateDisplay("2026-04-15"), "Wed, Apr 15, 2026");
  assert.equal(formatDateDisplay(""), "");

  const init = getInitialTimes(new Date("2026-04-15T09:02:00.000Z"));
  assert.equal(init.todayStr, "2026-04-15");
  assert.match(init.startTimeStr, /^\d{2}:\d{2}$/);
  assert.match(init.endTimeStr, /^\d{2}:\d{2}$/);
});

test("isSafeHttpUrl and extractApiErrorMessage validate URLs and normalize error payloads", () => {
  assert.equal(isSafeHttpUrl("https://meet.google.com/abc-defg-hij"), true);
  assert.equal(isSafeHttpUrl("http://localhost:5173/join/123456"), true);
  assert.equal(isSafeHttpUrl("javascript:alert(1)"), false);
  assert.equal(isSafeHttpUrl("data:text/html,<script>alert(1)</script>"), false);
  assert.equal(isSafeHttpUrl("ftp://example.com/file"), false);
  assert.equal(isSafeHttpUrl(""), false);

  assert.equal(
    extractApiErrorMessage({ response: { data: { message: "Backend says no" } } }),
    "Backend says no"
  );
  assert.equal(
    extractApiErrorMessage({ response: { data: "Plain error" } }),
    "Plain error"
  );
  assert.equal(extractApiErrorMessage({ message: "Network fail" }), "Network fail");
  assert.equal(extractApiErrorMessage(null, "Fallback"), "Fallback");
});

test("isPublicAuthEndpoint distinguishes login/register routes from session routes", () => {
  assert.equal(isPublicAuthEndpoint("/teachers/login"), true);
  assert.equal(isPublicAuthEndpoint("/teachers/register"), true);
  assert.equal(isPublicAuthEndpoint("/admin/login"), true);
  assert.equal(isPublicAuthEndpoint("https://api.example.com/api/teachers/login/?foo=1"), true);

  assert.equal(isPublicAuthEndpoint("/branches/my"), false);
  assert.equal(isPublicAuthEndpoint("/classes/create"), false);
  assert.equal(isPublicAuthEndpoint("/admin/overview"), false);
  assert.equal(isPublicAuthEndpoint("/attendance/mark"), false);
});

test("shouldRetryRequest enforces safe/idempotent retry rules, maxRetries=4, and offline fast-fail", (t) => {
  // Safe methods retry on wake-up errors (!response, 502, 503) up to maxRetries = 4
  for (const method of ["get", "head", "options"]) {
    assert.equal(shouldRetryRequest({ config: { method, url: "/branches/my" } }), true);
    assert.equal(
      shouldRetryRequest({ config: { method, url: "/branches/my", _retryCount: 3 }, response: { status: 502 } }),
      true
    );
    assert.equal(
      shouldRetryRequest({ config: { method, url: "/branches/my", _retryCount: 3 }, response: { status: 503 } }),
      true
    );
    assert.equal(
      shouldRetryRequest({ config: { method, url: "/branches/my", _retryCount: 4 }, response: { status: 503 } }),
      false
    );
  }

  // Idempotent POST endpoints retry on wake-up errors up to maxRetries = 4
  for (const url of ["/teachers/login", "/admin/login", "/attendance/mark"]) {
    assert.equal(
      shouldRetryRequest({ config: { method: "post", url }, response: { status: 502 } }),
      true
    );
    assert.equal(
      shouldRetryRequest({ config: { method: "post", url, _retryCount: 4 }, response: { status: 502 } }),
      false
    );
  }

  // Never retry non-idempotent POST/PUT/DELETE mutations
  const nonIdempotent = [
    ["post", "/classes/create"],
    ["post", "/attendance/ai-dispatch/507f1f77bcf86cd799439011"],
    ["post", "/attendance/export-google-sheet/507f1f77bcf86cd799439011"],
    ["post", "/attendance/export-google-sheet-overall/507f1f77bcf86cd799439011"],
    ["post", "/branches"],
    ["put", "/classes/update/507f1f77bcf86cd799439011"],
    ["delete", "/branches/507f1f77bcf86cd799439011"],
  ];
  for (const [method, url] of nonIdempotent) {
    assert.equal(
      shouldRetryRequest({ config: { method, url }, response: { status: 503 } }),
      false,
      `${method.toUpperCase()} ${url} must not retry`
    );
  }

  // Never retry 4xx or 500
  for (const status of [400, 401, 403, 404, 500]) {
    assert.equal(
      shouldRetryRequest({ config: { method: "get", url: "/branches/my" }, response: { status } }),
      false
    );
  }

  // Offline fast-fail when navigator.onLine === false
  const originalDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: false },
  });
  t.after(() => {
    if (originalDesc) {
      Object.defineProperty(globalThis, "navigator", originalDesc);
    } else {
      delete globalThis.navigator;
    }
  });

  assert.equal(
    shouldRetryRequest({ config: { method: "get", url: "/branches/my" } }),
    false
  );
});

test("src/services/api.js loads cleanly in Node and sets 25s default timeout", () => {
  assert.ok(API);
  assert.equal(API.defaults.timeout, 25000);
});
