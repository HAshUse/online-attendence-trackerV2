import axios from "axios";
import { shouldRetryRequest, isPublicAuthEndpoint } from "../utils/apiHelpers.js";

const isLocal =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

const API = axios.create({
  baseURL:
    import.meta.env?.VITE_API_BASE_URL ||
    (isLocal
      ? "http://localhost:5000/api"
      : "https://attendance-tracker-backend-469h.onrender.com/api"),
  timeout: 25000,
});

// Attach token to every request (adminToken for /admin/*, teacher token otherwise)
API.interceptors.request.use(
  (req) => {
    if (typeof localStorage !== "undefined") {
      const isAdminReq = req.url?.startsWith("/admin");
      const token = localStorage.getItem(isAdminReq ? "adminToken" : "token");
      if (token) {
        req.headers.Authorization = `Bearer ${token}`;
      }
    }
    return req;
  },
  (error) => Promise.reject(error)
);

// Intercept responses to handle wake-up retries, blob JSON errors, auth & error messages
API.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;

    if (shouldRetryRequest(error, 4)) {
      config._retryCount = (config._retryCount || 0) + 1;
      const delayMs = Math.min(5000, 1500 * config._retryCount);
      await new Promise((r) => setTimeout(r, delayMs));
      return API(config);
    }

    // Parse JSON error bodies returned as Blob (e.g. responseType: "blob" Excel exports)
    if (
      typeof Blob !== "undefined" &&
      error.response?.data instanceof Blob &&
      error.response.data.type?.includes("json")
    ) {
      try {
        const text = await error.response.data.text();
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === "object") {
          error.response.data = parsed;
        }
      } catch {
        // Leave Blob untouched if parsing fails; normalized below
      }
    }

    if (error.response) {
      const status = error.response.status;
      let rawMsg = error.response.data?.message || "";

      // 401 Unauthorized / Token Expiration
      if (status === 401) {
        const isPublicAuth = isPublicAuthEndpoint(config?.url);

        if (!isPublicAuth) {
          // If this is a Google OAuth error (not a JWT/session error), don't log the user out.
          const isGoogleAuthError = error.response.data?.isGoogleAuthError === true;
          const isAdminReq = error.config?.url?.startsWith("/admin");

          if (typeof localStorage !== "undefined" && typeof window !== "undefined") {
            if (isAdminReq) {
              localStorage.removeItem("adminToken");
              localStorage.removeItem("adminUser");
              window.dispatchEvent(new Event("adminAuthChange"));
            } else if (!isGoogleAuthError) {
              localStorage.removeItem("token");
              localStorage.removeItem("teacher");
              localStorage.removeItem("googleStatus");
              window.dispatchEvent(new Event("authChange"));
            }
          }

          const isAuthMsg =
            !rawMsg ||
            rawMsg === "No token provided" ||
            rawMsg === "Invalid token" ||
            rawMsg === "Teacher not found" ||
            rawMsg.toLowerCase().includes("token") ||
            rawMsg.toLowerCase().includes("jwt") ||
            rawMsg.toLowerCase().includes("unauthorized") ||
            (rawMsg.toLowerCase().includes("auth") && !isGoogleAuthError);

          if (isAuthMsg && !isGoogleAuthError) {
            rawMsg = "Your session has expired. Please log in again to continue.";
          }
        }
      } else if (status === 403) {
        if (!rawMsg || rawMsg === "Not allowed" || rawMsg === "Not authorized") {
          rawMsg = "You do not have permission to perform this action.";
        }
      } else if (status === 404) {
        if (!rawMsg) {
          rawMsg =
            "Endpoint not found (404). If you just added a feature, please restart your backend server.";
        }
      } else if (status >= 500) {
        if (!rawMsg || rawMsg.length > 150) {
          rawMsg = "Server encountered an error. Please try again in a few moments.";
        }
      }

      if (!error.response.data || typeof error.response.data !== "object") {
        error.response.data = {};
      }
      if (rawMsg || error.response.data.message === undefined) {
        error.response.data.message = rawMsg;
      }
    } else if (error.request) {
      const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
      const networkMsg = isOffline
        ? "You appear to be offline. Please check your internet connection."
        : "Server is waking up or unreachable. Please wait a few seconds and try again.";
      error.message = networkMsg;
      if (!error.response) {
        error.response = { data: { message: networkMsg }, status: 0 };
      }
    }

    return Promise.reject(error);
  }
);

export default API;
