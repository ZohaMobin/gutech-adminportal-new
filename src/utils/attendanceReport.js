// One student's attendance report: what the Attendance tab shows, and the same figures as an Excel file or a printed
// record. Dates are "YYYY-MM-DD" strings and are compared as strings, so no time zone can shift a day.
export const STATUS_LABEL = { present: "Present", late: "Late", absent: "Absent", leave: "Leave" };
export const UNIVERSITY = "Ghazali University School of Technology";

export const formatDay = (day) => (day
  ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }).replace(/^/, `${Number(day.slice(8))} `) + ` ${day.slice(0, 4)}`
  : "");

export const describePeriod = ({ from, to }) => {
  if (from && to) return `${formatDay(from)} to ${formatDay(to)}`;
  if (from) return `From ${formatDay(from)}`;
  if (to) return `Up to ${formatDay(to)}`;
  return "All time";
};

export const presetRange = (id, { today, term }) => {
  if (id === "semester" && term) return { from: term.startDate, to: today < term.endDate ? today : term.endDate };
  if (id === "30days") {
    const start = new Date(`${today}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() - 29);
    return { from: start.toISOString().slice(0, 10), to: today };
  }
  return { from: "", to: "" };
};

const attendedIn = (c) => c.status === "present" || c.status === "late";
const percentOf = (attended, total) => (total ? Math.floor((attended * 1000) / total) / 10 : null);
const lastPresentIn = (classes) => classes.reduce((last, c) => (attendedIn(c) && (!last || c.date > last) ? c.date : last), null);

const count = (classes) => {
  const n = { present: 0, late: 0, absent: 0, leave: 0 };
  for (const c of classes) if (Object.hasOwn(n, c.status)) n[c.status] += 1;
  const attended = n.present + n.late;
  const total = attended + n.absent + n.leave;
  return { ...n, attended, total, percentage: percentOf(attended, total) };
};

// Last present dates always come from the whole history: a student who left in November was last present in November,
// whichever dates are being looked at.
export function buildReport(courses, { from, to }) {
  const rows = [];
  for (const course of courses) {
    const classes = course.classes.filter((c) => (!from || c.date >= from) && (!to || c.date <= to));
    if (!classes.length && (from || to || course.classes.length)) continue;
    rows.push({ ...course, classes, ...count(classes), lastPresent: lastPresentIn(course.classes) });
  }
  return {
    rows,
    totals: count(rows.flatMap((r) => r.classes)),
    lastPresent: lastPresentIn(courses.flatMap((c) => c.classes)),
  };
}

const percentText = (value) => (value === null ? "—" : `${value}%`);
const lastPresentText = (report) => (report.lastPresent ? formatDay(report.lastPresent) : "Never marked present");

export function excelSheets(student, report, range, today) {
  const t = report.totals;
  const summary = [
    [UNIVERSITY],
    ["Student Attendance Record"],
    [],
    ["Student", student.name],
    ["Roll number", student.rollNumber],
    ["Program", student.program],
    ["Status", student.status],
    ["Period", describePeriod(range)],
    ["Last present date", lastPresentText(report)],
    ["Generated on", formatDay(today)],
    [],
    ["Course code", "Course", "Section", "Semester", "Present", "Late", "Absent", "Leave", "Attended", "Classes", "Attendance", "Last present"],
    ...report.rows.map((r) => [r.code, r.dropped ? `${r.name} (dropped)` : r.name, r.section, r.term, r.present, r.late, r.absent, r.leave, r.attended, r.total, percentText(r.percentage), formatDay(r.lastPresent)]),
    ["Total", "", "", "", t.present, t.late, t.absent, t.leave, t.attended, t.total, percentText(t.percentage), ""],
  ];
  const classes = report.rows
    .flatMap((r) => r.classes.map((c) => ({ ...c, course: r })))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.course.code || "").localeCompare(b.course.code || "") || a.slot - b.slot)
    .map((c) => [formatDay(c.date), c.course.code, c.course.name, c.section || c.course.section, c.slot, STATUS_LABEL[c.status] || c.status]);
  return { summary, classes: [["Date", "Course code", "Course", "Section", "Class", "Status"], ...classes] };
}

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

const PRINT_CSS = `
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 10.5pt/1.45 -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1f2937; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  header { display: flex; align-items: center; gap: 12px; padding-bottom: 12px; border-bottom: 2px solid #991D20; }
  header img { height: 52px; }
  header p { margin: 0; font-size: 9.5pt; color: #6b7280; }
  h1 { margin: 2px 0 0; font-size: 16pt; color: #991D20; }
  dl { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; margin: 14px 0; }
  dl div { display: flex; gap: 8px; }
  dt { width: 82px; flex: none; color: #6b7280; }
  dd { margin: 0; font-weight: 600; }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 16px; }
  .stats div { padding: 8px 10px; border: 1px solid #e5e7eb; border-radius: 6px; }
  .stats div:first-child { border-color: #991D20; background: #fbf1f1; }
  .stats span { display: block; font-size: 8.5pt; color: #6b7280; }
  .stats strong { font-size: 13pt; }
  h2 { margin: 18px 0 6px; font-size: 11.5pt; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  th, td { padding: 5px 6px; border-bottom: 1px solid #e5e7eb; text-align: right; }
  th { background: #f8fafc; font-size: 8pt; text-transform: uppercase; letter-spacing: .04em; color: #6b7280; }
  th:first-child, td:first-child { text-align: left; }
  tr { break-inside: avoid; }
  tfoot td { font-weight: 700; border-bottom: 0; border-top: 1.5px solid #9ca3af; }
  small { color: #6b7280; }
  .course { margin-top: 12px; }
  .course h3 { margin: 0 0 4px; font-size: 10pt; break-after: avoid; }
  .classes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0 18px; font-size: 9pt; }
  .classes div { display: flex; justify-content: space-between; padding: 2px 0; border-bottom: 1px solid #f1f2f4; break-inside: avoid; }
  .absent { color: #b91c1c; } .late { color: #92600a; } .leave { color: #475569; } .present { color: #0f7a4f; }
  .none { color: #6b7280; }
  footer { margin-top: 18px; font-size: 8.5pt; color: #6b7280; }
`;

export function printHtml(student, report, range, today, logoUrl) {
  const t = report.totals;
  const rows = report.rows.map((r) => `<tr>
    <td>${esc([r.code, r.name].filter(Boolean).join(" · "))}<br><small>${esc([r.section && `Section ${r.section}`, r.term, r.dropped && "Dropped"].filter(Boolean).join(" · "))}</small></td>
    <td>${r.present}</td><td>${r.late}</td><td>${r.absent}</td><td>${r.leave}</td><td>${percentText(r.percentage)}</td><td>${esc(formatDay(r.lastPresent) || "—")}</td></tr>`).join("");
  const detail = report.rows.filter((r) => r.classes.length).map((r) => `<div class="course">
    <h3>${esc([r.code, r.name].filter(Boolean).join(" · "))}</h3>
    <div class="classes">${r.classes.map((c) => `<div><span>${esc(formatDay(c.date))}${c.slot > 1 ? ` · class ${esc(c.slot)}` : ""}${c.section ? ` · ${esc(c.section)}` : ""}</span><span class="${esc(c.status)}">${esc(STATUS_LABEL[c.status] || c.status)}</span></div>`).join("")}</div>
  </div>`).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${esc(`Attendance record - ${student.name} - ${student.rollNumber}`)}</title><style>${PRINT_CSS}</style></head><body>
<header><img src="${esc(logoUrl)}" alt=""><div><p>${UNIVERSITY}</p><h1>Student Attendance Record</h1></div></header>
<dl>
  <div><dt>Student</dt><dd>${esc(student.name)}</dd></div>
  <div><dt>Roll number</dt><dd>${esc(student.rollNumber)}</dd></div>
  <div><dt>Program</dt><dd>${esc(student.program || "—")}</dd></div>
  <div><dt>Status</dt><dd>${esc(student.status)}</dd></div>
  <div><dt>Period</dt><dd>${esc(describePeriod(range))}</dd></div>
</dl>
<div class="stats">
  <div><span>Last present date</span><strong>${esc(lastPresentText(report))}</strong></div>
  <div><span>Classes attended</span><strong>${t.attended} of ${t.total}</strong></div>
  <div><span>Attendance</span><strong>${percentText(t.percentage)}</strong></div>
</div>
${report.rows.length ? `<table>
  <thead><tr><th>Course</th><th>Present</th><th>Late</th><th>Absent</th><th>Leave</th><th>Attendance</th><th>Last present</th></tr></thead>
  <tbody>${rows}</tbody>
  <tfoot><tr><td>Total</td><td>${t.present}</td><td>${t.late}</td><td>${t.absent}</td><td>${t.leave}</td><td>${percentText(t.percentage)}</td><td></td></tr></tfoot>
</table>` : `<p class="none">No classes were marked for this student in this period.</p>`}
${detail ? `<h2>Class by class</h2>${detail}` : ""}
<footer>Generated on ${esc(formatDay(today))} from the GUTech LMS. Present and late count as attended. Holidays and exam days are not counted.</footer>
</body></html>`;
}
