import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import * as XLSX from "xlsx";
import LowAttendance from "./LowAttendance";

jest.mock("xlsx", () => ({ utils: { aoa_to_sheet: jest.fn(() => ({})), book_new: jest.fn(() => ({})), book_append_sheet: jest.fn() }, writeFile: jest.fn() }));
jest.mock("lucide-react", () => new Proxy({}, { get: () => () => null }));
jest.mock("react-hot-toast", () => ({ __esModule: true, default: { error: jest.fn() } }));
jest.mock("axios");
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const row = (studentId, courseId, percentage) => ({
  studentId, rollNumber: `2522-4CS-${studentId}`, name: `Student ${studentId}`, batch: 2025, program: { _id: "p1", code: "BSCS", name: "Computer Science" },
  courseId, courseCode: courseId.toUpperCase(), courseName: `Course ${courseId}`, sectionId: `${courseId}-A`, section: "A",
  present: 1, late: 0, absent: 1, leave: 0, attended: 1, total: 2, percentage, classesNeeded: 2, status: percentage < 60 ? "critical" : "low", accountStatus: null,
});
const rows = [row("001", "db", 50), row("001", "ca", 70), row("002", "db", 72)];

let container; let root;
const render = async (props) => act(async () => {
  root.render(<LowAttendance rows={rows} loading={false} error={null} onRetry={() => {}} termName="Fall 2026" generatedBy="Ann" variant="admin" {...props} />);
});
const click = async (el) => act(async () => { el.click(); });
const button = (text) => [...container.querySelectorAll("button")].find((b) => b.textContent.includes(text));
beforeEach(() => { container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); jest.clearAllMocks(); });

test("admin opens by student, collapsed; a student opens to show each subject", async () => {
  await render();
  expect(container.textContent).toContain("2 students · 3 subject records");
  expect(container.textContent).not.toContain("Course db ·");
  expect(container.querySelectorAll(".la-sub")).toHaveLength(0);
  await click(container.querySelector(".la-expand"));
  expect(container.querySelectorAll(".la-sub")).toHaveLength(2);
  expect(container.textContent).toContain("50.0%");
  expect(container.textContent).toContain("Critical");
});

test("teacher opens by subject, with a section filter and no batch filter", async () => {
  await render({ variant: "teacher" });
  expect(container.querySelectorAll(".la-title")).toHaveLength(2);
  expect(container.textContent).toContain("Section");
  expect(container.textContent).not.toContain("Batch");
});

test("export takes everything shown, or only the ticked students", async () => {
  await render();
  await click(button("Export to Excel"));
  expect(XLSX.utils.aoa_to_sheet.mock.calls[0][0]).toHaveLength(7 + 3);
  await click(container.querySelector('input[aria-label="Select Student 002 for export"]'));
  await click(button("Export 1 selected"));
  expect(XLSX.utils.aoa_to_sheet.mock.calls[1][0]).toHaveLength(7 + 1);
});

test("choosing subjects narrows the list", async () => {
  await render();
  await click([...container.querySelectorAll(".la-multi-list input")][0]);   // CA
  expect(container.textContent).toContain("1 student · 1 subject record");
});

test("says so when nobody is below 75%, and nothing can be exported", async () => {
  await render({ rows: [] });
  expect(container.textContent).toContain("No students below 75%");
  expect(button("Export to Excel").disabled).toBe(true);
});

test("the subject list closes on a click elsewhere", async () => {
  await render();
  const picker = container.querySelector(".la-multi");
  picker.open = true;
  await act(async () => { document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); });
  expect(picker.open).toBe(false);
});
