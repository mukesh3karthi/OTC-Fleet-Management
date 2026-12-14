import { useEffect, useState } from "react";
import axios from "axios";
import { FaShieldAlt, FaUsers, FaUserCheck, FaUserTimes } from "react-icons/fa";
import { AdministrationPageHeader } from "./Administration";
import { EmployeeDialog } from "./EmployeeLogin";
import { employeeApi } from "./employeeData";
import { getVerifiedEmployee, employeeApiBase } from "./employeeSessionApi";
import { useEmployeeAction } from "./administrationAccess";
import { useICAccountsToast } from "../icaccounts/ICAccountsToast";
import ICAccountsSkeleton, {
  ICButtonBusy,
  ICState,
} from "../icaccounts/ICAccountsSkeleton";
import "./employee.css";

const api = axios.create({
  baseURL: employeeApi.defaults.baseURL.replace(/employees$/, "roles"),
  timeout: 60000,
});
api.interceptors.request.use((config) => {
  if (getVerifiedEmployee()) {
    config.baseURL = employeeApiBase + "/access-management/roles";
    config.withCredentials = true;
    return config;
  }
  config.headers.Authorization =
    "Bearer " + (localStorage.getItem("token") || "");
  return config;
});
const message = (error) =>
  error.response?.data?.message ||
  "Unable to complete the request. Please retry.";

