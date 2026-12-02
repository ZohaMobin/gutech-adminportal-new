import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { ConfirmModal, Modal } from "../Administrators/AdminModals";
import Loading, { BusyLabel } from "../../Components/Loading/Loading";
import ErrorState from "../../Components/ErrorState/ErrorState";
import { showToast, TOAST_TYPES } from "../../Components/Toast/Toast";
import { messageOf } from "../../utils/apiMessage";
import { TYPE_LABEL, periodLabel, sortForAdmin, todayKey } from "../../utils/closedDays";
import "./ClosedDays.css";

const EMPTY = { type: "holiday", name: "", startDate: "", endDate: "" };
const records = (n) => `${n} attendance ${n === 1 ? "record" : "records"}`;

// The "Holidays & exams" tab of Attendance: the days on which the whole university has no classes.
const ClosedDays = ({ apiUrl, onChanged }) => {
  const base = `${apiUrl}/api/admin/closed-days`;
  const [list, setList] = useState({ status: "loading", days: [] });
  const [form, setForm] = useState(null);          // the add or edit form, null when closed
  const [warning, setWarning] = useState(null);    // records the new dates would leave out, before saving
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await axios.get(base);
      setList({ status: "ready", days: data?.days || [] });
    } catch (error) {
      setList({ status: "error", days: [], message: messageOf(error, "Couldn't load the holidays and exam days.") });
    }
  }, [base]);
  useEffect(() => { load(); }, [load]);

  const close = () => { setForm(null); setWarning(null); setRemoving(null); setProblem(""); };
  const open = (day) => { setProblem(""); setForm(day ? { _id: day._id, type: day.type, name: day.name, startDate: day.startDate, endDate: day.endDate } : { ...EMPTY }); };
  // A single day is the common case: the last date follows the first until it is chosen on its own.
  const change = (e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value, ...(name === "startDate" && (!f.endDate || f.endDate === f.startDate) ? { endDate: value } : {}) }));
  };
  const valid = Boolean(form && form.name.trim() && form.startDate && form.endDate && form.startDate <= form.endDate);

  const run = async (action, done) => {
    setBusy(true); setProblem("");
    try {
      await action();
      close();
      showToast(done, TOAST_TYPES.SUCCESS);
      await load();
      onChanged?.();
    } catch (error) {
      setWarning(null);
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    const { _id, type, name, startDate, endDate } = form;
    const body = { type, name: name.trim(), startDate, endDate };
    return run(() => (_id ? axios.put(`${base}/${_id}`, body) : axios.post(base, body)), _id ? "Changes saved" : "Days added");
  };

  const save = async (e) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true); setProblem("");
    try {
      const { data } = await axios.get(`${base}/impact`, { params: { startDate: form.startDate, endDate: form.endDate } });
      if (data?.records > 0) { setWarning(data.records); setBusy(false); return; }
    } catch (error) {
      setProblem(messageOf(error)); setBusy(false); return;
    }
    await send();
  };

  const today = todayKey();
  const days = sortForAdmin(list.days, today);

  if (list.status === "loading") return <Loading variant="table" rows={4} label="Loading holidays and exam days" />;
  if (list.status === "error") return <ErrorState message={list.message} onRetry={load} />;

  return (
    <div className="cd">
      <div className="cd-bar">
        <p>No attendance can be marked on these days, and attendance already saved on them is not counted.</p>
        <button type="button" className="pk-btn pk-btn-primary" onClick={() => open(null)}>+ Add days</button>
      </div>

      {days.length === 0 ? (
        <div className="pk-empty"><strong>No holidays or exam days yet</strong>Add the days on which there are no classes.</div>
      ) : (
        <div className="pk-table-wrap">
          <table className="pk-table cd-table">
            <thead><tr><th>Dates</th><th>Type</th><th>Name</th><th>Not counted</th><th>Actions</th></tr></thead>
            <tbody>
              {days.map((day) => (
                <tr key={day._id} className={day.endDate < today ? "is-past" : ""}>
                  <td data-label="Dates">{periodLabel(day)}{day.startDate <= today && today <= day.endDate && <span className="cd-now">Today</span>}</td>
                  <td data-label="Type"><span className={`cd-type is-${day.type}`}>{TYPE_LABEL[day.type]}</span></td>
                  <td data-label="Name" className="cd-name">{day.name}</td>
                  <td data-label="Not counted">{day.records === 1 ? "1 record" : `${day.records || 0} records`}</td>
                  <td className="cd-actions">
                    <button type="button" className="row-btn" onClick={() => open(day)} aria-label={`Edit ${day.name}`}>Edit</button>
                    <button type="button" className="row-btn row-btn--danger" onClick={() => { setProblem(""); setRemoving(day); }} aria-label={`Remove ${day.name}`}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form && warning === null && (
        <Modal
          title={form._id ? "Edit days" : "Add days"}
          onClose={close}
          busy={busy}
          footer={
            <>
              <button type="button" className="am-btn" onClick={close} disabled={busy}>Cancel</button>
              <button type="submit" form="closed-day-form" className="am-btn am-btn-primary" disabled={busy || !valid}><BusyLabel busy={busy} busyText="Saving…" idle="Save" /></button>
            </>
          }
        >
          <form id="closed-day-form" onSubmit={save}>
            <label className="am-field">
              <span>Type</span>
              <select name="type" value={form.type} onChange={change} disabled={busy}>
                <option value="holiday">{TYPE_LABEL.holiday}</option>
                <option value="exam">{TYPE_LABEL.exam}</option>
              </select>
            </label>
            <label className="am-field">
              <span>Name</span>
              <input name="name" value={form.name} onChange={change} maxLength={80} placeholder={form.type === "exam" ? "For example, Midterms" : "For example, Pakistan Day"} disabled={busy} autoComplete="off" />
            </label>
            <div className="cd-dates">
              <label className="am-field"><span>First date</span><input type="date" name="startDate" value={form.startDate} onChange={change} disabled={busy} /></label>
              <label className="am-field"><span>Last date</span><input type="date" name="endDate" value={form.endDate} min={form.startDate || undefined} onChange={change} disabled={busy} /></label>
            </div>
            <p className="am-hint">For a single day, both dates are the same.</p>
            {problem && <div className="am-error" role="alert">{problem}</div>}
          </form>
        </Modal>
      )}

      {form && warning !== null && (
        <ConfirmModal
          title="Attendance already saved"
          body={`${records(warning)} on these dates will not count towards any percentage. Nothing is deleted: removing these days brings ${warning === 1 ? "it" : "them"} back.`}
          confirmLabel="Save anyway"
          busyText="Saving…"
          busy={busy}
          onConfirm={send}
          onClose={() => setWarning(null)}
        />
      )}

      {removing && (
        <ConfirmModal
          title={`Remove ${removing.name}?`}
          body={`Teachers will be able to mark attendance on ${periodLabel(removing)} again.${removing.records ? ` ${records(removing.records)} will count again.` : ""}`}
          confirmLabel="Remove"
          busyText="Removing…"
          danger
          busy={busy}
          error={problem}
          onConfirm={() => run(() => axios.delete(`${base}/${removing._id}`), "Days removed")}
          onClose={close}
        />
      )}
    </div>
  );
};

export default ClosedDays;
