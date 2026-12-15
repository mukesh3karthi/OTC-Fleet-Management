import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FaClock, FaEye, FaKey, FaTimes, FaUserCheck, FaUsers, FaUserTimes } from "react-icons/fa";
import { useEmployeeAction } from "./administrationAccess";
import { employeeApi } from "./employeeData";
import { AdministrationPageHeader } from "./Administration";
import ICAccountsSkeleton, { ICButtonBusy, ICState } from "../icaccounts/ICAccountsSkeleton";
import "../css/sidebar.css";
import "../icaccounts/icaccountstoast.css";
import "./employee.css";

const errorMessage = error => error.response?.data?.message || error.message || "Unable to complete the request.";
export function EmployeeDialog({ title, children, footer, onClose, busy = false, section = "ACCESS MANAGEMENT" }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current, previous = document.activeElement, overflow = document.body.style.overflow;
    dialog.showModal(); document.body.style.overflow = "hidden";
    return () => { dialog.close(); document.body.style.overflow = overflow; previous?.focus?.(); };
  }, []);
  return <dialog ref={ref} className="logout-confirm employee-dialog" aria-label={title} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="logout-confirm-header"><div className="employee-modal-title"><small>ADMINISTRATION · {section}</small><h2>{title}</h2></div><button type="button" className="logout-confirm-close" aria-label="Close dialog" disabled={busy} onClick={onClose}><FaTimes /></button></div>
    <div className="employee-dialog-body">{children}</div>
    <div className="logout-confirm-actions employee-dialog-footer">{footer}</div>
  </dialog>;
}

function EmployeeView({ employee, onClose }) {
  const initials = String(employee.employeeName || "Employee")
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0])
    .join("")
    .toUpperCase();
  return <EmployeeDialog title="View Employee" onClose={onClose} footer={
    <button type="button" className="logout-confirm-cancel" onClick={onClose}>Close</button>
  }>
    <div className="employee-access-profile">
      <div className="employee-access-avatar" aria-hidden="true">{initials}</div>
      <div className="employee-access-identity">
        <h3>{employee.employeeName || "—"}</h3>
        <p>{employee.employeeCode || "—"}</p>
        <div>
          <span>Designation: {employee.designation || "—"}</span>
          <span>Department: {employee.department || "—"}</span>
        </div>
      </div>
    </div>
    <div className="employee-fields">
      {[["Username", employee.username || employee.employeeCode],
        ["Credential Status", employee.credentialStatus || "Pending"],
        ["Account Status", employee.accountStatus || "Inactive"]].map(([label, value]) =>
        <label key={label} className="employee-field"><span>{label}</span><input readOnly value={value || "—"} /></label>)}
    </div>
    <p className="employee-notice">Employee details and confidential HR records are maintained by Human Resources.</p>
  </EmployeeDialog>;
}

