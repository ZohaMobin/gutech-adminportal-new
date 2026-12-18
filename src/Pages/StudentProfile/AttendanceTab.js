import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import * as XLSX from "xlsx";
import { FiAlertCircle, FiCalendar, FiCheckCircle, FiChevronDown, FiDownload, FiPieChart, FiPrinter } from "react-icons/fi";
import Loading from "../../Components/Loading/Loading";
import ErrorState from "../../Components/ErrorState/ErrorState";
import { messageOf } from "../../utils/apiMessage";
import { todayKey } from "../../utils/closedDays";
import { STATUS_LABEL, buildReport, excelSheets, formatDay, presetRange, printHtml } from "../../utils/attendanceReport";
import "./AttendanceTab.css";

const PRESETS = [
  { id: "semester", label: "This semester" },
  { id: "30days", label: "Last 30 days" },
  { id: "all", label: "All time" },
];

// Printed from a hidden frame, so only the record is on paper and not the portal around it.
function printDocument(html) {
  document.querySelectorAll("iframe.sar-print-frame").forEach((old) => old.remove());
  const frame = document.createElement("iframe");
  frame.className = "sar-print-frame";
  frame.title = "Attendance record for printing";
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  frame.onload = () => { frame.contentWindow.focus(); frame.contentWindow.print(); };
  frame.srcdoc = html;
  document.body.appendChild(frame);
}

const percentText = (value) => (value === null ? "—" : `${value}%`);
const toneOf = (value) => (value === null ? "none" : value < 60 ? "critical" : value < 75 ? "low" : "good");
const COUNTS = ["present", "late", "absent", "leave"];

const CourseRow = ({ row, open, onToggle }) => (
  <li className={`sar-course ${open ? "is-open" : ""}`}>
    <button type="button" className="sar-row" aria-expanded={open} onClick={onToggle} disabled={!row.total}>
      <span className="sar-title">
        <strong>{[row.code, row.name].filter(Boolean).join(" · ")}</strong>
        <small>
          {[row.section && `Section ${row.section}`, row.term].filter(Boolean).join(" · ")}
          {row.dropped && <em className="sar-tag">Dropped</em>}
        </small>
      </span>
      {COUNTS.map((key) => (
        <span key={key} className="sar-num" data-label={STATUS_LABEL[key]}>{row[key]}</span>
      ))}
      <span className="sar-pct" data-label="Attendance">
        {row.total ? <span className={`sar-badge is-${toneOf(row.percentage)}`}>{percentText(row.percentage)}</span> : <span className="sar-muted">No classes yet</span>}
      </span>
      <span className="sar-last" data-label="Last present">{formatDay(row.lastPresent) || "—"}</span>
      <FiChevronDown className="sar-chevron" aria-hidden="true" />
    </button>
    {open && (
      <ul className="sar-classes">
        {row.classes.map((c) => (
          <li key={`${c.date}-${c.slot}`} className="sar-class">
            <span>{formatDay(c.date)}{c.slot > 1 && <small> · class {c.slot}</small>}{c.section && <small> · {c.section}</small>}</span>
            <span className={`sar-status is-${c.status}`}>{STATUS_LABEL[c.status] || c.status}</span>
          </li>
        ))}
      </ul>
    )}
  </li>
);

