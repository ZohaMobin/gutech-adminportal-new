import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import axios from "axios";
import * as XLSX from "xlsx";
import AttendanceTab from "./AttendanceTab";

jest.mock("axios");
jest.mock("xlsx", () => ({
  utils: { book_new: jest.fn(() => ({})), aoa_to_sheet: jest.fn(() => ({})), book_append_sheet: jest.fn() },
  writeFile: jest.fn(),
}));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const cls = (date, status, slot = 1) => ({ date, slot, status });
const payload = {
  term: { name: "Fall 2026", startDate: "2026-09-01", endDate: "2027-01-15" },
  courses: [
    { key: "a", code: "CS101", name: "Programming", section: "A", term: "Fall 2026", dropped: false,
      classes: [cls("2026-10-05", "present"), cls("2026-10-07", "late"), cls("2026-10-09", "absent"), cls("2026-12-10", "absent")] },
    { key: "b", code: "MT104", name: "Calculus", section: "B", term: "Spring 2026", dropped: true,
      classes: [cls("2026-03-12", "present")] },
  ],
};
const student = { id: "s1", name: "Ali Ahmad", rollNumber: "2522-4CS-001", program: { name: "BS Computer Science" }, currentSemester: 3, account: { status: "active" } };

let container; let root;
const wait = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
const render = async (props = {}) => {
  await act(async () => { root.render(<AttendanceTab student={student} active today="2026-12-16" {...props} />); });
  await wait();
};
const click = (el) => act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const button = (name) => [...container.querySelectorAll("button")].find((b) => b.textContent.trim() === name);
const type = (label, value) => act(async () => {
  const input = container.querySelector(`input[aria-label="${label}"]`);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

beforeEach(() => {
  axios.get.mockResolvedValue({ data: payload });
  XLSX.utils.book_new.mockReturnValue({});
  XLSX.utils.aoa_to_sheet.mockImplementation(() => ({}));
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); jest.clearAllMocks(); });

test("nothing is fetched until the tab is opened, and it is fetched once", async () => {
  await render({ active: false });
  expect(axios.get).not.toHaveBeenCalled();
  await render();
  await render({ active: false });
  await render();
  expect(axios.get).toHaveBeenCalledTimes(1);
  expect(axios.get.mock.calls[0][0]).toMatch(/\/api\/admin\/students\/s1\/attendance$/);
});

test("an active student opens on this semester, with the last present date and the totals", async () => {
  await render();
  expect(button("This semester").getAttribute("aria-pressed")).toBe("true");
  expect(container.textContent).toMatch(/Last present date7 Oct 2026/);
  expect(container.textContent).toMatch(/2 of 4/);
  expect(container.textContent).toMatch(/50%/);
  expect(container.textContent).not.toMatch(/MT104/);
});

test("All time brings in older, dropped courses, labelled", async () => {
  await render();
  await click(button("All time"));
  expect(container.textContent).toMatch(/MT104/);
  expect(container.textContent).toMatch(/Dropped/);
  expect(container.textContent).toMatch(/3 of 5/);
});

test("an inactive student opens on all time", async () => {
  await render({ student: { ...student, account: { status: "inactive", categoryLabel: "Left" } } });
  expect(button("All time").getAttribute("aria-pressed")).toBe("true");
});

test("typing a date switches to a custom range, and the last present date does not move", async () => {
  await render();
  await type("From date", "2026-12-01");
  expect(button("This semester").getAttribute("aria-pressed")).toBe("false");
  expect(container.textContent).toMatch(/0 of 1/);
  expect(container.textContent).toMatch(/Last present date7 Oct 2026/);
});

test("a start date after the end date is explained and nothing can be downloaded", async () => {
  await render();
  await type("From date", "2026-12-15");
  await type("To date", "2026-12-01");
  expect(container.textContent).toMatch(/The “From” date is after the “To” date/);
  expect(container.querySelector("table, .sar-course")).toBeNull();
  expect(button("Excel").disabled).toBe(true);
  expect(button("Print / PDF").disabled).toBe(true);
});

test("a course opens to show each class date and status", async () => {
  await render();
  const row = container.querySelector(".sar-course button");
  expect(row.getAttribute("aria-expanded")).toBe("false");
  await click(row);
  const classes = [...container.querySelectorAll(".sar-class")].map((c) => c.textContent);
  expect(classes).toHaveLength(4);
  expect(classes[0]).toMatch(/5 Oct 2026.*Present/);
});

test("a period with no classes says so", async () => {
  await render();
  await type("From date", "2026-11-01");
  await type("To date", "2026-11-05");
  expect(container.textContent).toMatch(/No classes were marked in this period/);
  expect(button("Excel").disabled).toBe(true);
});

test("a student with no attendance at all", async () => {
  axios.get.mockResolvedValue({ data: { term: null, courses: [] } });
  await render();
  expect(container.textContent).toMatch(/No attendance has been marked for Ali yet/);
});

test("a failed load says so and can be retried", async () => {
  axios.get.mockRejectedValueOnce(new Error("offline"));
  await render();
  expect(container.textContent).toMatch(/Could not load this student’s attendance/);
  await click(button("Try again"));
  await wait();
  expect(container.textContent).toMatch(/Last present date/);
});

test("Excel downloads a summary sheet and a class-by-class sheet named after the student", async () => {
  await render();
  await click(button("Excel"));
  expect(XLSX.utils.book_append_sheet.mock.calls.map((c) => c[2])).toEqual(["Summary", "Class by class"]);
  expect(XLSX.writeFile.mock.calls[0][1]).toBe("Attendance_2522-4CS-001_2026-09-01_to_2026-12-16.xlsx");
});

test("Print / PDF puts the record in a frame for the browser's print dialog", async () => {
  await render();
  await click(button("Print / PDF"));
  const frame = document.querySelector("iframe.sar-print-frame");
  expect(frame.srcdoc).toMatch(/Student Attendance Record/);
  expect(frame.srcdoc).toMatch(/Ali Ahmad/);
  frame.remove();
});

test("a moved student's course shows the section path and each class its section", async () => {
  axios.get.mockResolvedValue({ data: { term: payload.term, courses: [{ key: "m", code: "CL101", name: "Lab", section: "A26-F → B26-F", term: "Fall 2026", dropped: false,
    classes: [cls("2026-10-05", "present"), cls("2026-10-14", "absent")].map((c, i) => ({ ...c, section: i ? "B26-F" : "A26-F" })) }] } });
  await render();
  expect(container.textContent).toMatch(/Section A26-F → B26-F/);
  await click(container.querySelector(".sar-course button"));
  expect([...container.querySelectorAll(".sar-class")].map((c) => c.textContent)).toEqual([expect.stringMatching(/5 Oct 2026.*A26-F.*Present/), expect.stringMatching(/14 Oct 2026.*B26-F.*Absent/)]);
});