function RoleForm({ role, mode, onClose, onSaved }) {
  const allowed = useEmployeeAction("accessManagement.roles");
  const [draft, setDraft] = useState({
    name: mode === "duplicate" ? role.name + " Copy" : role?.name || "",
    description: role?.description || "",
    status: mode === "duplicate" ? "Inactive" : role?.status || "Inactive",
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const readOnly = mode === "view";
  async function save(event) {
    event.preventDefault();
    if (busy || !allowed(mode === "edit" ? "edit" : "add")) return;
    setBusy(true);
    setError("");
    try {
      if (mode === "create") await api.post("/records", draft);
      else if (mode === "duplicate")
        await api.post("/" + role.id + "/duplicate", draft);
      else await api.put("/" + role.id, { ...draft, version: role.version });
      onSaved();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <EmployeeDialog
      title={
        {
          create: "Create Role",
          duplicate: "Duplicate Role",
          view: "View Role",
          edit: "Edit Role",
        }[mode]
      }
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button
            className="logout-confirm-cancel"
            disabled={busy}
            onClick={onClose}
          >
            {readOnly ? "Close" : "Cancel"}
          </button>
          {!readOnly && (
            <button
              className="logout-confirm-submit"
              form="role-form"
              type="submit"
              disabled={busy}
            >
              {busy ? <ICButtonBusy label="Saving…" /> : "Save Role"}
            </button>
          )}
        </>
      }
    >
      {error && (
        <p className="employee-error" role="alert">
          {error}
        </p>
      )}
      <form id="role-form" onSubmit={save} className="employee-fields">
        <label className="employee-field">
          <span>Role Name *</span>
          <input
            required
            maxLength={100}
            value={draft.name}
            disabled={busy || readOnly}
            onChange={(event) =>
              setDraft((previous) => ({
                ...previous,
                name: event.target.value,
              }))
            }
          />
        </label>
        <label className="employee-field">
          <span>Status</span>
          <select
            value={draft.status}
            disabled={busy || readOnly || (mode === "edit" && !allowed("deactivate"))}
            onChange={(event) =>
              setDraft((previous) => ({
                ...previous,
                status: event.target.value,
              }))
            }
          >
            <option>Inactive</option>
            <option>Active</option>
          </select>
        </label>
        <label className="employee-field wide">
          <span>Description</span>
          <textarea
            rows={3}
            maxLength={1000}
            value={draft.description}
            disabled={busy || readOnly}
            onChange={(event) =>
              setDraft((previous) => ({
                ...previous,
                description: event.target.value,
              }))
            }
          />
        </label>
      </form>
      <p className="employee-help">
        New roles deny all permissions. Configure the Permission Matrix
        separately. Roles cannot grant administrator identity and cannot be
        deleted.
      </p>
      {readOnly && (
        <p className="employee-help">
          {role.assignedEmployees} assigned employees ·{" "}
          {role.permissions.length} configured permissions
        </p>
      )}
    </EmployeeDialog>
  );
}

export default function RolesPermissions() {
  const allowed = useEmployeeAction("accessManagement.roles");
  const notify = useICAccountsToast();
  const [tab, setTab] = useState(0),
    [data, setData] = useState(null),
    [error, setError] = useState("");
  const [revision, setRevision] = useState(0),
    [dialog, setDialog] = useState(null),
    [busy, setBusy] = useState(false);
  const [roleSearch, setRoleSearch] = useState(""),
    [filters, setFilters] = useState({
      search: "",
      role: "",
      accountStatus: "",
      page: 1,
    });
  const [employeeData, setEmployeeData] = useState(null),
    [employeeError, setEmployeeError] = useState(""),
    [selected, setSelected] = useState([]);
  const [targetRole, setTargetRole] = useState(""),
    [matrix, setMatrix] = useState(null);
  useEffect(() => {
    let cancelled = false;
    api
      .get("/")
      .then(({ data }) => {
        if (!cancelled) {
          setData(data);
          setError("");
        }
      })
      .catch((failure) => {
        if (!cancelled) {
          setData(null);
          setError(message(failure));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [revision]);
  useEffect(() => {
    if (tab !== 1) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setEmployeeData(null);
      setEmployeeError("");
      setSelected([]);
      api
        .get("/employees", { params: filters })
        .then(({ data }) => {
          if (!cancelled) setEmployeeData(data);
        })
        .catch((failure) => {
          if (!cancelled) setEmployeeError(message(failure));
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [tab, filters, revision]);
  const roles = data?.roles || [],
    registry = data?.registry || [];
  const dirty =
    Boolean(matrix) &&
    JSON.stringify([...matrix.permissions].sort()) !==
      JSON.stringify([...matrix.original].sort());
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);
  const confirmDiscard = () =>
    !dirty || window.confirm("Discard unsaved permission changes?");
  const refresh = () => {
    if (confirmDiscard()) {
      setMatrix(null);
      setRevision((value) => value + 1);
    }
  };
  function chooseRole(value) {
    if (!confirmDiscard()) return;
    const role = roles.find((role) => role.id === value);
    setMatrix(
      role
        ? {
            id: role.id,
            version: role.version,
            permissions: [...role.permissions],
            original: [...role.permissions],
          }
        : null,
    );
  }
  function selectPermissions(module, action, checked) {
    if (!allowed("edit")) return;
    const next = new Set(matrix.permissions);
    if (checked) {
      (action === "all" ? module.actions : [{ key: action }]).forEach((item) =>
        next.add(module.key + "." + item.key),
      );
      next.add(module.key + ".view");
      if (module.parent) next.add(module.parent + ".view");
    } else if (action === "all" || action === "view") {
      for (const value of next)
        if (value.startsWith(module.key + ".")) next.delete(value);
    } else next.delete(module.key + "." + action);
    setMatrix((previous) => ({ ...previous, permissions: [...next] }));
  }
  async function savePermissions() {
    if (!matrix || busy || !allowed("edit")) return;
    setBusy(true);
    try {
      const { data: result } = await api.put("/" + matrix.id + "/permissions", {
        permissions: matrix.permissions,
        version: matrix.version,
      });
      setData((previous) => ({
        ...previous,
        roles: previous.roles.map((role) =>
          role.id === matrix.id ? result.role : role,
        ),
      }));
      setMatrix({
        id: matrix.id,
        version: result.role.version,
        permissions: [...result.role.permissions],
        original: [...result.role.permissions],
      });
      notify(
        "success",
        "Permissions saved. Operational modules remain separately protected.",
      );
    } catch (failure) {
      notify("error", message(failure));
    } finally {
      setBusy(false);
    }
  }
  async function assign(employees) {
    if (!targetRole || !employees.length || busy || !allowed("assign")) return;
    const removing = targetRole === "remove";
    if (
      !window.confirm(
        (removing
          ? "Remove the assigned role from "
          : "Assign the selected role to ") +
          employees.length +
          " employee(s)? Credentials and profile details will remain unchanged.",
      )
    )
      return;
    setBusy(true);
    try {
      await api.post("/assignments", {
        employees: employees.map((employee) => ({
          id: employee.id,
          version: employee.version,
        })),
        roleId: removing ? null : targetRole,
      });
      notify(
        "success",
        removing ? "Role assignments removed." : "Role assignments saved.",
      );
      setSelected([]);
      setRevision((value) => value + 1);
    } catch (failure) {
      notify("error", message(failure));
    } finally {
      setBusy(false);
    }
  }
  const selectedEmployees =
    employeeData?.employees.filter((employee) =>
      selected.includes(employee.id),
    ) || [];
  const visibleRoles = roles.filter((role) =>
    (role.name + " " + role.description)
      .toLowerCase()
      .includes(roleSearch.toLowerCase()),
  );
  return (
    <section className="content administration-page employee-page roles-page">
      <AdministrationPageHeader title="Roles & Permissions">
        <button
          className="employee-button"
          disabled={!allowed("add") || busy || !data}
          onClick={() => setDialog({ mode: "create", role: null })}
        >
          Create Role
        </button>
        <button className="employee-button" disabled={busy} onClick={refresh}>
          Refresh
        </button>
      </AdministrationPageHeader>
      {error ? (
        <ICState error message={error} retry={refresh} />
      ) : !data ? (
        <ICAccountsSkeleton variant="form" sections={3} />
      ) : (
        <>
          <div className="employee-stats">
            {[
              ["Total Roles", data.stats.totalRoles, FaShieldAlt],
              ["Total Employees", data.stats.totalEmployees, FaUsers],
              ["Assigned Employees", data.stats.assignedEmployees, FaUserCheck],
              [
                "Unassigned Employees",
                data.stats.unassignedEmployees,
                FaUserTimes,
              ],
            ].map(([label, value, Icon], index) => (
              <div
                key={label}
                style={{
                  "--administration-accent": [
                    "#0a938a",
                    "#0b5260",
                    "#16865d",
                    "#a87516",
                  ][index],
                }}
              >
                <div>
                  <span>{label}</span>
                  <Icon />
                </div>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <p className="employee-help">
            Key Account access is controlled by the registered permissions below
            and is restricted to the employee's own orders. Dashboard View
            permits a read-only company order overview. Ownership does not grant
            Traffic or Management Approval authority.
          </p>
          <div
            className="employee-tabs"
            role="tablist"
            aria-label="Roles and permissions"
          >
            {[
              "Role Management",
              "Employee Assignment",
              "Permission Matrix",
            ].map((title, index) => (
              <button
                role="tab"
                aria-selected={tab === index}
                aria-controls="roles-panel"
                id={"roles-tab-" + index}
                className={tab === index ? "selected" : ""}
                key={title}
                disabled={busy || (index === 1 && !allowed("assign"))}
                onClick={() => {
                  if (confirmDiscard()) {
                    setTab(index);
                    setMatrix(null);
                  }
                }}
              >
                {title}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id="roles-panel"
            aria-labelledby={"roles-tab-" + tab}
          >
            {tab === 0 && (
              <>
                <div className="employee-filters">
                  <label>
                    Search Roles
                    <input
                      placeholder="Role name or description"
                      value={roleSearch}
                      onChange={(event) => setRoleSearch(event.target.value)}
                    />
                  </label>
                </div>
                <div className="employee-table-wrap">
                  <table className="employee-table">
                    <thead>
                      <tr>
                        <th>Role</th>
                        <th>Description</th>
                        <th>Status</th>
                        <th>Assigned Employees</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRoles.map((role) => (
                        <tr key={role.id}>
                          <td>{role.name}</td>
                          <td>{role.description || "—"}</td>
                          <td>
                            <span
                              className={
                                "employee-status " + role.status.toLowerCase()
                              }
                            >
                              {role.status}
                            </span>
                          </td>
                          <td>{role.assignedEmployees}</td>
                          <td>
                            <div className="employee-row-actions">
                              <button
                                onClick={() =>
                                  setDialog({ role, mode: "view" })
                                }
                              >
                                View
                              </button>
                              <button disabled={!allowed("edit")}
                                onClick={() =>
                                  setDialog({ role, mode: "edit" })
                                }
                              >
                                Edit
                              </button>
                              <button disabled={!allowed("add")}
                                onClick={() =>
                                  setDialog({ role, mode: "duplicate" })
                                }
                              >
                                Duplicate
                              </button>
                              <button
                                onClick={() => {
                                  chooseRole(role.id);
                                  setTab(2);
                                }}
                              >
                                Permissions
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!visibleRoles.length && (
                    <ICState message="No matching roles. Create a custom role to begin." />
                  )}
                </div>
              </>
            )}
            {tab === 1 && (
              <>
                <div className="employee-filters">
                  <label>
                    Search Employees
                    <input
                      value={filters.search}
                      placeholder="Code, name or designation"
                      onChange={(event) =>
                        setFilters((previous) => ({
                          ...previous,
                          search: event.target.value,
                          page: 1,
                        }))
                      }
                    />
                  </label>
                  <label>
                    Assigned Role
                    <select
                      value={filters.role}
                      onChange={(event) =>
                        setFilters((previous) => ({
                          ...previous,
                          role: event.target.value,
                          page: 1,
                        }))
                      }
                    >
                      <option value="">All Roles</option>
                      <option value="unassigned">Unassigned</option>
                      {roles.map((role) => (
                        <option key={role.id} value={role.id}>
                          {role.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Account Status
                    <select
                      value={filters.accountStatus}
                      onChange={(event) =>
                        setFilters((previous) => ({
                          ...previous,
                          accountStatus: event.target.value,
                          page: 1,
                        }))
                      }
                    >
                      <option value="">All Accounts</option>
                      <option>Active</option>
                      <option>Inactive</option>
                    </select>
                  </label>
                  <label>
                    Assign / Change Role
                    <select
                      value={targetRole}
                      disabled={busy}
                      onChange={(event) => setTargetRole(event.target.value)}
                    >
                      <option value="">Choose role</option>
                      {roles
                        .filter((role) => role.status === "Active")
                        .map((role) => (
                          <option key={role.id} value={role.id}>
                            {role.name}
                          </option>
                        ))}
                      <option value="remove">Remove Role</option>
                    </select>
                  </label>
                  <button
                    className="employee-button primary"
                    disabled={!allowed("assign") || busy || !targetRole || !selected.length}
                    onClick={() => assign(selectedEmployees)}
                  >
                    Apply to Selected ({selected.length})
                  </button>
                </div>
                {employeeError ? (
                  <ICState
                    error
                    message={employeeError}
                    retry={() => setRevision((value) => value + 1)}
                  />
                ) : (
                  <div className="employee-table-wrap">
                    <table className="employee-table">
                      <thead>
                        <tr>
                          <th>
                            <input
                              type="checkbox"
                              aria-label="Select employees on this page"
                              disabled={!employeeData || busy}
                              checked={
                                Boolean(employeeData?.employees.length) &&
                                selected.length ===
                                  employeeData.employees.length
                              }
                              onChange={(event) =>
                                setSelected(
                                  event.target.checked
                                    ? employeeData.employees.map(
                                        (employee) => employee.id,
                                      )
                                    : [],
                                )
                              }
                            />
                          </th>
                          <th>Employee Code</th>
                          <th>Name</th>
                          <th>Designation</th>
                          <th>Assigned Role</th>
                          <th>Credentials</th>
                          <th>Account</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {!employeeData ? (
                          <ICAccountsSkeleton
                            variant="rows"
                            columns={8}
                            rows={5}
                          />
                        ) : (
                          employeeData.employees.map((employee) => (
                            <tr key={employee.id}>
                              <td>
                                <input
                                  type="checkbox"
                                  aria-label={"Select " + employee.employeeCode}
                                  disabled={busy}
                                  checked={selected.includes(employee.id)}
                                  onChange={(event) =>
                                    setSelected((previous) =>
                                      event.target.checked
                                        ? [...previous, employee.id]
                                        : previous.filter(
                                            (id) => id !== employee.id,
                                          ),
                                    )
                                  }
                                />
                              </td>
                              <td>{employee.employeeCode}</td>
                              <td>{employee.employeeName}</td>
                              <td>{employee.designation}</td>
                              <td>
                                {employee.roleName}
                                {employee.roleStatus === "Inactive"
                                  ? " (Inactive)"
                                  : ""}
                              </td>
                              <td>{employee.credentialStatus}</td>
                              <td>{employee.accountStatus}</td>
                              <td>
                                <div className="employee-row-actions">
                                  <button
                                    disabled={!allowed("assign") || busy || !targetRole}
                                    onClick={() => assign([employee])}
                                  >
                                    {targetRole === "remove"
                                      ? "Remove Role"
                                      : "Apply Role"}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                    {employeeData && !employeeData.total && (
                      <ICState message="No matching employees." />
                    )}
                  </div>
                )}
                {employeeData && (
                  <div className="employee-pagination">
                    <span>
                      {employeeData.total} employees · Page {employeeData.page}{" "}
                      of{" "}
                      {Math.max(
                        1,
                        Math.ceil(employeeData.total / employeeData.limit),
                      )}
                    </span>
                    <div>
                      <button
                        className="employee-button"
                        disabled={busy || filters.page <= 1}
                        onClick={() =>
                          setFilters((previous) => ({
                            ...previous,
                            page: previous.page - 1,
                          }))
                        }
                      >
                        Previous
                      </button>
                      <button
                        className="employee-button"
                        disabled={
                          busy ||
                          filters.page * employeeData.limit >=
                            employeeData.total
                        }
                        onClick={() =>
                          setFilters((previous) => ({
                            ...previous,
                            page: previous.page + 1,
                          }))
                        }
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
            {tab === 2 && (
              <>
                <div className="employee-filters">
                  <label>
                    Select Role
                    <select
                      disabled={busy}
                      value={matrix?.id || ""}
                      onChange={(event) => chooseRole(event.target.value)}
                    >
                      <option value="">Choose a role</option>
                      {roles.map((role) => (
                        <option key={role.id} value={role.id}>
                          {role.name} ({role.status})
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="employee-button primary"
                    disabled={!allowed("edit") || busy || !matrix || !dirty}
                    onClick={savePermissions}
                  >
                    {busy ? (
                      <ICButtonBusy label="Saving…" />
                    ) : (
                      "Save Permissions"
                    )}
                  </button>
                </div>
                {!matrix ? (
                  <ICState message="Select an existing role to configure its permissions." />
                ) : (
                  <div className="employee-table-wrap">
                    <table className="employee-table">
                      <thead>
                        <tr>
                          <th>Module / Submodule</th>
                          <th>Supported Permissions</th>
                          <th>Module Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {registry.map((module) => (
                          <tr key={module.key}>
                            <td>
                              {module.parent ? "↳ " : ""}
                              {module.name}
                            </td>
                            <td>
                              <div className="roles-permission-options">
                                {module.actions.map((action) => (
                                  <label key={action.key}>
                                    <input
                                      type="checkbox"
                                      disabled={busy || !allowed("edit")}
                                      checked={matrix.permissions.includes(
                                        module.key + "." + action.key,
                                      )}
                                      onChange={(event) =>
                                        selectPermissions(
                                          module,
                                          action.key,
                                          event.target.checked,
                                        )
                                      }
                                    />
                                    {action.name}
                                  </label>
                                ))}
                              </div>
                            </td>
                            <td>
                              <div className="employee-row-actions">
                                <button
                                  disabled={busy}
                                  onClick={() =>
                                    selectPermissions(module, "all", true)
                                  }
                                >
                                  Select All
                                </button>
                                <button
                                  disabled={busy}
                                  onClick={() =>
                                    selectPermissions(module, "all", false)
                                  }
                                >
                                  Clear
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
      {dialog && (
        <RoleForm
          role={dialog.role}
          mode={dialog.mode}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            setRevision((value) => value + 1);
            notify("success", "Role saved.");
          }}
        />
      )}
    </section>
  );
}
