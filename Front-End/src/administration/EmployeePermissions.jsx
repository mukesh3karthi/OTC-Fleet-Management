import { useEffect, useRef, useState } from "react";
import axios from "axios";
import {
  FaBuilding,
  FaCar,
  FaChevronDown,
  FaChevronRight,
  FaClipboardList,
  FaCopy,
  FaEraser,
  FaExpandAlt,
  FaFolderOpen,
  FaHistory,
  FaLock,
  FaSearch,
  FaShieldAlt,
  FaTachometerAlt,
  FaTruck,
  FaUserCheck,
  FaUserClock,
  FaUsers,
  FaCompressAlt,
} from "react-icons/fa";
import { AdministrationPageHeader } from "./Administration";
import { EmployeeDialog } from "./EmployeeLogin";
import { useAdministrationAccess } from "./administrationAccess";
import { useICAccountsToast } from "../icaccounts/ICAccountsToast";
import ICAccountsSkeleton, {
  ICButtonBusy,
  ICState,
} from "../icaccounts/ICAccountsSkeleton";
import "./employee.css";
import { simplifiedPermissionSections, majorPermissions, majorPermissionState, planMajorPermissionChange } from "./simplifiedEmployeePermissions";

const api = axios.create({
  baseURL:
    (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(
      /\/+$/,
      "",
    ) + "/api/administration/employee-permissions",
  timeout: 60000,
});
api.interceptors.request.use((config) => {
  config.headers.Authorization =
    "Bearer " + (localStorage.getItem("token") || "");
  return config;
});
const errorMessage = (error) =>
  error.response?.data?.message ||
  error.message ||
  "Unable to complete the request.";
const permissionLabel = (permission, registry = []) => {
  const [moduleKey, actionKey] = permission.split(/\.(?=[^.]+$)/);
  const module = registry.find((entry) => entry.key === moduleKey);
  const action = module?.actions.find((entry) => entry.key === actionKey);
  return module && action
    ? `${module.name} · ${action.name}`
    : permission;
};
const dateLabel = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
};
const statusClass = (status) =>
  status === "Configured" || status === "Active"
    ? "active"
    : status === "Pending" || status === "Legacy Role"
      ? "pending"
      : "inactive";

const sectionIcons = {
  dashboard: FaTachometerAlt,
  intercarting: FaTruck,
  orderManagement: FaClipboardList,
  trafficManagement: FaTruck,
  managementApproval: FaShieldAlt,
  tracking: FaCar,
  ownVehicle: FaCar,
  vehicleDocuments: FaFolderOpen,
  humanResources: FaBuilding,
  accessManagement: FaLock,
};
function TriStateCheckbox({ checked, indeterminate, disabled, onChange, label }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  });
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      aria-checked={indeterminate ? "mixed" : checked}
      disabled={disabled}
      aria-label={label}
      onChange={onChange}
    />
  );
}

