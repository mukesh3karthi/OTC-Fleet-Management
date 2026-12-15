import React, {
  useCallback,
  useEffect,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Fuel,
  MapPin,
  Pencil,
  Route,
  Save,
  Search,
  X,
} from "lucide-react";
import "./dailylog.css";
import { getSavedOpeningKm } from "./openingKm";
import {
  EmployeeAccessContext,
  canEmployeeAction,
} from "../administration/administrationAccess";
const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");
const API_URL = `${API_BASE_URL}/api/intercarting`;
const API_OPTIONS = {
  timeout: 60000,
  withCredentials: true,
  headers: { "X-Employee-Module": "intercarting.dailyLogs" },
};
const getCurrentDate = () => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const formatSelectedDate = (dateValue) => {
  if (!dateValue) {
    return "";
  }
  return new Date(`${dateValue}T00:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};
const getPreviousDateKey = (dateValue) => {
  if (!dateValue) {
    return "";
  }
  const previousDate = new Date(`${dateValue}T00:00:00`);
  previousDate.setDate(previousDate.getDate() - 1);
  const year = previousDate.getFullYear();
  const month = String(previousDate.getMonth() + 1).padStart(2, "0");
  const day = String(previousDate.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const normalizeText = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase();
const getVehicleId = (vehicle) => vehicle?.id ?? vehicle?._id ?? null;
const normalizeBillingPeriodOpenKmLogs = (vehicle) => {
  const rawLogs = vehicle?.billingPeriodOpenKmLogs;
  if (rawLogs instanceof Map) return Object.fromEntries(rawLogs);
  if (rawLogs && typeof rawLogs === "object" && !Array.isArray(rawLogs))
    return { ...rawLogs };
  return {};
};
const kmObject = (value) =>
  value instanceof Map ? Object.fromEntries(value) : { ...(value || {}) };
const validOpening = (value) =>
  value !== "" &&
  value != null &&
  Number.isFinite(Number(value)) &&
  Number(value) >= 0;
const getClosingKmBefore = (vehicle, cutoff, lower = "") => {
  const logs = kmObject(vehicle.dailyClosingKmLogs);
  const last = String(vehicle.dailyLogDate || "").slice(0, 10);
  if (last && !validOpening(logs[last]) && validOpening(vehicle.closingKm))
    logs[last] = vehicle.closingKm;
  const date = Object.keys(logs)
    .filter(
      (key) =>
        /^\d{4}-\d{2}-\d{2}$/.test(key) &&
        key < cutoff &&
        key >= lower &&
        validOpening(logs[key]),
    )
    .sort()
    .pop();
  return date ? Number(logs[date]) : "";
};
const billingPeriodKey = (period) =>
  `${period.billingFrom}_${period.billingTo}`;
const calculateMonthlyKm = (closingKm, openingKm) => {
  const valid = (value) =>
    (typeof value === "number" ||
      (typeof value === "string" && value.trim() !== "")) &&
    Number.isFinite(Number(value)) &&
    Number(value) >= 0;
  if (!valid(closingKm) || !valid(openingKm)) return "";
  const distance = Number(closingKm) - Number(openingKm);
  return distance >= 0 ? distance : "";
};
const getBillingPeriodOpening = (vehicle, period, openings) => {
  const key = billingPeriodKey(period);
  if (validOpening(openings[key])) return Number(openings[key]);
  const savedOpening = getSavedOpeningKm(vehicle, period);
  if (savedOpening !== "") return savedOpening;
  return getClosingKmBefore(vehicle, period.billingFrom);
};
const getStarting = (vehicle, date, opening) => {
  const saved = kmObject(vehicle.dailyStartingKmLogs)[date];
  if (validOpening(saved)) return Number(saved);
  const previous = getClosingKmBefore(vehicle, date);
  return previous !== "" ? previous : opening;
};
const getMonthOpenKmForDate = (vehicle, dateValue, period) =>
  getBillingPeriodOpening(
    vehicle,
    period,
    normalizeBillingPeriodOpenKmLogs(vehicle),
  );
const normalizeDailyKmLogs = (vehicle) => {
  const rawLogs = vehicle?.dailyKmLogs;
  let logs = {};
  if (rawLogs instanceof Map) {
    logs = Object.fromEntries(rawLogs);
  } else if (
    rawLogs &&
    typeof rawLogs === "object" &&
    !Array.isArray(rawLogs)
  ) {
    logs = { ...rawLogs };
  }
  // Supports older records saved before dailyKmLogs was added.
  if (
    Object.keys(logs).length === 0 &&
    vehicle?.dailyLogDate &&
    Number(vehicle?.todayKm || 0) >= 0
  ) {
    logs[String(vehicle.dailyLogDate).slice(0, 10)] = Number(
      vehicle.todayKm || 0,
    );
  }
  return Object.fromEntries(
    Object.entries(logs).map(([date, km]) => [
      String(date).slice(0, 10),
      Number.isFinite(Number(km)) ? Number(km) : 0,
    ]),
  );
};
const normalizeDailyLoadIdleLogs = (vehicle) => {
  const rawLogs = vehicle?.dailyLoadIdleLogs;
  let logs = {};
  if (rawLogs instanceof Map) {
    logs = Object.fromEntries(rawLogs);
  } else if (
    rawLogs &&
    typeof rawLogs === "object" &&
    !Array.isArray(rawLogs)
  ) {
    logs = { ...rawLogs };
  }
  return Object.fromEntries(
    Object.entries(logs).map(([date, description]) => [
      String(date).slice(0, 10),
      String(description ?? "").trim(),
    ]),
  );
};
const getVehicleForSelectedDate = (vehicle, dateValue, issues = []) => {
  const dailyKmLogs = normalizeDailyKmLogs(vehicle);
  const dailyLoadIdleLogs = normalizeDailyLoadIdleLogs(vehicle);
  const selectedDateKey = String(dateValue || "").slice(0, 10);
  const billingPeriod = vehicle.billingPeriod;
  const lastSavedDate = String(vehicle?.dailyLogDate || "").slice(0, 10);
  const openIssues = issues.filter(
    (issue) =>
      String(issue.vehicleId) === String(vehicle.id) &&
      issue.status === "Open" &&
      issue.date <= selectedDateKey,
  );
  const maintenance = openIssues.find((issue) => issue.type === "Maintenance");
  const absence = openIssues.find((issue) => issue.type === "Absent");
  const hasSelectedDateLog = Object.prototype.hasOwnProperty.call(
    dailyKmLogs,
    selectedDateKey,
  );
  const hasSelectedLoadIdle = Object.prototype.hasOwnProperty.call(
    dailyLoadIdleLogs,
    selectedDateKey,
  );
  const selectedTodayKm = hasSelectedDateLog
    ? Number(dailyKmLogs[selectedDateKey] || 0)
    : 0;
  const previousLoadIdleDate = Object.keys(dailyLoadIdleLogs)
    .filter(
      (date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && date < selectedDateKey,
    )
    .sort()
    .pop();
  const selectedLoadIdle = hasSelectedLoadIdle
    ? String(dailyLoadIdleLogs[selectedDateKey] ?? "")
    : previousLoadIdleDate
      ? String(dailyLoadIdleLogs[previousLoadIdleDate] ?? "")
      : "";
  const opening = getMonthOpenKmForDate(
    vehicle,
    selectedDateKey,
    billingPeriod,
  );
  const selectedStartingKm = getStarting(vehicle, selectedDateKey, opening);
  const savedClosingKm = kmObject(vehicle.dailyClosingKmLogs)[selectedDateKey];
  const selectedClosingKm = validOpening(savedClosingKm)
    ? Number(savedClosingKm)
    : selectedStartingKm === ""
      ? ""
      : Number(selectedStartingKm) + selectedTodayKm;
  const billingPeriodOpenKmLogs = normalizeBillingPeriodOpenKmLogs(vehicle);
  const selectedPeriodKey = billingPeriodKey(billingPeriod);
  const hasMonthOpenKm = Object.prototype.hasOwnProperty.call(
    billingPeriodOpenKmLogs,
    selectedPeriodKey,
  );
  return {
    ...vehicle,
    vehicleStatus:
      kmObject(vehicle.dailyVehicleStatusLogs)[selectedDateKey] ||
      (selectedDateKey >= lastSavedDate
        ? vehicle.status || vehicle.vehicleStatus
        : "Not Recorded"),
    maintenanceRemarks:
      kmObject(vehicle.dailyMaintenanceRemarksLogs)[selectedDateKey] || "",
    monthOpenKm: getMonthOpenKmForDate(vehicle, dateValue, billingPeriod),
    startingKm: selectedStartingKm,
    closingKm: selectedClosingKm,
    todayKm: selectedTodayKm,
    monthlyKm: calculateMonthlyKm(selectedClosingKm, opening),
    // Saved Load / Idle for the selected date, or latest earlier description.
    loadIdle: selectedLoadIdle,
    attendance: (vehicle.closedIssues || []).some(
      (i) => i.type === "Absent" && i.closingDate === selectedDateKey,
    )
      ? "Present"
      : kmObject(vehicle.dailyAttendanceLogs)[selectedDateKey] ||
        (lastSavedDate === selectedDateKey ? vehicle.attendance : "") ||
        "Not Recorded",
    absentRemarks:
      kmObject(vehicle.dailyAbsentRemarksLogs)[selectedDateKey] || "",
    dailyKmLogs,
    dailyLoadIdleLogs,
    billingPeriodOpenKmLogs,
    hasMonthOpenKm,
    ...(maintenance
      ? {
          vehicleStatus: "Under Maintenance",
          maintenanceRemarks: maintenance.observation,
        }
      : {}),
    ...(absence
      ? { attendance: "Absent", absentRemarks: absence.observation }
      : {}),
  };
};
const isVehicleAvailableOnDate = (vehicle, selectedDate) => {
  if (!selectedDate) {
    return true;
  }
  const selected = new Date(`${selectedDate}T00:00:00`);
  const vehicleInDate = vehicle.vehicleInDate
    ? new Date(`${String(vehicle.vehicleInDate).slice(0, 10)}T00:00:00`)
    : null;
  const vehicleOutDate = vehicle.vehicleOutDate
    ? new Date(`${String(vehicle.vehicleOutDate).slice(0, 10)}T00:00:00`)
    : null;
  if (vehicleInDate && selected < vehicleInDate) {
    return false;
  }
  if (vehicleOutDate && selected > vehicleOutDate) {
    return false;
  }
  return true;
};
const getVehicleStatus = (vehicle) => {
  const status = normalizeText(vehicle.vehicleStatus || vehicle.status);
  if (status === "under maintenance" || status === "maintenance") {
    return "Under Maintenance";
  }
  if (status === "under induction" || status === "induction") {
    return "Under Induction";
  }
  if (
    status === "inactive" ||
    status === "off duty" ||
    status === "off-duty" ||
    status === "released" ||
    (!vehicle.vehicleStatus && vehicle.activeStatus === false)
  ) {
    return "Released";
  }
  return status === "not recorded" ? "Not Recorded" : "Active";
};
const emptyToZero = (value) => {
  if (value === "" || value === null || value === undefined) {
    return 0;
  }
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : 0;
};
const displayKm = (value) => {
  if (value === "" || value === null || value === undefined) {
    return "-";
  }
  return value;
};
const displayTodayKm = (value) => {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : 0;
};
const BulkEditRow = React.memo(function BulkEditRow({
  row,
  rowIndex,
  savingBulk,
  selectedDate,
  handleBulkChange,
  setBulkRows,
}) {
  return (
    <tr
      key={getVehicleId(row) ?? rowIndex}
      className={
        normalizeText(row.attendance) === "absent"
          ? "bulk-row-absent"
          : getVehicleStatus(row) === "Under Maintenance"
            ? "bulk-row-maintenance"
            : Object.keys(row._closures || {}).length
              ? "bulk-row-closing"
              : getVehicleStatus(row) === "Under Induction"
                ? "bulk-row-induction"
                : getVehicleStatus(row) !== "Active"
                  ? "bulk-row-inactive"
                  : ""
      }
    >
      <td>{rowIndex + 1}</td>
      <td>
        <span className="daily-read-value">
          {row.vehicleNumber === "" || row.vehicleNumber == null
            ? "—"
            : row.vehicleNumber}
        </span>
      </td>

      <td>
        <div className="daily-month-km-edit">
          <input
            type="text"
            inputMode="decimal"
            placeholder="-"
            value={row.monthOpenKm}
            readOnly={row._hasMonthOpenKm && !row._editingMonthOpenKm}
            disabled={savingBulk}
            title="Month Open KM for the selected month"
            onChange={(event) =>
              handleBulkChange(rowIndex, "monthOpenKm", event.target.value)
            }
          />
          {row._hasMonthOpenKm && !row._editingMonthOpenKm && (
            <button
              type="button"
              title="Correct Month Open KM"
              aria-label={`Correct Month Open KM for ${row.vehicleNumber}`}
              disabled={savingBulk}
              onClick={() =>
                setBulkRows((previous) =>
                  previous.map((item, index) =>
                    index === rowIndex
                      ? { ...item, _editingMonthOpenKm: true }
                      : item,
                  ),
                )
              }
            >
              <Pencil size={14} />
            </button>
          )}
        </div>
      </td>
      <td>
        <span className="daily-read-value">
          {row.startingKm === "" || row.startingKm == null
            ? "—"
            : row.startingKm}
        </span>
      </td>
      <td>
        <span className="daily-read-value">
          {row.closingKm === "" || row.closingKm == null ? "—" : row.closingKm}
        </span>
      </td>
      <td>
        <input
          type="text"
          inputMode="decimal"
          placeholder="-"
          value={row.todayKm}
          onChange={(event) =>
            handleBulkChange(rowIndex, "todayKm", event.target.value)
          }
        />
      </td>
      <td>
        <span className="daily-read-value">
          {row.monthlyKm === "" || row.monthlyKm == null ? "—" : row.monthlyKm}
        </span>
      </td>
      <td>
        <input
          type="text"
          placeholder="Enter description"
          value={row.loadIdle}
          onChange={(event) =>
            handleBulkChange(rowIndex, "loadIdle", event.target.value)
          }
        />
      </td>
      <td>
        <span className="daily-read-value">
          {row.vehicleType === "" || row.vehicleType == null
            ? "—"
            : row.vehicleType}
        </span>
      </td>
      <td>
        <span className="daily-read-value">
          {row.siteName === "" || row.siteName == null ? "—" : row.siteName}
        </span>
      </td>
      <td>
        <span className="daily-read-value">
          {row.driverNumber === "" || row.driverNumber == null
            ? "—"
            : row.driverNumber}
        </span>
      </td>
      <td>
        <span className="daily-read-value">
          {row.vendorName === "" || row.vendorName == null
            ? "—"
            : row.vendorName}
        </span>
      </td>

      <td>
        <select
          value={row.vehicleStatus || "Active"}
          onChange={(event) =>
            handleBulkChange(rowIndex, "vehicleStatus", event.target.value)
          }
        >
          <option value="Active">Active</option>
          <option value="Under Maintenance">Under Maintenance</option>
          <option value="Under Induction">Under Induction</option>
        </select>
      </td>
      <td>
        <select
          value={row.attendance}
          onChange={(event) =>
            handleBulkChange(rowIndex, "attendance", event.target.value)
          }
        >
          <option value="Present">Present</option>
          <option value="Absent">Absent</option>
        </select>
      </td>
      <td className="absent-remarks-column">
        <input
          type="text"
          value={row.absentRemarks || ""}
          disabled={savingBulk || row.attendance !== "Absent"}
          required={row.attendance === "Absent"}
          placeholder={
            row.attendance === "Absent"
              ? "Enter absence reason"
              : "Not applicable"
          }
          onChange={(event) =>
            handleBulkChange(rowIndex, "absentRemarks", event.target.value)
          }
        />
      </td>
      <td className="absent-remarks-column">
        <input
          type="text"
          maxLength={2000}
          value={
            row.attendance === "Absent"
              ? ""
              : (row._closures.Absent?.remarks ??
                (row.closedIssues || [])
                  .filter(
                    (i) =>
                      i.type === "Absent" && i.closingDate === selectedDate,
                  )
                  .at(-1)?.remarks ??
                "")
          }
          disabled={savingBulk || !row._closures.Absent}
          required={Boolean(row._closures.Absent)}
          placeholder={
            row._closures.Absent ? "Enter closing remarks" : "Not applicable"
          }
          onChange={(event) => {
            const remarks = event.target.value;
            setBulkRows((rows) =>
              rows.map((r, i) =>
                i === rowIndex
                  ? {
                      ...r,
                      _closures: {
                        ...r._closures,
                        Absent: {
                          ...r._closures.Absent,
                          remarks,
                        },
                      },
                    }
                  : r,
              ),
            );
          }}
        />
      </td>
      <td className="maintenance-remarks-column">
        <input
          type="text"
          value={row.maintenanceRemarks || ""}
          disabled={savingBulk || row.vehicleStatus !== "Under Maintenance"}
          required={row.vehicleStatus === "Under Maintenance"}
          placeholder={
            row.vehicleStatus === "Under Maintenance"
              ? "Enter maintenance reason"
              : "Not applicable"
          }
          onChange={(event) =>
            handleBulkChange(rowIndex, "maintenanceRemarks", event.target.value)
          }
        />
      </td>
      <td className="maintenance-remarks-column">
        <input
          type="text"
          maxLength={2000}
          value={
            row.vehicleStatus === "Under Maintenance"
              ? ""
              : (row._closures.Maintenance?.remarks ??
                (row.closedIssues || [])
                  .filter(
                    (i) =>
                      i.type === "Maintenance" &&
                      i.closingDate === selectedDate,
                  )
                  .at(-1)?.remarks ??
                "")
          }
          disabled={savingBulk || !row._closures.Maintenance}
          required={Boolean(row._closures.Maintenance)}
          placeholder={
            row._closures.Maintenance
              ? "Enter closing remarks"
              : "Not applicable"
          }
          onChange={(event) => {
            const remarks = event.target.value;
            setBulkRows((rows) =>
              rows.map((r, i) =>
                i === rowIndex
                  ? {
                      ...r,
                      _closures: {
                        ...r._closures,
                        Maintenance: {
                          ...r._closures.Maintenance,
                          remarks,
                        },
                      },
                    }
                  : r,
              ),
            );
          }}
        />
      </td>
    </tr>
  );
});
const Dailylog = () => {
  const employee = useContext(EmployeeAccessContext);
  const canEditLogs =
    !employee ||
    canEmployeeAction(employee, "intercarting.dailyLogs", "add") ||
    canEmployeeAction(employee, "intercarting.dailyLogs", "edit");
  const canExportLogs =
    !employee ||
    canEmployeeAction(employee, "intercarting.dailyLogs", "export");
  const canViewMaintenanceReports =
    !employee ||
    canEmployeeAction(employee, "intercarting.maintenanceReports", "view");
  const canViewAbsentReports =
    !employee ||
    canEmployeeAction(employee, "intercarting.absentReports", "view");
  const canViewIssues = canViewMaintenanceReports || canViewAbsentReports;
  const navigate = useNavigate();
  const [vehicles, setVehicles] = useState([]);
  const [issueHistory, setIssueHistory] = useState([]);
  const [selectedSite, setSelectedSite] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 150;
  const [selectedDate, setSelectedDate] = useState(getCurrentDate());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showSiteDropdown, setShowSiteDropdown] = useState(false);
  const [downloadType, setDownloadType] = useState(null);
  const [showBulkEdit, setShowBulkEdit] = useState(false);
  const [showAbsent, setShowAbsent] = useState(false);
  const [showMaintenance, setShowMaintenance] = useState(false);
  const [bulkRows, setBulkRows] = useState([]);
  const [loadingIssues, setLoadingIssues] = useState(false);
  const [savingBulk, setSavingBulk] = useState(false);
  const [bulkError, setBulkError] = useState("");
  const [toast, setToast] = useState({
    show: false,
    message: "",
    type: "success",
  });
  const toastTimerRef = useRef(null);
  const siteSelectorRef = useRef(null);
  const showToast = (message, type = "success") => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({
      show: true,
      message,
      type,
    });
    toastTimerRef.current = setTimeout(() => {
      setToast({
        show: false,
        message: "",
        type: "success",
      });
    }, 3000);
  };
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const fetchVehicles = async () => {
      try {
        setLoading(true);
        setError("");
        const response = await axios.get(API_URL, {
          ...API_OPTIONS,
          params: { date: selectedDate },
          signal: controller.signal,
        });
        if (cancelled) return;
        const list = Array.isArray(response.data)
          ? response.data
          : Array.isArray(response.data?.vehicles)
            ? response.data.vehicles
            : [];
        setVehicles(list);
      } catch (apiError) {
        if (cancelled || axios.isCancel(apiError)) return;
        console.error("Failed to load vehicles:", apiError);
        setError(
          apiError.response?.data?.message ||
            "Unable to load vehicle data. Please check whether the backend server is running.",
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchVehicles();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedDate]);
  useEffect(() => {
    const closeOutside = (event) => {
      if (
        siteSelectorRef.current &&
        !siteSelectorRef.current.contains(event.target)
      ) {
        setShowSiteDropdown(false);
      }
    };
    document.addEventListener("mousedown", closeOutside);
    return () => {
      document.removeEventListener("mousedown", closeOutside);
    };
  }, []);
  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key !== "Escape") {
        return;
      }
      if (showBulkEdit && !savingBulk) {
        setShowBulkEdit(false);
      }
      setShowAbsent(false);
      setShowMaintenance(false);
      if (downloadType) {
        setDownloadType(null);
      }
    };
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("keydown", handleEscape);
    };
  }, [showBulkEdit, savingBulk, downloadType]);
  useEffect(() => {
    const modalIsOpen = Boolean(downloadType) || showAbsent || showMaintenance;
    document.documentElement.classList.toggle("daily-modal-open", modalIsOpen);
    document.body.classList.toggle("daily-modal-open", modalIsOpen);
    return () => {
      document.documentElement.classList.remove("daily-modal-open");
      document.body.classList.remove("daily-modal-open");
    };
  }, [downloadType, showAbsent, showMaintenance]);
  const sites = useMemo(() => {
    return [
      ...new Set(
        vehicles.map((vehicle) => vehicle.siteName?.trim()).filter(Boolean),
      ),
    ].sort((first, second) => first.localeCompare(second));
  }, [vehicles]);
  const vehiclesForSelectedDate = useMemo(
    () =>
      vehicles.map((vehicle) =>
        getVehicleForSelectedDate(vehicle, selectedDate, issueHistory),
      ),
    [vehicles, selectedDate, issueHistory],
  );
  const filteredVehicles = useMemo(() => {
    const search = normalizeText(searchTerm);
    return vehiclesForSelectedDate.filter((vehicle) => {
      const availableOnSelectedDate = isVehicleAvailableOnDate(
        vehicle,
        selectedDate,
      );
      const siteMatches =
        !selectedSite ||
        normalizeText(vehicle.siteName) === normalizeText(selectedSite);
      const searchMatches =
        !search ||
        [
          vehicle.vehicleNumber,
          vehicle.driverNumber,
          vehicle.vendorName,
          vehicle.vehicleType,
          vehicle.siteName,
          vehicle.driverName,
          vehicle.loadIdle,
          vehicle.vehicleStatus,
          vehicle.attendance,
        ].some((value) => normalizeText(value).includes(search));
      return (
        availableOnSelectedDate &&
        getVehicleStatus(vehicle) !== "Released" &&
        siteMatches &&
        searchMatches
      );
    });
  }, [vehiclesForSelectedDate, selectedSite, searchTerm, selectedDate]);
  const totalPages = Math.max(
    1,
    Math.ceil(filteredVehicles.length / rowsPerPage),
  );
  const paginatedVehicles = useMemo(() => {
    const startIndex = (currentPage - 1) * rowsPerPage;
    return filteredVehicles.slice(startIndex, startIndex + rowsPerPage);
  }, [filteredVehicles, currentPage]);
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedSite, searchTerm, selectedDate]);
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);
  const getPageNumbers = () => {
    if (totalPages <= 5) {
      return Array.from({ length: totalPages }, (_, index) => index + 1);
    }
    if (currentPage <= 3) {
      return [1, 2, 3, 4, "...", totalPages];
    }
    if (currentPage >= totalPages - 2) {
      return [
        1,
        "...",
        totalPages - 3,
        totalPages - 2,
        totalPages - 1,
        totalPages,
      ];
    }
    return [
      1,
      "...",
      currentPage - 1,
      currentPage,
      currentPage + 1,
      "...",
      totalPages,
    ];
  };
  const selectedSiteVehicles = useMemo(() => {
    if (!selectedSite) {
      return [];
    }
    return vehiclesForSelectedDate.filter((vehicle) => {
      const siteMatches =
        normalizeText(vehicle.siteName) === normalizeText(selectedSite);
      const availableOnSelectedDate = isVehicleAvailableOnDate(
        vehicle,
        selectedDate,
      );
      return (
        siteMatches &&
        availableOnSelectedDate &&
        getVehicleStatus(vehicle) !== "Released"
      );
    });
  }, [vehiclesForSelectedDate, selectedSite, selectedDate]);
  const activeVehicles = filteredVehicles.filter(
    (vehicle) => getVehicleStatus(vehicle) === "Active",
  ).length;
  const maintenanceRows = filteredVehicles.filter(
    (vehicle) => getVehicleStatus(vehicle) === "Under Maintenance",
  );
  const maintenanceVehicles = maintenanceRows.length;
  const inductionVehicles = filteredVehicles.filter(
    (vehicle) => getVehicleStatus(vehicle) === "Under Induction",
  ).length;
  const absentRows = filteredVehicles.filter(
    (vehicle) => normalizeText(vehicle.attendance) === "absent",
  );
  const absentVehicles = absentRows.length;
  const totalDistance = filteredVehicles.reduce(
    (sum, vehicle) => sum + Number(vehicle.todayKm || 0),
    0,
  );
  const totalDiesel = filteredVehicles.reduce(
    (sum, vehicle) =>
      sum + Number(vehicle.diesel ?? vehicle.dieselConsumption ?? 0),
    0,
  );
  const exportRows = useMemo(
    () =>
      filteredVehicles.map((vehicle, index) => ({
        "S.No": index + 1,
        "Vehicle No": vehicle.vehicleNumber || "-",
        "Driver Phone No": vehicle.driverNumber || "-",
        "Vendor Name": vehicle.vendorName || "-",
        "Vehicle Type": vehicle.vehicleType || "-",
        "Site Name": vehicle.siteName || "-",
        "Month Open KM":
          vehicle.monthOpenKm === 0 ? 0 : displayKm(vehicle.monthOpenKm),
        "Starting KM": displayKm(vehicle.startingKm),
        "Closing KM": displayKm(vehicle.closingKm),
        "Today KM": displayTodayKm(vehicle.todayKm),
        "Monthly KM": displayKm(vehicle.monthlyKm),
        "Load / Idle": vehicle.loadIdle || "-",
        "Vehicle Status": getVehicleStatus(vehicle),
        Attendance: vehicle.attendance || "Not Recorded",
        "Absent Remarks": vehicle.absentRemarks || "-",
        "Maintenance Remarks": vehicle.maintenanceRemarks || "-",
      })),
    [filteredVehicles],
  );
  const createFileName = (extension) => {
    const safeSite = (selectedSite || "All-Sites").replace(/[^a-z0-9]+/gi, "-");
    return `vehicle-log-${safeSite}-${selectedDate}.${extension}`;
  };
  const downloadStyledStatusExcel = async (reportType = "monthly") => {
    const daily = reportType === "daily";
    try {
      const month = selectedDate.slice(0, 7);
      const [year, monthNo] = month.split("-").map(Number);
      const monthDays = Array.from(
        { length: new Date(year, monthNo, 0).getDate() },
        (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
      );
      const days = daily ? [selectedDate] : monthDays;
      const statusFor = (v, day) => {
        if (
          day > selectedDate ||
          (v.vehicleInDate && day < String(v.vehicleInDate).slice(0, 10))
        )
          return "";
        if (v.vehicleOutDate && day > String(v.vehicleOutDate).slice(0, 10))
          return "Released";
        const last = String(v.dailyLogDate || "").slice(0, 10);
        const status = normalizeText(
          kmObject(v.dailyVehicleStatusLogs)[day] ??
            (last === day ? v.vehicleStatus || v.status : ""),
        );
        const attendance = normalizeText(
          kmObject(v.dailyAttendanceLogs)[day] ??
            (last === day ? v.attendance : ""),
        );
        if (["released", "inactive", "off duty", "off-duty"].includes(status))
          return "Released";
        if (
          ["maintenance", "under maintenance", "bd", "breakdown"].includes(
            status,
          )
        )
          return "BD";
        if (attendance === "absent") return "Absent";
        if (["induction", "under induction"].includes(status))
          return "Under Induction";
        if (attendance === "present" && (!status || status === "active"))
          return "Active";
        return "";
      };
      const search = normalizeText(searchTerm);
      const reportVehicles = daily
        ? filteredVehicles
        : vehicles.filter((v) => {
            const start = String(v.vehicleInDate || "").slice(0, 10);
            const end = String(v.vehicleOutDate || "").slice(0, 10);
            return (
              (!start || start <= selectedDate) &&
              (!end || end >= days[0]) &&
              (!selectedSite ||
                normalizeText(v.siteName) === normalizeText(selectedSite)) &&
              (!search ||
                [
                  v.vehicleNumber,
                  v.driverNumber,
                  v.vendorName,
                  v.vehicleType,
                  v.siteName,
                  v.driverName,
                  v.loadIdle,
                  v.vehicleStatus,
                  v.attendance,
                ].some((x) => normalizeText(x).includes(search)))
            );
          });
      const headers = [
        "S.NO",
        "VEHICLE NO",
        "DRIVER PH NO",
        "TRANSPORT NAME",
        "TYPE OF VEHICLE",
        "Month open Kms",
        "STARTING KM",
        "CLOSING KM",
        "Today KM",
        "MONTHLY KM",
        "LOAD / IDLE",
        "VEH REACHED DATE",
        "Site",
        "Diesel scope",
        "Remarks",
        "NO of working days",
        "Breakdown Days",
        "Driver absent days",
        ...days.map((d) =>
          new Date(`${d}T00:00:00`)
            .toLocaleDateString("en-GB", { day: "2-digit", month: "short" })
            .replace(" ", "-"),
        ),
      ];
      const rows = [
        [
          "OM TRANNS INFRA INTERCARTING VEHICLES",
          "",
          "",
          "",
          "",
          "Status:",
          new Date(`${selectedDate}T00:00:00`).toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "long",
            year: "numeric",
          }),
        ],
        headers,
      ];
      const separators = new Set();
      const groups = new Map();
      reportVehicles.forEach((v) => {
        const site = v.siteName || "Unassigned";
        if (!groups.has(site)) groups.set(site, []);
        groups.get(site).push(v);
      });
      for (const group of groups.values()) {
        if (rows.length > 2) {
          separators.add(rows.length);
          rows.push([]);
        }
        group.forEach((raw, i) => {
          const cutoff =
            raw.vehicleOutDate &&
            String(raw.vehicleOutDate).slice(0, 10) < selectedDate
              ? String(raw.vehicleOutDate).slice(0, 10)
              : selectedDate;
          const v = daily ? raw : getVehicleForSelectedDate(raw, cutoff);
          const statuses = days.map((d) => statusFor(raw, d));
          const kmLogs = normalizeDailyKmLogs(raw);
          const dayValues = daily
            ? statuses
            : days.map((day, index) => {
                const status = statuses[index];
                if (
                  day > selectedDate ||
                  (raw.vehicleInDate &&
                    day < String(raw.vehicleInDate).slice(0, 10)) ||
                  (raw.vehicleOutDate &&
                    day > String(raw.vehicleOutDate).slice(0, 10))
                )
                  return status;
                const km = kmLogs[day];
                const hasKm =
                  Object.prototype.hasOwnProperty.call(kmLogs, day) &&
                  km != null &&
                  km !== "" &&
                  Number.isFinite(Number(km));
                return [status, hasKm ? `${Number(km)} KM` : ""]
                  .filter(Boolean)
                  .join("\n");
              });
          const count = (s) =>
            monthDays.filter((d) => statusFor(raw, d) === s).length;
          const monthly =
            v.closingKm !== "" &&
            v.monthOpenKm !== "" &&
            v.closingKm != null &&
            v.monthOpenKm != null
              ? Number(v.closingKm) - Number(v.monthOpenKm)
              : "";
          rows.push([
            i + 1,
            v.vehicleNumber || "",
            String(v.driverNumber || ""),
            v.vendorName || "",
            v.vehicleType || "",
            v.monthOpenKm ?? "",
            v.startingKm ?? "",
            v.closingKm ?? "",
            v.todayKm ?? "",
            monthly,
            v.loadIdle || "",
            v.vehicleInDate
              ? formatSelectedDate(String(v.vehicleInDate).slice(0, 10))
              : "",
            v.siteName || "",
            v.dieselScope || "",
            [v.remarks, v.absentRemarks, v.maintenanceRemarks]
              .filter(Boolean)
              .join(" / "),
            count("Active"),
            count("BD"),
            count("Absent"),
            ...dayValues,
          ]);
        });
      }
      console.info(
        "Dailylog: styled Status export v2",
        reportType,
        selectedDate,
      );
      const workbook = new ExcelJS.Workbook();
      const ws = workbook.addWorksheet(daily ? "Daily Status" : "Status", {
        views: [
          {
            state: "frozen",
            xSplit: 2,
            ySplit: 2,
            zoomScale: 70,
            showGridLines: false,
          },
        ],
      });
      const lastCol = headers.length;
      const widths = [
        5,
        15,
        16,
        23,
        16,
        15,
        12,
        12,
        12,
        13,
        34,
        18,
        23,
        16,
        16,
        11,
        11,
        11,
        ...days.map(() => 12),
      ];
      widths.forEach((width, i) => {
        ws.getColumn(i + 1).width = width;
      });
      ws.addRows(rows);
      ws.getRow(1).getCell(1).value = "";
      ws.getRow(1).getCell(3).value = "OM TRANNS INFRA INTERCARTING VEHICLES";
      ws.getRow(1).getCell(6).value =
        `${daily ? "Daily Status" : "Status"}: ${new Date(`${selectedDate}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}`;
      ws.getRow(1).getCell(7).value = null;
      ws.mergeCells(1, 1, 1, 2);
      ws.mergeCells(1, 3, 1, 5);
      ws.mergeCells(1, 6, 1, 18);
      if (lastCol > 19) ws.mergeCells(1, 19, 1, lastCol);
      const palette = {
        Active: ["C6EFCE", "006100"],
        Absent: ["FFEB9C", "9C6500"],
        BD: ["FFC7CE", "9C0006"],
        Released: ["FFFFFF", "FF0000"],
        "Under Induction": ["E4DFEC", "7030A0"],
      };
      const edge = { style: "thin", color: { argb: "FF000000" } };
      for (let r = 1; r <= rows.length; r++) {
        const separator = separators.has(r - 1);
        const row = ws.getRow(r);
        row.height =
          r === 1 ? 34 : r === 2 ? 34 : separator ? 10 : daily ? 12 : 28;
        for (let c = 1; c <= lastCol; c++) {
          const cell = row.getCell(c);
          let bg =
            r <= 2
              ? c >= 19
                ? "FFE699"
                : "C5E0B4"
              : separator
                ? "D9E2F3"
                : "FFFFFF";
          let fg = "000000";
          const dayStatus = String(cell.value ?? "").split("\n")[0];
          if (r > 2 && !separator && c >= 19 && palette[dayStatus])
            [bg, fg] = palette[dayStatus];
          if (r > 2 && c === 14 && normalizeText(cell.value) === "vendor")
            bg = "00B0F0";
          if (r > 2 && c === 14 && normalizeText(cell.value) === "customer")
            bg = "FFC000";
          if (r > 2 && [17, 18].includes(c) && Number(cell.value) > 0)
            bg = "FFC7CE";
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF" + bg },
          };
          cell.font = {
            name: "Arial",
            size: r === 1 ? 11 : 9,
            bold: r <= 2 || c >= 19,
            color: { argb: "FF" + fg },
          };
          cell.alignment = {
            vertical: "middle",
            horizontal:
              r === 1
                ? c === 3
                  ? "left"
                  : "center"
                : r === 2
                  ? "center"
                  : [2, 4, 11, 13, 15].includes(c)
                    ? "left"
                    : "center",
            wrapText: r === 2 || (!daily && r > 2 && c >= 19),
          };
          cell.border = { top: edge, bottom: edge, left: edge, right: edge };
          if (r > 2 && !separator) {
            if (
              c === 9 &&
              !validOpening(rows[r - 1][8]) &&
              typeof rows[r - 1][6] === "number" &&
              typeof rows[r - 1][7] === "number"
            )
              cell.value = {
                formula: `H${r}-G${r}`,
                result: rows[r - 1][7] - rows[r - 1][6],
              };
            if (
              c === 10 &&
              typeof rows[r - 1][5] === "number" &&
              typeof rows[r - 1][7] === "number"
            )
              cell.value = {
                formula: `H${r}-F${r}`,
                result: rows[r - 1][7] - rows[r - 1][5],
              };
            if (!daily && c >= 16 && c <= 18)
              cell.value = {
                formula: `COUNTIF(S${r}:${ws.getColumn(lastCol).letter}${r},"${["Active", "BD", "Absent"][c - 16]}*")`,
                result: rows[r - 1][c - 1],
              };
          }
        }
      }
      ws.getCell("C1").alignment = {
        vertical: "middle",
        horizontal: "left",
        shrinkToFit: true,
      };
      ws.autoFilter = {
        from: { row: 2, column: 1 },
        to: { row: Math.max(2, rows.length), column: lastCol },
      };
      const bytes = await workbook.xlsx.writeBuffer();
      const blob = new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = createFileName("xlsx").replace(
        "vehicle-log-",
        daily ? "Daily-Status-Styled-" : "Monthly-Status-Styled-",
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      showToast(`${daily ? "Daily" : "Monthly"} Status Excel downloaded.`);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      console.error("Excel export failed:", error);
      showToast("Unable to download Excel report.", "error");
    }
  };
  const downloadPdf = () => {
    const document = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });
    document.setFontSize(16);
    document.text("Vehicle Information Report", 14, 15);
    document.setFontSize(9);
    document.text(
      `Site: ${selectedSite || "All Sites"}   Date: ${formatSelectedDate(
        selectedDate,
      )}   Records: ${filteredVehicles.length}`,
      14,
      22,
    );
    autoTable(document, {
      startY: 27,
      head: [
        [
          "S.No",
          "Vehicle No",
          "Driver Phone",
          "Vendor Name",
          "Vehicle Type",
          "Site Name",
          "Month Open KM",
          "Starting KM",
          "Closing KM",
          "Today KM",
          "Monthly KM",
          "Load / Idle",
          "Vehicle Status",
          "Attendance",
          "Absent Remarks",
          "Maintenance Remarks",
        ],
      ],
      body: exportRows.map((row) => Object.values(row)),
      styles: {
        fontSize: 6,
        cellPadding: 1.5,
      },
      headStyles: {
        fontSize: 6,
      },
    });
    document.save(createFileName("pdf"));
  };
  const confirmDownload = async (reportType = "monthly") => {
    if (!canExportLogs) return;
    if (downloadType === "excel") {
      await downloadStyledStatusExcel(reportType);
    }
    if (downloadType === "pdf") {
      downloadPdf();
    }
    setDownloadType(null);
  };
  const issueCache = useRef(null);
  const issueRequest = useRef(null);
  const fetchIssues = useCallback(() => {
    if (issueRequest.current) return issueRequest.current;
    const reports = [
      ["maintenance", canViewMaintenanceReports],
      ["absent", canViewAbsentReports],
    ].filter(([, allowed]) => allowed);
    const request = Promise.all(reports.map(([report]) =>
      axios.get(`${API_URL}/issues?report=${report}`, {
        ...API_OPTIONS,
        headers: {
          ...API_OPTIONS.headers,
          "X-Employee-Module": `intercarting.${report === "absent" ? "absentReports" : "maintenanceReports"}`,
        },
      }).then(({ data }) => {
        if (!Array.isArray(data?.issues)) throw new Error("Invalid issue history");
        return data.issues;
      }),
    ))
      .then((groups) => {
        const issues = groups.flat();
        issueCache.current = issues;
        setIssueHistory(issues);
        return issues;
      })
      .finally(() => {
        if (issueRequest.current === request) issueRequest.current = null;
      });
    issueRequest.current = request;
    return request;
  }, [canViewMaintenanceReports, canViewAbsentReports]);
  useEffect(() => {
    fetchIssues().catch(() => {});
  }, [fetchIssues]);
  const buildBulkRows = (issues) =>
    selectedSiteVehicles
      .map((vehicle) => ({
        ...vehicle,
        vehicleNumber: vehicle.vehicleNumber ?? "",
        driverNumber: vehicle.driverNumber ?? "",
        vendorName: vehicle.vendorName ?? "",
        vehicleType: vehicle.vehicleType ?? "",
        siteName: vehicle.siteName ?? "",
        monthOpenKm: vehicle.monthOpenKm,
        _editingMonthOpenKm: false,
        _initialMonthOpenKm: vehicle.monthOpenKm,
        startingKm: vehicle.startingKm,
        closingKm: vehicle.closingKm,
        todayKm:
          vehicle.todayKm === "" ||
          vehicle.todayKm === null ||
          vehicle.todayKm === undefined
            ? 0
            : Number(vehicle.todayKm),
        monthlyKm: vehicle.monthlyKm ?? "",
        loadIdle: vehicle.loadIdle ?? "",
        vehicleStatus:
          getVehicleStatus(vehicle) === "Not Recorded"
            ? "Active"
            : getVehicleStatus(vehicle),
        maintenanceRemarks:
          vehicle.maintenanceRemarks ||
          (getVehicleStatus(vehicle) === "Under Maintenance"
            ? ""
            : (vehicle.closedIssues || [])
                .filter(
                  (i) =>
                    i.type === "Maintenance" && i.closingDate === selectedDate,
                )
                .at(-1)?.observation) ||
          "",
        attendance: vehicle.attendance === "Absent" ? "Absent" : "Present",
        absentRemarks:
          vehicle.absentRemarks ||
          (vehicle.attendance === "Absent"
            ? ""
            : (vehicle.closedIssues || [])
                .filter(
                  (i) => i.type === "Absent" && i.closingDate === selectedDate,
                )
                .at(-1)?.observation) ||
          "",
        _issues: issues.filter(
          (i) =>
            String(i.vehicleId) === String(vehicle.id) &&
            i.status === "Open" &&
            i.date <= selectedDate,
        ),
        _closures: {},
        _dailyKmLogs: normalizeDailyKmLogs(vehicle),
        _hasMonthOpenKm: Boolean(vehicle.hasMonthOpenKm),
      }))
      .map((row) => ({
        ...row,
        ...(row._issues.some((i) => i.type === "Absent")
          ? {
              attendance: "Absent",
              absentRemarks:
                row.absentRemarks ||
                row._issues.filter((i) => i.type === "Absent").at(-1)
                  .observation,
            }
          : {}),
        ...(row._issues.some((i) => i.type === "Maintenance")
          ? {
              vehicleStatus: "Under Maintenance",
              maintenanceRemarks:
                row.maintenanceRemarks ||
                row._issues.filter((i) => i.type === "Maintenance").at(-1)
                  .observation,
            }
          : {}),
      }));
  const [issuesReady, setIssuesReady] = useState(false);
  const openBulkEdit = () => {
    if (!canEditLogs) return;
    if (!selectedSite || !selectedSiteVehicles.length) {
      setError("Please select a site with available vehicles.");
      return;
    }
    setError("");
    setBulkError("");
    setBulkRows(buildBulkRows(issueCache.current || []));
    setShowSiteDropdown(false);
    setIssuesReady(false);
    setLoadingIssues(true);
    setShowBulkEdit(true);
  };
  useEffect(() => {
    if (!showBulkEdit) return;
    let cancelled = false;
    fetchIssues()
      .then((issues) => {
        if (cancelled) return;
        setBulkRows(buildBulkRows(issues));
        setIssuesReady(true);
      })
      .catch(() => {
        if (!cancelled)
          setBulkError("Unable to verify issue history. Cancel and retry.");
      })
      .finally(() => {
        if (!cancelled) setLoadingIssues(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showBulkEdit, selectedSite, selectedDate, fetchIssues]);
  const handleBulkChange = useCallback(
    (rowIndex, field, value) => {
      const type =
        field === "attendance"
          ? "Absent"
          : field === "vehicleStatus"
            ? "Maintenance"
            : null;
      const ending =
        type === "Absent" ? value === "Present" : value !== "Under Maintenance";
      if (
        ![
          "monthOpenKm",
          "todayKm",
          "loadIdle",
          "vehicleStatus",
          "attendance",
          "absentRemarks",
          "maintenanceRemarks",
        ].includes(field)
      )
        return;
      const numericFields = [
        "monthOpenKm",
        "startingKm",
        "closingKm",
        "todayKm",
        "monthlyKm",
      ];
      if (
        numericFields.includes(field) &&
        value !== "" &&
        !/^\d*(\.\d*)?$/.test(value)
      ) {
        return;
      }
      setBulkRows((previous) =>
        previous.map((row, index) => {
          if (index !== rowIndex) {
            return row;
          }
          const issue =
            type &&
            row?._issues
              ?.filter((i) => i.type === type)
              .sort((a, b) => b.date.localeCompare(a.date))[0];
          const updatedRow = {
            ...row,
            [field]:
              field === "vehicleNumber"
                ? value.replace(/[^a-zA-Z0-9/]/g, "").toUpperCase()
                : value,
          };
          if (type && !ending) {
            updatedRow._closures = { ...row._closures };
            delete updatedRow._closures[type];
            const wasOpen =
              type === "Absent"
                ? row.attendance === "Absent"
                : row.vehicleStatus === "Under Maintenance";
            if (!wasOpen && !issue) {
              updatedRow[
                type === "Absent" ? "absentRemarks" : "maintenanceRemarks"
              ] = "";
            }
          }
          if (field === "vehicleStatus" && value === "Released")
            updatedRow._closures = {};
          if (type && ending && issue && value !== "Released") {
            updatedRow._closures = {
              ...row._closures,
              [type]: row._closures[type] || { key: issue.key, remarks: "" },
            };
          }
          if (field === "todayKm" || field === "monthOpenKm") {
            const startingKm = getStarting(
              updatedRow,
              selectedDate,
              validOpening(updatedRow.monthOpenKm)
                ? Number(updatedRow.monthOpenKm)
                : "",
            );
            updatedRow.startingKm = startingKm;
            const todayKm = emptyToZero(updatedRow.todayKm);
            const closingKm =
              startingKm === "" ? "" : Number(startingKm) + todayKm;
            const updatedLogs = {
              ...(updatedRow._dailyKmLogs || {}),
            };
            /*
            Today KM defaults to zero for every selected date.
            If the field is temporarily cleared, save zero until
            the user enters another number.
          */
            updatedLogs[selectedDate] = todayKm;
            updatedRow.closingKm = closingKm;
            updatedRow._dailyKmLogs = updatedLogs;
          }
          updatedRow.monthlyKm = calculateMonthlyKm(
            updatedRow.closingKm,
            updatedRow.monthOpenKm,
          );
          return updatedRow;
        }),
      );
    },
    [selectedDate],
  );
  const saveAllChanges = async (event) => {
    event.preventDefault();
    if (loadingIssues || savingBulk || !issuesReady) return;
    setBulkError("");
    if (!selectedDate) {
      setBulkError("Please select a date.");
      return;
    }
    if (!Array.isArray(bulkRows) || bulkRows.length === 0) {
      setBulkError("No vehicle rows are available to save.");
      return;
    }
    for (const row of bulkRows) {
      for (const [type, closure] of Object.entries(row._closures || {})) {
        if (!closure.remarks.trim()) {
          setBulkError(`Enter ${type} close remarks for ${row.vehicleNumber}.`);
          return;
        }
      }
      if (
        row.vehicleStatus === "Under Maintenance" &&
        !String(row.maintenanceRemarks || "").trim()
      ) {
        setBulkError(`Enter maintenance remarks for ${row.vehicleNumber}.`);
        return;
      }
      if (
        row.attendance === "Absent" &&
        !String(row.absentRemarks || "").trim()
      ) {
        setBulkError(`Enter absent remarks for ${row.vehicleNumber}.`);
        return;
      }
      if (
        (row._editingMonthOpenKm || row.monthOpenKm !== "") &&
        (String(row.monthOpenKm ?? "").trim() === "" ||
          !Number.isFinite(Number(row.monthOpenKm)) ||
          Number(row.monthOpenKm) < 0)
      ) {
        setBulkError(
          `Enter a valid non-negative Month Open KM for ${row.vehicleNumber}.`,
        );
        return;
      }

      if (Number(row.todayKm || 0) > 0 && row.startingKm === "") {
        setBulkError(`Enter Month Open KM for ${row.vehicleNumber} first.`);
        return;
      }
      const vehicleId = row.id ?? row._id;
      if (!vehicleId) {
        setBulkError(
          `Vehicle ID is missing for ${row.vehicleNumber || "one record"}.`,
        );
        return;
      }
      if (!row.vehicleNumber?.trim()) {
        setBulkError("Vehicle number is required.");
        return;
      }
    }
    try {
      setSavingBulk(true);
      const payload = {
        selectedDate,
        vehicles: bulkRows.map((row) => ({
          issueClosures: Object.values(row._closures || {}),
          _id: row._id || null,
          id: row.id || null,
          vehicleNumber:
            row.vehicleNumber
              ?.replace(/[^a-zA-Z0-9/]/g, "")
              .toUpperCase()
              .trim() || "",
          manufacturingYear:
            row.manufacturingYear === "" ||
            row.manufacturingYear === null ||
            row.manufacturingYear === undefined
              ? null
              : Number(row.manufacturingYear),
          siteName: row.siteName?.trim() || "",
          vehicleType: row.vehicleType?.trim() || "",
          dieselScope: row.dieselScope?.trim() || "",
          hireAmount:
            row.hireAmount === "" ||
            row.hireAmount === null ||
            row.hireAmount === undefined
              ? 0
              : Number(row.hireAmount),
          vehicleInDate: row.vehicleInDate || null,
          vehicleOutDate: row.vehicleOutDate || null,
          status:
            row.vehicleStatus === "Under Maintenance"
              ? "Maintenance"
              : row.vehicleStatus,
          activeStatus: row.vehicleStatus === "Active",
          vehicleStatus: row.vehicleStatus || "Active",
          driverName: row.driverName?.trim() || "",
          driverNumber: row.driverNumber?.trim() || "",
          vendorName: row.vendorName?.trim() || "",
          vendorEmail: row.vendorEmail?.trim().toLowerCase() || "",
          monthOpenKmCorrection: Boolean(
            row._editingMonthOpenKm ||
            (!row._hasMonthOpenKm &&
              row.monthOpenKm !== row._initialMonthOpenKm &&
              Number(row.monthOpenKm) !== Number(row._initialMonthOpenKm)),
          ),
          monthOpenKm:
            row.monthOpenKm === "" ||
            row.monthOpenKm === null ||
            row.monthOpenKm === undefined
              ? ""
              : Number(row.monthOpenKm),
          startingKm:
            row.startingKm === "" ||
            row.startingKm === null ||
            row.startingKm === undefined
              ? ""
              : Number(row.startingKm),
          closingKm:
            row.closingKm === "" ||
            row.closingKm === null ||
            row.closingKm === undefined
              ? ""
              : Number(row.closingKm),
          todayKm: Number(row.todayKm || 0),
          monthlyKm:
            row.monthlyKm === "" ||
            row.monthlyKm === null ||
            row.monthlyKm === undefined
              ? 0
              : Number(row.monthlyKm),
          loadIdle: row.loadIdle?.trim() || "",
          attendance: row.attendance || "Present",
          maintenanceRemarks:
            row.vehicleStatus === "Under Maintenance"
              ? String(row.maintenanceRemarks || "").trim()
              : "",
          absentRemarks:
            row.attendance === "Absent"
              ? String(row.absentRemarks || "").trim()
              : "",
          diesel:
            row.diesel === "" || row.diesel === null || row.diesel === undefined
              ? 0
              : Number(row.diesel),
          dieselConsumption:
            row.dieselConsumption === "" ||
            row.dieselConsumption === null ||
            row.dieselConsumption === undefined
              ? 0
              : Number(row.dieselConsumption),
        })),
      };
      console.log("Bulk daily-log payload:", payload);
      const response = await axios.put(`${API_URL}/daily-log/bulk`, payload, {
        ...API_OPTIONS,
        headers: {
          "Content-Type": "application/json",
        },
      });
      const updatedVehicles = Array.isArray(response.data?.vehicles)
        ? response.data.vehicles
        : [];
      const updatedById = new Map();
      updatedVehicles.forEach((vehicle) => {
        const vehicleId = vehicle.id ?? vehicle._id;
        if (vehicleId) {
          updatedById.set(String(vehicleId), vehicle);
        }
      });
      setVehicles((previousVehicles) =>
        previousVehicles.map((vehicle) => {
          const currentId = vehicle.id ?? vehicle._id;
          const updatedVehicle = updatedById.get(String(currentId));
          return updatedVehicle || vehicle;
        }),
      );
      await fetchIssues().catch(() => {});
      if (response.data?.skippedCount > 0) {
        setBulkError(
          "Some rows were not saved: " +
            (response.data.skippedRows || [])
              .map((row) => `${row.id}: ${row.reason}`)
              .join("; "),
        );
        return;
      }
      setShowBulkEdit(false);
      setBulkRows([]);
      setBulkError("");
      showToast(
        response.data?.message || "All vehicle records saved successfully.",
        "success",
      );
    } catch (saveError) {
      console.error("Save daily-log error:", {
        status: saveError.response?.status,
        data: saveError.response?.data,
        message: saveError.message,
      });
      const backendMessage =
        saveError.response?.data?.message ||
        saveError.response?.data?.error ||
        saveError.message ||
        "Unable to save vehicle records.";
      setBulkError(backendMessage);
      showToast(backendMessage, "error");
    } finally {
      setSavingBulk(false);
    }
  };
  return (
    <div className="daily-log-page">
      {toast.show && (
        <div
          className={`daily-toast ${toast.type}`}
          role="status"
          aria-live="polite"
        >
          <span className="daily-toast-icon" aria-hidden="true">
            {toast.type === "success" ? "✓" : "!"}
          </span>
          <span>{toast.message}</span>
        </div>
      )}
      <div className="daily-log-top-section">
        <div className="daily-log-header">
          <div className="daily-log-title-row">
            <button
              type="button"
              className="daily-log-back-button"
              onClick={() =>
                showBulkEdit
                  ? setShowBulkEdit(false)
                  : navigate("/intercartingdash/intercarting")
              }
              disabled={savingBulk}
              aria-label={
                showBulkEdit ? "Back to Daily Log" : "Back to Intercarting"
              }
              title={
                showBulkEdit ? "Back to Daily Log" : "Back to Intercarting"
              }
            >
              <ArrowLeft size={20} />
            </button>
            <div>
              <h1>Daily Log Entry</h1>
              <p>Manage daily operational data across all active sites</p>
            </div>
          </div>
        </div>
        <div className="daily-header-actions">
          <div className="daily-search-box">
            <Search size={18} />
            <input
              type="search"
              disabled={showBulkEdit}
              placeholder="Search vehicle, site or description..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                disabled={showBulkEdit}
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            )}
          </div>
          <div className="daily-date-section">
            <label htmlFor="daily-log-date">Select Date</label>
            <div className="daily-date-input-wrapper">
              <CalendarDays size={18} />
              <input
                id="daily-log-date"
                disabled={showBulkEdit}
                type="date"
                value={selectedDate}
                max={getCurrentDate()}
                onChange={(event) => setSelectedDate(event.target.value)}
              />
            </div>
            <span>{formatSelectedDate(selectedDate)}</span>
          </div>
        </div>
      </div>
      {loading && (
        <div className="daily-log-message">Loading vehicle data...</div>
      )}
      {!loading && error && <div className="daily-log-error">{error}</div>}
      <div className="daily-compact-filters">
        {!loading && (
          <div className="daily-filter-row">
            <div className="single-site-selector" ref={siteSelectorRef}>
              <label>Select Site</label>
              <button
                type="button"
                className="single-site-button"
                disabled={showBulkEdit}
                onClick={() => setShowSiteDropdown((current) => !current)}
              >
                <span>
                  <MapPin size={17} />
                  {selectedSite || "All Sites"}
                </span>
                <ChevronDown size={18} />
              </button>
              {showSiteDropdown && (
                <div className="site-dropdown-list">
                  <button
                    type="button"
                    className={!selectedSite ? "selected" : ""}
                    onClick={() => {
                      setSelectedSite("");
                      setShowSiteDropdown(false);
                      setError("");
                    }}
                  >
                    All Sites
                  </button>
                  {sites.map((site) => (
                    <button
                      type="button"
                      key={site}
                      className={selectedSite === site ? "selected" : ""}
                      onClick={() => {
                        setSelectedSite(site);
                        setShowSiteDropdown(false);
                        setError("");
                      }}
                    >
                      {site}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {(selectedSite || searchTerm) && (
              <button
                type="button"
                className="clear-all-filter-button"
                disabled={showBulkEdit}
                onClick={() => {
                  setSelectedSite("");
                  setSearchTerm("");
                  setError("");
                }}
              >
                <X size={16} />
                Clear Filters
              </button>
            )}
          </div>
        )}
        <div className="vehicle-status-bar">
          <span>
            <i className="status-dot total-records-dot" />
            Total Records: <strong>{vehicles.length}</strong>
          </span>
          <span>
            <i className="status-dot active-dot" />
            Active: <strong>{activeVehicles}</strong>
          </span>
          {canViewMaintenanceReports && (
            <button
              type="button"
              className="daily-absent-trigger daily-maintenance-trigger"
              onClick={() => setShowMaintenance(true)}
              aria-haspopup="dialog"
            >
              <i className="status-dot maintenance-dot" />
              Under Maintenance: <strong>{maintenanceVehicles}</strong>
            </button>
          )}
          <span>
            <i className="status-dot induction-dot" />
            Under Induction: <strong>{inductionVehicles}</strong>
          </span>
          {canViewAbsentReports && (
            <button
              type="button"
              className="daily-absent-trigger"
              onClick={() => setShowAbsent(true)}
              aria-haspopup="dialog"
            >
              <i className="status-dot inactive-dot" />
              Absent: <strong>{absentVehicles}</strong>
            </button>
          )}
        </div>
      </div>
      <div className="daily-log-information">
        <span>
          Site: <strong>{selectedSite || "All Sites"}</strong>
        </span>
        <span>
          Date: <strong>{formatSelectedDate(selectedDate)}</strong>
        </span>
        <span>
          Showing:{" "}
          <strong>
            {showBulkEdit
              ? selectedSiteVehicles.length
              : filteredVehicles.length}
          </strong>
        </span>
      </div>
      <div className="daily-table-toolbar">
        <div>
          <h2>Vehicle Information</h2>
          <p>
            {showBulkEdit
              ? "Edit daily log details. Use the pencil icon to correct saved Month Open KM."
              : "Select a site and click Edit Table to edit every vehicle in that site."}
          </p>
        </div>
        <div className="daily-toolbar-actions">
          {canEditLogs && (
            <button
              type="button"
              className="edit-table-button"
              onClick={openBulkEdit}
              disabled={
                showBulkEdit ||
                !selectedSite ||
                selectedSiteVehicles.length === 0
              }
            >
              <Pencil size={17} />
              {showBulkEdit ? "Editing" : "Edit Table"}
            </button>
          )}
          {canExportLogs && (
            <button
              type="button"
              className="excel-button"
              onClick={() => setDownloadType("excel")}
              disabled={showBulkEdit || vehicles.length === 0}
            >
              <FileSpreadsheet size={17} />
              Excel
            </button>
          )}
          {canExportLogs && (
            <button
              type="button"
              className="pdf-button"
              onClick={() => setDownloadType("pdf")}
              disabled={showBulkEdit || filteredVehicles.length === 0}
            >
              <FileText size={17} />
              PDF
            </button>
          )}
        </div>
      </div>
      {showBulkEdit && (
        <form
          className="bulk-edit-modal daily-inline-edit"
          onSubmit={saveAllChanges}
          aria-label="Edit site vehicle table"
        >
          <div className="bulk-edit-table-wrapper" aria-busy={loadingIssues}>
            <table
              className="bulk-edit-table"
              style={{
                tableLayout: "fixed",
                width: "2855px",
                minWidth: "2855px",
              }}
            >
              <colgroup>
                <col style={{ width: "45px" }} />
                <col style={{ width: "130px" }} />
                <col style={{ width: "145px" }} />
                <col style={{ width: "90px" }} />
                <col style={{ width: "90px" }} />
                <col style={{ width: "115px" }} />
                <col style={{ width: "90px" }} />
                <col style={{ width: "220px" }} />
                <col style={{ width: "145px" }} />
                <col style={{ width: "140px" }} />
                <col style={{ width: "125px" }} />
                <col style={{ width: "180px" }} />
                <col style={{ width: "175px" }} />
                <col style={{ width: "125px" }} />
                <col style={{ width: "260px" }} />
                <col style={{ width: "260px" }} />
                <col style={{ width: "260px" }} />
                <col style={{ width: "260px" }} />
              </colgroup>
              <thead>
                <tr>
                  <th>S.No</th>
                  <th>Vehicle No</th>
                  <th>Month Open KM</th>
                  <th>Starting KM</th>
                  <th>Closing KM</th>
                  <th>Today KM</th>
                  <th>Monthly KM</th>
                  <th>Load / Idle</th>
                  <th>Vehicle Type</th>
                  <th>Site Name</th>
                  <th>Driver Phone</th>
                  <th>Vendor Name</th>
                  <th>Vehicle Status</th>
                  <th>Attendance</th>
                  <th className="absent-remarks-column">Absent Open Remarks</th>
                  <th className="absent-remarks-column">
                    Absent Close Remarks
                  </th>
                  <th className="maintenance-remarks-column">
                    Maintenance Open Remarks
                  </th>
                  <th className="maintenance-remarks-column">
                    Maintenance Close Remarks
                  </th>
                </tr>
              </thead>
              <tbody>
                {bulkRows.map((row, rowIndex) => (
                  <BulkEditRow
                    key={getVehicleId(row) ?? rowIndex}
                    row={row}
                    rowIndex={rowIndex}
                    savingBulk={savingBulk || !issuesReady}
                    selectedDate={selectedDate}
                    handleBulkChange={handleBulkChange}
                    setBulkRows={setBulkRows}
                  />
                ))}
              </tbody>
            </table>
          </div>
          {bulkError && <div className="bulk-edit-error">{bulkError}</div>}
          <div className="bulk-edit-actions">
            <span className="daily-edit-progress" role="status">
              {loadingIssues
                ? "Verifying issue history…"
                : issuesReady
                  ? `${bulkRows.length} vehicles · Editing daily log`
                  : "Issue history unavailable"}
            </span>
            <button
              type="button"
              className="cancel-button"
              onClick={() => setShowBulkEdit(false)}
              disabled={savingBulk}
            >
              Cancel
            </button>
            {canEditLogs && (
              <button
                type="submit"
                className="save-all-button"
                disabled={
                  savingBulk ||
                  loadingIssues ||
                  !issuesReady ||
                  !bulkRows.length
                }
              >
                <Save size={17} />
                {savingBulk ? "Saving All..." : "Save All Changes"}
              </button>
            )}
          </div>
        </form>
      )}
      {!showBulkEdit && (
        <>
          <div className="daily-log-table-wrapper">
            <table
              className="daily-log-table"
              style={{
                tableLayout: "fixed",
                width: "1705px",
                minWidth: "1705px",
              }}
            >
              <colgroup>
                <col style={{ width: "45px" }} />
                <col style={{ width: "130px" }} />
                <col style={{ width: "100px" }} />
                <col style={{ width: "90px" }} />
                <col style={{ width: "90px" }} />
                <col style={{ width: "80px" }} />
                <col style={{ width: "90px" }} />
                <col style={{ width: "220px" }} />
                <col style={{ width: "145px" }} />
                <col style={{ width: "140px" }} />
                <col style={{ width: "125px" }} />
                <col style={{ width: "180px" }} />
                <col style={{ width: "165px" }} />
                <col style={{ width: "105px" }} />
              </colgroup>
              <thead>
                <tr className="group-heading-row">
                  <th colSpan={2}>VEHICLE INFO</th>
                  <th colSpan={6}>DAILY LOG DATA</th>
                  <th colSpan={4}>VEHICLE DETAILS</th>
                  <th colSpan={2}>STATUS</th>
                </tr>
                <tr className="column-heading-row">
                  <th>S.NO</th>
                  <th>VEHICLE NO</th>
                  <th>MONTH OPEN KM</th>
                  <th>STARTING KM</th>
                  <th>CLOSING KM</th>
                  <th>TODAY KM</th>
                  <th>MONTHLY KM</th>
                  <th>LOAD / IDLE</th>
                  <th>TYPE OF VEHICLE</th>
                  <th>SITE NAME</th>
                  <th>DRIVER PH NO</th>
                  <th>VENDOR NAME</th>
                  <th>VEHICLE STATUS</th>
                  <th>ATTENDANCE</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={14} className="no-log-records">
                      Loading vehicles...
                    </td>
                  </tr>
                ) : filteredVehicles.length > 0 ? (
                  paginatedVehicles.map((vehicle, index) => (
                    <tr
                      key={
                        getVehicleId(vehicle) ??
                        `${vehicle.vehicleNumber}-${index}`
                      }
                    >
                      <td>{(currentPage - 1) * rowsPerPage + index + 1}</td>
                      <td>{vehicle.vehicleNumber || "-"}</td>
                      <td>
                        {vehicle.monthOpenKm === 0
                          ? 0
                          : displayKm(vehicle.monthOpenKm)}
                      </td>
                      <td>{displayKm(vehicle.startingKm)}</td>
                      <td>{displayKm(vehicle.closingKm)}</td>
                      <td>{displayTodayKm(vehicle.todayKm)}</td>
                      <td>{displayKm(vehicle.monthlyKm)}</td>
                      <td className="load-idle-description">
                        {vehicle.loadIdle || "-"}
                      </td>
                      <td>{vehicle.vehicleType || "-"}</td>
                      <td>{vehicle.siteName || "-"}</td>
                      <td>{vehicle.driverNumber || "-"}</td>
                      <td>{vehicle.vendorName || "-"}</td>
                      <td>
                        <span
                          className={`vehicle-status-badge ${getVehicleStatus(
                            vehicle,
                          )
                            .toLowerCase()
                            .replaceAll(" ", "-")}`}
                        >
                          {getVehicleStatus(vehicle)}
                        </span>
                      </td>
                      <td>
                        <span
                          className={
                            vehicle.attendance === "Absent"
                              ? "absent-badge"
                              : "present-badge"
                          }
                        >
                          {vehicle.attendance || "Present"}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={14} className="no-log-records">
                      No vehicle records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {!loading && filteredVehicles.length > 0 && (
            <div className="daily-pagination">
              <p>
                Showing <strong>{(currentPage - 1) * rowsPerPage + 1}</strong>{" "}
                to{" "}
                <strong>
                  {Math.min(currentPage * rowsPerPage, filteredVehicles.length)}
                </strong>{" "}
                of <strong>{filteredVehicles.length}</strong> records
              </p>
              <div className="daily-page-buttons">
                <button
                  type="button"
                  onClick={() =>
                    setCurrentPage((page) => Math.max(1, page - 1))
                  }
                  disabled={currentPage === 1}
                  aria-label="Previous page"
                >
                  &lt;
                </button>
                {getPageNumbers().map((page, index) =>
                  page === "..." ? (
                    <span
                      className="daily-pagination-ellipsis"
                      key={`ellipsis-${index}`}
                    >
                      ...
                    </span>
                  ) : (
                    <button
                      type="button"
                      key={page}
                      className={currentPage === page ? "active" : ""}
                      onClick={() => setCurrentPage(page)}
                      aria-current={currentPage === page ? "page" : undefined}
                    >
                      {page}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  onClick={() =>
                    setCurrentPage((page) => Math.min(totalPages, page + 1))
                  }
                  disabled={currentPage === totalPages}
                  aria-label="Next page"
                >
                  &gt;
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {showAbsent && (
        <div
          className="bulk-edit-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowAbsent(false);
          }}
        >
          <section
            className="daily-absent-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="daily-absent-title"
          >
            <div className="bulk-edit-header">
              <div>
                <h2 id="daily-absent-title">Absent Vehicle Details</h2>
                <p>
                  {formatSelectedDate(selectedDate)} ·{" "}
                  {selectedSite || "All Sites"} · {absentVehicles} absent
                  vehicles
                </p>
              </div>
              <button
                type="button"
                autoFocus
                aria-label="Close absent vehicle details"
                onClick={() => setShowAbsent(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="daily-absent-table-wrap">
              <table className="daily-absent-table">
                <thead>
                  <tr>
                    {[
                      "Sr. No.",
                      "Vehicle Number",
                      "Vehicle Type",
                      "Site",
                      "Driver",
                      "Driver Number",
                      "Attendance",
                      "Absent Remarks",
                    ].map((heading) => (
                      <th key={heading}>{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {absentRows.length ? (
                    absentRows.map((vehicle, index) => (
                      <tr key={getVehicleId(vehicle)}>
                        <td>{index + 1}</td>
                        <td>{vehicle.vehicleNumber || "-"}</td>
                        <td>{vehicle.vehicleType || "-"}</td>
                        <td>{vehicle.siteName || "-"}</td>
                        <td>{vehicle.driverName || "-"}</td>
                        <td>{vehicle.driverNumber || "-"}</td>
                        <td>
                          <span className="absent-badge">Absent</span>
                        </td>
                        <td>{vehicle.absentRemarks || "Not recorded"}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8}>No absent vehicles found.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
      {showMaintenance && (
        <div
          className="bulk-edit-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowMaintenance(false);
          }}
        >
          <section
            className="daily-absent-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="daily-maintenance-title"
          >
            <div className="bulk-edit-header">
              <div>
                <h2 id="daily-maintenance-title">
                  Maintenance Vehicle Details
                </h2>
                <p>
                  {formatSelectedDate(selectedDate)} ·{" "}
                  {selectedSite || "All Sites"} · {maintenanceVehicles}{" "}
                  maintenance vehicles
                </p>
              </div>
              <button
                type="button"
                autoFocus
                aria-label="Close maintenance vehicle details"
                onClick={() => setShowMaintenance(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="daily-absent-table-wrap">
              <table className="daily-absent-table">
                <thead>
                  <tr>
                    {[
                      "Sr. No.",
                      "Vehicle Number",
                      "Vehicle Type",
                      "Site",
                      "Driver",
                      "Driver Number",
                      "Vehicle Status",
                      "Maintenance Remarks",
                    ].map((heading) => (
                      <th key={heading}>{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {maintenanceRows.length ? (
                    maintenanceRows.map((vehicle, index) => (
                      <tr key={getVehicleId(vehicle)}>
                        <td>{index + 1}</td>
                        <td>{vehicle.vehicleNumber || "-"}</td>
                        <td>{vehicle.vehicleType || "-"}</td>
                        <td>{vehicle.siteName || "-"}</td>
                        <td>{vehicle.driverName || "-"}</td>
                        <td>{vehicle.driverNumber || "-"}</td>
                        <td>
                          <span className="vehicle-status-badge under-maintenance">
                            Under Maintenance
                          </span>
                        </td>
                        <td>{vehicle.maintenanceRemarks || "Not recorded"}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8}>No maintenance vehicles found.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
      {downloadType && (
        <div
          className="download-confirm-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setDownloadType(null);
            }
          }}
        >
          <div
            className="download-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="download-confirm-title"
          >
            <h2 id="download-confirm-title">
              Download {downloadType === "excel" ? "Excel" : "PDF"}?
            </h2>
            <p>
              {downloadType === "excel"
                ? `Choose a daily report for ${formatSelectedDate(selectedDate)} or a monthly report with every calendar day.`
                : `${filteredVehicles.length} currently displayed records will be downloaded.`}
            </p>
            <div
              className="download-confirm-actions"
              style={
                downloadType === "excel"
                  ? { gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }
                  : undefined
              }
            >
              <button type="button" onClick={() => setDownloadType(null)}>
                Cancel
              </button>
              {downloadType === "excel" ? (
                <>
                  <button
                    type="button"
                    onClick={() => confirmDownload("daily")}
                  >
                    Daily Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => confirmDownload("monthly")}
                  >
                    Monthly Excel
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => confirmDownload()}>
                  Download
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
export default Dailylog;
