import Branch from "../models/Branch.js";
import Class from "../models/Class.js";
import Attendance from "../models/Attendance.js";
import Teacher from "../models/Teacher.js";
import { createBranchSheet, getSheetUrl } from "../services/googleSheets.js";
import { isValidObjectId } from "../utils/validation.js";



/* CREATE BRANCH */
export const createBranch = async (req, res) => {
  try {
    const { name, year } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: "Branch name is required" });
    }

    const trimmedName = String(name).trim();
    const trimmedYear = year ? String(year).trim() : "";

    const exists = await Branch.findOne({
      name: trimmedName,
      year: trimmedYear,
      teacher: req.user._id,
      deletedAt: null
    });

    if (exists) {
      return res.status(400).json({ message: "A branch with this name and year already exists" });
    }

    const branch = await Branch.create({
      name: trimmedName,
      year: trimmedYear,
      teacher: req.user._id
    });

    // Auto-create Google Sheet if teacher has connected Google
    try {
      const teacher = await Teacher.findById(req.user._id);
      if (teacher?.googleAccessToken || teacher?.googleRefreshToken) {
        const tokens = {
          access_token: teacher.googleAccessToken,
          refresh_token: teacher.googleRefreshToken,
          expiry_date: teacher.googleTokenExpiry,
        };
        const sheetId = await createBranchSheet(tokens, trimmedName);
        branch.sheetId = sheetId;
        await branch.save();
      }
    } catch (sheetErr) {
      console.warn("Sheet creation failed (non-critical):", sheetErr.message);
    }

    res.status(201).json({
      ...branch.toObject(),
      sheetUrl: branch.sheetId ? getSheetUrl(branch.sheetId) : null,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const DEFAULT_BRANCHES = [
  { name: "Web Development", year: "2026 Batch" },
  { name: "Product Design", year: "2026 Batch" },
  { name: "Data Analytics", year: "2026 Batch" }
];

/* GET MY BRANCHES */
export const getMyBranches = async (req, res) => {
  try {
    let branches = await Branch.find({ teacher: req.user._id, deletedAt: null })
      .sort({ createdAt: 1 });

    // Auto-seed default branches atomically if teacher has no branches
    if (branches.length === 0) {
      await Promise.all(
        DEFAULT_BRANCHES.map((b) =>
          Branch.findOneAndUpdate(
            { teacher: req.user._id, name: b.name, year: b.year, deletedAt: null },
            { $setOnInsert: { name: b.name, year: b.year, teacher: req.user._id } },
            { upsert: true, new: true }
          )
        )
      );
      branches = await Branch.find({ teacher: req.user._id, deletedAt: null }).sort({ createdAt: 1 });
    }

    const branchIds = branches.map((b) => b._id);
    const classCounts = branchIds.length > 0
      ? await Class.aggregate([
          { $match: { branch: { $in: branchIds } } },
          { $group: { _id: "$branch", count: { $sum: 1 } } },
        ])
      : [];
    const countMap = new Map(classCounts.map((c) => [c._id.toString(), c.count]));

    const branchesWithStats = branches.map((b) => ({
      ...b.toObject(),
      classCount: countMap.get(b._id.toString()) || 0,
      sheetUrl: b.sheetId ? getSheetUrl(b.sheetId) : null,
    }));

    res.json(branchesWithStats);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/* DELETE BRANCH (CASCADE DELETE) */
export const deleteBranch = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid branch ID" });
    }

    // 1️⃣ Find branch
    const branch = await Branch.findOne({ _id: id, deletedAt: null });

    if (!branch)
      return res.status(404).json({ message: "Branch not found" });

    // 2️⃣ Ownership check
    if (branch.teacher.toString() !== req.user._id.toString())
      return res.status(403).json({ message: "Not allowed" });

    // 3️⃣ Find all classes in branch
    const classes = await Class.find({ branch: id });

    const classIds = classes.map(c => c._id);

    // 4️⃣ Delete attendance of those classes
    await Attendance.deleteMany({ class: { $in: classIds } });

    // 5️⃣ Delete classes
    await Class.deleteMany({ branch: id });

    // 6️⃣ Finally delete branch
    await branch.deleteOne();

    res.json({ message: "Branch and all related data deleted successfully" });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getBranchById = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid branch ID" });
    }

    const branch = await Branch.findOne({ _id: req.params.id, teacher: req.user._id, deletedAt: null });

    if (!branch) return res.status(404).json({ message: "Branch not found" });

    res.json({
      ...branch.toObject(),
      sheetUrl: branch.sheetId ? getSheetUrl(branch.sheetId) : null,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/* UPDATE / RENAME BRANCH */
export const updateBranch = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, year } = req.body;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid branch ID" });
    }

    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: "Branch name is required" });
    }

    const branch = await Branch.findOne({ _id: id, deletedAt: null });

    if (!branch) {
      return res.status(404).json({ message: "Branch not found" });
    }

    if (branch.teacher.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Not authorized to edit this branch" });
    }

    const trimmedName = name.trim();
    const trimmedYear = year !== undefined ? (year ? year.trim() : "") : branch.year;

    // Check if another branch already has this name and year for this teacher
    const existing = await Branch.findOne({
      _id: { $ne: id },
      name: trimmedName,
      year: trimmedYear,
      teacher: req.user._id,
      deletedAt: null
    });

    if (existing) {
      return res.status(400).json({ message: "Another branch with this name and year already exists" });
    }

    branch.name = trimmedName;
    branch.year = trimmedYear;

    await branch.save();

    const classCount = await Class.countDocuments({ branch: branch._id });

    res.json({
      ...branch.toObject(),
      classCount,
      sheetUrl: branch.sheetId ? getSheetUrl(branch.sheetId) : null,
      message: "Branch renamed successfully"
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