export function PermissionMatrix({ registry, selected, disabled, onPermissionAction, onSectionAction }) {
  const [search, setSearch] = useState("");
  const [collapsed, setCollapsed] = useState(new Set());
  const query = search.trim().toLowerCase();
  return <div className="employee-permission-matrix">
    <div className="employee-permission-toolbar">
      <label className="employee-permission-search">
        <FaSearch aria-hidden="true" />
        <input type="search" value={search} placeholder="Search modules or permissions" aria-label="Search modules or permissions" onChange={event => setSearch(event.target.value)} />
      </label>
      <button type="button" className="employee-button" onClick={() => setCollapsed(new Set())}><FaExpandAlt aria-hidden="true" /> Expand All</button>
      <button type="button" className="employee-button" onClick={() => setCollapsed(new Set(simplifiedPermissionSections.map(section => section.key)))}><FaCompressAlt aria-hidden="true" /> Collapse All</button>
    </div>
    {simplifiedPermissionSections.map(section => {
      const visible = section.permissions.filter(item => !query || (section.name + " " + item.name).toLowerCase().includes(query));
      if (!visible.length) return null;
      const assignable = section.permissions.filter(item => majorPermissionState(registry, selected, item).enabled);
      const states = assignable.map(item => majorPermissionState(registry, selected, item));
      const count = states.filter(state => state.checked).length;
      const partialCount = states.filter(state => state.partial).length;
      const checked = assignable.length > 0 && count === assignable.length;
      const expanded = !collapsed.has(section.key);
      const Icon = sectionIcons[section.key] || FaFolderOpen;
      return <section className="employee-permission-group" key={section.key}>
        <header className="employee-permission-section-header">
          <button type="button" className="employee-permission-section-toggle" aria-expanded={expanded} onClick={() => setCollapsed(previous => {
            const next = new Set(previous);
            if (next.has(section.key)) next.delete(section.key); else next.add(section.key);
            return next;
          })}>
            {expanded ? <FaChevronDown aria-hidden="true" /> : <FaChevronRight aria-hidden="true" />}
            <Icon aria-hidden="true" /><span>{section.name}</span>
            <small>{count} / {assignable.length}{partialCount > 0 ? " (" + partialCount + " partial)" : ""}</small>
          </button>
          <label className="employee-permission-select-all">
            <TriStateCheckbox checked={checked} indeterminate={!checked && (count > 0 || partialCount > 0)} disabled={disabled || !assignable.length} label={"Select all permissions for " + section.name} onChange={() => onSectionAction(section, checked ? "clear" : "select")} />
            Select All
          </label>
          <button type="button" className="employee-button" disabled={disabled || !assignable.length} onClick={() => onSectionAction(section, "clear")}><FaEraser aria-hidden="true" /> Clear All</button>
        </header>
        {expanded && <div className="employee-permission-modules">
          {visible.map(item => {
            const state = majorPermissionState(registry, selected, item);
            return <article className={"employee-permission-module" + (item.administratorOnly ? " is-locked" : "")} key={item.key}>
              <div className="employee-permission-module-header">
                <label className="employee-permission-major">
                  <TriStateCheckbox checked={state.checked} indeterminate={state.partial} disabled={disabled || !state.enabled} label={item.name} onChange={() => onPermissionAction(item, state.checked ? "clear" : "select")} />
                  <strong>{item.name}</strong>
                </label>
                {item.administratorOnly && <small><FaLock aria-hidden="true" /> Administrator-only</small>}
                {state.partial && <small className="employee-permission-partial">Partial existing access</small>}
              </div>
            </article>;
          })}
        </div>}
      </section>;
    })}
  </div>;
}

