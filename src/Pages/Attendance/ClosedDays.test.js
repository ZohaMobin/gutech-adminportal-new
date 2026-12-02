import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import axios from "axios";
import ClosedDays from "./ClosedDays";

jest.mock("axios");
jest.mock("lucide-react", () => new Proxy({}, { get: () => () => null }));
jest.mock("../../Components/Toast/Toast", () => ({ showToast: jest.fn(), TOAST_TYPES: { SUCCESS: "success" } }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const midterms = { _id: "m", type: "exam", name: "Midterms", startDate: "2099-03-09", endDate: "2099-03-14", records: 12 };
const old = { _id: "o", type: "holiday", name: "Old holiday", startDate: "2001-01-01", endDate: "2001-01-01", records: 0 };

let container; let root; let onChanged; let list; let impact;
beforeEach(() => {
  list = [old, midterms]; impact = 0; onChanged = jest.fn();
  axios.get.mockImplementation(async (url) => ({ data: url.includes("/impact") ? { records: impact } : { days: list } }));
  axios.post.mockResolvedValue({ data: {} }); axios.put.mockResolvedValue({ data: {} }); axios.delete.mockResolvedValue({ data: {} });
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); jest.resetAllMocks(); });

const render = async () => act(async () => { root.render(<ClosedDays apiUrl="http://x" onChanged={onChanged} />); });
const click = async (el) => act(async () => { el.click(); });
const button = (text, scope = container) => [...scope.querySelectorAll("button")].find((b) => b.textContent.trim() === text);
const dialog = () => container.querySelector('[role="dialog"]');
const set = async (name, value) => act(async () => {
  const el = dialog().querySelector(`[name="${name}"]`);
  Object.getOwnPropertyDescriptor(el.constructor.prototype, "value").set.call(el, value);
  el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
});
const fill = async () => { await click(button("+ Add days")); await set("name", "Eid"); await set("startDate", "2099-05-01"); };

test("upcoming periods are listed before past ones, with their type, dates and record count", async () => {
  await render();
  const rows = [...container.querySelectorAll("tbody tr")].map((r) => r.textContent);
  expect(rows[0]).toContain("Midterms");
  expect(rows[0]).toContain("9 Mar 2099 – 14 Mar 2099");
  expect(rows[0]).toContain("Exam day");
  expect(rows[0]).toContain("12 records");
  expect(rows[1]).toContain("Old holiday");
});

test("a single day needs only the first date, and saves straight away when nothing is on it", async () => {
  await render();
  await fill();
  expect(dialog().querySelector('[name="endDate"]').value).toBe("2099-05-01");
  await click(button("Save", dialog()));
  expect(axios.post).toHaveBeenCalledWith("http://x/api/admin/closed-days", { type: "holiday", name: "Eid", startDate: "2099-05-01", endDate: "2099-05-01" });
  expect(onChanged).toHaveBeenCalled();
  expect(dialog()).toBeNull();
});

test("saved attendance on the dates is warned about first; cancel saves nothing", async () => {
  impact = 12;
  await render();
  await fill();
  await click(button("Save", dialog()));
  expect(dialog().textContent).toContain("12 attendance records on these dates will not count");
  await click(button("Cancel", dialog()));
  expect(axios.post).not.toHaveBeenCalled();
  expect(dialog().querySelector('[name="name"]').value).toBe("Eid");     // back on the form, nothing lost
  await click(button("Save", dialog()));
  await click(button("Save anyway", dialog()));
  expect(axios.post).toHaveBeenCalledTimes(1);
});

test("save is off until there is a name and valid dates", async () => {
  await render();
  await click(button("+ Add days"));
  expect(button("Save", dialog()).disabled).toBe(true);
  await set("name", "Eid"); await set("startDate", "2099-05-03");
  expect(button("Save", dialog()).disabled).toBe(false);
  await set("endDate", "2099-05-01");
  expect(button("Save", dialog()).disabled).toBe(true);
});

test("the server's reason is shown in the form", async () => {
  axios.post.mockRejectedValue({ response: { status: 409, data: { message: 'These dates overlap "Midterms"' } } });
  await render();
  await fill();
  await click(button("Save", dialog()));
  expect(dialog().textContent).toContain('These dates overlap "Midterms"');
  expect(onChanged).not.toHaveBeenCalled();
});

test("editing sends the change to that period", async () => {
  await render();
  await click(container.querySelector('[aria-label="Edit Midterms"]'));
  await set("name", "Mid exams");
  await click(button("Save", dialog()));
  expect(axios.put).toHaveBeenCalledWith("http://x/api/admin/closed-days/m", { type: "exam", name: "Mid exams", startDate: "2099-03-09", endDate: "2099-03-14" });
});

test("removing asks first and says how many records count again", async () => {
  await render();
  await click(container.querySelector('[aria-label="Remove Midterms"]'));
  expect(dialog().textContent).toContain("12 attendance records will count again");
  expect(axios.delete).not.toHaveBeenCalled();
  await click(button("Remove", dialog()));
  expect(axios.delete).toHaveBeenCalledWith("http://x/api/admin/closed-days/m");
  expect(onChanged).toHaveBeenCalled();
});

test("an empty list and a failed load say so", async () => {
  list = [];
  await render();
  expect(container.textContent).toContain("No holidays or exam days yet");
  act(() => root.unmount()); root = createRoot(container);
  axios.get.mockRejectedValue({ request: {} });
  await render();
  expect(container.textContent).toContain("Couldn't reach the server");
  expect(container.textContent).not.toContain("No holidays or exam days yet");
});
