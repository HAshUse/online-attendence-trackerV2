import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "path";
import { pathToFileURL } from "url";
import connectDB from "./config/db.js";
import teacherRoutes from "./routes/teacherRoutes.js";
import classRoutes from "./routes/classRoutes.js";
import attendanceRoutes from "./routes/attendanceRoutes.js";
import branchRoutes from "./routes/branchRoutes.js";
import branchAnalyticsRoutes from "./routes/branchAnalyticsRoutes.js";
import googleAuthRoutes from "./routes/googleAuthRoutes.js";
import collegeRoutes from "./routes/collegeRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";

export const createApp = () => {
  const app = express();
  app.set("trust proxy", 1);

  // Security headers
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  // Core middleware
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  // Malformed JSON body handler
  app.use((err, req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
      return res.status(400).json({ message: "Invalid JSON payload" });
    }
    return next(err);
  });

  // Root & health routes
  app.get("/", (req, res) => {
    res.send("Attendance Tracker Backend Running 🚀");
  });

  app.get("/api/health", (req, res) => {
    res.status(200).json({ status: "ok", uptime: process.uptime() });
  });

  // API routes
  app.use("/api/teachers", teacherRoutes);
  app.use("/api/classes", classRoutes);
  app.use("/api/attendance", attendanceRoutes);
  app.use("/api/branches", branchRoutes);
  app.use("/api/branches", branchAnalyticsRoutes);
  app.use("/api/auth/google", googleAuthRoutes);
  app.use("/api/colleges", collegeRoutes);
  app.use("/api/admin", adminRoutes);

  // API 404 JSON fallback (Express 5 safe: mount at "/api", never "/api/*")
  app.use("/api", (req, res) => {
    res.status(404).json({ message: "API endpoint not found" });
  });

  // Fallback for non-API GET paths (e.g. /branches?google=success accessed directly on backend)
  app.use((req, res, next) => {
    if (req.method === "GET" && !req.path.startsWith("/api")) {
      const frontendUrl =
        process.env.FRONTEND_URL &&
        !process.env.FRONTEND_URL.includes("online-attendence-tracker-v2") &&
        !process.env.FRONTEND_URL.includes("<")
          ? process.env.FRONTEND_URL.replace(/\/$/, "")
          : "https://attendance-tracker-frontend-yg94.onrender.com";

      return res.redirect(`${frontendUrl}${req.originalUrl}`);
    }
    return next();
  });

  // Global error handler
  app.use((err, req, res, next) => {
    if (res.headersSent) {
      return next(err);
    }
    const status = err?.status || err?.statusCode || 500;
    return res.status(status).json({
      message: err?.message || "Internal server error",
    });
  });

  return app;
};

export const app = createApp();

const isEntrypoint =
  process.env.NODE_ENV !== "test" &&
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isEntrypoint) {
  connectDB();
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () =>
    console.log(`Server running on port http://localhost:${PORT}`)
  );
}

export default app;