function ConfigurationDialog({ employee, onClose, onSaved, notify }) {
  const [record, setRecord] = useState(null);
  const [registry, setRegistry] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [initial, setInitial] = useState(new Set());
  const [history, setHistory] = useState(null);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api
      .get(`/${employee.id}`)
      .then(({ data }) => {
        if (!active) return;
        setRecord(data);
        setRegistry(data.registry || []);
        const permissions = new Set(
          data.configured
            ? data.directPermissions
            : data.employee.permissions,
        );
        setSelected(permissions);
        setInitial(new Set(permissions));
      })
      .catch((failure) => {
        if (active) setError(errorMessage(failure));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [employee.id]);

  const dirty =
    selected.size !== initial.size ||
    [...selected].some((permission) => !initial.has(permission));
  const close = () => {
    if (saving) return;
    if (dirty && !window.confirm("Discard unsaved permission changes?")) return;
    onClose();
  };
  const [pendingChange, setPendingChange] = useState(null);
  const applyAccess = (items, action) => {
    const change = planMajorPermissionChange(registry, selected, items, action);
    if (!change.added.length && !change.removed.length) return;
    if (change.conflicts.length) setPendingChange(change);
    else setSelected(change.next);
  };
  const states = majorPermissions.map(item => majorPermissionState(registry, selected, item));
  const selectedMajors = states.filter(state => state.checked).length;
  const partialMajors = states.filter(state => state.partial).length;
  const supportedCount = states.filter(state => state.enabled).length;
  const sectionCount = simplifiedPermissionSections.length;
  const sectionsWithAccess = simplifiedPermissionSections.filter(section => section.permissions.some(item => {
    const state = majorPermissionState(registry, selected, item);
    return state.checked || state.partial;
  })).length;
  async function save() {
    if (!record || saving || !dirty) return;
    setSaving(true);
    setError("");
    try {
      const { data } = await api.put(`/${employee.id}`, {
        permissions: [...selected],
        version: record.employee.version,
        legacyVersion: record.employee.legacyVersion,
      });
      notify(
        "success",
        data.unchanged
          ? "No permission changes were needed."
          : "Individual employee permissions saved.",
      );
      onSaved();
    } catch (failure) {
      const message = errorMessage(failure);
      setError(message);
      if (failure.response?.status === 409)
        notify("warning", "Access changed elsewhere. Close and reopen to review the latest permissions.");
    } finally {
      setSaving(false);
    }
  }
  async function loadHistory() {
    setSaving(true);
    try {
      const { data } = await api.get(`/${employee.id}/history`);
      setHistory(data);
    } catch (failure) {
      notify("error", errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <EmployeeDialog
      title={`Employee Access · ${employee.employeeName}`}
      busy={saving}
      onClose={close}
      footer={
        <>
          <span className="employee-permission-footer-count">
            {selectedMajors} major permissions selected{partialMajors > 0 ? " (" + partialMajors + " partial)" : ""}
          </span>
          <button
            type="button"
            className="logout-confirm-cancel"
            disabled={saving}
            onClick={close}
          >
            Close
          </button>
          <button
            type="button"
            className="logout-confirm-cancel"
            disabled={busy || saving || !record}
            onClick={loadHistory}
          >
            <FaHistory /> History
          </button>
          <button
            type="button"
            className="logout-confirm-submit"
            disabled={busy || saving || !record || !dirty}
            onClick={save}
          >
            {saving ? <ICButtonBusy label="Saving..." /> : "Save Individual Permissions"}
          </button>
        </>
      }
    >
      {busy ? (
        <ICState message="Loading current employee access..." />
      ) : error && !record ? (
        <ICState error message={error} />
      ) : (
        <>
          <p className="employee-notice">
            Changes apply only after saving. No operational records or
            employee-role assignments are modified. Existing role permissions
            remain unchanged until an individual configuration is explicitly
            saved.
          </p>
          <section className="employee-access-profile">
            <div className="employee-access-avatar" aria-hidden="true">
              {record.employee.employeeName
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part.charAt(0).toUpperCase())
                .join("")}
            </div>
            <div className="employee-access-identity">
              <h3>{record.employee.employeeName}</h3>
              <p>{record.employee.designation || "Employee"}</p>
              <div>
                <span>{record.employee.employeeCode}</span>
                <span>{record.employee.department || "No department"}</span>
              </div>
            </div>
            <div className="employee-access-source">
              <small>Access source</small>
              <strong>
                {record.configured
                  ? "Individual permissions"
                  : record.employee.accessStatus === "Legacy Role"
                    ? `Existing role access · ${record.employee.roleName}`
                    : "No active access configuration"}
              </strong>
              <span>
                Configuration status:{" "}
                {record.configured
                  ? "Configured"
                  : "Not individually configured"}
              </span>
            </div>
          </section>
          <div className="employee-permission-stats">
            <div>
              <span>Selected Permissions</span>
              <strong>{selectedMajors}{partialMajors > 0 ? " + " + partialMajors + " partial" : ""}</strong>
            </div>
            <div>
              <span>Supported Permissions</span>
              <strong>{supportedCount}</strong>
            </div>
            <div>
              <span>Modules With Access</span>
              <strong>{sectionsWithAccess} / {sectionCount}</strong>
            </div>
            <div>
              <span>Configuration Status</span>
              <strong>{record.configured ? "Configured" : "Inherited"}</strong>
            </div>
          </div>
          <p className="employee-help">
            Access checkboxes add view access. Key Account also grants order creation. Other existing action permissions are preserved when selecting access. Partial access requires confirmation before it changes.
          </p>
          {error && <p className="employee-error" role="alert">{error}</p>}
          <PermissionMatrix
            registry={registry}
            selected={selected}
            disabled={saving}
            onPermissionAction={(item, action) => applyAccess([item], action)}
            onSectionAction={(section, action) => applyAccess(section.permissions, action)}
          />
          {pendingChange && <EmployeeDialog title="Review existing access changes" onClose={() => setPendingChange(null)} footer={<>
            <button type="button" className="logout-confirm-cancel" onClick={() => setPendingChange(null)}>Keep Existing Access</button>
            <button type="button" className="logout-confirm-submit" onClick={() => { setSelected(pendingChange.next); setPendingChange(null); }}>Confirm Access Changes</button>
          </>}>
            {pendingChange.conflicts.map(conflict => <p className="employee-notice" key={conflict.name}><strong>{conflict.name}: </strong>{conflict.reason}</p>)}
            <div className="employee-permission-summary">
              <div><strong>Permissions to add ({pendingChange.added.length})</strong>{pendingChange.added.map(key => <div key={key}>{permissionLabel(key, registry)}</div>)}</div>
              <div><strong>Permissions to remove ({pendingChange.removed.length})</strong>{pendingChange.removed.map(key => <div key={key}>{permissionLabel(key, registry)}</div>)}</div>
            </div>
            <p className="employee-help">Confirmation updates this draft only. Changes apply after Save Individual Permissions.</p>
          </EmployeeDialog>}
          {history && (
            <EmployeeDialog
              title={`Permission History · ${employee.employeeCode}`}
              onClose={() => setHistory(null)}
              footer={
                <button
                  type="button"
                  className="logout-confirm-cancel"
                  onClick={() => setHistory(null)}
                >
                  Close
                </button>
              }
            >
              {!history.history.length ? (
                <ICState message="No individual permission changes have been recorded." />
              ) : (
                <div className="employee-table-wrap">
                  <table className="employee-table">
                    <thead>
                      <tr>
                        <th>Changed</th>
                        <th>Changed By</th>
                        <th>Added</th>
                        <th>Removed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.history.map((entry) => (
                        <tr key={entry.id}>
                          <td>{dateLabel(entry.changedAt)}</td>
                          <td>{entry.changedBy}</td>
                          <td>
                            {entry.addedPermissions.map((permission) => (
                              <div key={permission}>
                                {permissionLabel(permission, registry)}
                              </div>
                            ))}
                            {!entry.addedPermissions.length && "—"}
                          </td>
                          <td>
                            {entry.removedPermissions.map((permission) => (
                              <div key={permission}>
                                {permissionLabel(permission, registry)}
                              </div>
                            ))}
                            {!entry.removedPermissions.length && "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </EmployeeDialog>
          )}
        </>
      )}
    </EmployeeDialog>
  );
}

function CopyDialog({
  destination,
  employees,
  total,
  registry,
  onClose,
  onCopied,
  notify,
}) {
  const [sourceId, setSourceId] = useState("");
  const [sourceSearch, setSourceSearch] = useState("");
  const [sourceEmployees, setSourceEmployees] = useState(employees);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const search = sourceSearch.trim();
    if (!search) return undefined;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api
        .get("/", { params: { search, page: 1 }, signal: controller.signal })
        .then(({ data }) => setSourceEmployees(data.employees || []))
        .catch((failure) => {
          if (failure.code !== "ERR_CANCELED")
            setError(errorMessage(failure));
        });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [employees, sourceSearch]);
  async function previewCopy() {
    if (!sourceId || busy) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/copy/preview", {
        sourceEmployeeId: sourceId,
        destinationEmployeeId: destination.id,
      });
      setPreview(data);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  async function confirmCopy() {
    if (!preview || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.post("/copy", {
        sourceEmployeeId: preview.source.id,
        destinationEmployeeId: preview.destination.id,
        sourceVersion: preview.source.version,
        sourceLegacyVersion: preview.source.legacyVersion,
        destinationVersion: preview.destination.version,
        destinationLegacyVersion: preview.destination.legacyVersion,
        confirmed: true,
      });
      notify("success", `Individual permissions copied to ${destination.employeeCode}.`);
      onCopied();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <EmployeeDialog
      title={`Copy Permissions · ${destination.employeeCode}`}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="logout-confirm-cancel"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          {!preview ? (
            <button
              type="button"
              className="logout-confirm-submit"
              disabled={busy || !sourceId}
              onClick={previewCopy}
            >
              {busy ? <ICButtonBusy label="Preparing preview..." /> : "Preview Copy"}
            </button>
          ) : (
            <button
              type="button"
              className="logout-confirm-submit"
              disabled={busy}
              onClick={confirmCopy}
            >
              {busy ? <ICButtonBusy label="Copying permissions..." /> : "Confirm and Replace Destination Access"}
            </button>
          )}
        </>
      }
    >
      <p className="employee-notice">
        Preview does not save changes. Confirming replaces the destination
        employee's individual access with the selected source access and records
        the change in permission history.
      </p>
      <label className="employee-field wide">
        Find source employee
        <input
          type="search"
          value={sourceSearch}
          disabled={busy || Boolean(preview)}
          placeholder="Search by employee ID, name or department"
          onChange={(event) => {
            setSourceSearch(event.target.value);
            setSourceEmployees([]);
            setSourceId("");
            setPreview(null);
          }}
        />
      </label>
      <label className="employee-field wide">
        Copy access from employee
        <select
          value={sourceId}
          disabled={busy || Boolean(preview)}
          onChange={(event) => {
            setSourceId(event.target.value);
            setPreview(null);
          }}
        >
          <option value="">Select an employee</option>
          {(sourceSearch.trim() ? sourceEmployees : employees)
            .filter((employee) => employee.id !== destination.id)
            .map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.employeeCode} · {employee.employeeName}
              </option>
            ))}
        </select>
      </label>
      {error && <p className="employee-error" role="alert">{error}</p>}
      {preview && (
        <div className="employee-permission-summary">
          <span>
            <strong>Source:</strong> {preview.source.employeeName} (
            {preview.source.accessStatus})
          </span>
          <span>
            <strong>Destination:</strong> {preview.destination.employeeName} (
            {preview.destination.accessStatus})
          </span>
          <span><strong>Added:</strong> {preview.addedPermissions.length}</span>
          <span><strong>Removed:</strong> {preview.removedPermissions.length}</span>
          <span><strong>Access entries to copy:</strong> {preview.permissions.length}</span>
          <div className="employee-permission-copy-diff">
            <strong>Permissions added:</strong>
            {preview.addedPermissions.length
              ? preview.addedPermissions.map((key) => (
                  <span key={key}>{permissionLabel(key, registry)}</span>
                ))
              : <span>None</span>}
            <strong>Permissions removed:</strong>
            {preview.removedPermissions.length
              ? preview.removedPermissions.map((key) => (
                  <span key={key}>{permissionLabel(key, registry)}</span>
                ))
              : <span>None</span>}
          </div>
        </div>
      )}
      {total < 2 && (
        <ICState message="Load employee records before copying permissions." />
      )}
    </EmployeeDialog>
  );
}

export default function EmployeePermissions() {
  const { canAccess } = useAdministrationAccess();
  const notify = useICAccountsToast();
  const [data, setData] = useState(null);
  const [filters, setFilters] = useState({
    search: "",
    department: "",
    designation: "",
    employeeStatus: "",
    permissionStatus: "",
    page: 1,
  });
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selected, setSelected] = useState(null);
  const [copyDestination, setCopyDestination] = useState(null);
  const [historyEmployee, setHistoryEmployee] = useState(null);
  const [busy, setBusy] = useState(false);
  const allowed = canAccess("accessManagement");
  const rows = data?.employees || [];

  useEffect(() => {
    if (!allowed) return undefined;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setLoadError("");
      api
        .get("/", { params: filters, signal: controller.signal })
        .then((response) => setData(response.data))
        .catch((failure) => {
          if (failure.code !== "ERR_CANCELED")
            setLoadError(errorMessage(failure));
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [allowed, filters, revision]);

  function changeFilter(field, value) {
    setFilters((previous) => ({ ...previous, [field]: value, page: 1 }));
  }
  function refresh() {
    setRevision((value) => value + 1);
  }
  async function loadHistory(employee) {
    setBusy(true);
    try {
      const { data: result } = await api.get(`/${employee.id}/history`);
      setHistoryEmployee({ employee, history: result.history });
    } catch (failure) {
      notify("error", errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  const stats = [
    ["Total Employees", "totalEmployees", FaUsers, "#0b5260"],
    ["Individual Access", "accessConfigured", FaUserCheck, "#0a938a"],
    ["Legacy Role Access", "legacyRoleAccess", FaShieldAlt, "#d7a542"],
    ["Access Pending", "accessPending", FaUserClock, "#dd7b8e"],
  ];

  if (!allowed)
    return (
      <section className="content administration-page employee-page">
        <ICState error message="Verified administrator access is required." />
      </section>
    );

  return (
    <section className="content administration-page employee-page" aria-busy={busy || loading}>
      <AdministrationPageHeader title="Employee Permissions">
        <button
          className="employee-button"
          disabled={busy || loading}
          onClick={refresh}
        >
          {loading ? <ICButtonBusy label="Refreshing..." /> : "Refresh"}
        </button>
      </AdministrationPageHeader>
      <p className="employee-help">
        Configure access for one employee at a time. Existing role-based access
        remains active until individual permissions are explicitly saved.
      </p>
      <div className="employee-stats">
        {stats.map(([label, key, Icon, accent]) => (
          <div key={key} style={{ "--administration-accent": accent }}>
            <div><span>{label}</span><Icon aria-hidden="true" /></div>
            <strong>
              {loading && !data ? (
                <span className="ica-skeleton ica-skeleton-value" />
              ) : (
                data?.stats?.[key] ?? "—"
              )}
            </strong>
          </div>
        ))}
      </div>
      <div className="employee-filters">
        <label>
          Search
          <input
            type="search"
            value={filters.search}
            placeholder="Employee ID, name, department or designation"
            onChange={(event) => changeFilter("search", event.target.value)}
          />
        </label>
        <label>
          Department
          <select
            value={filters.department}
            onChange={(event) => changeFilter("department", event.target.value)}
          >
            <option value="">All departments</option>
            {data?.departments?.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label>
          Designation
          <select
            value={filters.designation}
            onChange={(event) => changeFilter("designation", event.target.value)}
          >
            <option value="">All designations</option>
            {data?.designations?.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label>
          Employee Status
          <select
            value={filters.employeeStatus}
            onChange={(event) => changeFilter("employeeStatus", event.target.value)}
          >
            <option value="">All statuses</option>
            {data?.employeeStatuses?.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label>
          Access Status
          <select
            value={filters.permissionStatus}
            onChange={(event) => changeFilter("permissionStatus", event.target.value)}
          >
            <option value="">All access</option>
            <option>Configured</option>
            <option>Legacy Role</option>
            <option>Pending</option>
          </select>
        </label>
      </div>
      <div className="employee-table-wrap">
        <table className="employee-table">
          <thead>
            <tr>
              <th>Employee ID</th>
              <th>Employee Name</th>
              <th>Department</th>
              <th>Designation</th>
              <th>Employee Status</th>
              <th>Login Status</th>
              <th>Access Status</th>
              <th>Last Updated</th>
              <th>Updated By</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <ICAccountsSkeleton variant="rows" columns={10} rows={5} />
            ) : loadError ? (
              <tr><td colSpan={10}><ICState error message={loadError} retry={refresh} /></td></tr>
            ) : !rows.length ? (
              <tr><td colSpan={10}><ICState message="No employees found." /></td></tr>
            ) : (
              rows.map((employee) => (
                <tr key={employee.id}>
                  <td>{employee.employeeCode}</td>
                  <td>{employee.employeeName}</td>
                  <td>{employee.department || "—"}</td>
                  <td>{employee.designation || "—"}</td>
                  <td>{employee.employmentStatus || "—"}</td>
                  <td>
                    <span className={`employee-status ${statusClass(employee.loginStatus)}`}>
                      {employee.loginStatus}
                    </span>
                    <small className="employee-permission-substatus">
                      Credentials {employee.credentialStatus.toLowerCase()}
                    </small>
                  </td>
                  <td>
                    <span className={`employee-status ${statusClass(employee.accessStatus)}`}>
                      {employee.accessStatus}
                    </span>
                  </td>
                  <td>{dateLabel(employee.updatedAt)}</td>
                  <td>{employee.updatedBy || "—"}</td>
                  <td>
                    <div className="employee-row-actions">
                      <button
                        type="button"
                        disabled={busy || loading}
                        onClick={() => setSelected(employee)}
                      >
                        Configure
                      </button>
                      <button
                        type="button"
                        disabled={busy || loading}
                        title="View permission history"
                        aria-label={`View history for ${employee.employeeCode}`}
                        onClick={() => loadHistory(employee)}
                      >
                        <FaHistory /> History
                      </button>
                      <button
                        type="button"
                        disabled={busy || loading || data?.total < 2}
                        title="Copy access from another employee"
                        aria-label={`Copy access to ${employee.employeeCode}`}
                        onClick={() => setCopyDestination(employee)}
                      >
                        <FaCopy /> Copy Access
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <footer className="employee-pagination">
        <span>
          {data
            ? `${data.total} matching employees · page ${data.page}`
            : "Loading employee records..."}
        </span>
        <div>
          <button
            className="employee-button"
            disabled={busy || loading || filters.page <= 1}
            onClick={() => setFilters((previous) => ({ ...previous, page: previous.page - 1 }))}
          >
            Previous
          </button>
          <button
            className="employee-button"
            disabled={busy || loading || !data || filters.page * data.limit >= data.total}
            onClick={() => setFilters((previous) => ({ ...previous, page: previous.page + 1 }))}
          >
            Next
          </button>
        </div>
      </footer>
      {selected && (
        <ConfigurationDialog
          employee={selected}
          onClose={() => setSelected(null)}
          onSaved={() => {
            setSelected(null);
            refresh();
          }}
          notify={notify}
        />
      )}
      {copyDestination && (
        <CopyDialog
          destination={copyDestination}
          employees={rows}
          total={data?.total || 0}
          registry={data?.registry || []}
          onClose={() => setCopyDestination(null)}
          onCopied={() => {
            setCopyDestination(null);
            refresh();
          }}
          notify={notify}
        />
      )}
      {historyEmployee && (
        <EmployeeDialog
          title={`Permission History · ${historyEmployee.employee.employeeCode}`}
          onClose={() => setHistoryEmployee(null)}
          footer={
            <button
              type="button"
              className="logout-confirm-cancel"
              onClick={() => setHistoryEmployee(null)}
            >
              Close
            </button>
          }
        >
          {!historyEmployee.history.length ? (
            <ICState message="No individual permission changes have been recorded." />
          ) : (
            <div className="employee-table-wrap">
              <table className="employee-table">
                <thead><tr><th>Changed</th><th>Changed By</th><th>Added</th><th>Removed</th></tr></thead>
                <tbody>
                  {historyEmployee.history.map((entry) => (
                    <tr key={entry.id}>
                      <td>{dateLabel(entry.changedAt)}</td>
                      <td>{entry.changedBy}</td>
                      <td>{entry.addedPermissions.map((key) => <div key={key}>{permissionLabel(key, data?.registry)}</div>)}</td>
                      <td>{entry.removedPermissions.map((key) => <div key={key}>{permissionLabel(key, data?.registry)}</div>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </EmployeeDialog>
      )}
    </section>
  );
}
