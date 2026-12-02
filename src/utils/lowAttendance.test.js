import { EXPORT_COLUMNS, exportSheet, filterRows, groupBySection, groupByStudent } from "./lowAttendance";

const row = (studentId, courseId, percentage, extra = {}) => ({
  studentId, rollNumber: `2522-4CS-${studentId}`, name: `Student ${studentId}`, batch: 2025, program: { _id: "p1", code: "BSCS" },
  courseId, courseCode: courseId.toUpperCase(), courseName: courseId, sectionId: `${courseId}-A`, section: "A",
  present: 1, late: 0, absent: 1, leave: 0, total: 2, percentage, classesNeeded: 2, status: percentage < 60 ? "critical" : "low", accountStatus: null, ...extra,
});
const rows = [row("1", "db", 72), row("2", "db", 40), row("2", "ca", 70), row("3", "ca", 20, { batch: null, rollNumber: "R-3" })];

test("filters by batch (including unknown), several subjects and name or roll number", () => {
  expect(filterRows(rows, { batch: "2025" })).toHaveLength(3);
  expect(filterRows(rows, { batch: "unknown" }).map((r) => r.rollNumber)).toEqual(["R-3"]);
  expect(filterRows(rows, { courseIds: ["db", "ca"] })).toHaveLength(4);
  expect(filterRows(rows, { courseIds: ["db"] })).toHaveLength(2);
  expect(filterRows(rows, { query: "r-3" })).toHaveLength(1);
  expect(filterRows(rows, { programId: "other" })).toHaveLength(0);
});

test("by student: most low subjects first, then lowest; the status is the worst subject's", () => {
  const students = groupByStudent(rows);
  expect(students.map((s) => s.studentId)).toEqual(["2", "3", "1"]);
  expect(students[0]).toMatchObject({ lowest: 40, status: "critical" });
  expect(students[0].rows.map((r) => r.percentage)).toEqual([40, 70]);
});

test("by subject: grouped by section, lowest first", () => {
  const sections = groupBySection(rows);
  expect(sections.map((s) => s.courseCode)).toEqual(["CA", "DB"]);
  expect(sections[1].rows.map((r) => r.percentage)).toEqual([40, 72]);
});

test("the sheet has a heading, the columns and one line per student per subject", () => {
  const sheet = exportSheet(rows, { term: "Fall 2026", filters: "", generatedBy: "Ann", generatedAt: "2 Dec" });
  expect(sheet[6]).toEqual(EXPORT_COLUMNS);
  expect(sheet).toHaveLength(7 + 4);
  expect(sheet[2]).toEqual(["Filters", "None"]);
  expect(sheet[10][2]).toBe("Unknown batch");
});
