import { closedOn, daysOfPeriods, describeDay, periodLabel, noticeFor, sortForAdmin, todayKey } from "./closedDays";

const days = [
  { _id: "1", type: "holiday", name: "Pakistan Day", startDate: "2026-03-23", endDate: "2026-03-23" },
  { _id: "2", type: "exam", name: "Midterms", startDate: "2026-03-30", endDate: "2026-04-02" },
];

test("a date is closed from the first day to the last, both included", () => {
  expect(closedOn(days, "2026-03-22")).toBeNull();
  expect(closedOn(days, "2026-03-23").name).toBe("Pakistan Day");
  expect(closedOn(days, "2026-03-24")).toBeNull();
  expect(closedOn(days, "2026-03-30")._id).toBe("2");
  expect(closedOn(days, "2026-04-02")._id).toBe("2");
  expect(closedOn(days, "2026-04-03")).toBeNull();
  expect(closedOn(undefined, "2026-04-03")).toBeNull();
});

test("every date of every period, across a month end", () => {
  expect(Object.keys(daysOfPeriods(days))).toEqual(["2026-03-23", "2026-03-30", "2026-03-31", "2026-04-01", "2026-04-02"]);
  expect(daysOfPeriods(undefined)).toEqual({});
});

test("wording", () => {
  expect(describeDay(days[0])).toBe("Holiday: Pakistan Day");
  expect(describeDay(days[1])).toBe("Exam day: Midterms");
  expect(periodLabel(days[0])).toBe("23 Mar 2026");
  expect(periodLabel(days[1])).toBe("30 Mar 2026 – 2 Apr 2026");
});

test("current and upcoming come first, soonest first; past ones follow, newest first", () => {
  const p = (name, startDate, endDate = startDate) => ({ name, startDate, endDate });
  const sorted = sortForAdmin([p("old", "2026-01-01"), p("far", "2026-12-01"), p("now", "2026-03-20", "2026-03-25"), p("recent", "2026-03-01"), p("soon", "2026-04-01")], "2026-03-23");
  expect(sorted.map((d) => d.name)).toEqual(["now", "soon", "far", "recent", "old"]);
});

test("today is built from the local date", () => {
  expect(todayKey(new Date(2026, 0, 5, 0, 30))).toBe("2026-01-05");
});

test("the notice sentence says today, or the date, and the right article", () => {
  expect(noticeFor(days[0], "2026-03-23", "2026-03-23")).toBe("Today is a holiday: Pakistan Day. Attendance can't be marked.");
  expect(noticeFor(days[1], "2026-03-31", "2026-04-20")).toBe("31 Mar 2026 is an exam day: Midterms. Attendance can't be marked.");
});
