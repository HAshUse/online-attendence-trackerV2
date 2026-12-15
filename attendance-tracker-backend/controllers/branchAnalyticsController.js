import Class from "../models/Class.js";
import Attendance from "../models/Attendance.js";
import Branch from "../models/Branch.js";
import { getISTDateKey } from "./classController.js";
import { isValidObjectId } from "../utils/validation.js";

const formatMonthLabel = (yyyyMm) => {
  if (!yyyyMm || yyyyMm.length < 7) return yyyyMm;
  const [y, m] = yyyyMm.split("-");
  const d = new Date(Date.UTC(Number(y), Number(m) - 1, 1));
  return isNaN(d.getTime())
    ? yyyyMm
    : d.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
};

export const getBranchAnalytics = async (req, res) => {
  try {
    const { branchId } = req.params;
    const { month } = req.query; // optional filter e.g. "2026-11"
    const teacherId = req.user._id;
    const isAllBranches = branchId === "all";

    if (!isAllBranches && !isValidObjectId(branchId)) {
      return res.status(400).json({ message: "Invalid branch ID" });
    }

    /* ================= 1. GET CURRENT BRANCH & ALL TEACHER BRANCHES ================= */
    const [branch, allTeacherBranches, allTeacherClasses] = await Promise.all([
      isAllBranches
        ? Promise.resolve(null)
        : Branch.findOne({ _id: branchId, teacher: teacherId, deletedAt: null }).select("name year"),
      Branch.find({ teacher: teacherId, deletedAt: null }).select("name year"),
      Class.find({ teacher: teacherId }),
    ]);

    if (!isAllBranches && !branch) {
      return res.status(404).json({ message: "Branch not found" });
    }

    /* ================= 2. CLASSES FOR CURRENT SCOPE ================= */
    const activeBranchIdSet = new Set(allTeacherBranches.map((b) => b._id.toString()));
    const branchClasses = isAllBranches
      ? allTeacherClasses.filter((c) => c.branch && activeBranchIdSet.has(c.branch.toString()))
      : allTeacherClasses.filter((c) => c.branch && c.branch.toString() === branchId.toString());
    const branchClassIds = branchClasses.map((c) => c._id);

    /* ================= 3. ATTENDANCE FOR CURRENT BRANCH ================= */
    const attendance = await Attendance.find({
      class: { $in: branchClassIds },
    }).populate("student", "fullName email college group");

    /* ================= 4. BASIC STATS & COLLEGE DISTRIBUTION ================= */
    const uniqueStudents = new Set();
    const collegeStudentMap = {};
    const classJoinCount = {};
    const dailyTrend = {};
    const dailyClassCount = {};

    branchClasses.forEach((cls) => {
      const day = cls.classDate || getISTDateKey(cls.createdAt);
      if (day) dailyClassCount[day] = (dailyClassCount[day] || 0) + 1;
    });

    attendance.forEach((a) => {
      if (!a.student) return;
      const studentId = a.student._id.toString();
      uniqueStudents.add(studentId);

      const college = a.student.college || "Unknown";
      if (!collegeStudentMap[college]) {
        collegeStudentMap[college] = new Set();
      }
      collegeStudentMap[college].add(studentId);

      const classId = a.class.toString();
      classJoinCount[classId] = (classJoinCount[classId] || 0) + 1;

      const day = a.createdAt ? getISTDateKey(a.createdAt) : "";
      if (day) dailyTrend[day] = (dailyTrend[day] || 0) + 1;
    });

    let topCollege = null;
    let maxCollegeCount = 0;
    for (const college in collegeStudentMap) {
      const count = collegeStudentMap[college].size;
      if (count > maxCollegeCount) {
        maxCollegeCount = count;
        topCollege = college;
      }
    }

    let activeClassId = null;
    let activeMax = 0;
    for (const cid in classJoinCount) {
      if (classJoinCount[cid] > activeMax) {
        activeMax = classJoinCount[cid];
        activeClassId = cid;
      }
    }
    const activeClass = branchClasses.find((c) => c._id.toString() === activeClassId);

    const collegeStats = Object.keys(collegeStudentMap).map((college) => ({
      college,
      students: collegeStudentMap[college].size,
    }));

    const allTrendDates = new Set([...Object.keys(dailyTrend), ...Object.keys(dailyClassCount)]);
    const trend = [...allTrendDates]
      .sort()
      .map((date) => ({
        date,
        joins: dailyTrend[date] || 0,
        classesCount: dailyClassCount[date] || 0,
      }));

    const classStats = [...branchClasses]
      .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0))
      .map((c) => ({
        classId: c._id,
        className: c.className,
        date: c.classDate || getISTDateKey(c.createdAt),
        students: classJoinCount[c._id.toString()] || 0,
      }));

    /* ================= 5. MONTH-WISE ATTENDANCE ANALYSIS ================= */
    const monthMap = {};
    const classMonthMap = {};

    // Map classes to months
    branchClasses.forEach((cls) => {
      const rawDate = cls.classDate || getISTDateKey(cls.createdAt);
      const monthKey = rawDate.slice(0, 7) || getISTDateKey(new Date()).slice(0, 7);
      classMonthMap[cls._id.toString()] = monthKey;
      if (!monthMap[monthKey]) {
        monthMap[monthKey] = {
          month: monthKey,
          monthLabel: formatMonthLabel(monthKey),
          classesCount: 0,
          totalJoinings: 0,
          uniqueStudentIds: new Set(),
          totalDurationMins: 0,
          completedSessions: 0,
          leftEarlySessions: 0,
        };
      }
      monthMap[monthKey].classesCount++;
    });

    // Map attendance to months using its class's month (keeps class & attendance aligned across IST/UTC boundaries)
    attendance.forEach((a) => {
      const rawDate = getISTDateKey(a.createdAt);
      const monthKey =
        (a.class && classMonthMap[a.class.toString()]) ||
        rawDate.slice(0, 7) ||
        getISTDateKey(new Date()).slice(0, 7);
      if (!monthMap[monthKey]) {
        monthMap[monthKey] = {
          month: monthKey,
          monthLabel: formatMonthLabel(monthKey),
          classesCount: 0,
          totalJoinings: 0,
          uniqueStudentIds: new Set(),
          totalDurationMins: 0,
          completedSessions: 0,
          leftEarlySessions: 0,
        };
      }
      monthMap[monthKey].totalJoinings++;
      if (a.student?._id) {
        monthMap[monthKey].uniqueStudentIds.add(a.student._id.toString());
      }
      monthMap[monthKey].totalDurationMins += a.durationMins || 0;
      if (a.exitStatus === "completed") monthMap[monthKey].completedSessions++;
      if (a.exitStatus === "left_early") monthMap[monthKey].leftEarlySessions++;
    });

    const monthlyStats = Object.values(monthMap)
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((m) => ({
        month: m.month,
        monthLabel: m.monthLabel,
        classesCount: m.classesCount,
        totalJoinings: m.totalJoinings,
        uniqueStudents: m.uniqueStudentIds.size,
        avgAttendance: m.classesCount > 0 ? Math.round(m.totalJoinings / m.classesCount) : 0,
        totalDurationMins: m.totalDurationMins,
        completedSessions: m.completedSessions,
        leftEarlySessions: m.leftEarlySessions,
      }));

    /* ================= 6. STUDENT-WISE ANALYTICS ================= */
    let filteredAttendance = attendance;
    let filteredClassesCount = branchClasses.length;

    if (month) {
      filteredAttendance = attendance.filter(
        (a) => (a.class && classMonthMap[a.class.toString()]) === month
      );
      filteredClassesCount = branchClasses.filter((c) => {
        const raw = c.classDate || getISTDateKey(c.createdAt);
        return raw.slice(0, 7) === month;
      }).length;
    }

    const classToBranchScopeMap = {};
    const branchFilteredClassCounts = {};
    branchClasses.forEach((c) => {
      const bId = c.branch ? c.branch.toString() : "";
      classToBranchScopeMap[c._id.toString()] = bId;
      if (!month || (c.classDate || getISTDateKey(c.createdAt)).slice(0, 7) === month) {
        if (bId) branchFilteredClassCounts[bId] = (branchFilteredClassCounts[bId] || 0) + 1;
      }
    });

    const studentMap = {};
    filteredAttendance.forEach((a) => {
      if (!a.student) return;
      const sId = a.student._id.toString();
      if (!studentMap[sId]) {
        studentMap[sId] = {
          studentId: sId,
          fullName: a.student.fullName || "Unknown",
          email: a.student.email || "-",
          college: a.student.college || "Unknown",
          group: a.student.group || "-",
          attendedClasses: 0,
          totalDurationMins: 0,
          completedCount: 0,
          leftEarlyCount: 0,
          lastSeenAt: a.createdAt,
          _branchIds: new Set(),
        };
      }
      const bId = a.class ? classToBranchScopeMap[a.class.toString()] : "";
      if (bId) studentMap[sId]._branchIds.add(bId);
      studentMap[sId].attendedClasses++;
      studentMap[sId].totalDurationMins += a.durationMins || 0;
      if (a.exitStatus === "completed") studentMap[sId].completedCount++;
      if (a.exitStatus === "left_early") studentMap[sId].leftEarlyCount++;
      if (a.createdAt > studentMap[sId].lastSeenAt) {
        studentMap[sId].lastSeenAt = a.createdAt;
      }
    });

    const studentAnalytics = Object.values(studentMap)
      .map(({ _branchIds, ...s }) => {
        const branchScopedClasses = isAllBranches
          ? [..._branchIds].reduce((sum, bId) => sum + (branchFilteredClassCounts[bId] || 0), 0)
          : filteredClassesCount;
        const totalClassesForStudent = branchScopedClasses || filteredClassesCount || 1;
        const attendanceRate = Math.min(100, Math.round((s.attendedClasses / totalClassesForStudent) * 100));

        let tier = "Champion";
        if (attendanceRate < 50) tier = "Needs Attention";
        else if (attendanceRate < 80) tier = "Regular";

        return {
          ...s,
          totalClasses: totalClassesForStudent,
          attendanceRate,
          tier,
        };
      })
      .sort((a, b) => b.attendanceRate - a.attendanceRate || b.attendedClasses - a.attendedClasses);

    /* ================= 7. BRANCH-WISE COMPARISON ANALYTICS ================= */
    const allTeacherClassIds = allTeacherClasses.map((c) => c._id);
    const allTeacherAttendance = isAllBranches
      ? attendance
      : await Attendance.find({
          class: { $in: allTeacherClassIds },
        }).select("class student").lean();

    const classToBranchMap = {};
    allTeacherClasses.forEach((c) => {
      if (c.branch) classToBranchMap[c._id.toString()] = c.branch.toString();
    });

    const branchComparison = allTeacherBranches.map((b) => {
      const bIdStr = b._id.toString();
      const bClasses = allTeacherClasses.filter((c) => c.branch && c.branch.toString() === bIdStr);
      const bAtts = allTeacherAttendance.filter(
        (a) => a.class && classToBranchMap[a.class.toString()] === bIdStr
      );
      const bUniqueStudents = new Set(
        bAtts.filter((a) => a.student).map((a) => (a.student._id || a.student).toString())
      ).size;

      return {
        branchId: b._id,
        branchName: b.name,
        year: b.year || "",
        totalClasses: bClasses.length,
        totalStudents: bUniqueStudents,
        totalAttendances: bAtts.length,
        avgClassAttendance: bClasses.length > 0 ? Math.round(bAtts.length / bClasses.length) : 0,
        isCurrent: !isAllBranches && bIdStr === branchId.toString(),
      };
    }).sort((a, b) => b.totalAttendances - a.totalAttendances);

    /* ================= 8. UNIFIED RESPONSE ================= */
    res.json({
      isAllBranches,
      branchName: isAllBranches ? "All Branches" : branch.name || "Branch",
      branchYear: isAllBranches
        ? `${allTeacherBranches.length} ${allTeacherBranches.length === 1 ? "Branch" : "Branches"}`
        : branch.year || "",
      totalClasses: branchClasses.length,
      totalStudents: uniqueStudents.size,
      totalJoinings: attendance.length,

      collegeStats,
      topCollege,
      mostActiveClass: activeClass?.className || "N/A",
      mostActiveClassCount: activeMax,
      dailyTrend: trend,

      // 🌟 Enhanced Analytics Dimensions
      classStats,
      monthlyStats,
      studentAnalytics,
      branchComparison,
      selectedMonth: month || "",
    });
  } catch (err) {
    console.error("Analytics Error:", err);
    res.status(500).json({ message: "Analytics error: " + err.message });
  }
};
