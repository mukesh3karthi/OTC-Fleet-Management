import React, { useContext, useEffect, useMemo, useRef, useState } from "react";

import { createPortal } from "react-dom";

import { Navigate, useNavigate, useParams } from "react-router-dom";

import axios from "axios";

import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  LogOut,
  Plus,
  Search,
  Truck,
  Wrench,
  MoreVertical,
  Pencil,
  Trash2,
} from "lucide-react";

import Addvehicles from "./Addvehicles";

import "./vehicledetails.css";
import { EmployeeAccessContext, canEmployeeAction } from "../administration/administrationAccess";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");

const API_URL = `${API_BASE_URL}/api/intercarting`;

const API_OPTIONS = {
  timeout: 60000,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
    "X-Employee-Module": "intercarting.vehicleDetails",
  },
};

const RECORDS_PER_PAGE = 20;

// Release date used for the monthly Released card.
// Change the field names here if your backend stores it differently.
const getReleaseDate = (vehicle) => {
  const raw =
    vehicle?.vehicleOutDate || vehicle?.releasedAt || vehicle?.updatedAt;

  if (!raw) return null;

  const date = new Date(`${String(raw).slice(0, 10)}T00:00:00`);

  return Number.isNaN(date.getTime()) ? null : date;
};

// True only when the date falls in the current calendar month.
// The Released count therefore resets automatically every month.
const isInCurrentMonth = (date) => {
  if (!date) return false;

  const now = new Date();

  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth()
  );
};

const getVehicleId = (vehicle) => {
  const rawId = vehicle?.id ?? vehicle?.vehicleId ?? null;

  if (rawId === null || rawId === undefined || rawId === "") {
    return null;
  }

  const numericId = Number(rawId);

  return Number.isInteger(numericId) && numericId > 0 ? numericId : null;
};

const getVehicleStatus = (vehicle) => {
  const storedStatus = String(vehicle?.status || "")
    .trim()
    .toLowerCase();

  if (
    storedStatus === "maintenance" ||
    storedStatus === "under maintenance" ||
    storedStatus === "undermaintenance"
  ) {
    return "Maintenance";
  }
  if (
    ["under induction", "underinduction", "induction"].includes(storedStatus)
  ) {
    return "Under Induction";
  }
  if (
    storedStatus === "inactive" ||
    storedStatus === "released" ||
    storedStatus === "off duty" ||
    storedStatus === "off-duty"
  ) {
    return "Released";
  }

  if (storedStatus === "active") {
    return "Active";
  }

  return vehicle?.activeStatus === false ? "Released" : "Active";
};

const VehicleModal = ({ children, onClose, disabled }) => {
  const modalRoot = document.getElementById("modal-root");

  if (!modalRoot) {
    console.error('Add <div id="modal-root"></div> to index.html.');

    return null;
  }

  const handleOverlayMouseDown = (event) => {
    if (event.target === event.currentTarget && !disabled) {
      onClose();
    }
  };

  return createPortal(
    <div className="vehicle-modal-overlay" onMouseDown={handleOverlayMouseDown}>
      <div
        className="vehicle-modal-container"
        role="dialog"
        aria-modal="true"
        aria-label="Vehicle details"
      >
        {children}
      </div>
    </div>,
    modalRoot,
  );
};

const ACTION_MENU_WIDTH = 155;
const ACTION_MENU_HEIGHT = 106;
const ACTION_MENU_SPACING = 8;
const SCREEN_PADDING = 10;