export default function EmployeeLogin() {
  const allowed = useEmployeeAction("accessManagement.employees");
  const [data, setData] = useState(null), [loading, setLoading] = useState(true), [loadError, setLoadError] = useState("");
  const [filters, setFilters] = useState({ search: "", designation: "", credentialStatus: "", accountStatus: "", page: 1 });
  const [revision, setRevision] = useState(0), [selected, setSelected] = useState(() => new Set()), [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null), [handover, setHandover] = useState(null), [toast, setToast] = useState(null);
  const notify = (type, message) => setToast({ type, message });
  const canManageCredentials = action => allowed(action) || allowed("edit");
  const refresh = () => { setRevision(value => value + 1); setSelected(new Set()); };
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true); setLoadError("");
      employeeApi.get("/", { params: filters, signal: controller.signal }).then(response => setData(response.data)).catch(error => {
        if (error.code !== "ERR_CANCELED") setLoadError(errorMessage(error));
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [filters, revision]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(null), 4000); return () => clearTimeout(timer); }, [toast]);
  useEffect(() => { if (!handover) return; const timer = setTimeout(() => setHandover(null), 5 * 60000); return () => clearTimeout(timer); }, [handover]);
  const rows = data?.employees || [];
  const changeFilter = (field, value) => { setFilters(previous => ({ ...previous, [field]: value, page: 1 })); setSelected(new Set()); };
  async function view(employee) {
    setBusy(true);
    try { const response = await employeeApi.get("/" + employee.id); setForm({ employee: response.data.employee }); }
    catch (error) { notify("error", errorMessage(error)); } finally { setBusy(false); }
  }
  async function generate(ids, reset = false, generationVersion) {
    if (!canManageCredentials(reset ? "resetPassword" : "generateCredentials")) return;
    if (busy || !ids.length) return;
    if (!window.confirm(reset ? "Reset this employee's password? The previous password will stop being valid. The new temporary password is shown once." : "Generate temporary credentials for " + ids.length + " selected employee(s)? Existing credentials will not be reset.")) return;
    setBusy(true);
    try {
      const response = reset ? await employeeApi.post("/" + ids[0] + "/reset-password", { generationVersion }) : await employeeApi.post("/credentials/generate", { employeeIds: ids });
      if (response.data.handover.length) setHandover(response.data.handover);
      else notify("success", "No existing credentials were changed. Selected employees already have credentials.");
      refresh();
      return true;
    } catch (error) { notify("error", errorMessage(error)); return false; } finally { setBusy(false); }
  }
  async function copyCredential(item, part) {
    const value = part === "username" ? item.username : part === "password" ? item.temporaryPassword :
      "Employee Name: " + item.employeeName + "\nEmployee Code: " + item.employeeCode + "\nUsername: " + item.username + "\nTemporary Password: " + item.temporaryPassword;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(value);
      notify("success", part === "username" ? "Username copied." : part === "password" ? "Temporary password copied." : "Credentials copied.");
    } catch { notify("error", "Clipboard access is unavailable. Select and copy the displayed credentials manually."); }
  }
  async function changeAccount(employee) {
    if (!allowed("deactivate")) return;
    const accountStatus = employee.accountStatus === "Active" ? "Inactive" : "Active";
    if (!window.confirm(accountStatus + " account for " + employee.employeeCode + "?")) return;
    setBusy(true);
    try { await employeeApi.patch("/" + employee.id + "/account-status", { accountStatus }); notify("success", "Account status updated."); refresh(); }
    catch (error) { notify("error", errorMessage(error)); } finally { setBusy(false); }
  }
  const stats = [["Total Employees", "totalEmployees", FaUsers, "#0b5260"], ["Credentials Created", "credentialsCreated", FaKey, "#0a938a"], ["Pending Credentials", "pendingCredentials", FaClock, "#d7a542"], ["Active Accounts", "activeAccounts", FaUserCheck, "#29b486"], ["Inactive Accounts", "inactiveAccounts", FaUserTimes, "#dd7b8e"]];
  const notification = toast ? <div className={"ica-toast ica-toast-" + toast.type} role={toast.type === "error" ? "alert" : "status"}>
      <span className="ica-toast-icon" aria-hidden="true">{toast.type === "error" ? "!" : "✓"}</span><div className="ica-toast-content"><strong>{toast.type === "error" ? "Action Failed" : "Success"}</strong><span>{toast.message}</span></div>
      <button className="ica-toast-close" aria-label="Close notification" onClick={() => setToast(null)}>×</button>
    </div> : null;
  return <section className="content administration-page employee-page" aria-busy={busy || loading}>
    <AdministrationPageHeader title="Employee">
      <button className="employee-button" disabled={!canManageCredentials("generateCredentials") || busy || !selected.size} onClick={() => generate([...selected])}><FaKey /> Generate Credentials ({selected.size})</button>
      <button className="employee-button" type="button" disabled={busy || loading} onClick={refresh}>{loading ? <ICButtonBusy label="Refreshing..." /> : "Refresh"}</button>
    </AdministrationPageHeader>
    <div className="employee-stats">{stats.map(([label, key, Icon, accent]) => <div key={key} style={{ "--administration-accent": accent }}><div><span>{label}</span><Icon aria-hidden="true" /></div><strong>{loading && !data ? <span className="ica-skeleton ica-skeleton-value" /> : data?.stats?.[key] ?? "—"}</strong></div>)}</div>
    <div className="employee-filters">
      <label>Search<input type="search" value={filters.search} placeholder="Code, name, designation or department" onChange={event => changeFilter("search", event.target.value)} /></label>
      <label>Designation<select value={filters.designation} onChange={event => changeFilter("designation", event.target.value)}><option value="">All designations</option>{data?.designations?.map(value => <option key={value}>{value}</option>)}</select></label>
      <label>Credentials<select value={filters.credentialStatus} onChange={event => changeFilter("credentialStatus", event.target.value)}><option value="">All</option><option>Created</option><option>Pending</option></select></label>
      <label>Account<select value={filters.accountStatus} onChange={event => changeFilter("accountStatus", event.target.value)}><option value="">All</option><option>Active</option><option>Inactive</option></select></label>
    </div>
    <div className="employee-table-wrap"><table className="employee-table"><thead><tr>
      <th><input type="checkbox" aria-label="Select all employees on this page" disabled={busy || loading || !rows.length} checked={rows.length > 0 && rows.every(row => selected.has(row.id))}
        onChange={event => setSelected(event.target.checked ? new Set(rows.map(row => row.id)) : new Set())} /></th>
      <th>Employee Code / Username</th><th>Employee Name</th><th>Designation</th><th>Credentials</th><th>Account</th><th>Actions</th>
    </tr></thead><tbody>{loading ? <ICAccountsSkeleton variant="rows" columns={7} rows={5} /> : loadError ? <tr><td colSpan={7}><ICState error message={loadError} retry={refresh} /></td></tr> : !rows.length ? <tr><td colSpan={7}><ICState message="No employees found." /></td></tr> : rows.map(employee => <tr key={employee.id}>
      <td><input type="checkbox" aria-label={"Select " + employee.employeeCode} checked={selected.has(employee.id)} disabled={busy} onChange={event => setSelected(previous => { const next = new Set(previous); if (event.target.checked) next.add(employee.id); else next.delete(employee.id); return next; })} /></td>
      <td>{employee.employeeCode}</td><td>{employee.employeeName}</td><td>{employee.designation}</td><td><span className={"employee-status " + (employee.credentialStatus === "Created" ? "active" : "pending")}>{employee.credentialStatus}</span></td><td><span className={"employee-status " + (employee.accountStatus === "Active" ? "active" : "inactive")}>{employee.accountStatus}</span></td>
      <td><div className="employee-row-actions">
        <button type="button" disabled={busy} title="View Employee" aria-label={"View " + employee.employeeCode} onClick={() => view(employee)}><FaEye /></button>
        <button type="button" disabled={!canManageCredentials(employee.credentialStatus === "Created" ? "resetPassword" : "generateCredentials") || busy} onClick={() => generate([employee.id], employee.credentialStatus === "Created", employee.credentialVersion)}><FaKey /> {employee.credentialStatus === "Created" ? "Reset Password" : "Generate"}</button>
        <button type="button" disabled={!allowed("deactivate") || busy || employee.credentialStatus !== "Created"} onClick={() => changeAccount(employee)}>{employee.accountStatus === "Active" ? "Deactivate" : "Activate"}</button>
      </div></td>
    </tr>)}</tbody></table></div>
    <footer className="employee-pagination"><span>{data ? data.total + " matching employees · page " + data.page : "Loading counts..."}</span><div>
      <button className="employee-button" disabled={busy || loading || filters.page <= 1} onClick={() => { setFilters(previous => ({ ...previous, page: previous.page - 1 })); setSelected(new Set()); }}>Previous</button>
      <button className="employee-button" disabled={busy || loading || !data || filters.page * data.limit >= data.total} onClick={() => { setFilters(previous => ({ ...previous, page: previous.page + 1 })); setSelected(new Set()); }}>Next</button>
    </div></footer>
    {form && <EmployeeView employee={form.employee} onClose={() => setForm(null)} />}
    {handover && <EmployeeDialog title="One-time Credential Handover" onClose={() => setHandover(null)} footer={<button className="logout-confirm-submit" onClick={() => setHandover(null)}>Done</button>}>
      <p className="employee-notice">Shown once to this authorized administrator; cleared when closed, after five minutes, or when leaving this page. Existing passwords cannot be retrieved. Share only with the intended employee.</p>
      <div className="employee-table-wrap"><table className="employee-table"><thead><tr><th>Employee Name</th><th>Employee Code</th><th>Username</th><th>Temporary Password</th><th>Copy</th></tr></thead><tbody>
        {handover.map(item => <tr key={item.employeeId}><td>{item.employeeName}</td><td>{item.employeeCode}</td><td>{item.username}</td><td><code>{item.temporaryPassword}</code></td>
          <td><div className="employee-row-actions">
            <button type="button" onClick={() => copyCredential(item, "username")}>Copy Username</button>
            <button type="button" onClick={() => copyCredential(item, "password")}>Copy Password</button>
            <button type="button" onClick={() => copyCredential(item, "credentials")}>Copy Credentials</button>
          </div></td></tr>)}
      </tbody></table></div>{notification}</EmployeeDialog>}
    {!handover && notification && createPortal(notification, document.body)}
  </section>;
}
