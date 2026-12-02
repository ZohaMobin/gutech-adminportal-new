// Holidays and exam days: dates are "YYYY-MM-DD" strings and are compared as strings, so no time zone can shift a day.
// The same file is used by the three portals.
export const TYPE_LABEL = { holiday: "Holiday", exam: "Exam day" };

const pad = (n) => String(n).padStart(2, "0");
export const todayKey = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export const closedOn = (days, key) => (days || []).find((day) => day.startDate <= key && key <= day.endDate) || null;

// { "YYYY-MM-DD": period } for every closed date.
export const daysOfPeriods = (days) => {
  const byDate = {};
  for (const day of days || []) {
    const at = new Date(`${day.startDate}T00:00:00Z`);
    for (let key = day.startDate; key <= day.endDate; at.setUTCDate(at.getUTCDate() + 1), key = at.toISOString().slice(0, 10)) byDate[key] = day;
  }
  return byDate;
};

export const describeDay = (day) => `${TYPE_LABEL[day.type] || "Closed"}: ${day.name}`;

const shortDate = (key) => new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const periodLabel = ({ startDate, endDate }) => (startDate === endDate ? shortDate(startDate) : `${shortDate(startDate)} – ${shortDate(endDate)}`);

export const sortForAdmin = (days, today) => {
  const open = days.filter((d) => d.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const past = days.filter((d) => d.endDate < today).sort((a, b) => b.startDate.localeCompare(a.startDate));
  return [...open, ...past];
};

// "Today is a holiday: Pakistan Day. Attendance can't be marked."
export const noticeFor = (day, key, today) => `${key === today ? "Today" : shortDate(key)} is ${day.type === "exam" ? "an exam day" : "a holiday"}: ${day.name}. Attendance can't be marked.`;
