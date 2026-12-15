import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  FaDownload,
  FaEye,
  FaFileImport,
  FaPlus,
  FaUsers,
} from "react-icons/fa";
import { useEmployeeAction } from "./administrationAccess";
import {
  documentTypes,
  editableEmployeeFields,
  employeePayload,
  employeeTabs,
  readEmployeeWorkbook,
  downloadEmployeeTemplate,
} from "./employeeData";
import { hrEmployeeApi } from "./hrEmployeeApi";
import { EmployeeDialog } from "./EmployeeLogin";
import { AdministrationPageHeader } from "./Administration";
import ICAccountsSkeleton, {
  ICButtonBusy,
  ICState,
} from "../icaccounts/ICAccountsSkeleton";
import "../css/sidebar.css";
import "../icaccounts/icaccountstoast.css";
import "./employee.css";

const errorMessage = (error) =>
  error.response?.data?.message ||
  error.message ||
  "Unable to complete the HR request.";
const defaultDraft = () =>
  Object.fromEntries(editableEmployeeFields.map((field) => [field, ""]));
const initialEmployee = () => ({
  ...defaultDraft(),
  employeeCode: "",
  employeeName: "",
  notApplicableFields: [],
  documents: [],
});
const formatSize = (value) => {
  const size = Number(value) || 0;
  return size < 1024 * 1024
    ? Math.max(1, Math.round(size / 1024)) + " KB"
    : (size / (1024 * 1024)).toFixed(1) + " MB";
};