const Vehicletable = ({
  vehicles = [],
  currentPage = 1,
  recordsPerPage = 5,
  onEdit,
  onDelete,
  loading = false,
}) => {
  const [selectedVehicle, setSelectedVehicle] = useState(null);

  const [openMenuKey, setOpenMenuKey] = useState(null);

  const [menuPosition, setMenuPosition] = useState({
    top: 0,
    left: 0,
  });

  const menuRef = useRef(null);
  const menuButtonRef = useRef(null);

  const safeCurrentPage = Math.max(Number(currentPage) || 1, 1);

  const safeRecordsPerPage = Math.max(Number(recordsPerPage) || 5, 1);

  const indexOfLast = safeCurrentPage * safeRecordsPerPage;

  const indexOfFirst = indexOfLast - safeRecordsPerPage;

  const currentVehicles = vehicles.slice(indexOfFirst, indexOfLast);

  const getVehicleKey = (vehicle, index) => {
    return String(
      vehicle?._id ??
      vehicle?.id ??
      vehicle?.vehicleId ??
      `${vehicle?.vehicleNumber || "vehicle"}-${indexOfFirst + index}`,
    );
  };

  const getStatusClassName = (status) => {
    switch (status) {
      case "Active":
        return "status-active";

      case "Maintenance":
        return "status-maintenance";

      case "Under Induction":
        return "status-induction";

      default:
        return "status-inactive";
    }
  };

  const formatDate = (dateValue) => {
    if (!dateValue) {
      return "-";
    }

    const normalizedDate = String(dateValue).slice(0, 10);

    const parsedDate = new Date(`${normalizedDate}T00:00:00`);

    if (Number.isNaN(parsedDate.getTime())) {
      return String(dateValue);
    }

    return parsedDate.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  const formatCurrency = (amount) => {
    if (amount === undefined || amount === null || amount === "") {
      return "-";
    }

    const numericAmount = Number(amount);

    if (Number.isNaN(numericAmount)) {
      return String(amount);
    }

    return `₹${numericAmount.toLocaleString("en-IN")}`;
  };

  const closeMenu = () => {
    setOpenMenuKey(null);
    setSelectedVehicle(null);
    menuButtonRef.current = null;
  };

  const calculateMenuPosition = (buttonElement) => {
    const buttonRect = buttonElement.getBoundingClientRect();

    let left = buttonRect.right - ACTION_MENU_WIDTH;

    let top = buttonRect.bottom + ACTION_MENU_SPACING;

    if (left + ACTION_MENU_WIDTH > window.innerWidth - SCREEN_PADDING) {
      left = window.innerWidth - ACTION_MENU_WIDTH - SCREEN_PADDING;
    }

    if (left < SCREEN_PADDING) {
      left = SCREEN_PADDING;
    }

    if (top + ACTION_MENU_HEIGHT > window.innerHeight - SCREEN_PADDING) {
      top = buttonRect.top - ACTION_MENU_HEIGHT - ACTION_MENU_SPACING;
    }

    if (top < SCREEN_PADDING) {
      top = SCREEN_PADDING;
    }

    return {
      top,
      left,
    };
  };

  const handleMenuClick = (event, vehicle, vehicleKey) => {
    event.stopPropagation();

    if (openMenuKey === vehicleKey) {
      closeMenu();
      return;
    }

    menuButtonRef.current = event.currentTarget;

    setSelectedVehicle(vehicle);

    setMenuPosition(calculateMenuPosition(event.currentTarget));

    setOpenMenuKey(vehicleKey);
  };

  useEffect(() => {
    const handleOutsideClick = (event) => {
      const clickedInsideMenu = menuRef.current?.contains(event.target);

      const clickedMenuButton = menuButtonRef.current?.contains(event.target);

      if (!clickedInsideMenu && !clickedMenuButton) {
        closeMenu();
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        closeMenu();
      }
    };

    const handleViewportChange = () => {
      closeMenu();
    };

    document.addEventListener("mousedown", handleOutsideClick);

    document.addEventListener("keydown", handleEscape);

    window.addEventListener("scroll", handleViewportChange, true);

    window.addEventListener("resize", handleViewportChange);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);

      document.removeEventListener("keydown", handleEscape);

      window.removeEventListener("scroll", handleViewportChange, true);

      window.removeEventListener("resize", handleViewportChange);
    };
  }, []);

  useEffect(() => {
    closeMenu();
  }, [safeCurrentPage, vehicles]);

  const handleEdit = () => {
    if (selectedVehicle && typeof onEdit === "function") {
      onEdit(selectedVehicle);
    }

    closeMenu();
  };

  const handleDelete = () => {
    if (!selectedVehicle || typeof onDelete !== "function") {
      closeMenu();
      return;
    }

    const vehicleId = getVehicleId(selectedVehicle);

    if (vehicleId === null) {
      console.error(
        "Vehicle cannot be deleted because its ID is missing.",
        selectedVehicle,
      );

      closeMenu();
      return;
    }

    onDelete(vehicleId);
    closeMenu();
  };

  return (
    <>
      <div className="table-wrapper">
        <table className="vehicle-table">
          <thead>
            <tr>
              <th scope="col">S.No</th>
              <th scope="col">Vehicle No</th>
              <th scope="col">Site Name</th>
              <th scope="col">Customer Name</th>
              <th scope="col">Vehicle Type</th>
              <th scope="col">Transport Provider</th>
              <th scope="col">Diesel Scope</th>
              <th scope="col">Vehicle In Date</th>
              <th scope="col">Vehicle Out Date</th>
              <th scope="col">Driver Name</th>
              <th scope="col">Driver Number</th>
              <th scope="col">Vendor Name</th>
              <th scope="col">Vendor Email</th>
              <th scope="col">Manufacturing Year</th>
              <th scope="col">Hire Amount</th>
              <th scope="col">Remarks</th>
              <th scope="col">Status</th>
              <th scope="col" className="action-header">
                Actions
              </th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={18} className="no-data">
                  <span className="table-loading">Loading vehicles...</span>
                </td>
              </tr>
            ) : currentVehicles.length > 0 ? (
              currentVehicles.map((vehicle, index) => {
                const vehicleKey = getVehicleKey(vehicle, index);

                const vehicleStatus = getVehicleStatus(vehicle);

                return (
                  <tr key={vehicleKey}>
                    <td>{indexOfFirst + index + 1}</td>

                    <td className="vehicle-number-cell">
                      {vehicle.vehicleNumber || "-"}
                    </td>

                    <td>{vehicle.siteName || "-"}</td>
                    <td>{vehicle.customerName || "-"}</td>

                    <td>{vehicle.vehicleType || "-"}</td>

                    <td>{vehicle.transportProvider || "-"}</td>

                    <td>{vehicle.dieselScope || "-"}</td>

                    <td>{formatDate(vehicle.vehicleInDate)}</td>

                    <td>{formatDate(vehicle.vehicleOutDate)}</td>

                    <td>{vehicle.driverName || "-"}</td>

                    <td>{vehicle.driverNumber || "-"}</td>

                    <td>{vehicle.vendorName || "-"}</td>

                    <td>{vehicle.vendorEmail || "-"}</td>

                    <td>{vehicle.manufacturingYear || "-"}</td>

                    <td>{formatCurrency(vehicle.hireAmount)}</td>

                    <td
                      className="vehicle-remarks-cell"
                      title={vehicle.remarks || ""}
                    >
                      {vehicle.remarks || "-"}
                    </td>

                    <td>
                      <span
                        className={`vehicle-status-badge ${getStatusClassName(
                          vehicleStatus,
                        )}`}
                      >
                        {vehicleStatus}
                      </span>
                    </td>

                    <td className="action-cell">
                      {(onEdit || onDelete) && <button
                        ref={openMenuKey === vehicleKey ? menuButtonRef : null}
                        type="button"
                        className={`menu-btn ${openMenuKey === vehicleKey ? "menu-btn-active" : ""
                          }`}
                        aria-label={`Open actions for ${vehicle.vehicleNumber || "vehicle"
                          }`}
                        aria-haspopup="menu"
                        aria-expanded={openMenuKey === vehicleKey}
                        onClick={(event) =>
                          handleMenuClick(event, vehicle, vehicleKey)
                        }
                      >
                        <MoreVertical size={18} aria-hidden="true" />
                      </button>}
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={18} className="no-data">
                  No vehicles found
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {openMenuKey !== null &&
        selectedVehicle &&
        createPortal(
          <div
            ref={menuRef}
            className="action-menu-portal"
            style={{
              top: `${menuPosition.top}px`,
              left: `${menuPosition.left}px`,
            }}
            role="menu"
            aria-label={`Actions for ${selectedVehicle.vehicleNumber || "vehicle"
              }`}
            onMouseDown={(event) => event.stopPropagation()}
          >
            {onEdit && <button type="button" role="menuitem" onClick={handleEdit}>
              <Pencil size={17} aria-hidden="true" />

              <span>Edit</span>
            </button>}

            {onDelete && <button
              type="button"
              role="menuitem"
              className="delete-btn"
              onClick={handleDelete}
            >
              <Trash2 size={17} aria-hidden="true" />

              <span>Delete</span>
            </button>}
          </div>,
          document.body,
        )}
    </>
  );
};

const localDateKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

const VehicleDailyReport = ({ onBack, onChangeMode, canExport = true, reportKind = "maintenance", canViewInOut = true, canViewMaintenance = true, canViewAbsent = true }) => {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [site, setSite] = useState("");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const refresh = async () => {
    setBusy(true); setError("");
    try {
      const report = reportKind === "absent" ? "absent" : "maintenance";
      const { data } = await axios.get(`${API_URL}/issues?report=${report}`, {
        ...API_OPTIONS,
        headers: {
          ...API_OPTIONS.headers,
          "X-Employee-Module": `intercarting.${reportKind === "absent" ? "absentReports" : "maintenanceReports"}`,
        },
      });
      setRows(data.issues || []);
    }
    catch (e) { setError(e.response?.data?.message || "Unable to load report."); }
    finally { setBusy(false); }
  };
  useEffect(() => { refresh(); }, [reportKind]);
  const filtered = rows.filter(r => (reportKind === "absent" ? r.type === "Absent" : r.type !== "Absent") && (!type || r.type === type) && (!status || r.status === status) && (!site || r.site === site) && (!from || r.date >= from) && (!to || r.date <= to) && [r.vehicleNumber, r.transporter, r.observation, r.remarks].some(x => String(x || "").toLowerCase().includes(query.toLowerCase())));
  const headers = ["Sl No", "Open Date", "Site", "Veh No", "Transporter", "Issue Type", "Open Remarks", "Status", "Close Date", "Close Remarks"];
  const formatIssueDate = (value) => {
    if (!value || value === "-") return "-";
    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T| )/);
    return match ? `${match[3]}-${match[2]}-${match[1]}` : value;
  };
  const values = (r, i) => [i + 1, formatIssueDate(r.date), r.site, r.vehicleNumber, r.transporter, r.type, r.observation, r.status, formatIssueDate(r.closingDate), r.remarks];
  const download = () => {
    const escapeCell = v => { let s = String(v ?? ""); if (/^[=+@-]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const blob = new Blob(["\uFEFF" + [headers, ...filtered.map(values)].map(r => r.map(escapeCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "Intercarting-Issue-Report.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <main className="vehicle-page inout-page vehicle-daily-report issue-register">
    <div className="vehicle-breadcrumb">Fleet Management / Intercarting / {reportKind === "absent" ? "Absent" : "Maintenance"} Reports</div>
    <header className="vehicle-header inout-page-header"><div className="vehicle-title-section"><button className="vehicle-back-button" onClick={onBack}><ArrowLeft size={20} /></button><div><h1>{reportKind === "absent" ? "Absent" : "Maintenance"} Report</h1><p className="vehicle-header-subtitle">Intercarting vehicle issue register</p></div></div><div className="vehicle-header-actions"><select value={reportKind === "absent" ? "absent" : "issues"} onChange={e => onChangeMode(e.target.value)}>{canViewMaintenance && <option value="issues">Maintenance</option>}{canViewAbsent && <option value="absent">Absent</option>}{canViewInOut && <option value="inout">In &amp; Out</option>}</select><button className="inout-refresh-btn" onClick={refresh} disabled={busy}>Refresh</button>{canExport && <button className="register-btn" onClick={download}>Download CSV</button>}</div></header>
    <div className="issue-filters"><label>From<input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label><label>To<input type="date" value={to} onChange={e => setTo(e.target.value)} /></label><label>Site<select value={site} onChange={e => setSite(e.target.value)}><option value="">All sites</option>{[...new Set(rows.map(r => r.site).filter(Boolean))].sort().map(s => <option key={s}>{s}</option>)}</select></label><label>Issue<select value={type} onChange={e => setType(e.target.value)}><option value="">All types</option><option>Absent</option><option>Maintenance</option></select></label><label>Status<select value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option><option>Open</option><option>Closed</option></select></label><label>Search<input value={query} onChange={e => setQuery(e.target.value)} placeholder="Vehicle, transporter, remarks" /></label></div>
    {error && <div className="vehicle-page-error">{error}</div>}
    <div className="issue-sheet"><table><thead><tr><th colSpan={10} className="issue-sheet-title">Intercarting Vehicle Breakdown &amp; Absent Reports</th></tr><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{busy ? <tr><td colSpan={10}>Loading...</td></tr> : !filtered.length ? <tr><td colSpan={10}>No records found</td></tr> : filtered.map((r, i) => <tr key={`${r.vehicleId}-${r.key}`}>{values(r, i).map((v, k) => <td key={k} className={k === 7 ? (r.status === "Closed" ? "issue-closed" : "issue-open") : ""}>{v ?? "-"}</td>)}</tr>)}</tbody></table></div><div className="issue-footer">Showing {filtered.length} of {rows.length} records</div>

  </main>;
};

const Vehicledetails = () => {
  const employee = useContext(EmployeeAccessContext);
  const canAddVehicle =
    !employee || canEmployeeAction(employee, "intercarting.vehicleDetails", "add");
  const canEditVehicle =
    !employee || canEmployeeAction(employee, "intercarting.vehicleDetails", "edit");
  const canDeleteVehicle =
    !employee || canEmployeeAction(employee, "intercarting.vehicleDetails", "delete");
  const canReleaseVehicle =
    !employee || canEmployeeAction(employee, "intercarting.vehicleDetails", "release");
  const canViewDailyLogs =
    !employee ||
    canEmployeeAction(employee, "intercarting.dailyLogs", "view");
  const canViewIssueReports =
    !employee ||
    canEmployeeAction(employee, "intercarting.maintenanceReports", "view") ||
    canEmployeeAction(employee, "intercarting.absentReports", "view");
  const canViewInOutReports = !employee || canEmployeeAction(employee, "intercarting.inOutReports", "view");
  const canViewMaintenanceReports = !employee || canEmployeeAction(employee, "intercarting.maintenanceReports", "view");
  const canViewAbsentReports = !employee || canEmployeeAction(employee, "intercarting.absentReports", "view");
  const canExportIssueReports =
    !employee ||
    canEmployeeAction(employee, "intercarting.maintenanceReports", "export") ||
    canEmployeeAction(employee, "intercarting.absentReports", "export");
  const navigate = useNavigate();

  const [vehicles, setVehicles] = useState([]);

  const [search, setSearch] = useState("");

  const [status, setStatus] = useState("All Status");

  const [currentPage, setCurrentPage] = useState(1);

  const [selectedVehicle, setSelectedVehicle] = useState(null);

  const [openModal, setOpenModal] = useState(false);

  const [showReleased, setShowReleased] = useState(false);
  const [showInOutPage, setShowInOutPage] = useState(false);
  const [reportMode, setReportMode] = useState("");
  const openReport = (mode) => {
    if (
      employee &&
      ((mode === "issues" && !canViewIssueReports) ||
        (mode === "inout" && !canViewDailyLogs))
    )
      return;
    setInOutSearch("");
    setShowInOutPage(mode === "inout");
    setReportMode(mode === "inout" ? "" : mode);
  };
  const [inOutSearch, setInOutSearch] = useState("");

  const [loading, setLoading] = useState(false);

  const [savingVehicle, setSavingVehicle] = useState(false);

  const [deletingVehicleId, setDeletingVehicleId] = useState(null);

  const [restoringVehicleId, setRestoringVehicleId] = useState(null);

  const [pageError, setPageError] = useState("");

  const fetchVehicles = async () => {
    try {
      setLoading(true);
      setPageError("");

      const response = await axios.get(API_URL, API_OPTIONS);

      const vehicleList = Array.isArray(response.data?.vehicles)
        ? response.data.vehicles
        : Array.isArray(response.data?.data)
          ? response.data.data
          : Array.isArray(response.data)
            ? response.data
            : [];

      setVehicles(vehicleList);
    } catch (error) {
      console.error(
        "Fetch vehicles error:",
        error.response?.data || error.message,
      );

      setVehicles([]);

      setPageError(
        error.response?.data?.message ||
        error.message ||
        "Unable to load vehicles.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVehicles();
  }, []);

  useEffect(() => {
    const anyModalOpen = openModal || showReleased;

    if (!anyModalOpen) {
      document.body.classList.remove("modal-open");

      document.documentElement.classList.remove("modal-open");

      return undefined;
    }

    document.body.classList.add("modal-open");

    document.documentElement.classList.add("modal-open");

    const handleEscape = (event) => {
      if (event.key === "Escape" && !savingVehicle) {
        setOpenModal(false);
        setSelectedVehicle(null);
        setShowReleased(false);
      }
    };

    document.addEventListener("keydown", handleEscape);

    return () => {
      document.body.classList.remove("modal-open");

      document.documentElement.classList.remove("modal-open");

      document.removeEventListener("keydown", handleEscape);
    };
  }, [openModal, showReleased, savingVehicle]);

  const openAddVehicleModal = () => {
    if (!canAddVehicle) return;
    setPageError("");
    setSelectedVehicle(null);
    setOpenModal(true);
  };

  const handleEditVehicle = (vehicle) => {
    if (!canEditVehicle) return;
    setPageError("");
    setSelectedVehicle(vehicle);
    setOpenModal(true);
  };

  const closeVehicleModal = () => {
    if (savingVehicle) {
      return;
    }

    setOpenModal(false);
    setSelectedVehicle(null);
  };

  const handleSaveVehicle = async (vehicleData) => {
    if (
      (selectedVehicle && !canEditVehicle) ||
      (!selectedVehicle && !canAddVehicle)
    )
      return;
    if (savingVehicle) {
      return;
    }

    try {
      setSavingVehicle(true);
      setPageError("");

      if (selectedVehicle) {
        const vehicleId = getVehicleId(selectedVehicle);

        if (vehicleId === null || vehicleId === undefined || vehicleId === "") {
          throw new Error("Vehicle ID is missing.");
        }

        await axios.put(`${API_URL}/${vehicleId}`, vehicleData, API_OPTIONS);
      } else {
        await axios.post(API_URL, vehicleData, API_OPTIONS);

        setCurrentPage(1);
      }

      await fetchVehicles();

      setOpenModal(false);
      setSelectedVehicle(null);
    } catch (error) {
      console.error(
        "Save vehicle error:",
        error.response?.data || error.message,
      );

      const message =
        error.response?.data?.message ||
        error.message ||
        "Unable to save vehicle.";

      setPageError(message);

      throw error;
    } finally {
      setSavingVehicle(false);
    }
  };

  const handleDeleteVehicle = async (vehicleId) => {
    if (!canDeleteVehicle) return;
    if (vehicleId === null || vehicleId === undefined || vehicleId === "") {
      setPageError("Vehicle ID is missing.");

      return;
    }

    const confirmed = window.confirm(
      "Are you sure you want to delete this vehicle?",
    );

    if (!confirmed) {
      return;
    }

    try {
      setDeletingVehicleId(vehicleId);

      setPageError("");

      await axios.delete(`${API_URL}/${vehicleId}`, API_OPTIONS);

      await fetchVehicles();
    } catch (error) {
      console.error(
        "Delete vehicle error:",
        error.response?.data || error.message,
      );

      setPageError(
        error.response?.data?.message ||
        error.message ||
        "Unable to delete vehicle.",
      );
    } finally {
      setDeletingVehicleId(null);
    }
  };

  const handleRestoreVehicle = async (vehicle) => {
    if (!canReleaseVehicle) return;
    const vehicleId = getVehicleId(vehicle);

    if (vehicleId === null) {
      setPageError("Vehicle ID is missing. Unable to restore this vehicle.");
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to restore ${vehicle.vehicleNumber || "this vehicle"}?\n\nThe vehicle status will change from Released to Active.`,
    );

    if (!confirmed) return;

    try {
      setRestoringVehicleId(vehicleId);
      setPageError("");

      await axios.put(
        `${API_URL}/${vehicleId}`,
        {
          status: "Active",
          activeStatus: true,
          vehicleOutDate: "",
        },
        API_OPTIONS,
      );

      await fetchVehicles();
      window.alert(`${vehicle.vehicleNumber || "Vehicle"} has been restored to Active status.`);
    } catch (error) {
      console.error(
        "Restore vehicle error:",
        error.response?.data || error.message,
      );

      setPageError(
        error.response?.data?.message ||
        error.message ||
        "Unable to restore vehicle.",
      );
    } finally {
      setRestoringVehicleId(null);
    }
  };

  const normalizedSearch = search.trim().toLowerCase();

  const orderedVehicles = useMemo(() => {
    const sites = new Map();
    vehicles.forEach((vehicle) => {
      const site = String(vehicle.siteName || "").trim().toLowerCase();
      const type = String(vehicle.vehicleType || "").trim().toLowerCase();
      if (!sites.has(site)) sites.set(site, new Map());
      const types = sites.get(site);
      if (!types.has(type)) types.set(type, []);
      types.get(type).push(vehicle);
    });
    return Array.from(sites.values()).flatMap((types) => {
      const groups = new Map();
      types.forEach((records, type) => {
        const numbered = type.match(/^(.*?)(\d+)$/);
        const group = numbered ? "numbered:" + numbered[1].trim() : "type:" + type;
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group).push([type, records]);
      });
      return Array.from(groups.values()).flatMap((group) =>
        group.sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
          .flatMap(([, records]) => records),
      );
    });
  }, [vehicles]);

  const filteredVehicles = useMemo(() => {
    return orderedVehicles.filter((vehicle) => {
      // Released vehicles remain saved, but are hidden from the Asset List.
      const vehicleStatus = getVehicleStatus(vehicle);
      if (vehicleStatus === "Released") return false;

      const searchableValues = [
        vehicle.vehicleNumber,
        vehicle.siteName,
        vehicle.driverName,
        vehicle.driverNumber,
        vehicle.vehicleType,
        vehicle.transportProvider,
        vehicle.vendorName,
        vehicle.vendorEmail,
        vehicle.dieselScope,
        vehicle.manufacturingYear,
      ].map((value) =>
        String(value ?? "")
          .trim()
          .toLowerCase(),
      );

      const matchesSearch =
        !normalizedSearch ||
        searchableValues.some((value) => value.includes(normalizedSearch));

      const matchesStatus = status === "All Status" || vehicleStatus === status;

      return matchesSearch && matchesStatus;
    });
  }, [orderedVehicles, normalizedSearch, status]);

  // Vehicles released in the current calendar month only.
  // Count resets automatically when the month changes.
  const releasedThisMonth = useMemo(
    () =>
      vehicles.filter(
        (vehicle) =>
          getVehicleStatus(vehicle) === "Released" &&
          isInCurrentMonth(getReleaseDate(vehicle)),
      ),
    [vehicles],
  );

  const currentMonthLabel = new Date().toLocaleString("en-IN", {
    month: "long",
    year: "numeric",
  });

  const formatInOutDate = (value) => {
    if (!value) return "-";
    const normalized = String(value).slice(0, 10);
    const parsed = new Date(`${normalized}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return String(value);
    return parsed.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  // Include every inventory record here, including released vehicles.
  // The existing vehicleOutDate / releasedAt fields supply the release date.
  const inOutSiteGroups = useMemo(() => {
    const query = inOutSearch.trim().toLowerCase();
    const matchingVehicles = vehicles.filter((vehicle) => {
      const values = [
        vehicle.siteName,
        vehicle.vehicleNumber,
        vehicle.transportProvider,
        vehicle.vendorName,
        vehicle.vehicleType,
        vehicle.vehicleInDate,
        vehicle.vehicleOutDate,
        vehicle.releasedAt,
      ];
      return (
        !query ||
        values.some((value) =>
          String(value ?? "").toLowerCase().includes(query),
        )
      );
    });

    const grouped = new Map();
    matchingVehicles.forEach((vehicle) => {
      const site = String(vehicle.siteName || "Unassigned Site").trim();
      if (!grouped.has(site)) grouped.set(site, []);
      grouped.get(site).push(vehicle);
    });

    return Array.from(grouped.entries()).sort(([a], [b]) =>
      a.localeCompare(b),
    );
  }, [vehicles, inOutSearch]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, status]);

  const totalRecords = filteredVehicles.length;

  const totalPages = Math.max(1, Math.ceil(totalRecords / RECORDS_PER_PAGE));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const firstVisibleRecord =
    totalRecords === 0 ? 0 : (currentPage - 1) * RECORDS_PER_PAGE + 1;

  const lastVisibleRecord = Math.min(
    currentPage * RECORDS_PER_PAGE,
    totalRecords,
  );

  const statistics = useMemo(
    () => [
      {
        title: "Total Vehicles",
        value: vehicles.length,
        subtitle: "Registered Vehicles",
        icon: <Truck size={24} />,
        className: "blue",
      },
      {
        title: "Active Vehicles",
        value: vehicles.filter(
          (vehicle) => getVehicleStatus(vehicle) === "Active",
        ).length,
        subtitle: "Active Vehicles",
        icon: <CircleCheck size={24} />,
        className: "green",
      },
      {
        title: "Maintenance",
        value: vehicles.filter(
          (vehicle) => getVehicleStatus(vehicle) === "Maintenance",
        ).length,
        subtitle: "Maintenance Vehicles",
        icon: <Wrench size={24} />,
        className: "orange",
      },
      {
        title: "Released",
        value: releasedThisMonth.length,
        subtitle: `Released in ${currentMonthLabel}`,
        icon: <LogOut size={24} />,
        className: "blue",
        onClick: () => setShowReleased(true),
      },
    ],
    [vehicles, releasedThisMonth, currentMonthLabel],
  );

  if (reportMode) {
    return <VehicleDailyReport key={reportMode} mode={reportMode} vehicles={vehicles} loading={loading} error={pageError} refresh={fetchVehicles} onBack={() => setReportMode("")} onChangeMode={openReport} canExport={!employee || canEmployeeAction(employee, `intercarting.${reportMode === "absent" ? "absentReports" : "maintenanceReports"}`, "export")} reportKind={reportMode === "absent" ? "absent" : "maintenance"} canViewInOut={canViewInOutReports} canViewMaintenance={canViewMaintenanceReports} canViewAbsent={canViewAbsentReports} />;
  }
  if (showInOutPage) {
    return (
      <main className="vehicle-page inout-page">
        <div className="vehicle-breadcrumb">
          Fleet Management <span>/</span> Intercarting <span>/</span> In &amp; Out
        </div>

        <header className="vehicle-header inout-page-header">
          <div className="vehicle-title-section">
            <button
              type="button"
              className="vehicle-back-button"
              onClick={() => setShowInOutPage(false)}
              aria-label="Back to inventory"
            >
              <ArrowLeft size={20} />
            </button>
            <div>
              <h1>Vehicle In &amp; Out Register</h1>
              <p className="vehicle-header-subtitle">
                Site-wise vehicle arrival and release details.
              </p>
            </div>
          </div>

          <div className="vehicle-header-actions">
            <select className="daily-report-select" aria-label="Report type" value="inout" onChange={e => openReport(e.target.value)}>{canViewInOutReports && <option value="inout">In &amp; Out</option>}{canViewMaintenanceReports && <option value="issues">Maintenance</option>}{canViewAbsentReports && <option value="absent">Absent</option>}</select>
            <label className="vehicle-search-box">
              <Search size={18} />
              <input
                type="search"
                placeholder="Search site, vehicle or provider..."
                value={inOutSearch}
                onChange={(event) => setInOutSearch(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="inout-refresh-btn"
              onClick={fetchVehicles}
              disabled={loading}
            >
              <span>{loading ? "Refreshing..." : "Refresh"}</span>
            </button>
          </div>
        </header>

        {pageError && (
          <div className="vehicle-page-error" role="alert">
            <span>{pageError}</span>
            <button type="button" onClick={() => setPageError("")}>×</button>
          </div>
        )}

        <section className="inout-summary-row">
          <div className="inout-summary-card">
            <span>Total Vehicles</span>
            <strong>{vehicles.length}</strong>
          </div>
          <div className="inout-summary-card">
            <span>Released Vehicles</span>
            <strong>
              {vehicles.filter((vehicle) => getVehicleStatus(vehicle) === "Released").length}
            </strong>
          </div>
          <div className="inout-summary-card">
            <span>Currently On Site</span>
            <strong>
              {vehicles.filter((vehicle) => getVehicleStatus(vehicle) !== "Released").length}
            </strong>
          </div>
        </section>

        {loading ? (
          <div className="inout-empty-state">Loading vehicle records...</div>
        ) : inOutSiteGroups.length > 0 ? (
          <div className="inout-site-list">
            {inOutSiteGroups.map(([siteName, siteVehicles]) => (
              <section className="inout-site-card" key={siteName}>
                <h2>{siteName}</h2>
                <div className="table-wrapper inout-table-wrapper">
                  <table className="inout-table">
                    <thead>
                      <tr>
                        <th>S.NO</th>
                        <th>Vehicle no</th>
                        <th>Logistics Service provider</th>
                        <th>Type of vehicle</th>
                        <th>Veh reached Date</th>
                        <th>Release Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {siteVehicles.map((vehicle, index) => {
                        const releaseDate =
                          vehicle.vehicleOutDate || vehicle.releasedAt || "";
                        const released = getVehicleStatus(vehicle) === "Released";
                        return (
                          <tr
                            key={
                              vehicle._id ??
                              vehicle.id ??
                              vehicle.vehicleId ??
                              `${siteName}-${vehicle.vehicleNumber}-${index}`
                            }
                          >
                            <td>{index + 1}</td>
                            <td className="inout-vehicle-number">
                              {vehicle.vehicleNumber || "-"}
                            </td>
                            <td>
                              {vehicle.transportProvider || vehicle.vendorName || "-"}
                            </td>
                            <td>{vehicle.vehicleType || "-"}</td>
                            <td>{formatInOutDate(vehicle.vehicleInDate)}</td>
                            <td>
                              {released || releaseDate
                                ? formatInOutDate(releaseDate)
                                : "-"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="inout-empty-state">
            {inOutSearch
              ? "No vehicle records match your search."
              : "No vehicle records available."}
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="vehicle-page">
      <div className="vehicle-breadcrumb">
        Fleet Management
        <span>/</span>
        Inventory
      </div>

      <header className="vehicle-header">
        <div className="vehicle-title-section">
          <button
            type="button"
            className="vehicle-back-button"
            onClick={() => navigate("/intercartingdash/intercarting")}
            aria-label="Back"
          >
            <ArrowLeft size={20} />
          </button>

          <div>
            <h1>Intercarting Vehicle Inventory</h1>

            <p className="vehicle-header-subtitle">
              Manage intercarting vehicles and registration details.
            </p>
          </div>
        </div>

        <div className="vehicle-header-actions">
          <label className="vehicle-search-box">
            <Search size={18} />

            <input
              type="search"
              placeholder="Search vehicle, site or driver..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          {canAddVehicle && <button
            type="button"
            className="register-btn"
            onClick={openAddVehicleModal}
            disabled={loading || savingVehicle}
          >
            <Plus size={18} />

            <span>Add Intercarting Vehicle</span>
          </button>}
          <label className="inout-open-btn vehicle-report-dropdown">
            <LogOut size={17} />
            <select aria-label="Open vehicle report" value="" onChange={e => openReport(e.target.value)}>
              <option value="" disabled hidden>Reports</option>
              {canViewInOutReports && <option value="inout">In &amp; Out</option>}
              {canViewMaintenanceReports && <option value="issues">Maintenance</option>}
              {canViewAbsentReports && <option value="absent">Absent</option>}
            </select>
            <ChevronDown size={14} />
          </label>
        </div>
      </header>

      <section className="vehicle-stats-grid">
        {statistics.map((item) => (
          <article
            className={`vehicle-stat-card ${item.onClick ? "clickable" : ""}`}
            key={item.title}
            onClick={item.onClick}
            role={item.onClick ? "button" : undefined}
            tabIndex={item.onClick ? 0 : undefined}
            onKeyDown={(event) => {
              if (item.onClick && (event.key === "Enter" || event.key === " ")) {
                event.preventDefault();
                item.onClick();
              }
            }}
          >
            <div className="vehicle-stat-content">
              <div>
                <p className="vehicle-stat-title">{item.title}</p>

                <h2>{item.value}</h2>

                <p className="vehicle-stat-subtitle">{item.subtitle}</p>
              </div>

              <div className={`vehicle-stat-icon ${item.className}`}>
                {item.icon}
              </div>
            </div>
          </article>
        ))}
      </section>

      <section className="vehicle-asset-card">
        <div className="vehicle-asset-header">
          <div className="vehicle-asset-left">
            <div>
              <h2>Asset List</h2>
            </div>

            <label className="vehicle-status-filter">
              <select
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="All Status">All Status</option>

                <option value="Active">Active</option>

                <option value="Maintenance">Maintenance</option>
                <option value="Under Induction">Under Induction</option>
              </select>
            </label>
          </div>
        </div>

        {pageError && (
          <div className="vehicle-page-error" role="alert">
            <span>{pageError}</span>

            <button type="button" onClick={() => setPageError("")}>
              ×
            </button>
          </div>
        )}

        <Vehicletable
          vehicles={filteredVehicles}
          currentPage={currentPage}
          recordsPerPage={RECORDS_PER_PAGE}
          onEdit={canEditVehicle ? handleEditVehicle : undefined}
          onDelete={canDeleteVehicle ? handleDeleteVehicle : undefined}
          loading={loading}
          deletingVehicleId={deletingVehicleId}
        />

        <footer className="vehicle-pagination">
          <p>
            Showing <strong>{firstVisibleRecord}</strong>–
            <strong>{lastVisibleRecord}</strong> of{" "}
            <strong>{totalRecords}</strong> vehicles
          </p>

          <div className="vehicle-page-buttons">
            {canReleaseVehicle && <button
              type="button"
              onClick={() => setCurrentPage((page) => Math.max(page - 1, 1))}
              disabled={currentPage === 1}
            >
              <ChevronLeft size={18} />
            </button>}

            {Array.from(
              {
                length: totalPages,
              },
              (_, index) => index + 1,
            ).map((pageNumber) => (
              <button
                type="button"
                key={pageNumber}
                className={currentPage === pageNumber ? "active" : ""}
                onClick={() => setCurrentPage(pageNumber)}
              >
                {pageNumber}
              </button>
            ))}

            <button
              type="button"
              onClick={() =>
                setCurrentPage((page) => Math.min(page + 1, totalPages))
              }
              disabled={currentPage === totalPages}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </footer>
      </section>

      {openModal && (
        <VehicleModal onClose={closeVehicleModal} disabled={savingVehicle}>
          <Addvehicles
            vehicle={selectedVehicle}
            onSave={handleSaveVehicle}
            closeModal={closeVehicleModal}
            saving={savingVehicle}
          />
        </VehicleModal>
      )}

      {showReleased && (
        <VehicleModal onClose={() => setShowReleased(false)}>
          <div className="released-panel">
            <div className="released-panel-header">
              <h2>Released Vehicles – {currentMonthLabel}</h2>

              <button
                type="button"
                aria-label="Close"
                onClick={() => setShowReleased(false)}
              >
                ×
              </button>
            </div>

            <div className="table-wrapper">
              <table className="vehicle-table">
                <thead>
                  <tr>
                    <th scope="col">S.No</th>
                    <th scope="col">Vehicle No</th>
                    <th scope="col">Site Name</th>
                    <th scope="col">Driver Name</th>
                    <th scope="col">Vendor Name</th>
                    <th scope="col">Vehicle In Date</th>
                    <th scope="col">Released On</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {releasedThisMonth.length > 0 ? (
                    releasedThisMonth.map((vehicle, index) => (
                      <tr key={vehicle._id ?? vehicle.id ?? vehicle.vehicleId ?? index}>
                        <td>{index + 1}</td>

                        <td className="vehicle-number-cell">
                          {vehicle.vehicleNumber || "-"}
                        </td>

                        <td>{vehicle.siteName || "-"}</td>

                        <td>{vehicle.driverName || "-"}</td>

                        <td>{vehicle.vendorName || "-"}</td>

                        <td>
                          {vehicle.vehicleInDate
                            ? String(vehicle.vehicleInDate).slice(0, 10)
                            : "-"}
                        </td>

                        <td>
                          {getReleaseDate(vehicle)?.toLocaleDateString(
                            "en-IN",
                            {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            },
                          ) || "-"}
                        </td>

                        <td>
                          {canReleaseVehicle && <button
                            type="button"
                            className="released-restore-btn"
                            onClick={() => handleRestoreVehicle(vehicle)}
                            disabled={restoringVehicleId === getVehicleId(vehicle)}
                          >
                            {restoringVehicleId === getVehicleId(vehicle)
                              ? "Restoring..."
                              : "Restore"}
                          </button>}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8} className="no-data">
                        No vehicles released this month
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </VehicleModal>
      )}
    </main>
  );
};

export default Vehicledetails;

export const IntercartingReports = () => {
  const navigate = useNavigate();
  const { reportType: mode } = useParams();
  const employee = useContext(EmployeeAccessContext);
  const [vehicles, setVehicles] = useState([]);
  const [inOutSearch, setInOutSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const onBack = () => navigate("/intercartingdash");
  const openReport = (nextMode) => {
    if (["inout", "issues", "absent"].includes(nextMode)) {
      setInOutSearch("");
      navigate(`/intercartingdash/reports/${nextMode}`);
    }
  };
  const fetchVehicles = async () => {
    try {
      setLoading(true);
      setPageError("");

      const response = await axios.get(API_URL, { ...API_OPTIONS, headers: { "X-Employee-Module": "intercarting.inOutReports" } });

      const vehicleList = Array.isArray(response.data?.vehicles)
        ? response.data.vehicles
        : Array.isArray(response.data?.data)
          ? response.data.data
          : Array.isArray(response.data)
            ? response.data
            : [];

      setVehicles(vehicleList);
    } catch (error) {
      console.error(
        "Fetch vehicles error:",
        error.response?.data || error.message,
      );

      setVehicles([]);

      setPageError(
        error.response?.data?.message ||
        error.message ||
        "Unable to load vehicles.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (mode === "inout") fetchVehicles();
  }, [mode]);
  const formatInOutDate = (value) => {
    if (!value) return "-";
    const normalized = String(value).slice(0, 10);
    const parsed = new Date(`${normalized}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return String(value);
    return parsed.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  // Include every inventory record here, including released vehicles.
  // The existing vehicleOutDate / releasedAt fields supply the release date.
  const inOutSiteGroups = useMemo(() => {
    const query = inOutSearch.trim().toLowerCase();
    const matchingVehicles = vehicles.filter((vehicle) => {
      const values = [
        vehicle.siteName,
        vehicle.vehicleNumber,
        vehicle.transportProvider,
        vehicle.vendorName,
        vehicle.vehicleType,
        vehicle.vehicleInDate,
        vehicle.vehicleOutDate,
        vehicle.releasedAt,
      ];
      return (
        !query ||
        values.some((value) =>
          String(value ?? "").toLowerCase().includes(query),
        )
      );
    });

    const grouped = new Map();
    matchingVehicles.forEach((vehicle) => {
      const site = String(vehicle.siteName || "Unassigned Site").trim();
      if (!grouped.has(site)) grouped.set(site, []);
      grouped.get(site).push(vehicle);
    });

    return Array.from(grouped.entries()).sort(([a], [b]) =>
      a.localeCompare(b),
    );
  }, [vehicles, inOutSearch]);

  if (mode === "issues" || mode === "absent") {
    const canExport = !employee || canEmployeeAction(employee, `intercarting.${mode === "absent" ? "absentReports" : "maintenanceReports"}`, "export");
    return <VehicleDailyReport key={mode} onBack={onBack} onChangeMode={openReport} canExport={canExport} reportKind={mode === "absent" ? "absent" : "maintenance"} canViewInOut={!employee || canEmployeeAction(employee, "intercarting.inOutReports", "view")} canViewMaintenance={!employee || canEmployeeAction(employee, "intercarting.maintenanceReports", "view")} canViewAbsent={!employee || canEmployeeAction(employee, "intercarting.absentReports", "view")} />;
  }
  if (mode === "inout") {
    return (
      <main className="vehicle-page inout-page">
        <div className="vehicle-breadcrumb">
          Fleet Management <span>/</span> Intercarting <span>/</span> In &amp; Out
        </div>

        <header className="vehicle-header inout-page-header">
          <div className="vehicle-title-section">
            <button
              type="button"
              className="vehicle-back-button"
              onClick={onBack}
              aria-label="Back to dashboard"
            >
              <ArrowLeft size={20} />
            </button>
            <div>
              <h1>Vehicle In &amp; Out Register</h1>
              <p className="vehicle-header-subtitle">
                Site-wise vehicle arrival and release details.
              </p>
            </div>
          </div>

          <div className="vehicle-header-actions">
            <select className="daily-report-select" aria-label="Report type" value="inout" onChange={e => openReport(e.target.value)}>{!employee || canEmployeeAction(employee, "intercarting.inOutReports", "view") ? <option value="inout">In &amp; Out</option> : null}{!employee || canEmployeeAction(employee, "intercarting.maintenanceReports", "view") ? <option value="issues">Maintenance</option> : null}{!employee || canEmployeeAction(employee, "intercarting.absentReports", "view") ? <option value="absent">Absent</option> : null}</select>
            <label className="vehicle-search-box">
              <Search size={18} />
              <input
                type="search"
                placeholder="Search site, vehicle or provider..."
                value={inOutSearch}
                onChange={(event) => setInOutSearch(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="inout-refresh-btn"
              onClick={fetchVehicles}
              disabled={loading}
            >
              <span>{loading ? "Refreshing..." : "Refresh"}</span>
            </button>
          </div>
        </header>

        {pageError && (
          <div className="vehicle-page-error" role="alert">
            <span>{pageError}</span>
            <button type="button" onClick={() => setPageError("")}>×</button>
          </div>
        )}

        <section className="inout-summary-row">
          <div className="inout-summary-card">
            <span>Total Vehicles</span>
            <strong>{vehicles.length}</strong>
          </div>
          <div className="inout-summary-card">
            <span>Released Vehicles</span>
            <strong>
              {vehicles.filter((vehicle) => getVehicleStatus(vehicle) === "Released").length}
            </strong>
          </div>
          <div className="inout-summary-card">
            <span>Currently On Site</span>
            <strong>
              {vehicles.filter((vehicle) => getVehicleStatus(vehicle) !== "Released").length}
            </strong>
          </div>
        </section>

        {loading ? (
          <div className="inout-empty-state">Loading vehicle records...</div>
        ) : inOutSiteGroups.length > 0 ? (
          <div className="inout-site-list">
            {inOutSiteGroups.map(([siteName, siteVehicles]) => (
              <section className="inout-site-card" key={siteName}>
                <h2>{siteName}</h2>
                <div className="table-wrapper inout-table-wrapper">
                  <table className="inout-table">
                    <thead>
                      <tr>
                        <th>S.NO</th>
                        <th>Vehicle no</th>
                        <th>Logistics Service provider</th>
                        <th>Type of vehicle</th>
                        <th>Veh reached Date</th>
                        <th>Release Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {siteVehicles.map((vehicle, index) => {
                        const releaseDate =
                          vehicle.vehicleOutDate || vehicle.releasedAt || "";
                        const released = getVehicleStatus(vehicle) === "Released";
                        return (
                          <tr
                            key={
                              vehicle._id ??
                              vehicle.id ??
                              vehicle.vehicleId ??
                              `${siteName}-${vehicle.vehicleNumber}-${index}`
                            }
                          >
                            <td>{index + 1}</td>
                            <td className="inout-vehicle-number">
                              {vehicle.vehicleNumber || "-"}
                            </td>
                            <td>
                              {vehicle.transportProvider || vehicle.vendorName || "-"}
                            </td>
                            <td>{vehicle.vehicleType || "-"}</td>
                            <td>{formatInOutDate(vehicle.vehicleInDate)}</td>
                            <td>
                              {released || releaseDate
                                ? formatInOutDate(releaseDate)
                                : "-"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="inout-empty-state">
            {inOutSearch
              ? "No vehicle records match your search."
              : "No vehicle records available."}
          </div>
        )}
      </main>
    );
  }
  return <Navigate to="/intercartingdash" replace />;
};
