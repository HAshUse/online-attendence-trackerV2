import Teacher from "../models/Teacher.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { isValidEmail } from "../utils/validation.js";

/**
 * @desc Register Teacher
 * @route POST /api/teachers/register
 */
export const registerTeacher = async (req, res) => {
  try {
    const { name, email, password } = req.body || {};

    // 1. Validation
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      !name.trim() ||
      !email.trim() ||
      !password.trim()
    ) {
      return res.status(400).json({ message: "All fields are required" });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({ message: "Please provide a valid email address" });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters" });
    }

    // 2. Check existing teacher (normalize email casing/whitespace)
    const normalizedEmail = email.trim().toLowerCase();
    const existingTeacher = await Teacher.findOne({ email: normalizedEmail });
    if (existingTeacher) {
      return res.status(400).json({ message: "Teacher already exists" });
    }

    // 3. Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // 4. Create teacher
    let teacher;
    try {
      teacher = await Teacher.create({
        name: name.trim(),
        email: normalizedEmail,
        password: hashedPassword
      });
    } catch (createErr) {
      if (createErr?.code === 11000) {
        return res.status(400).json({ message: "Teacher already exists" });
      }
      throw createErr;
    }

    // 5. Generate token for instant login
    const token = jwt.sign(
      { id: teacher._id },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.status(201).json({
      message: "Teacher registered successfully",
      token,
      teacher: {
        id: teacher._id,
        name: teacher.name,
        email: teacher.email
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
/**
 * @desc Login Teacher
 * @route POST /api/teachers/login
 */
export const loginTeacher = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    // 1. Validation
    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password.trim()
    ) {
      return res.status(400).json({ message: "All fields are required" });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({ message: "Please provide a valid email address" });
    }

    // 2. Check teacher
    const teacher = await Teacher.findOne({ email: email.trim().toLowerCase() });
    if (!teacher || teacher.deletedAt) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    // 3. Compare password
    const isMatch = await bcrypt.compare(password, teacher.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    // 4. Generate token (valid for 7 days)
    const token = jwt.sign(
      { id: teacher._id },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.status(200).json({
      message: "Login successful",
      token,
      teacher: {
        id: teacher._id,
        name: teacher.name,
        email: teacher.email
      }
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};