function EmployeeEditor({
  employee,
  documents: initialDocuments = [],
  readOnly,
  allowed,
  onClose,
  onSaved,
}) {
  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(() => ({
    ...defaultDraft(),
    ...Object.fromEntries(
      editableEmployeeFields.map((field) => [
        field,
        employee?.[field] ?? "",
      ]),
    ),
  }));
  const [notApplicable, setNotApplicable] = useState(
    () => employee?.notApplicableFields || [],
  );
  const [documents, setDocuments] = useState(initialDocuments);
  const [documentType, setDocumentType] = useState(documentTypes[0][0]);
  const fileInput = useRef(null);
  const isDocumentTab = tab === employeeTabs.length;
  const activeTab = employeeTabs[tab];
  const close = () => {
    if (!busy) onClose();
  };

  async function save(event) {
    event.preventDefault();
    if (busy || readOnly || !allowed(employee?.id ? "edit" : "add")) return;
    if (
      !["employeeCode", "employeeName"].every((field) =>
        String(draft[field] || "").trim(),
      )
    ) {
      setError("Employee Code and Employee Name are required.");
      setTab(0);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const payload = employeePayload(
        draft,
        employee?.version,
        notApplicable,
      );
      if (employee?.id) await hrEmployeeApi.put("/" + employee.id, payload);
      else await hrEmployeeApi.post("/records", payload);
      onSaved();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function uploadDocument(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || busy) return;
    if (!employee?.id) {
      setError("Save the employee before uploading documents.");
      return;
    }
    if (!allowed("upload")) {
      setError("HR document upload permission is required.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Employee documents must be 10 MB or smaller.");
      return;
    }
    const body = new FormData();
    body.append("documentType", documentType);
    body.append("file", file);
    setBusy(true);
    setError("");
    try {
      const response = await hrEmployeeApi.post(
        "/" + employee.id + "/documents",
        body,
      );
      setDocuments((current) => [response.data.document, ...current]);
      setNotApplicable((current) =>
        current.filter((value) => value !== "document:" + documentType),
      );
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function downloadDocument(document) {
    if (!allowed("download")) {
      setError("HR document download permission is required.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await hrEmployeeApi.get(
        "/" + employee.id + "/documents/" + document.id,
        { responseType: "blob" },
      );
      const url = URL.createObjectURL(response.data);
      const link = window.document.createElement("a");
      link.href = url;
      link.download = document.filename || document.label || "employee-document";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  function toggleNotApplicable(field) {
    setNotApplicable((current) => {
      const next = new Set(current);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return [...next];
    });
    if (!field.startsWith("document:"))
      setDraft((current) => ({ ...current, [field]: "" }));
  }

  const title = readOnly
    ? "View Employee"
    : employee?.id
      ? "Edit Employee"
      : "Add Employee";
  return (
    <EmployeeDialog
      title={title}
      section="HUMAN RESOURCES"
      busy={busy}
      onClose={close}
      footer={
        <>
          <button
            type="button"
            className="logout-confirm-cancel"
            disabled={busy}
            onClick={close}
          >
            {readOnly ? "Close" : "Cancel"}
          </button>
          {!readOnly && (
            <button
              type="submit"
              form="hr-employee-form"
              className="logout-confirm-submit"
              disabled={
                busy || !allowed(employee?.id ? "edit" : "add")
              }
            >
              {busy ? <ICButtonBusy label="Saving..." /> : "Save Employee"}
            </button>
          )}
        </>
      }
    >
      <p className="employee-notice">
        Employee Code and Employee Name are required. Other profile details and
        documents are optional. Creating an employee does not create login
        credentials, activate an account, or assign permissions.
      </p>
      <div className="employee-tabs" role="tablist" aria-label="HR employee information">
        {[...employeeTabs.map((item) => item.title), "Documents"].map(
          (title, index) => (
            <button
              key={title}
              type="button"
              role="tab"
              id={"hr-employee-tab-" + index}
              aria-selected={tab === index}
              aria-controls="hr-employee-tab-panel"
              className={tab === index ? "selected" : ""}
              onClick={() => setTab(index)}
            >
              {title}
            </button>
          ),
        )}
      </div>
      {error && (
        <p className="employee-error" role="alert">
          {error}
        </p>
      )}
      <form id="hr-employee-form" onSubmit={save} noValidate>
        <div
          role="tabpanel"
          id="hr-employee-tab-panel"
          aria-labelledby={"hr-employee-tab-" + tab}
        >
          {!isDocumentTab ? (
            <div className="employee-fields">
              {activeTab.fields.map((field) => {
                const isNotApplicable = notApplicable.includes(field.key);
                const value = draft[field.key] ?? "";
                const maxLength =
                  field.key === "employeeCode"
                    ? 40
                    : field.key === "employeeName"
                      ? 160
                      : field.key === "designation"
                        ? 120
                        : ["officialEmail", "personalEmail"].includes(field.key)
                          ? 254
                          : field.key === "remarks"
                            ? 2000
                            : field.private
                              ? 500
                              : 200;
                const options = field.options
                  ? [...new Set([...(value ? [value] : []), ...field.options])]
                  : null;
                return (
                  <div
                    className={
                      "employee-field" +
                      (field.type === "textarea" ? " wide" : "")
                    }
                    key={field.key}
                  >
                    <div className="employee-field-heading">
                      <label htmlFor={"hr-employee-" + field.key}>
                        {field.label}
                        {field.required ? " *" : ""}
                      </label>
                      {!field.required && (
                        <label className="employee-not-applicable">
                          <input
                            type="checkbox"
                            checked={isNotApplicable}
                            disabled={readOnly || busy}
                            onChange={() => toggleNotApplicable(field.key)}
                          />
                          N/A
                        </label>
                      )}
                    </div>
                    {field.type === "textarea" ? (
                      <textarea
                        id={"hr-employee-" + field.key}
                        rows={3}
                        value={value}
                        disabled={readOnly || busy || isNotApplicable}
                        maxLength={maxLength}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            [field.key]: event.target.value,
                          }))
                        }
                      />
                    ) : options ? (
                      <select
                        id={"hr-employee-" + field.key}
                        value={value}
                        disabled={readOnly || busy || isNotApplicable}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            [field.key]: event.target.value,
                          }))
                        }
                      >
                        <option value="">Select</option>
                        {options.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={"hr-employee-" + field.key}
                        type={field.type || "text"}
                        value={value}
                        disabled={readOnly || busy || isNotApplicable}
                        aria-required={Boolean(field.required)}
                        maxLength={maxLength}
                        min={field.type === "number" ? 0 : undefined}
                        max={field.max}
                        step={field.type === "number" ? "any" : undefined}
                        autoComplete="off"
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            [field.key]: event.target.value,
                          }))
                        }
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="hr-employee-documents">
              {!employee?.id ? (
                <p className="employee-notice">
                  Save the employee profile before uploading documents.
                </p>
              ) : (
                <>
                  {!readOnly && allowed("upload") && (
                    <div className="employee-filters hr-employee-upload">
                      <label>
                        Document type
                        <select
                          value={documentType}
                          disabled={busy}
                          onChange={(event) =>
                            setDocumentType(event.target.value)
                          }
                        >
                          {documentTypes.map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="employee-button primary"
                        disabled={busy}
                        onClick={() => fileInput.current?.click()}
                      >
                        Upload Document
                      </button>
                      <input
                        ref={fileInput}
                        type="file"
                        accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"
                        hidden
                        onChange={uploadDocument}
                      />
                    </div>
                  )}
                  <div className="hr-employee-na-list">
                    {documentTypes.map(([type, label]) => {
                      const key = "document:" + type;
                      return (
                        <label key={type}>
                          <input
                            type="checkbox"
                            checked={notApplicable.includes(key)}
                            disabled={readOnly || busy}
                            onChange={() => toggleNotApplicable(key)}
                          />
                          {label} not applicable
                        </label>
                      );
                    })}
                  </div>
                  <div className="employee-table-wrap">
                    <table className="employee-table">
                      <thead>
                        <tr>
                          <th>Document</th>
                          <th>File</th>
                          <th>Size</th>
                          <th>Uploaded</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {!documents.length ? (
                          <tr>
                            <td colSpan={5}>No documents have been uploaded.</td>
                          </tr>
                        ) : (
                          documents.map((document) => (
                            <tr key={document.id}>
                              <td>{document.label}</td>
                              <td>{document.filename}</td>
                              <td>{formatSize(document.size)}</td>
                              <td>
                                {document.uploadedAt
                                  ? new Date(document.uploadedAt).toLocaleDateString()
                                  : "—"}
                              </td>
                              <td>
                                {allowed("download") && (
                                  <button
                                    type="button"
                                    className="employee-button"
                                    disabled={busy}
                                    onClick={() => downloadDocument(document)}
                                  >
                                    <FaDownload /> Download
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </form>
    </EmployeeDialog>
  );
}

export default function EmployeeMaster() {
  const allowed = useEmployeeAction("humanResources.employeeManagement");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [filters, setFilters] = useState({
    search: "",
    department: "",
    designation: "",
    branchOffice: "",
    siteLocation: "",
    employmentType: "",
    employmentStatus: "",
    completion: "",
    page: 1,
  });
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState(null);
  const [preview, setPreview] = useState(null);
  const [toast, setToast] = useState(null);
  const fileInput = useRef(null);
  const notify = (type, message) => setToast({ type, message });
  const refresh = () => setRevision((value) => value + 1);
  const rows = data?.employees || [];

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setLoadError("");
      hrEmployeeApi
        .get("/", { params: filters, signal: controller.signal })
        .then((response) => setData(response.data))
        .catch((error) => {
          if (error.code !== "ERR_CANCELED")
            setLoadError(errorMessage(error));
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [filters, revision]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function openEmployee(employee, readOnly) {
    if (!employee) {
      setEditor({ employee: initialEmployee(), readOnly: false });
      return;
    }
    setBusy(true);
    try {
      const response = await hrEmployeeApi.get("/" + employee.id);
      setEditor({ ...response.data, readOnly });
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function importFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || busy || !allowed("import")) return;
    setBusy(true);
    try {
      const rows = await readEmployeeWorkbook(file);
      const response = await hrEmployeeApi.post("/import/preview", { rows });
      setPreview(response.data);
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function confirmImport() {
    if (busy || !preview?.ready?.length || !allowed("import")) return;
    setBusy(true);
    try {
      const response = await hrEmployeeApi.post("/import/confirm", {
        rows: preview.ready,
        previewToken: preview.previewToken,
      });
      setPreview(null);
      notify(
        "success",
        response.data.imported +
          " employees imported; " +
          response.data.skipped +
          " existing records preserved.",
      );
      refresh();
    } catch (error) {
      notify("error", errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function changeFilter(field, value) {
    setFilters((current) => ({ ...current, [field]: value, page: 1 }));
  }

  const stats = [
    ["Total Employees", "totalEmployees", "#0b5260"],
    ["Active Employees", "activeEmployees", "#29b486"],
    ["Incomplete Profiles", "incompleteProfiles", "#d7a542"],
    ["Exited / Resigned", "exitedEmployees", "#dd7b8e"],
  ];
  const notification = toast ? (
    <div
      className={"ica-toast ica-toast-" + toast.type}
      role={toast.type === "error" ? "alert" : "status"}
    >
      <span className="ica-toast-icon" aria-hidden="true">
        {toast.type === "error" ? "!" : "✓"}
      </span>
      <div className="ica-toast-content">
        <strong>{toast.type === "error" ? "Action Failed" : "Success"}</strong>
        <span>{toast.message}</span>
      </div>
      <button
        className="ica-toast-close"
        aria-label="Close notification"
        onClick={() => setToast(null)}
      >
        ×
      </button>
    </div>
  ) : null;

  return (
    <section
      className="content administration-page employee-page hr-employee-page"
      aria-busy={busy || loading}
    >
      <AdministrationPageHeader
        title="Employee Master"
        description="ADMINISTRATION · HUMAN RESOURCES"
      >
        {allowed("add") && (
          <button
            className="employee-button primary"
            disabled={busy}
            onClick={() => openEmployee(null)}
          >
            <FaPlus /> Add Employee
          </button>
        )}
        {allowed("import") && (
          <>
            <button
              className="employee-button"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              <FaFileImport /> Import Excel
            </button>
            <input
              ref={fileInput}
              type="file"
              accept=".xlsx,.xls"
              hidden
              onChange={importFile}
            />
            <button
              className="employee-button"
              disabled={busy}
              onClick={() =>
                downloadEmployeeTemplate().catch((error) =>
                  notify("error", errorMessage(error)),
                )
              }
            >
              <FaDownload /> Download Template
            </button>
          </>
        )}
        <button
          className="employee-button"
          disabled={busy || loading}
          onClick={refresh}
        >
          {loading ? <ICButtonBusy label="Refreshing..." /> : "Refresh"}
        </button>
      </AdministrationPageHeader>

      <div className="employee-stats">
        {stats.map(([label, key, accent]) => (
          <div key={key} style={{ "--administration-accent": accent }}>
            <div>
              <span>{label}</span>
              <FaUsers aria-hidden="true" />
            </div>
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
            placeholder="Employee code, name, department or designation"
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
            {data?.departments?.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          Designation
          <select
            value={filters.designation}
            onChange={(event) => changeFilter("designation", event.target.value)}
          >
            <option value="">All designations</option>
            {data?.designations?.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          Branch / Office
          <select
            value={filters.branchOffice}
            onChange={(event) => changeFilter("branchOffice", event.target.value)}
          >
            <option value="">All branches</option>
            {data?.branches?.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          Site
          <select
            value={filters.siteLocation}
            onChange={(event) => changeFilter("siteLocation", event.target.value)}
          >
            <option value="">All sites</option>
            {data?.sites?.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          Employment Type
          <select
            value={filters.employmentType}
            onChange={(event) => changeFilter("employmentType", event.target.value)}
          >
            <option value="">All types</option>
            {data?.employmentTypes?.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          Employment Status
          <select
            value={filters.employmentStatus}
            onChange={(event) =>
              changeFilter("employmentStatus", event.target.value)
            }
          >
            <option value="">All statuses</option>
            {data?.employmentStatuses?.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          Profile Completion
          <select
            value={filters.completion}
            onChange={(event) => changeFilter("completion", event.target.value)}
          >
            <option value="">All profiles</option>
            <option value="complete">Complete</option>
            <option value="incomplete">Incomplete</option>
          </select>
        </label>
      </div>

      <div className="employee-table-wrap">
        <table className="employee-table">
          <thead>
            <tr>
              <th>Employee Code</th>
              <th>Employee Name</th>
              <th>Department</th>
              <th>Designation</th>
              <th>Employment Status</th>
              <th>Profile</th>
              <th>Documents</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <ICAccountsSkeleton variant="rows" columns={8} rows={5} />
            ) : loadError ? (
              <tr>
                <td colSpan={8}>
                  <ICState error message={loadError} retry={refresh} />
                </td>
              </tr>
            ) : !rows.length ? (
              <tr>
                <td colSpan={8}>
                  <ICState message="No employees found." />
                </td>
              </tr>
            ) : (
              rows.map((employee) => (
                <tr key={employee.id}>
                  <td>{employee.employeeCode}</td>
                  <td>{employee.employeeName}</td>
                  <td>{employee.department || "—"}</td>
                  <td>{employee.designation || "—"}</td>
                  <td>
                    <span
                      className={
                        "employee-status " +
                        (["Active", "Probation"].includes(employee.employmentStatus)
                          ? "active"
                          : ["Exited", "Resigned", "Terminated"].includes(employee.employmentStatus)
                            ? "inactive"
                            : "pending")
                      }
                    >
                      {employee.employmentStatus || "Not set"}
                    </span>
                  </td>
                  <td>
                    <div className="hr-profile-progress">
                      <span>{employee.profileCompletion}%</span>
                      <progress
                        max="100"
                        value={employee.profileCompletion}
                        aria-label={
                          employee.employeeName +
                          " profile " +
                          employee.profileCompletion +
                          " percent complete"
                        }
                      />
                    </div>
                  </td>
                  <td>{employee.documentCount}</td>
                  <td>
                    <div className="employee-row-actions">
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={"View " + employee.employeeCode}
                        title="View Employee"
                        onClick={() => openEmployee(employee, true)}
                      >
                        <FaEye />
                      </button>
                      {allowed("edit") && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => openEmployee(employee, false)}
                        >
                          Edit
                        </button>
                      )}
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
            ? data.total +
              " matching employees · page " +
              data.page +
              " · " +
              data.limit +
              " per page"
            : "Loading employee counts..."}
        </span>
        <div>
          <button
            className="employee-button"
            disabled={busy || loading || filters.page <= 1}
            onClick={() =>
              setFilters((current) => ({ ...current, page: current.page - 1 }))
            }
          >
            Previous
          </button>
          <button
            className="employee-button"
            disabled={
              busy ||
              loading ||
              !data ||
              filters.page * data.limit >= data.total
            }
            onClick={() =>
              setFilters((current) => ({ ...current, page: current.page + 1 }))
            }
          >
            Next
          </button>
        </div>
      </footer>

      {editor && (
        <EmployeeEditor
          key={editor.employee.id || "new"}
          employee={editor.employee}
          documents={editor.documents}
          readOnly={editor.readOnly}
          allowed={allowed}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            notify("success", "Employee profile saved.");
            refresh();
          }}
        />
      )}
      {preview && (
        <EmployeeDialog
          title="Employee Import Preview"
          section="HUMAN RESOURCES"
          busy={busy}
          onClose={() => setPreview(null)}
          footer={
            <>
              <button
                className="logout-confirm-cancel"
                disabled={busy}
                onClick={() => setPreview(null)}
              >
                Cancel
              </button>
              <button
                className="logout-confirm-submit"
                disabled={busy || !preview.ready.length}
                onClick={confirmImport}
              >
                {busy
                  ? "Importing..."
                  : "Confirm Import (" + preview.ready.length + ")"}
              </button>
            </>
          }
        >
          <p className="employee-notice">
            Only Ready rows will be added. Existing employee profiles,
            credentials and permissions are preserved.
          </p>
          <div className="employee-table-wrap">
            <table className="employee-table">
              <thead>
                <tr>
                  <th>Employee Code</th>
                  <th>Name</th>
                  <th>Designation</th>
                  <th>Status</th>
                  <th>Validation</th>
                </tr>
              </thead>
              <tbody>
                {preview.preview.map((row, index) => (
                  <tr key={index}>
                    <td>{row.employeeCode || "—"}</td>
                    <td>{row.employeeName || "—"}</td>
                    <td>{row.designation || "—"}</td>
                    <td>{row.status}</td>
                    <td>{row.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </EmployeeDialog>
      )}
      {notification && createPortal(notification, window.document.body)}
    </section>
  );
}
