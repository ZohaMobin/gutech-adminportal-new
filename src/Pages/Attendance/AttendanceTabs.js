import React from "react";
import "./LowAttendance.css";

// "Course register" and "Below 75%", with how many students are on the second.
const AttendanceTabs = ({ tab, onChange, count }) => (
  <div className="la-tabs" role="tablist" aria-label="Attendance views">
    <button type="button" role="tab" aria-selected={tab === "register"} className={`la-tab ${tab === "register" ? "is-on" : ""}`} onClick={() => onChange("register")}>Course register</button>
    <button type="button" role="tab" aria-selected={tab === "low"} className={`la-tab ${tab === "low" ? "is-on" : ""}`} onClick={() => onChange("low")}>
      Below 75%{count !== null && <span className="la-count">{count}</span>}
    </button>
  </div>
);

export default AttendanceTabs;
