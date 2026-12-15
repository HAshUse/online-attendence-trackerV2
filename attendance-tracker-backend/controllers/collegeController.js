import College from "../models/College.js";
import { isValidObjectId } from "../utils/validation.js";

const DEFAULT_COLLEGES = [
  { name: "City College", code: "CC" },
  { name: "Vivekananda College", code: "VC" },
  { name: "BJR College", code: "BJR" },
  { name: "BR Ambedkar College", code: "BRAC" },
  { name: "Malkajigiri College", code: "MC" },
  { name: "Golconda College", code: "GC" },
  { name: "Hussaini Alam College", code: "HAC" },
  { name: "Begumpet College", code: "BC" },
  { name: "Andhra Mahila Sabha", code: "AMS" },
  { name: "Sarojini Naidu College", code: "SNC" }
];

// @desc    Get all colleges (auto-seed if empty)
// @route   GET /api/colleges
// @access  Public / Protected
export const getColleges = async (req, res) => {
  try {
    let colleges = await College.find({ isActive: true }).sort({ name: 1 });

    // Auto seed default colleges if database is empty
    if (colleges.length === 0) {
      const existingCount = await College.countDocuments();
      if (existingCount === 0) {
        try {
          await College.insertMany(DEFAULT_COLLEGES, { ordered: false });
        } catch (seedErr) {
          if (seedErr?.code !== 11000) throw seedErr;
        }
        colleges = await College.find({ isActive: true }).sort({ name: 1 });
      }
    }

    res.status(200).json(colleges);
  } catch (error) {
    console.error("Error fetching colleges:", error);
    res.status(500).json({ message: "Server error fetching colleges", error: error.message });
  }
};

const parseTotalStudents = (val) => {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
};

// @desc    Add a new college
// @route   POST /api/colleges
// @access  Protected
export const createCollege = async (req, res) => {
  try {
    const { name, code, totalStudents } = req.body || {};

    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ message: "College name is required" });
    }

    const trimmedName = name.trim();
    const normalizedCode = typeof code === "string" ? code.trim().toUpperCase() : "";
    const parsedTotal = parseTotalStudents(totalStudents);
    const escapedName = trimmedName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    // Check if college already exists (case-insensitive)
    const existing = await College.findOne({
      name: { $regex: new RegExp(`^${escapedName}$`, "i") }
    });

    if (existing) {
      if (!existing.isActive) {
        // Reactivate if was previously deleted
        existing.isActive = true;
        if (req.user?._id) existing.createdBy = req.user._id;
        if (normalizedCode) existing.code = normalizedCode;
        if (totalStudents !== undefined) existing.totalStudents = parsedTotal;
        await existing.save();
        return res.status(200).json({ message: "College reactivated successfully", college: existing });
      }
      return res.status(400).json({ message: "College already exists" });
    }

    const newCollege = await College.create({
      name: trimmedName,
      code: normalizedCode,
      totalStudents: parsedTotal,
      createdBy: req.user ? req.user._id : undefined
    });

    res.status(201).json({ message: "College added successfully", college: newCollege });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({ message: "College already exists" });
    }
    console.error("Error creating college:", error);
    res.status(500).json({ message: "Server error creating college", error: error.message });
  }
};

// @desc    Update a college (name, code, totalStudents)
// @route   PUT /api/colleges/:id
// @access  Protected
export const updateCollege = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid college ID" });
    }

    const college = await College.findById(id);
    if (!college || !college.isActive) {
      return res.status(404).json({ message: "College not found" });
    }

    if (college.createdBy && (!req.user?._id || college.createdBy.toString() !== req.user._id.toString())) {
      return res.status(403).json({ message: "Not authorized to edit this college" });
    }

    const { name, code, totalStudents } = req.body || {};
    if (college.createdBy) {
      if (typeof name === "string" && name.trim()) {
        college.name = name.trim();
      }
      if (typeof code === "string") {
        college.code = code.trim().toUpperCase();
      }
    }
    if (totalStudents !== undefined) {
      college.totalStudents = parseTotalStudents(totalStudents);
    }

    await college.save();
    res.status(200).json({ message: "College updated successfully", college });
  } catch (error) {
    console.error("Error updating college:", error);
    res.status(500).json({ message: "Server error updating college", error: error.message });
  }
};

// @desc    Delete a college
// @route   DELETE /api/colleges/:id
// @access  Protected
export const deleteCollege = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid college ID" });
    }

    const college = await College.findById(id);
    if (!college) {
      return res.status(404).json({ message: "College not found" });
    }

    if (!college.createdBy) {
      return res.status(403).json({ message: "Default shared colleges cannot be deleted" });
    }

    if (!req.user?._id || college.createdBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Not authorized to delete this college" });
    }

    college.isActive = false;
    await college.save();

    res.status(200).json({ message: "College deleted successfully", id });
  } catch (error) {
    console.error("Error deleting college:", error);
    res.status(500).json({ message: "Server error deleting college", error: error.message });
  }
};
