import React, { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { ChevronDown, ChevronRight, Download } from "lucide-react";
import toast from "react-hot-toast";
import Loading from "../../Components/Loading/Loading";
import { InlineAlert } from "../../Components/ErrorState/ErrorState";
import { STATUS_LABEL, UNKNOWN_BATCH, accountLabel, batchLabel, exportSheet, filterRows, groupBySection, groupByStudent } from "../../utils/lowAttendance";
import "./LowAttendance.css";

const EMPTY = { batch: "", programId: "", courseIds: [], sectionId: "", query: "" };
const unique = (rows, keyOf) => [...new Map(rows.map((r) => [keyOf(r), r])).values()];

// The date where the user is: the UTC date is still yesterday in the early hours in Pakistan.
const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const Ring = ({ percentage, status }) => (
  <svg className={`la-ring ${status}`} width="26" height="26" viewBox="0 0 36 36" aria-hidden="true">
    <circle className="la-ring-track" cx="18" cy="18" r="14" />
    <circle className="la-ring-fill" cx="18" cy="18" r="14" pathLength="100" strokeDasharray={`${percentage} 100`} transform="rotate(-90 18 18)" />
  </svg>
);
const Status = ({ status }) => <span className={`la-status ${status}`}>{STATUS_LABEL[status]}</span>;
const Who = ({ name, rollNumber, accountStatus }) => (
  <span className="la-who">
    <strong>{name || "Unknown student"}</strong>
    <small>{rollNumber}{accountStatus && <span className="la-account">{accountLabel(accountStatus)}</span>}</small>
  </span>
);
const Figures = ({ row }) => (
  <>
    <span className="la-cell" data-label="Attended">{row.attended} of {row.total}</span>
    <span className="la-cell la-percent" data-label="Attendance"><Ring percentage={row.percentage} status={row.status} />{row.percentage.toFixed(1)}%</span>
    <span className="la-cell" data-label="Status"><Status status={row.status} /></span>
    <span className="la-cell" data-label="Needs">{row.classesNeeded} {row.classesNeeded === 1 ? "class" : "classes"}</span>
  </>
);
const Head = ({ first }) => (
  <div className="la-row la-head" aria-hidden="true"><span>{first}</span><span>Attended</span><span>Attendance</span><span>Status</span><span title="Classes to attend in a row to get back to 75%">Needs</span></div>
);

// `variant` is "admin" (term, batch, program; opens by student) or "teacher" (section; opens by subject).
const LowAttendance = ({ rows, loading, error, onRetry, termName, generatedBy, variant, termFilter = null }) => {
  const admin = variant === "admin";
  const [filters, setFilters] = useState(EMPTY);
  const [view, setView] = useState(admin ? "student" : "subject");
  const [open, setOpen] = useState(() => new Set());
  const [ticked, setTicked] = useState(() => new Set());

  // The subject list closes on a click elsewhere or Escape, like the other pickers.
  const picker = useRef(null);
  useEffect(() => {
    const close = (e) => {
      if (!picker.current?.open) return;
      if (e.type === "keydown" ? e.key === "Escape" : !picker.current.contains(e.target)) picker.current.open = false;
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, []);

  // Filters, ticks and opened rows belong to the term they were chosen in.
  const [shownTerm, setShownTerm] = useState(termName);
  if (shownTerm !== termName) {
    setShownTerm(termName);
    setFilters(EMPTY); setTicked(new Set()); setOpen(new Set());
  }

  const courses = useMemo(() => unique(rows, (r) => r.courseId).sort((a, b) => a.courseCode.localeCompare(b.courseCode)), [rows]);
  const programs = useMemo(() => unique(rows.filter((r) => r.program), (r) => r.program._id).map((r) => r.program), [rows]);
  const batches = useMemo(() => unique(rows, (r) => r.batch ?? UNKNOWN_BATCH).map((r) => r.batch).sort((a, b) => (b || 0) - (a || 0)), [rows]);
  const sections = useMemo(() => unique(filterRows(rows, { courseIds: filters.courseIds }), (r) => r.sectionId)
    .sort((a, b) => `${a.courseCode} ${a.section}`.localeCompare(`${b.courseCode} ${b.section}`)), [rows, filters.courseIds]);

  const shown = useMemo(() => filterRows(rows, filters), [rows, filters]);
  const students = useMemo(() => groupByStudent(shown), [shown]);
  const subjects = useMemo(() => groupBySection(shown), [shown]);
  // Ticks narrow the export only while they can be seen.
  const tickedShown = view === "student" ? students.filter((s) => ticked.has(s.studentId)) : [];
  const exported = tickedShown.length ? tickedShown.flatMap((s) => s.rows) : shown;

  const set = (patch) => setFilters((f) => ({ ...f, ...patch }));
  const toggleIn = (setter) => (id) => setter((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  const toggleOpen = toggleIn(setOpen);
  const toggleTick = toggleIn(setTicked);
  const toggleCourse = (id) => set({ courseIds: filters.courseIds.includes(id) ? filters.courseIds.filter((c) => c !== id) : [...filters.courseIds, id], sectionId: "" });
  const isFiltered = Boolean(filters.batch || filters.programId || filters.courseIds.length || filters.sectionId || filters.query.trim());

  const describeFilters = () => [
    filters.batch && `Batch ${filters.batch === UNKNOWN_BATCH ? "unknown" : filters.batch}`,
    filters.programId && `Program ${programs.find((p) => p._id === filters.programId)?.code || ""}`,
    filters.courseIds.length && `Subjects ${courses.filter((c) => filters.courseIds.includes(c.courseId)).map((c) => c.courseCode).join(", ")}`,
    filters.sectionId && `Section ${sections.find((s) => s.sectionId === filters.sectionId)?.section || ""}`,
    filters.query.trim() && `Search "${filters.query.trim()}"`,
    tickedShown.length && `${tickedShown.length} selected students`,
  ].filter(Boolean).join("; ");

  const exportExcel = () => {
    try {
      const sheet = XLSX.utils.aoa_to_sheet(exportSheet(exported, { term: termName, filters: describeFilters(), generatedBy, generatedAt: new Date().toLocaleString() }));
      sheet["!cols"] = [16, 28, 14, 10, 12, 32, 8, 8, 6, 8, 7, 7, 13, 14, 14].map((wch) => ({ wch }));
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, "Below 75%");
      XLSX.writeFile(book, `Low_attendance_${termName.replace(/\W+/g, "_")}_${localDay(new Date())}.xlsx`);
    } catch (e) {
      console.error("Low attendance export failed:", e);
      toast.error("Couldn't create the Excel file. Please try again.");
    }
  };

  const subjectLabel = filters.courseIds.length === 0 ? "All subjects"
    : filters.courseIds.length === 1 ? courses.find((c) => c.courseId === filters.courseIds[0])?.courseCode || "1 subject" : `${filters.courseIds.length} subjects`;

  return (
    <div className="la">
      <div className="la-filters">
        {termFilter}
        {admin && (
          <>
            <label className="la-f"><span>Batch</span>
              <select value={filters.batch} onChange={(e) => set({ batch: e.target.value })}>
                <option value="">All batches</option>
                {batches.map((b) => <option key={b ?? UNKNOWN_BATCH} value={b ?? UNKNOWN_BATCH}>{batchLabel(b)}</option>)}
              </select>
            </label>
            <label className="la-f"><span>Program</span>
              <select value={filters.programId} onChange={(e) => set({ programId: e.target.value })}>
                <option value="">All programs</option>
                {programs.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
              </select>
            </label>
          </>
        )}
        <div className="la-f"><span>Subject</span>
          <details className="la-multi" ref={picker}>
            <summary>{subjectLabel}</summary>
            <div className="la-multi-list">
              {courses.length === 0 && <p>No subjects to choose from</p>}
              {courses.map((c) => (
                <label key={c.courseId}><input type="checkbox" checked={filters.courseIds.includes(c.courseId)} onChange={() => toggleCourse(c.courseId)} />{c.courseCode} · {c.courseName}</label>
              ))}
              {filters.courseIds.length > 0 && <button type="button" className="la-link" onClick={() => set({ courseIds: [], sectionId: "" })}>All subjects</button>}
            </div>
          </details>
        </div>
        {!admin && (
          <label className="la-f"><span>Section</span>
            <select value={filters.sectionId} onChange={(e) => set({ sectionId: e.target.value })}>
              <option value="">All sections</option>
              {sections.map((s) => <option key={s.sectionId} value={s.sectionId}>{s.courseCode} · {s.section}</option>)}
            </select>
          </label>
        )}
        <label className="la-f la-f-search"><span>Search</span>
          <input type="search" value={filters.query} placeholder="Name or roll number" onChange={(e) => set({ query: e.target.value })} />
        </label>
      </div>

      <InlineAlert message={error} />
      {error ? (
        <button type="button" className="la-link" onClick={onRetry}>Try again</button>
      ) : loading ? (
        <Loading variant="table" rows={6} label="Loading low attendance" />
      ) : admin && !termName ? (
        <div className="la-empty"><strong>Choose an academic term</strong></div>
      ) : (
        <>
          <div className="la-bar">
            <span className="la-summary">{students.length} {students.length === 1 ? "student" : "students"} · {shown.length} subject {shown.length === 1 ? "record" : "records"}</span>
            <div className="la-actions">
              <div className="la-seg" role="group" aria-label="Group by">
                {[["student", "By student"], ["subject", "By subject"]].map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={view === id} className={view === id ? "is-on" : ""} onClick={() => setView(id)}>{label}</button>
                ))}
              </div>
              <button type="button" className="la-export" onClick={exportExcel} disabled={!exported.length}>
                <Download size={16} aria-hidden="true" />{tickedShown.length ? `Export ${tickedShown.length} selected` : "Export to Excel"}
              </button>
            </div>
          </div>

          {shown.length === 0 ? (
            <div className="la-empty">
              <strong>{isFiltered ? "No students below 75% match these filters" : "No students below 75%"}</strong>
              {isFiltered ? <button type="button" className="la-link" onClick={() => setFilters(EMPTY)}>Clear filters</button> : <span>{termName}</span>}
            </div>
          ) : view === "student" ? (
            <div className="la-card">
              <Head first="Student" />
              {students.map((s) => {
                const expanded = open.has(s.studentId);
                return (
                  <div key={s.studentId} className="la-group">
                    <div className="la-row la-student">
                      <span className="la-first">
                        <input type="checkbox" checked={ticked.has(s.studentId)} onChange={() => toggleTick(s.studentId)} aria-label={`Select ${s.name} for export`} />
                        <button type="button" className="la-expand" aria-expanded={expanded} onClick={() => toggleOpen(s.studentId)}>
                          {expanded ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
                          <Who {...s} />
                        </button>
                      </span>
                      <span className="la-cell la-muted">{s.rows.length} {s.rows.length === 1 ? "subject" : "subjects"}</span>
                      <span className="la-cell la-muted">lowest {s.lowest.toFixed(1)}%</span>
                      <span className="la-cell"><Status status={s.status} /></span>
                      <span className="la-cell" />
                    </div>
                    {expanded && s.rows.map((r) => (
                      <div key={r.sectionId} className="la-row la-sub">
                        <span className="la-first la-indent"><span className="la-who"><strong>{r.courseName}</strong><small>{r.courseCode} · Section {r.section}</small></span></span>
                        <Figures row={r} />
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          ) : (
            subjects.map((group) => (
              <section key={group.sectionId} className="la-card">
                <h3 className="la-title">{group.courseName} <small>{group.courseCode} · Section {group.section} · {group.rows.length} below 75%</small></h3>
                <Head first="Student" />
                {group.rows.map((r) => (
                  <div key={r.studentId} className="la-row"><span className="la-first"><Who {...r} /></span><Figures row={r} /></div>
                ))}
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
};

export default LowAttendance;
