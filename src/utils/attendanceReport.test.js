import { presetRange, buildReport, excelSheets, printHtml, formatDay } from "./attendanceReport";

const cls = (date, status, slot = 1) => ({ date, slot, status });
const courses = [
  { key: "a", code: "CS101", name: "Programming", section: "A", term: "Fall 2026", dropped: false,
    classes: [cls("2026-10-05", "present"), cls("2026-10-07", "late"), cls("2026-10-09", "absent"), cls("2026-12-01", "leave")] },
  { key: "b", code: "MT104", name: "Calculus", section: "B", term: "Fall 2026", dropped: true,
    classes: [cls("2026-11-12", "present"), cls("2026-11-19", "absent")] },
  { key: "c", code: "EN100", name: "English", section: "A", term: "Fall 2026", dropped: false, classes: [] },
];
const all = { from: "", to: "" };

test("counts each course and the total: late is attended, absent and leave are in the total", () => {
  const r = buildReport(courses, all);
  expect(r.rows.map((x) => [x.code, x.present, x.late, x.absent, x.leave, x.attended, x.total, x.percentage]))
    .toEqual([["CS101", 1, 1, 1, 1, 2, 4, 50], ["MT104", 1, 0, 1, 0, 1, 2, 50], ["EN100", 0, 0, 0, 0, 0, 0, null]]);
  expect(r.totals).toEqual({ present: 2, late: 1, absent: 2, leave: 1, attended: 3, total: 6, percentage: 50 });
});

test("the range includes both of its end days", () => {
  const r = buildReport(courses, { from: "2026-10-07", to: "2026-11-12" });
  expect(r.totals.total).toBe(3);
  expect(r.rows.find((x) => x.code === "CS101").classes.map((c) => c.date)).toEqual(["2026-10-07", "2026-10-09"]);
});

test("a course with no classes in the range is left out; with no range an empty current course stays", () => {
  expect(buildReport(courses, { from: "2026-11-10", to: "2026-11-30" }).rows.map((x) => x.code)).toEqual(["MT104"]);
  expect(buildReport(courses, all).rows.map((x) => x.code)).toContain("EN100");
});

test("the percentage is rounded down to one decimal", () => {
  const three = [{ key: "x", code: "X", classes: [cls("2026-01-01", "present"), cls("2026-01-02", "present"), cls("2026-01-03", "absent")] }];
  expect(buildReport(three, all).totals.percentage).toBe(66.6);
});

test("last present is the latest present or late day of the whole history, whatever the range", () => {
  const r = buildReport(courses, { from: "2026-12-01", to: "2026-12-16" });
  expect(r.lastPresent).toBe("2026-11-12");
  expect(r.rows[0].lastPresent).toBe("2026-10-07");
  expect(buildReport([{ key: "x", classes: [cls("2026-12-09", "absent"), cls("2026-12-10", "leave")] }], all).lastPresent).toBeNull();
});

test("presets", () => {
  const term = { startDate: "2026-09-01", endDate: "2027-01-15" };
  expect(presetRange("semester", { today: "2026-12-16", term })).toEqual({ from: "2026-09-01", to: "2026-12-16" });
  expect(presetRange("semester", { today: "2027-02-20", term })).toEqual({ from: "2026-09-01", to: "2027-01-15" });
  expect(presetRange("30days", { today: "2026-12-16", term })).toEqual({ from: "2026-11-17", to: "2026-12-16" });
  expect(presetRange("all", { today: "2026-12-16", term })).toEqual({ from: "", to: "" });
});

test("days are written the same way everywhere, with no time zone shift", () => {
  expect(formatDay("2026-11-12")).toBe("12 Nov 2026");
  expect(formatDay(null)).toBe("");
});

const student = { name: "Ali Ahmad", rollNumber: "2522-4CS-001", program: "BS Computer Science", semester: 3, status: "Inactive · Left" };
const range = { from: "2026-09-01", to: "2026-12-16" };

test("the Excel file has the student, period and last present date, a row per course, and every class on a second sheet", () => {
  const { summary, classes } = excelSheets(student, buildReport(courses, range), range, "2026-12-16");
  expect(summary).toContainEqual(["Student", "Ali Ahmad"]);
  expect(summary).toContainEqual(["Roll number", "2522-4CS-001"]);
  expect(summary).toContainEqual(["Period", "1 Sep 2026 to 16 Dec 2026"]);
  expect(summary).toContainEqual(["Last present date", "12 Nov 2026"]);
  expect(summary).toContainEqual(["MT104", "Calculus (dropped)", "B", "Fall 2026", 1, 0, 1, 0, 1, 2, "50%", "12 Nov 2026"]);
  expect(summary[summary.length - 1]).toEqual(["Total", "", "", "", 2, 1, 2, 1, 3, 6, "50%", ""]);
  expect(classes[0]).toEqual(["Date", "Course code", "Course", "Section", "Class", "Status"]);
  expect(classes).toHaveLength(7);
  expect(classes[1]).toEqual(["5 Oct 2026", "CS101", "Programming", "A", 1, "Present"]);
});

test("the printed record has the university, the headline figures and each course's classes", () => {
  const html = printHtml(student, buildReport(courses, range), range, "2026-12-16", "/gulogo.svg");
  expect(html).toMatch(/Ghazali University School of Technology/);
  expect(html).toMatch(/Student Attendance Record/);
  expect(html).toMatch(/12 Nov 2026/);
  expect(html).toMatch(/1 Sep 2026 to 16 Dec 2026/);
  expect(html).toMatch(/Generated on 16 Dec 2026/);
  expect(html).toMatch(/Dropped/);
});

test("text from the database cannot become markup in the printed record", () => {
  const html = printHtml({ ...student, name: '<img src=x onerror=alert(1)> & "Co"' }, buildReport(courses, range), range, "2026-12-16", "/gulogo.svg");
  expect(html).not.toMatch(/<img src=x/);
  expect(html).toMatch(/&lt;img src=x onerror=alert\(1\)&gt; &amp; &quot;Co&quot;/);
});

test("an open-ended period is described in words", () => {
  const periodOf = (r) => excelSheets(student, buildReport(courses, r), r, "2026-12-16").summary.find((row) => row[0] === "Period")[1];
  expect(periodOf(all)).toBe("All time");
  expect(periodOf({ from: "2026-10-01", to: "" })).toBe("From 1 Oct 2026");
  expect(periodOf({ from: "", to: "2026-10-31" })).toBe("Up to 31 Oct 2026");
});

test("a student moved between sections: each class names its section in the Excel file and the printed record", () => {
  const moved = [{ key: "m", code: "CL101", name: "Lab", section: "A26-F → B26-F", term: "Fall 2026", dropped: false,
    classes: [{ date: "2026-10-05", slot: 1, status: "present", section: "A26-F" }, { date: "2026-10-14", slot: 1, status: "absent", section: "B26-F" }] }];
  const report = buildReport(moved, all);
  const { summary, classes } = excelSheets(student, report, all, "2026-12-16");
  expect(summary).toContainEqual(["CL101", "Lab", "A26-F → B26-F", "Fall 2026", 1, 0, 1, 0, 1, 2, "50%", "5 Oct 2026"]);
  expect(classes[1][3]).toBe("A26-F");
  expect(classes[2][3]).toBe("B26-F");
  expect(printHtml(student, report, all, "2026-12-16", "/gulogo.svg")).toMatch(/14 Oct 2026 · B26-F/);
});
