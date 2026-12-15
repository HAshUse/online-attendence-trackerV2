const PUBLIC_AUTH_PATHS = new Set([
  "/teachers/login",
  "/teachers/register",
  "/admin/login",
]);

const IDEMPOTENT_POST_PATHS = new Set([
  "/teachers/login",
  "/admin/login",
  "/attendance/mark",
]);

function normalizeEndpointPath(url = "") {
  if (!url || typeof url !== "string") return "";
  let path = url.trim();

  if (/^https?:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname;
    } catch {
      // Fallback to string stripping below
    }
  }

  path = path.split(/[?#]/)[0] || "";
  if (path.length > 1) {
    path = path.replace(/\/+$/, "");
  }
  return path.toLowerCase();
}

function matchesAnyPath(normalizedPath, pathSet) {
  if (!normalizedPath) return false;
  for (const target of pathSet) {
    if (normalizedPath === target || normalizedPath.endsWith(target)) {
      return true;
    }
  }
  return false;
}

/**
 * Returns true for public credential/registration endpoints whose 401s
 * represent invalid credentials rather than an expired logged-in session.
 */
export function isPublicAuthEndpoint(url = "") {
  const normalized = normalizeEndpointPath(url);
  return matchesAnyPath(normalized, PUBLIC_AUTH_PATHS);
}

/**
 * Determines whether a failed Axios request should be retried automatically.
 * Only retries wake-up errors (!error.response || 502 || 503) on safe methods
 * (GET, HEAD, OPTIONS) or explicitly idempotent auth/attendance-mark endpoints.
 */
export function shouldRetryRequest(error, maxRetries = 4) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return false;
  }

  const config = error?.config;
  if (!config) return false;

  const retryCount = config._retryCount || 0;
  if (retryCount >= maxRetries) return false;

  const status = error?.response?.status;
  const isWakeUpError = !error?.response || status === 502 || status === 503;
  if (!isWakeUpError) return false;

  const method = String(config.method || "get").toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  if (method === "POST") {
    const normalized = normalizeEndpointPath(config.url);
    return matchesAnyPath(normalized, IDEMPOTENT_POST_PATHS);
  }

  return false;
}
