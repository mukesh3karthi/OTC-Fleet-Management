import { useEffect, useState } from "react";
import axios from "axios";
import {
  FaCopy,
  FaHistory,
  FaShieldAlt,
  FaUserCheck,
  FaUserClock,
  FaUsers,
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

function PermissionMatrix({ registry, selected, onToggle, disabled }) {
  const modules = registry;
  return (
    <div className="employee-permission-matrix">
      {modules
        .filter((module) => !module.parent)
        .map((parent) => {
          const children = modules.filter(
            (module) => module.parent === parent.key,
          );
          return (
            <section className="employee-permission-group" key={parent.key}>
              <h3>{parent.name}</h3>
              <div className="employee-permission-modules">
                {[parent, ...children].map((module) => (
                  <fieldset key={module.key}>
                    <legend>{module.name}</legend>
                    <div className="employee-permission-actions">
                      {module.actions.map((action) => {
                        const permission = `${module.key}.${action.key}`;
                        return (
                          <label key={permission}>
                            <input
                              type="checkbox"
                              checked={selected.has(permission)}
                              disabled={
                                disabled ||
                                module.key.startsWith("accessManagement.roles")
                              }
                              onChange={() => onToggle(module, action)}
                            />
                            <span>{action.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}
              </div>
            </section>
          );
        })}
    </div>
  );
}

function ConfigurationDialog({ employee, onClose, onSaved, notify }) {
  const [record, setRecord] = useState(null);
  const [registry, setRegistry] = useState([]);
  const [selected, setSelected] = useState(new Set());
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
        setSelected(
          new Set(
            data.configured
              ? data.directPermissions
              : data.employee.permissions,
          ),
        );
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

  const modules = registry;
  function toggle(module, action) {
    const permission = `${module.key}.${action.key}`;
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(permission)) {
        next.delete(permission);
        if (action.key === "view") {
          for (const candidate of modules) {
            if (
              candidate.key === module.key ||
              candidate.parent === module.key
            )
              for (const childAction of candidate.actions)
                next.delete(`${candidate.key}.${childAction.key}`);
          }
        }
      } else {
        next.add(permission);
        if (action.key !== "view") next.add(`${module.key}.view`);
        if (module.parent) next.add(`${module.parent}.view`);
      }
      return next;
    });
  }
  async function save() {
    if (!record || saving) return;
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
      title={`Employee Permissions · ${employee.employeeCode}`}
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="logout-confirm-cancel"
            disabled={saving}
            onClick={onClose}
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
            disabled={busy || saving || !record}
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
            Saving creates or updates this employee's individual permission
            configuration. Until saved, existing role-derived access remains
            unchanged. No operational records are modified.
          </p>
          <p className="employee-help">
            Existing employee role permissions are preserved in stored
            configurations; the retired employee-facing role editor is not
            available here.
          </p>
          <div className="employee-permission-summary">
            <span>
              <strong>Employee:</strong> {record.employee.employeeName}
            </span>
            <span>
              <strong>Department:</strong>{" "}
              {record.employee.department || "—"}
            </span>
            <span>
              <strong>Access source:</strong>{" "}
              {record.configured
                ? "Individual permissions"
                : record.employee.accessStatus === "Legacy Role"
                  ? `Existing role access (${record.employee.roleName})`
                  : "No active access configuration"}
            </span>
            <span>
              <strong>Configured:</strong>{" "}
              {record.configured ? "Yes" : "No"}
            </span>
          </div>
          {error && <p className="employee-error" role="alert">{error}</p>}
          <PermissionMatrix
            registry={registry}
            selected={selected}
            onToggle={toggle}
            disabled={saving}
          />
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
