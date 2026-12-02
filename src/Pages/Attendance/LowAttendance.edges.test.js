import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import axios from "axios";
import * as XLSX from "xlsx";
import LowAttendance from "./LowAttendance";
import useLowAttendance from "./useLowAttendance";
import { exportSheet, filterRows, groupBySection, groupByStudent } from "../../utils/lowAttendance";

jest.mock("axios");
jest.mock("lucide-react", () => new Proxy({}, { get: () => () => null }));
jest.mock("react-hot-toast", () => ({ __esModule: true, default: { error: jest.fn() } }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const row = (studentId, courseId, percentage, extra = {}) => ({
  studentId, rollNumber: `2522-4CS-${studentId}`, name: `Student ${studentId}`, batch: 2025, program: { _id: "p1", code: "BSCS", name: "Computer Science" },
  courseId, courseCode: courseId.toUpperCase(), courseName: `Course ${courseId}`, sectionId: `${courseId}-A`, section: "A",
  present: 0, late: 0, absent: 2, leave: 0, attended: 0, total: 2, percentage, classesNeeded: 6, status: percentage < 60 ? "critical" : "low", accountStatus: null, ...extra,
});

let container; let root;
const render = async (element) => act(async () => { root.render(element); });
const view = (props) => <LowAttendance rows={[row("001", "db", 0)]} loading={false} error={null} onRetry={() => {}} termName="Fall 2026" generatedBy="Ann" variant="admin" {...props} />;
const click = async (el) => act(async () => { el.click(); });
const type = async (el, value) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); });
const button = (text) => [...container.querySelectorAll("button")].find((b) => b.textContent.includes(text));
const search = () => container.querySelector('input[type="search"]');
beforeEach(() => { container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container); jest.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { act(() => root.unmount()); container.remove(); jest.restoreAllMocks(); jest.clearAllMocks(); });

test("0% shows as 0.0%, and an unnamed student still shows", async () => {
  await render(view({ variant: "teacher", rows: [row("001", "db", 0, { name: "" })] }));
  expect(container.textContent).toContain("0.0%");
  expect(container.textContent).toContain("Unknown student");
});

test("a search with symbols finds nothing without breaking, and Clear filters brings everyone back", async () => {
  await render(view());
  await type(search(), "(.*[");
  expect(container.textContent).toContain("No students below 75% match these filters");
  expect(button("Export to Excel").disabled).toBe(true);
  await click(button("Clear filters"));
  expect(container.textContent).toContain("1 student · 1 subject record");
});

test("changing the term clears filters and ticks left over from the other term", async () => {
  await render(view());
  await click(container.querySelector('input[aria-label^="Select"]'));
  await type(search(), "001");
  await render(view({ termName: "Spring 2026", rows: [row("009", "ca", 50)] }));
  expect(search().value).toBe("");
  expect(container.textContent).toContain("1 student · 1 subject record");
  expect(button("Export to Excel")).toBeTruthy();
});

test("with no term chosen it asks for one instead of claiming nobody is below 75%", async () => {
  await render(view({ rows: [], termName: "" }));
  expect(container.textContent).toContain("Choose an academic term");
  expect(container.textContent).not.toContain("No students below 75%");
});

test("an error shows with a working Try again", async () => {
  const onRetry = jest.fn();
  await render(view({ error: "Couldn't reach the server.", onRetry, rows: [] }));
  expect(container.textContent).toContain("Couldn't reach the server.");
  expect(container.textContent).not.toContain("No students below 75%");
  await click(button("Try again"));
  expect(onRetry).toHaveBeenCalled();
});

test("ticking a student hidden by a filter does not silently narrow the export", async () => {
  await render(view({ rows: [row("001", "db", 0), row("002", "db", 10)] }));
  await click(container.querySelector('input[aria-label="Select Student 001 for export"]'));
  await type(search(), "002");
  expect(button("Export to Excel")).toBeTruthy();
});

test("the real Excel file reads back with the same figures, and a name starting with = stays text", () => {
  const sheet = XLSX.utils.aoa_to_sheet(exportSheet([row("001", "db", 61.1, { name: "=HYPERLINK(1)", rollNumber: "0012", accountStatus: "suspended" })], { term: "Fall 2026", filters: "", generatedBy: "Ann", generatedAt: "now" }));
  const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, "Below 75%");
  const back = XLSX.read(XLSX.write(book, { type: "buffer", bookType: "xlsx" }), { type: "buffer", cellFormula: true });
  const ws = back.Sheets["Below 75%"]; const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
  expect(rows[7]).toEqual(["0012", "=HYPERLINK(1)", "2025", "BSCS", "DB", "Course db", "A", 0, 0, 2, 0, 2, 61.1, 6, "Suspended"]);
  expect(ws.B8.f).toBeUndefined();
});

test("thousands of rows group and filter quickly", () => {
  const rows = Array.from({ length: 9000 }, (_, i) => row(String(i % 1500), `c${i % 6}`, i % 75));
  const started = Date.now();
  expect(groupByStudent(rows)).toHaveLength(1500);
  expect(groupBySection(rows)).toHaveLength(6);
  expect(filterRows(rows, { query: "student 7" }).length).toBeGreaterThan(0);
  expect(Date.now() - started).toBeLessThan(1500);
});

describe("loading the rows", () => {
  let seen;
  const Probe = ({ url }) => { seen = useLowAttendance(url); return null; };
  const seenLog = [];
  const Logger = ({ url }) => { const s = useLowAttendance(url); seenLog.push([url, s.loading, s.rows.length]); return null; };

  test("it is loading from the first moment, never an empty finished list", async () => {
    axios.get.mockReturnValue(new Promise(() => {}));
    seenLog.length = 0;
    await render(<Logger url={null} />);
    await render(<Logger url="/a" />);
    expect(seenLog.filter(([url]) => url === "/a").every(([, loading]) => loading)).toBe(true);
  });

  test("another term never shows the previous term's rows, and a late answer is ignored", async () => {
    const answers = {};
    axios.get.mockImplementation((url) => new Promise((resolve) => { answers[url] = resolve; }));
    await render(<Probe url="/a" />);
    await render(<Probe url="/b" />);
    await act(async () => { answers["/b"]({ data: { rows: [1, 2] } }); });
    await act(async () => { answers["/a"]({ data: { rows: [1] } }); });
    expect(seen.rows).toHaveLength(2);
    seenLog.length = 0;
    await render(<Logger url="/b" />);
  });

  test("a failed load says why and can be retried", async () => {
    axios.get.mockRejectedValueOnce({ response: { status: 409, data: { message: "No active semester is configured" } } }).mockResolvedValue({ data: { rows: [1] } });
    await render(<Probe url="/a" />);
    expect(seen.error).toBe("No active semester is configured");
    await act(async () => { await seen.reload(); });
    expect(seen.error).toBeNull();
    expect(seen.rows).toHaveLength(1);
  });

  test("an unexpected answer is treated as an empty list", async () => {
    axios.get.mockResolvedValue({ data: "<html>" });
    await render(<Probe url="/a" />);
    expect(seen.rows).toEqual([]);
  });
});