// One student's attendance for any dates, with the Last Present Date, ready to download or print for the Registrar.
const AttendanceTab = ({ student, active, today = todayKey() }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [opened, setOpened] = useState(active);
  const [preset, setPreset] = useState(null);   // null = dates typed by hand
  const [range, setRange] = useState({ from: "", to: "" });
  const [open, setOpen] = useState(() => new Set());

  const inactive = student.account?.status === "inactive";
  useEffect(() => { if (active) setOpened(true); }, [active]);

  const load = useCallback(async () => {
    try {
      setError("");
      const response = await axios.get(`${process.env.REACT_APP_BACKEND_URL}/api/admin/students/${student.id}/attendance`, {
        headers: { Authorization: `Bearer ${sessionStorage.getItem("adminToken")}` },
      });
      // Someone who has left usually has nothing this semester, so their whole history is the useful first view.
      const first = !inactive && response.data.term && today >= response.data.term.startDate ? "semester" : "all";
      setPreset(first);
      setRange(presetRange(first, { today, term: response.data.term }));
      setData(response.data);
    } catch (err) {
      setError(messageOf(err, "Could not load this student’s attendance."));
    }
  }, [student.id, inactive, today]);
  useEffect(() => { if (opened) load(); }, [opened, load]);

  const report = useMemo(() => (data ? buildReport(data.courses, range) : null), [data, range]);

  if (error) return <div className="me-card"><ErrorState message={error} onRetry={load} /></div>;
  if (!data) return opened ? <div className="me-card"><Loading variant="list" rows={4} label="Loading attendance" /></div> : null;

  const firstName = student.name.split(" ")[0];
  if (!data.courses.some((c) => c.classes.length)) {
    return (
      <section className="me-card sar-empty">
        <FiCalendar aria-hidden="true" />
        <strong>No attendance has been marked for {firstName} yet</strong>
        <p>Their record will appear here once a teacher marks a class.</p>
      </section>
    );
  }

  const choose = (id) => { setPreset(id); setRange(presetRange(id, { today, term: data.term })); };
  const setDate = (side) => (event) => { const value = event.target.value; setPreset(null); setRange((r) => ({ ...r, [side]: value })); };
  const toggle = (key) => setOpen((was) => { const next = new Set(was); if (!next.delete(key)) next.add(key); return next; });

  const backwards = Boolean(range.from && range.to && range.from > range.to);
  const t = report.totals;
  const canExport = !backwards && t.total > 0;
  const who = {
    name: student.name,
    rollNumber: student.rollNumber,
    program: student.program?.name || student.program?.code || "",
    status: inactive ? `Inactive${student.account.categoryLabel ? ` · ${student.account.categoryLabel}` : ""}` : "Active",
  };

  const downloadExcel = () => {
    const sheets = excelSheets(who, report, range, today);
    const book = XLSX.utils.book_new();
    const summary = XLSX.utils.aoa_to_sheet(sheets.summary);
    summary["!cols"] = [18, 34, 10, 14, 9, 7, 9, 8, 10, 9, 12, 14].map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(book, summary, "Summary");
    const classes = XLSX.utils.aoa_to_sheet(sheets.classes);
    classes["!cols"] = [14, 13, 34, 9, 7, 10].map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(book, classes, "Class by class");
    const period = range.from || range.to ? `${range.from || "start"}_to_${range.to || today}` : "all_time";
    XLSX.writeFile(book, `Attendance_${String(student.rollNumber).replace(/[^\w-]+/g, "_")}_${period}.xlsx`);
  };
  const print = () => printDocument(printHtml(who, report, range, today, `${window.location.origin}/gulogo.svg`));

  const earliest = data.courses.reduce((min, c) => (c.classes[0] && (!min || c.classes[0].date < min) ? c.classes[0].date : min), "");

  return (
    <div className="sar">
      <section className="sar-filters" aria-label="Report period">
        <div className="sar-presets" role="group" aria-label="Quick periods">
          {PRESETS.filter((p) => p.id !== "semester" || data.term).map((p) => (
            <button key={p.id} type="button" aria-pressed={preset === p.id} className={preset === p.id ? "is-on" : ""} onClick={() => choose(p.id)}>{p.label}</button>
          ))}
        </div>
        <div className="sar-dates">
          <label><span>From</span><input type="date" aria-label="From date" value={range.from} max={range.to || today} onChange={setDate("from")} /></label>
          <label><span>To</span><input type="date" aria-label="To date" value={range.to} min={range.from || undefined} max={today} onChange={setDate("to")} /></label>
        </div>
        <div className="sar-actions">
          <button type="button" className="sar-btn" onClick={downloadExcel} disabled={!canExport}><FiDownload aria-hidden="true" /> Excel</button>
          <button type="button" className="sar-btn is-primary" onClick={print} disabled={!canExport}><FiPrinter aria-hidden="true" /> Print / PDF</button>
        </div>
      </section>

      <div className="sar-stats">
        <div className="sar-stat is-lead">
          <i aria-hidden="true"><FiCalendar /></i>
          <div>
            <span>Last present date</span>
            <strong>{report.lastPresent ? formatDay(report.lastPresent) : "Never"}</strong>
            <small>{report.lastPresent ? "Across all courses, any period" : "Never marked present or late"}</small>
          </div>
        </div>
        <div className="sar-stat">
          <i aria-hidden="true"><FiCheckCircle /></i>
          <div>
            <span>Classes attended</span>
            <strong>{backwards || !t.total ? "—" : `${t.attended} of ${t.total}`}</strong>
            <small>{backwards || !t.total ? "In the selected period" : `${t.absent} absent · ${t.leave} on leave`}</small>
          </div>
        </div>
        <div className="sar-stat">
          <i aria-hidden="true"><FiPieChart /></i>
          <div>
            <span>Attendance</span>
            <strong className={backwards ? "" : `is-${toneOf(t.percentage)}`}>{backwards ? "—" : percentText(t.percentage)}</strong>
            <small>Present and late count as attended</small>
          </div>
        </div>
      </div>

      {backwards ? (
        <p className="sar-note is-error" role="alert"><FiAlertCircle aria-hidden="true" /> The “From” date is after the “To” date. Change one of them to see the report.</p>
      ) : !t.total ? (
        <div className="me-card sar-empty">
          <FiCalendar aria-hidden="true" />
          <strong>No classes were marked in this period</strong>
          <p>{firstName}’s attendance starts on {formatDay(earliest)}. Try other dates, or see their whole record.</p>
          {preset !== "all" && <button type="button" className="sar-btn" onClick={() => choose("all")}>Show all time</button>}
        </div>
      ) : (
        <section className="sar-card">
          <header className="sar-card-head">
            <h3>By course</h3>
            <p>Open a course to see each class. Holidays and exam days are not counted.</p>
          </header>
          <div className="sar-cols" aria-hidden="true">
            <span>Course</span>
            {COUNTS.map((key) => <span key={key} className="sar-num">{STATUS_LABEL[key]}</span>)}
            <span className="sar-pct">Attendance</span>
            <span className="sar-last">Last present</span>
            <span />
          </div>
          <ul className="sar-list">
            {report.rows.map((row) => <CourseRow key={row.key} row={row} open={open.has(row.key)} onToggle={() => toggle(row.key)} />)}
          </ul>
        </section>
      )}
    </div>
  );
};

export default AttendanceTab;
