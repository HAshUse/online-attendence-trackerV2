import express from "express";
import {
  registerTeacher,
  loginTeacher
} from "../controllers/teacherController.js";
import { authRateLimiter } from "../middleware/rateLimitMiddleware.js";

const router = express.Router();

router.post("/register", authRateLimiter, registerTeacher);
router.post("/login", authRateLimiter, loginTeacher);

export default router;