import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import {
  ArrowLeft,
  Search,
  RefreshCw,
  Truck,
  Navigation,
  X,
  Save,
  Plus,
  Route,
  FileText,
  Upload,
  Eye,
} from "lucide-react";
import "./cranevehicles.css";
import {
  trackingDocumentFetch,
  trackingModuleFetch,
  getVerifiedEmployee,
} from "../administration/employeeSessionApi";
import {
  EmployeeAccessContext,
  canEmployeeAction,
  trackingModuleForPath,
} from "../administration/administrationAccess";

const BASE = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  "http://localhost:5000"
).replace(/\/+$/, "");
const fetch = (url, options) =>
  trackingModuleFetch(window.location.pathname, url, options);
const text = (value) =>
  value === undefined || value === null || value === "" ? "—" : String(value);
const items = (value) => (Array.isArray(value) ? value : []);
const isCrane = (trip) =>
  ["crane", "cranemovement"].includes(
    String(trip?.movementType || "")
      .toLowerCase()
      .replace(/[\s_-]+/g, ""),
  );
const dimensions = (value) =>
  [value?.length, value?.height, value?.width].some(
    (v) => v !== "" && v != null,
  )
    ? `${text(value?.length)} × ${text(value?.height)} × ${text(value?.width)} FT`
    : "—";
const firstFilled = (...values) =>
  values.find(
    (value) =>
      value !== undefined && value !== null && String(value).trim() !== "",
  ) ?? "";
const latestTracking = (vehicle) => {
  const history = items(vehicle?.dailyTracking);
  return history[history.length - 1] || {};
};

const CraneVehicles = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [trip, setTrip] = useState(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setTrip(null);
    (async () => {
      try {
        const token = localStorage.getItem("token");
        if (!token?.trim() && !getVerifiedEmployee())
          throw new Error(
            "Please sign in with your main administrator account.",
          );
        if (!id) throw new Error("No Crane order selected.");
        const path = /^[a-f\d]{24}$/i.test(id)
          ? encodeURIComponent(id)
          : `trip/${encodeURIComponent(id)}`;
        const response = await fetch(`${BASE}/api/triporders/${path}`, {
          headers: token?.trim() ? { Authorization: `Bearer ${token}` } : {},
          signal: controller.signal,
        });
        const payload = await response.json();
        if (!response.ok)
          throw new Error(payload.message || "Unable to load Crane vehicles.");
        const order =
          payload?.data?.trip ||
          payload?.data?.order ||
          payload?.data ||
          payload?.trip ||
          payload?.order ||
          payload;
        if (!isCrane(order))
          throw new Error("This page is available for Crane orders only.");
        if (!controller.signal.aborted) setTrip(order);
      } catch (err) {
        if (!controller.signal.aborted)
          setError(err.message || "Unable to load vehicles.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [id, revision]);
  const vehicles = useMemo(
    () =>
      items(trip?.allocatedVehicles).map((vehicle) => {
        const savedMovements = [...items(vehicle.craneTrips)].sort(
          (a, b) =>
            new Date(b.updatedAt || b.date || 0) -
            new Date(a.updatedAt || a.date || 0),
        );
        const latestMovement = savedMovements[0] || {};
        return {
          ...vehicle,
          // The requirement is named "Crane" for every vehicle in this order.
          // It is not the actual vehicle type entered during allocation.
          displayType: firstFilled(vehicle.vehicleType, vehicle.type),
          displayLsp: vehicle.lsp || "",
          // LR and E-Way details belong to the saved Crane journey.
          displayLrNo: firstFilled(
            latestMovement.lr?.number,
            vehicle.lr?.number,
          ),
          displayEwayNo: firstFilled(
            latestMovement.ewayBill?.number,
            vehicle.ewayBill?.number,
          ),
          displayWeight:
            latestMovement.loadedWeightTons ?? vehicle.weight ?? null,
          displayTripCount: savedMovements.length,
          displayLoading: firstFilled(
            latestMovement.loading?.status,
            vehicle.loading?.status,
          ),
          displayUnloading: firstFilled(
            latestMovement.unloading?.status,
            vehicle.unloading?.status,
          ),
          // Show what was actually loaded on the latest saved Crane journey.
          // Never fall back to the order's separate materialType field.
          displayLoadedMaterial: firstFilled(
            savedMovements[0]?.loadedMaterial,
            savedMovements[0]?.movementMaterial,
            savedMovements[0]?.material,
          ),
          displayTg: firstFilled(
            savedMovements.find((record) => record.tgNo || record.tgNumber)
              ?.tgNo,
            savedMovements.find((record) => record.tgNo || record.tgNumber)
              ?.tgNumber,
            vehicle.tgNo,
            vehicle.tgNumber,
            vehicle.TGNo,
            trip?.tgNo,
            trip?.tgNumber,
            trip?.TGNo,
            trip?.orderFinalization?.tgNo,
          ),
          displayLocation: firstFilled(
            latestMovement.currentLocation,
            latestTracking(vehicle).currentLocation,
            latestTracking(vehicle).location,
            vehicle.currentLocation,
            vehicle.location,
          ),
          displayStatus: (() => {
            const loading = String(
              latestMovement.loading?.status || vehicle.loading?.status || "",
            ).toLowerCase();
            const unloading = String(
              latestMovement.unloading?.status ||
                vehicle.unloading?.status ||
                "",
            ).toLowerCase();
            const status = firstFilled(
              latestMovement.history?.at(-1)?.status,
              latestMovement.status,
              latestMovement.movementStatus,
              latestTracking(vehicle).status,
              latestTracking(vehicle).movementStatus,
              vehicle.status,
              vehicle.vehicleStatus,
              "Idle",
            );
            if (String(vehicle.vehicleStatus).toLowerCase() === "replaced")
              return "Replaced";
            if (unloading === "completed") return "Unloaded";
            if (unloading === "in progress") return "Unloading";
            if (/breakdown|hold|stopped/i.test(status)) return status;
            if (loading === "in progress") return "Loading Point / Loading";
            return status;
          })(),
        };
      }),
    [trip],
  );
  const visible = vehicles.filter((vehicle) =>
    [
      vehicle.vehicleNumber,
      vehicle.displayType,
      vehicle.displayTg,
      trip?.origin,
      trip?.destination,
      vehicle.displayLocation,
      vehicle.displayStatus,
      vehicle.displayLsp,
      vehicle.displayLoadedMaterial,
      vehicle.displayLrNo,
      vehicle.displayEwayNo,
      vehicle.displayWeight,
      vehicle.displayTripCount,
      vehicle.displayLoading,
      vehicle.displayUnloading,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const activeCount = vehicles.filter(
    (v) => String(v.vehicleStatus || "Active").toLowerCase() !== "replaced",
  ).length;
  return (
    <main className="crane-vehicles-page">
      <header className="crane-vehicles-header">
        <div className="crane-vehicles-heading">
          <button
            type="button"
            className="crane-back"
            onClick={() => navigate(location.state?.returnTo || "/tracking")}
            aria-label="Back to trips"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <span className="crane-eyebrow">CRANE OPERATIONS</span>
            <h1
              style={{
                whiteSpace: "normal",
                overflowWrap: "anywhere",
                lineHeight: 1.25,
              }}
            >
              {trip?.customer && (
                <strong
                  style={{
                    fontSize: "clamp(24px, 2vw, 32px)",
                    fontWeight: 800,
                  }}
                >
                  {text(trip.customer)}{" "}
                </strong>
              )}
              <span style={{ fontSize: 17, fontWeight: 600 }}>
                {trip?.customer ? "· " : ""}Crane Vehicles
              </span>
            </h1>
            <p>
              {text(trip?.tripId)}
              <span>·</span> {text(trip?.origin)} → {text(trip?.destination)}
            </p>
          </div>
        </div>
        <div className="crane-header-actions">
          <span className="crane-count">
            <Truck size={15} />
            {vehicles.length} Vehicles <small>{activeCount} Active</small>
          </span>
          <button
            type="button"
            className="crane-refresh"
            disabled={loading}
            onClick={() => setRevision((v) => v + 1)}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>
      </header>
      <section className="crane-vehicles-panel">
        <div className="crane-table-toolbar">
          <div>
            <h2>
              Allocated vehicles{" "}
              <span className="crane-allocated-count">{visible.length}</span>
            </h2>
            <p>Select a row to view the vehicle’s details.</p>
          </div>
          <label className="crane-search">
            <Search size={16} />
            <input
              aria-label="Search Crane vehicles"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search vehicle, LSP, loaded material..."
            />
          </label>
        </div>
        {error ? (
          <div className="crane-page-message" role="alert">
            {error}
            <button type="button" onClick={() => setRevision((v) => v + 1)}>
              Retry
            </button>
          </div>
        ) : loading ? (
          <div className="crane-page-message" role="status">
            Loading vehicles...
          </div>
        ) : (
          <div className="crane-vehicles-table-wrap">
            <table className="crane-vehicles-table">
              <thead>
                <tr>
                  {[
                    "Vehicle Number",
                    "Type",
                    "LSP",
                    "Loaded Material",
                    "TG No",
                    "Origin",
                    "Destination",
                    "Current Location",
                    "Trip",
                    "Loading",
                    "Unloading",
                    "Weight (Tons)",
                    "Current Status",
                    "Details",
                  ].map((heading) => (
                    <th key={heading}>{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.length ? (
                  visible.map((vehicle, index) => {
                    const allocationId = vehicle.allocationId || vehicle._id;
                    const replaced =
                      String(
                        vehicle.vehicleStatus || "Active",
                      ).toLowerCase() === "replaced";
                    const openDetails = () =>
                      navigate(
                        `/crane-vehicles/${encodeURIComponent(trip._id || id)}/movement/${encodeURIComponent(allocationId)}`,
                        { state: { returnTo: location.state?.returnTo } },
                      );
                    const tone = /unloaded|delivered/i.test(
                      vehicle.displayStatus,
                    )
                      ? "complete"
                      : /breakdown|hold/i.test(vehicle.displayStatus)
                        ? "hold"
                        : /unloading|reached/i.test(vehicle.displayStatus)
                          ? "arrived"
                          : /loading/i.test(vehicle.displayStatus)
                            ? "waiting"
                            : "idle";
                    return (
                      <tr
                        tabIndex={allocationId && !replaced ? 0 : undefined}
                        onClick={() =>
                          allocationId && !replaced && openDetails()
                        }
                        onKeyDown={(e) => {
                          if (
                            e.target === e.currentTarget &&
                            allocationId &&
                            !replaced &&
                            ["Enter", " "].includes(e.key)
                          ) {
                            e.preventDefault();
                            openDetails();
                          }
                        }}
                        key={
                          allocationId || `${vehicle.vehicleNumber}-${index}`
                        }
                      >
                        <td data-label="Vehicle Number">
                          <strong className="crane-vehicle-number">
                            {text(vehicle.vehicleNumber)}
                          </strong>
                        </td>
                        <td data-label="Type">{text(vehicle.displayType)}</td>
                        <td data-label="LSP">{text(vehicle.displayLsp)}</td>
                        <td data-label="Loaded Material">{text(vehicle.displayLoadedMaterial)}</td>
                        <td data-label="TG No" className="crane-mono">
                          {text(vehicle.displayTg)}
                        </td>
                        <td data-label="Origin">{text(trip?.origin)}</td>
                        <td data-label="Destination">{text(trip?.destination)}</td>
                        <td data-label="Current Location">{text(vehicle.displayLocation)}</td>
                        <td data-label="Trip">
                          {vehicle.displayTripCount > 0
                            ? vehicle.displayTripCount
                            : "—"}
                        </td>
                        <td data-label="Loading">{text(vehicle.displayLoading)}</td>
                        <td data-label="Unloading">{text(vehicle.displayUnloading)}</td>
                        <td data-label="Weight (Tons)">
                          {vehicle.displayWeight == null ||
                          vehicle.displayWeight === ""
                            ? "—"
                            : vehicle.displayWeight}
                        </td>
                        <td data-label="Current Status" className={`crane-status-${tone}`}>
                          {text(vehicle.displayStatus)}
                        </td>
                        <td data-label="Details">
                          <button
                            type="button"
                            className="crane-movement-btn"
                            disabled={!allocationId || replaced}
                            onClick={(e) => {
                              e.stopPropagation();
                              openDetails();
                            }}
                          >
                            View details
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={14} className="crane-empty">
                      {vehicles.length
                        ? "No vehicles match your search."
                        : "No vehicles have been allocated to this Crane order."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
};

/* Crane movement form and its independent helpers. */
const safeArray = items;
const getLocalYmd = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const getEwayBillStatus = (number, validUpto, today = getLocalYmd()) => {
  if (!String(number || "").trim() || !validUpto) return "Pending";
  const date = String(validUpto).slice(0, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(new Date(`${date}T00:00:00`).getTime())
  )
    return "Pending";
  const expiry = Date.parse(`${date}T00:00:00`);
  const current = Date.parse(`${today}T00:00:00`);
  const daysRemaining = Math.round((expiry - current) / 86400000);
  if (daysRemaining < 0) return "Expired";
  if (daysRemaining === 0) return "Expires Today";
  if (daysRemaining <= 7) return "Expiring Soon";
  return "Active";
};
const getEwayBillHeading = (number, validUpto, today = getLocalYmd()) => {
  const status = getEwayBillStatus(number, validUpto, today);
  if (status !== "Expiring Soon") return status;
  const [ey, em, ed] = String(validUpto).slice(0, 10).split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  const days = Math.round(
    (Date.UTC(ey, em - 1, ed) - Date.UTC(ty, tm - 1, td)) / 86400000,
  );
  return `${days} ${days === 1 ? "Day" : "Days"} Left`;
};
// Inclusive movement durations are calculated in whole elapsed days.
const calculateHaltingDays = (pointInDate, pointOutDate = "") => {
  if (!pointInDate) return 0;
  const parseDate = (value) => {
    const [year, month, day] = String(value)
      .slice(0, 10)
      .split("-")
      .map(Number);
    if (!year || !month || !day) return null;
    return Date.UTC(year, month - 1, day);
  };
  const start = parseDate(pointInDate);
  const end = parseDate(pointOutDate || getLocalYmd());
  if (start === null || end === null || end < start) return 0;
  return Math.floor((end - start) / 86400000);
};
const movementDayFromLoading = (pointInDate, movementDate) => {
  if (!pointInDate || !movementDate) return 1;
  const parseDate = (value) => {
    const [year, month, day] = String(value)
      .slice(0, 10)
      .split("-")
      .map(Number);
    if (!year || !month || !day) return null;
    return Date.UTC(year, month - 1, day);
  };
  const start = parseDate(pointInDate);
  const current = parseDate(movementDate);
  if (start === null || current === null || current < start) return 1;
  return Math.floor((current - start) / 86400000) + 1;
};
// Build display rows without creating movement records for missing dates.
const buildEveryDayHistory = (
  entries,
  pointInDate,
  pointOutDate,
  today = getLocalYmd(),
) => {
  const dateKey = (value) => {
    const key = String(value || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return "";
    const time = Date.parse(`${key}T00:00:00Z`);
    return Number.isFinite(time) &&
      new Date(time).toISOString().slice(0, 10) === key
      ? key
      : "";
  };
  const saved = safeArray(entries);
  const start = dateKey(pointInDate);
  const end = dateKey(pointOutDate || today);
  if (!start || !end || end < start) {
    return saved
      .slice()
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  }
  const grouped = new Map();
  for (const entry of saved) {
    const key = dateKey(entry.date);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(entry);
  }
  const first = Date.parse(`${start}T00:00:00Z`);
  const last = Date.parse(`${end}T00:00:00Z`);
  const rows = [];
  for (let time = last; time >= first; time -= 86400000) {
    const key = new Date(time).toISOString().slice(0, 10);
    const day = Math.floor((time - first) / 86400000) + 1;
    const updates = grouped.get(key);
    if (updates?.length) {
      rows.push(
        ...updates
          .slice()
          .reverse()
          .map((entry) => ({ ...entry, day, isMissingDay: false })),
      );
    } else {
      rows.push({ date: key, day, isMissingDay: true });
    }
  }
  // Retain legacy entries outside the selected date range.
  rows.push(
    ...saved.filter((entry) => {
      const key = dateKey(entry.date);
      return !key || key < start || key > end;
    }),
  );
  return rows;
};
// Trip duration includes both Loading Point In and Unloading Point Out.
const tripDaysThroughPointOut = (pointInDate, pointOutDate, movementDate) =>
  movementDayFromLoading(
    pointInDate,
    pointOutDate || movementDate || getLocalYmd(),
  );
/* =========================================
   COMPONENT
========================================= */
const cjBASE = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  "http://localhost:5000"
).replace(/\/+$/, "");
const cjlist = (value) => (Array.isArray(value) ? value : []);
const cjdisplay = (value) =>
  value == null || value === "" ? "—" : String(value);
const cjfirstValue = (...values) =>
  values.find(
    (value) =>
      value !== undefined && value !== null && String(value).trim() !== "",
  ) ?? "";
const cjtoday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const cjnewId = () =>
  globalThis.crypto?.randomUUID?.() ||
  `CJ-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const cjlocalTime = (value) => {
  if (!value) return "";
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const cjformatTime = (value) =>
  value
    ? new Date(value).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
const cjoperation = (raw = {}) => ({
  status: raw.status || "Pending",
  pointInAt: cjlocalTime(raw.pointInAt).slice(0, 10),
  completedAt: cjlocalTime(raw.completedAt).slice(0, 10),
  pointOutAt: cjlocalTime(raw.pointOutAt).slice(0, 10),
  remarks: raw.remarks || "",
});
const cjoperationStatus = (operation) =>
  operation.pointOutAt
    ? "Completed"
    : operation.pointInAt
      ? "In Progress"
      : "Pending";
const cjformFor = (record, trip, vehicle) => ({
  journeyId: record?.journeyId || cjnewId(),
  revision: record?.revision,
  date: record?.date || cjtoday(),
  // Each Crane journey has its own movement material. Do not default
  // to the order or allocated-vehicle material.
  loadedMaterial: cjfirstValue(
    record?.loadedMaterial,
    record?.movementMaterial,
    record?.material,
  ),
  loadedWeightTons: record?.loadedWeightTons ?? "",
  tgNo: cjfirstValue(
    record?.tgNo,
    record?.tgNumber,
    vehicle?.tgNo,
    vehicle?.tgNumber,
    vehicle?.TGNo,
    trip?.tgNo,
    trip?.tgNumber,
    trip?.TGNo,
    trip?.orderFinalization?.tgNo,
  ),
  origin: record?.origin || trip?.origin || "",
  destination: record?.destination || trip?.destination || "",
  startKm: record?.startKm ?? "",
  endKm: record?.endKm ?? "",
  currentLocation: record?.currentLocation || "",
  status: record?.status || "Idle",
  lrNumber: record?.lr?.number || "",
  lrDate: record?.lr?.date ? String(record.lr.date).slice(0, 10) : "",
  lrRemarks: record?.lr?.remarks || "",
  ewayBillNumber: record?.ewayBill?.number || "",
  ewayBillValidUpto: record?.ewayBill?.validUpto
    ? String(record.ewayBill.validUpto).slice(0, 10)
    : "",
  lrFile: null,
  ewayBillFile: null,
  podFile: null,
  remarks: record?.remarks || "",
  updatedBy: record?.updatedBy || "",
  loading: cjoperation(record?.loading),
  unloading: cjoperation(record?.unloading),
});
const cjunwrap = (payload) =>
  payload?.data?.trip ||
  payload?.data?.order ||
  payload?.data ||
  payload?.trip ||
  payload?.order ||
  payload;
// The journey's startKm remains its original odometer. Each day has its own
// starting/closing readings. Keep legacy duplicates in storage, but use only
// the latest saved record for each date in the daily view.
const cjdateKey = (value) => String(value || "").slice(0, 10);
const cjkm = (value) => {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
};
const cjSavedTime = (entry) =>
  new Date(entry.savedAt || entry.updatedAt || 0).getTime() || 0;
const cjDailyHistory = (journey) => {
  if (!journey) return [];
  const records = cjlist(journey.history);
  const byDate = new Map();
  for (const entry of records.length ? records : [journey]) {
    const date = cjdateKey(entry.date);
    if (!date) continue;
    const previous = byDate.get(date);
    if (!previous || cjSavedTime(entry) >= cjSavedTime(previous))
      byDate.set(date, { ...entry, date });
  }
  const entries = [...byDate.values()].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const tripStart = cjkm(journey.startKm) ?? cjkm(entries[0]?.startKm);
  let previousClosing = tripStart;
  return entries.map((entry) => {
    const endKm = cjkm(entry.endKm);
    const dailyStartKm = previousClosing;
    const dailyKm =
      endKm !== null && dailyStartKm !== null ? endKm - dailyStartKm : null;
    const runningKm =
      endKm !== null && tripStart !== null ? endKm - tripStart : null;
    if (endKm !== null) previousClosing = endKm;
    return { ...entry, dailyStartKm, dailyKm, runningKm };
  });
};
const cjDailyFields = (entry) => ({
  origin: entry.origin || "",
  destination: entry.destination || "",
  currentLocation: entry.currentLocation || "",
  endKm: entry.endKm ?? "",
  loadedMaterial: cjfirstValue(
    entry.loadedMaterial,
    entry.movementMaterial,
    entry.material,
  ),
  loadedWeightTons: entry.loadedWeightTons ?? "",
  tgNo: cjfirstValue(entry.tgNo, entry.tgNumber),
  status: entry.status || "Idle",
  remarks: entry.remarks || "",
  updatedBy: entry.updatedBy || "",
});
// Journey-level documents and operation details stay current when selecting
// a past movement date; only that day's editable movement fields are restored.
const cjFormForDay = (record, trip, vehicle, date) => {
  const next = cjformFor(record, trip, vehicle);
  if (!date) return next;
  const entry = cjDailyHistory(record).find((item) => item.date === date);
  return { ...next, ...(entry ? cjDailyFields(entry) : {}), date };
};
const cjstatuses = ["Idle", "Moving", "Stopped", "Breakdown", "Reached"];

const CraneJourneyPopup = () => {
  const employee = useContext(EmployeeAccessContext);
  const pageModule = trackingModuleForPath(window.location.pathname);
  const canAdd = !employee || canEmployeeAction(employee, pageModule, "add");
  const canEdit = !employee || canEmployeeAction(employee, pageModule, "edit");
  const canUpload =
    !employee || canEmployeeAction(employee, "tracking.documents", "upload");
  const canDownload =
    !employee || canEmployeeAction(employee, "tracking.documents", "download");

  const { id, allocationId } = useParams();
  const navigate = useNavigate();
  const [trip, setTrip] = useState(null);
  const [form, setForm] = useState(null);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const vehicle = useMemo(
    () =>
      cjlist(trip?.allocatedVehicles).find(
        (v) => String(v.allocationId || v._id) === allocationId,
      ),
    [trip, allocationId],
  );
  const journeys = useMemo(
    () =>
      [...cjlist(vehicle?.craneTrips)].sort(
        (a, b) =>
          String(a.date).localeCompare(String(b.date)) ||
          new Date(a.createdAt) - new Date(b.createdAt),
      ),
    [vehicle],
  );
  const current = journeys.find((j) => j.journeyId === selectedId);
  const totalHistory = journeys
    .flatMap((journey, tripIndex) =>
      cjDailyHistory(journey).map((entry) => ({
        ...entry,
        journeyId: journey.journeyId,
        tripNumber: tripIndex + 1,
        rowKey: `${journey.journeyId}-${entry.date}`,
      })),
    )
    .sort(
      (a, b) => a.date.localeCompare(b.date) || cjSavedTime(a) - cjSavedTime(b),
    );

  const day = form
    ? tripDaysThroughPointOut(
        form.loading.pointInAt,
        form.unloading.pointOutAt,
        form.date,
      )
    : 1;
  const currentDailyHistory = cjDailyHistory(current);
  const history = buildEveryDayHistory(
    currentDailyHistory,
    form?.loading?.pointInAt || form?.date || current?.createdAt,
    form?.unloading?.pointOutAt,
    cjtoday(),
  );
  const earlierUpdates = currentDailyHistory.filter(
    (entry) => entry.date < (form?.date || ""),
  );
  const previousUpdate = earlierUpdates.at(-1);
  const previousReading = [...earlierUpdates]
    .reverse()
    .find((entry) => cjkm(entry.endKm) !== null);
  const dailyStartKm = cjkm(previousReading?.endKm) ?? cjkm(form?.startKm);
  const nextReading = currentDailyHistory.find(
    (entry) => entry.date > (form?.date || "") && cjkm(entry.endKm) !== null,
  );
  const unloadingCompleted = form?.unloading?.status === "Completed";
  const replaced =
    String(vehicle?.vehicleStatus || "").toLowerCase() === "replaced";
  const orderCompleted =
    ["trip complete", "trip completed", "completed"].includes(
      String(trip?.stage || "").toLowerCase(),
    ) || String(trip?.status || "").toLowerCase() === "completed";
  const locked = saving || replaced || orderCompleted;
  const headers = () => {
    const token = localStorage.getItem("token");
    if (!token?.trim() && !getVerifiedEmployee())
      throw new Error("Please sign in with your main administrator account.");
    return token?.trim() ? { Authorization: `Bearer ${token}` } : {};
  };
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setNotice("");
    setTrip(null);
    setForm(null);
    (async () => {
      try {
        const path = /^[a-f\d]{24}$/i.test(id || "")
          ? encodeURIComponent(id)
          : `trip/${encodeURIComponent(id || "")}`;
        const response = await fetch(`${cjBASE}/api/triporders/${path}`, {
          headers: headers(),
          signal: controller.signal,
        });
        const payload = await response.json();
        if (!response.ok)
          throw new Error(payload.message || "Unable to load vehicle.");
        const order = cjunwrap(payload);
        if (
          !["crane", "cranemovement"].includes(
            String(order.movementType || "")
              .toLowerCase()
              .replace(/[\s_-]+/g, ""),
          )
        )
          throw new Error("This page is for Crane vehicles only.");
        const target = cjlist(order.allocatedVehicles).find(
          (v) => String(v.allocationId || v._id) === allocationId,
        );
        if (!target) throw new Error("The selected vehicle was not found.");
        const latest = [...cjlist(target.craneTrips)].sort(
          (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt),
        )[0];
        if (controller.signal.aborted) return;
        setTrip(order);
        setSelectedId(latest?.journeyId || "");
        setForm(cjformFor(latest, order, target));
      } catch (err) {
        if (!controller.signal.aborted)
          setError(err.message || "Unable to load movement.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [id, allocationId, revision]);
  const setField = (name, value) => {
    setError("");
    setNotice("");
    setForm((previous) => {
      if (name !== "date") return { ...previous, [name]: value };
      const entry = cjDailyHistory(current).find((item) => item.date === value);
      return {
        ...previous,
        ...(entry ? cjDailyFields(entry) : {}),
        startKm: current?.startKm ?? previous.startKm,
        date: value,
      };
    });
  };
  const setOperation = (section, name, value) => {
    setError("");
    setNotice("");
    setForm((previous) => ({
      ...previous,
      [section]: { ...previous[section], [name]: value },
    }));
  };
  const addTrip = () => {
    setSelectedId("");
    const next = cjformFor(null, trip, vehicle);
    setForm(next);
    setError("");
    setNotice("");
  };
  const selectTrip = (record) => {
    setSelectedId(record.journeyId);
    setForm(cjformFor(record, trip, vehicle));
    setError("");
    setNotice("");
  };
  const save = async (event) => {
    event.preventDefault();
    if (selectedId ? !canEdit : !canAdd) return;
    if (!form || !vehicle || locked || savingRef.current) return;
    if (
      !form.origin.trim() ||
      !form.destination.trim() ||
      !form.updatedBy.trim() ||
      !form.currentLocation.trim()
    ) {
      setError("From, To, Current Location and Updated By are required.");
      return;
    }
    if (
      form.loadedWeightTons !== "" &&
      (!Number.isFinite(Number(form.loadedWeightTons)) ||
        Number(form.loadedWeightTons) < 0)
    ) {
      setError("Enter a valid loaded weight in tons (zero or greater).");
      return;
    }
    const parseKm = (value) => (value === "" ? null : Number(value));
    // Keep the original trip odometer in startKm for cumulative Running KM.
    // Submit it separately from the derived daily starting reading.
    const startKm = parseKm(
        previousUpdate ? (current?.startKm ?? form.startKm) : form.startKm,
      ),
      endKm = parseKm(form.endKm);
    if (
      [startKm, endKm].some(
        (v) => v != null && (!Number.isFinite(v) || v < 0),
      ) ||
      (endKm != null && (startKm == null || endKm < startKm))
    ) {
      setError("End KM must be at least Start KM.");
      return;
    }
    if (
      (startKm === null || endKm === null) &&
      !currentDailyHistory.some(
        (row) =>
          row.date === form.date && cjkm(row.endKm) === null && endKm === null,
      )
    ) {
      setError("Enter Starting KM and Today KM for this movement.");
      return;
    }
    if (form.podFile && !unloadingCompleted) {
      setError("Complete unloading before uploading POD.");
      return;
    }
    if (
      form.endKm !== "" &&
      dailyStartKm != null &&
      Number(form.endKm) < dailyStartKm
    ) {
      setError("Today KM cannot be less than yesterday KM.");
      return;
    }
    if (endKm !== null && nextReading && endKm > cjkm(nextReading.endKm)) {
      setError(
        "Today KM cannot be greater than the next saved movement's Today KM.",
      );
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const convertOperation = (raw) => ({
        ...raw,
        status: cjoperationStatus(raw),
        ...Object.fromEntries(
          ["pointInAt", "completedAt", "pointOutAt"].map((key) => [
            key,
            raw[key]
              ? new Date(
                  /^\d{4}-\d{2}-\d{2}$/.test(raw[key])
                    ? `${raw[key]}T00:00:00`
                    : raw[key],
                ).toISOString()
              : null,
          ]),
        ),
      });
      const path = `${cjBASE}/api/triporders/${encodeURIComponent(trip._id)}/allocated-vehicles/${encodeURIComponent(vehicle.allocationId)}/crane-trips${selectedId ? `/${encodeURIComponent(selectedId)}` : ""}`;
      const response = await fetch(path, {
        method: selectedId ? "PUT" : "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          loadedWeightTons:
            form.loadedWeightTons === "" ? null : Number(form.loadedWeightTons),
          podFile: undefined,
          lrFile: undefined,
          ewayBillFile: undefined,
          lr: {
            number: form.lrNumber,
            date: form.lrDate,
            remarks: form.lrRemarks,
          },
          ewayBill: {
            number: form.ewayBillNumber,
            validUpto: form.ewayBillValidUpto,
          },
          startKm,
          endKm,
          loading: convertOperation(form.loading),
          unloading: convertOperation(form.unloading),
        }),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.message || "Unable to save trip.");
      const order = cjunwrap(payload);
      const target = cjlist(order.allocatedVehicles).find(
        (v) => v.allocationId === vehicle.allocationId,
      );
      const saved = cjlist(target?.craneTrips).find(
        (j) => j.journeyId === form.journeyId,
      );
      if (!saved)
        throw new Error(
          "The server response did not include the saved trip. Refresh to verify it.",
        );
      let updatedOrder = order;
      let updatedVehicle = target;
      let updatedJourney = saved;
      const pendingFiles = {
        lrFile: form.lrFile,
        ewayBillFile: form.ewayBillFile,
        podFile: form.podFile,
      };
      setTrip(updatedOrder);
      setSelectedId(saved.journeyId);
      setForm({
        ...cjFormForDay(
          updatedJourney,
          updatedOrder,
          updatedVehicle,
          form.date,
        ),
        ...pendingFiles,
      });
      for (const [type, field, label] of [
        ["lr", "lrFile", "LR"],
        ["ewayBill", "ewayBillFile", "E-Way Bill"],
        ["pod", "podFile", "POD"],
      ]) {
        if (!pendingFiles[field]) continue;
        const upload = new FormData();
        upload.append("document", pendingFiles[field]);
        upload.append("uploadedBy", form.updatedBy);
        upload.append("revision", String(updatedJourney.revision));
        const uploaded = await trackingDocumentFetch(
          `${cjBASE}/api/triporders/${encodeURIComponent(updatedOrder._id)}/allocated-vehicles/${encodeURIComponent(vehicle.allocationId)}/crane-trips/${encodeURIComponent(saved.journeyId)}/${type}`,
          { method: "PUT", headers: headers(), body: upload },
        );
        let uploadedResult;
        try {
          uploadedResult = await uploaded.json();
        } catch {
          throw new Error(
            `Movement saved, but ${label} upload could not be confirmed. Your remaining selected files are kept. Refresh to verify before retrying.`,
          );
        }
        if (!uploaded.ok)
          throw new Error(
            `Movement saved, but ${label} upload failed: ${uploadedResult.message || "Please retry"}. Remaining selected files are kept.`,
          );
        updatedOrder = cjunwrap(uploadedResult);
        updatedVehicle = cjlist(updatedOrder.allocatedVehicles).find(
          (v) => v.allocationId === vehicle.allocationId,
        );
        updatedJourney = cjlist(updatedVehicle?.craneTrips).find(
          (j) => j.journeyId === saved.journeyId,
        );
        if (!updatedJourney)
          throw new Error(
            "Movement saved, but uploaded document could not be confirmed. Refresh to verify.",
          );
        pendingFiles[field] = null;
        setTrip(updatedOrder);
        setForm({
          ...cjFormForDay(
            updatedJourney,
            updatedOrder,
            updatedVehicle,
            form.date,
          ),
          ...pendingFiles,
        });
      }
      setNotice(
        "Movement saved for this trip. Use Add Trip for another journey on the same date.",
      );
    } catch (err) {
      setError(err.message || "Unable to save trip.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const viewPod = async (type = "pod") => {
    let preview = window.open("", "_blank");
    try {
      if (!current?.[type]?.fileName) throw new Error("Save a document first.");
      const response = await trackingDocumentFetch(
        `${cjBASE}/api/triporders/${encodeURIComponent(trip._id)}/allocated-vehicles/${encodeURIComponent(vehicle.allocationId)}/crane-trips/${encodeURIComponent(current.journeyId)}/${type}/file`,
        { headers: headers() },
      );
      if (!response.ok) throw new Error("Unable to view document.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      if (preview) preview.location.href = url;
      else {
        const link = document.createElement("a");
        link.href = url;
        link.download = current[type].fileName;
        link.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      if (preview) preview.close();
      setError(err.message);
    }
  };
  const documentUpload = (type, field, label) => (
    <div className="trip-pod-upload-row">
      <div className="trip-pod-file-info">
        <span className="trip-pod-file-icon">
          <FileText size={16} />
        </span>
        <div>
          <small>{label} FILE</small>
          <strong>
            {form[field]?.name ||
              current?.[type]?.fileName ||
              "No file selected"}
          </strong>
        </div>
      </div>
      <div className="trip-pod-actions">
        <label
          className={`trip-document-upload-button ${locked || !canUpload ? "disabled" : ""}`}
        >
          <Upload size={13} />
          {current?.[type]?.fileName ? "Replace" : "Upload"}
          <input
            key={`${selectedId}-${field}-${form[field] ? "chosen" : "empty"}`}
            type="file"
            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
            disabled={locked || !canUpload}
            onChange={(event) =>
              setField(field, event.target.files?.[0] || null)
            }
          />
        </label>
        {form[field] && (
          <button
            type="button"
            className="trip-document-view-button"
            disabled={locked}
            onClick={() => setField(field, null)}
          >
            Clear selected
          </button>
        )}
        {current?.[type]?.fileName && (
          <button
            type="button"
            className="trip-document-view-button"
            disabled={!canDownload}
            onClick={() => viewPod(type)}
          >
            <Eye size={13} />
            View
          </button>
        )}
      </div>
    </div>
  );
  const input = (name, label, type = "text") => (
    <label>
      <span>{label}</span>
      <input
        type={type}
        value={form[name]}
        onChange={(e) => setField(name, e.target.value)}
        min={type === "number" ? "0" : undefined}
        step={type === "number" ? "0.01" : undefined}
        required={["date", "origin", "destination", "updatedBy"].includes(name)}
      />
    </label>
  );
  const back = () => navigate(`/crane-vehicles/${encodeURIComponent(id)}`);
  return (
    <main className="trip-list-page crane-journey-page">
      <div className="trip-movement-overlay" role="dialog" aria-modal="true">
        <form className="trip-movement-modal" onSubmit={save}>
          <header className="trip-movement-head">
            <div className="trip-movement-title">
              <span className="trip-movement-title-icon">
                <Navigation size={18} />
              </span>
              <div>
                <small>CRANE VEHICLE MOVEMENT</small>
                <h2>{cjdisplay(trip?.tripId)}</h2>
                <p>
                  {cjdisplay(vehicle?.vehicleNumber)} ·{" "}
                  {cjdisplay(form?.origin)} → {cjdisplay(form?.destination)}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="trip-movement-close"
              disabled={saving}
              onClick={back}
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </header>
          <div className="trip-movement-body">
            {error && (
              <p role="alert" style={{ color: "#b91c1c" }}>
                {error}
              </p>
            )}
            {notice && (
              <p role="status" style={{ color: "#087f79" }}>
                {notice}
              </p>
            )}
            {loading ? (
              <div className="trip-movement-empty">
                Loading selected vehicle...
              </div>
            ) : !vehicle || !form ? (
              <div className="trip-movement-empty">
                Unable to display this vehicle.{" "}
                <button type="button" onClick={() => setRevision((v) => v + 1)}>
                  Retry
                </button>
              </div>
            ) : (
              <>
                <div className="trip-movement-vehicle-tabs">
                  {journeys.map((record, index) => (
                    <button
                      type="button"
                      key={record.journeyId}
                      disabled={saving}
                      className={`trip-movement-vehicle-tab ${selectedId === record.journeyId ? "active" : ""}`}
                      onClick={() => selectTrip(record)}
                    >
                      <Route size={14} />
                      <span>
                        <strong>Trip {index + 1}</strong>
                        <small>
                          {record.date} · {record.status}
                        </small>
                      </span>
                    </button>
                  ))}
                  {!selectedId && (
                    <button
                      type="button"
                      className="trip-movement-vehicle-tab active"
                    >
                      <Route size={14} />
                      <span>
                        <strong>Trip {journeys.length + 1}</strong>
                        <small>New · Not saved</small>
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="trip-movement-vehicle-tab"
                    disabled={locked || !canAdd}
                    onClick={addTrip}
                  >
                    <Plus size={16} />
                    <span>
                      <strong>Add Trip</strong>
                      <small>Same date allowed</small>
                    </span>
                  </button>
                </div>
                <section className="trip-movement-summary crane-journey-summary">
                  {[
                    ["Vehicle", vehicle.vehicleNumber],
                    ["Loaded Material", form.loadedMaterial],
                    ["TG No", form.tgNo],
                    ["Current Location", form.currentLocation],
                    [
                      "Running KM",
                      form.startKm !== "" && form.endKm !== ""
                        ? `${Number(form.endKm) - Number(form.startKm)} KM`
                        : "—",
                    ],
                    ["Status", form.status],
                    ["Driver", vehicle.driver?.name],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <span>{label}</span>
                      <strong>{cjdisplay(value)}</strong>
                    </div>
                  ))}
                </section>
                {(replaced || orderCompleted) && (
                  <p role="status">
                    This vehicle or order is closed. Saved trips are available
                    for viewing.
                  </p>
                )}
                <fieldset
                  disabled={locked}
                  style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
                >
                  <section className="trip-movement-form-card">
                    <div className="trip-movement-section-title">
                      <div>
                        <small>DAILY TRACKING</small>
                        <h3>
                          {selectedId
                            ? "Movement Details"
                            : "Add Movement Details"}
                        </h3>
                      </div>
                      <span>Day {day}</span>
                    </div>
                    <div className="trip-movement-form-grid">
                      {input("date", "Date", "date")}
                      <label>
                        <span>Day</span>
                        <input type="number" value={day} readOnly />
                      </label>
                      <label>
                        <span>
                          {previousUpdate
                            ? "Yesterday KM"
                            : "Starting Odometer KM"}
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={
                            previousUpdate && current?.startKm != null
                              ? (dailyStartKm ?? "")
                              : form.startKm
                          }
                          readOnly={
                            !!previousUpdate &&
                            dailyStartKm !== null &&
                            current?.startKm != null
                          }
                          onChange={(e) => setField("startKm", e.target.value)}
                        />
                      </label>
                      {input("endKm", "Today KM *", "number")}
                      <label>
                        <span>Yesterday Location</span>
                        <input
                          value={previousUpdate?.currentLocation || ""}
                          readOnly
                        />
                      </label>
                      {input("currentLocation", "Current Location *")}
                      {input("origin", "From *")}
                      {input("destination", "To *")}
                      <label>
                        <span>Status</span>
                        <select
                          value={form.status}
                          onChange={(e) => setField("status", e.target.value)}
                        >
                          {cjstatuses.map((status) => (
                            <option key={status}>{status}</option>
                          ))}
                        </select>
                      </label>
                      {input("updatedBy", "Updated By *")}
                      {input("loadedMaterial", "Loaded Material")}
                      {input("tgNo", "TG No")}
                      {input("loadedWeightTons", "Weight (tons)", "number")}
                      {input("remarks", "Remarks")}
                    </div>
                  </section>
                  <section className="trip-movement-operation-grid">
                    {["loading", "unloading"].map((section) => (
                      <div
                        className="trip-movement-operation-card"
                        key={section}
                      >
                        <div className="trip-movement-operation-head">
                          <div>
                            <small>VEHICLE OPERATION</small>
                            <h3>
                              {section === "loading" ? "Loading" : "Unloading"}{" "}
                              Details
                            </h3>
                          </div>
                        </div>
                        <div className="trip-movement-operation-fields">
                          {[
                            ["Point In", "pointInAt"],
                            [
                              section === "loading"
                                ? "Loaded Date"
                                : "Unloaded Date",
                              "completedAt",
                            ],
                            ["Point Out", "pointOutAt"],
                          ].map(([label, name]) => (
                            <label key={name}>
                              <span>{label}</span>
                              <input
                                type="date"
                                value={form[section][name]}
                                onChange={(e) =>
                                  setOperation(section, name, e.target.value)
                                }
                              />
                            </label>
                          ))}
                          <label className="trip-movement-operation-status">
                            <span>Status</span>
                            <input
                              value={cjoperationStatus(form[section])}
                              readOnly
                            />
                          </label>
                          <label>
                            <span>Halting Days</span>
                            <input
                              value={calculateHaltingDays(
                                form[section].pointInAt,
                                form[section].pointOutAt,
                              )}
                              readOnly
                            />
                          </label>
                          <label>
                            <span>Remarks</span>
                            <input
                              value={form[section].remarks}
                              onChange={(e) =>
                                setOperation(section, "remarks", e.target.value)
                              }
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                  </section>
                </fieldset>
                <section className="trip-movement-documents">
                  <div className="trip-movement-section-title">
                    <div>
                      <small>TRIP DOCUMENTS</small>
                      <h3>LR, E-Way Bill & POD Documents</h3>
                    </div>
                    <span>Selected Trip</span>
                  </div>
                  <div className="trip-movement-document-grid">
                    <div className="trip-movement-document-card">
                      <div className="trip-movement-document-head">
                        <span className="trip-movement-document-icon">
                          <FileText size={16} />
                        </span>
                        <div>
                          <small>LORRY RECEIPT</small>
                          <h4>LR Details</h4>
                        </div>
                        <b className={form.lrNumber ? "uploaded" : ""}>
                          {form.lrNumber ? "Entered" : "Pending"}
                        </b>
                      </div>
                      <div className="trip-movement-document-fields">
                        <label>
                          <span>LR Number *</span>
                          <input
                            disabled={locked}
                            value={form.lrNumber}
                            onChange={(e) =>
                              setField("lrNumber", e.target.value)
                            }
                            placeholder="Enter LR number"
                          />
                        </label>
                        <label>
                          <span>LR Date</span>
                          <input
                            disabled={locked}
                            type="date"
                            value={form.lrDate}
                            onChange={(e) => setField("lrDate", e.target.value)}
                          />
                        </label>
                        <label>
                          <span>Remarks</span>
                          <input
                            disabled={locked}
                            value={form.lrRemarks}
                            onChange={(e) =>
                              setField("lrRemarks", e.target.value)
                            }
                            placeholder="Enter remarks"
                          />
                        </label>
                      </div>
                      {documentUpload("lr", "lrFile", "LR")}
                    </div>
                    <div className="trip-movement-document-card">
                      <div className="trip-movement-document-head">
                        <span className="trip-movement-document-icon">
                          <FileText size={16} />
                        </span>
                        <div>
                          <small>E-WAY BILL</small>
                          <h4>E-Way Bill Details</h4>
                        </div>
                        <b
                          className={`eway-status-${getEwayBillStatus(form.ewayBillNumber, form.ewayBillValidUpto, cjtoday()).toLowerCase().replace(/\s+/g, "-")}`}
                        >
                          {getEwayBillHeading(
                            form.ewayBillNumber,
                            form.ewayBillValidUpto,
                            cjtoday(),
                          )}
                        </b>
                      </div>
                      <div className="trip-movement-document-fields">
                        <label>
                          <span>E-Way Bill Number</span>
                          <input
                            disabled={locked}
                            value={form.ewayBillNumber}
                            onChange={(e) =>
                              setField("ewayBillNumber", e.target.value)
                            }
                            placeholder="Enter E-Way Bill number"
                          />
                        </label>
                        <label>
                          <span>Valid Upto</span>
                          <input
                            disabled={locked}
                            type="date"
                            value={form.ewayBillValidUpto}
                            onChange={(e) =>
                              setField("ewayBillValidUpto", e.target.value)
                            }
                          />
                        </label>
                        <label>
                          <span>Status</span>
                          <input
                            disabled={locked}
                            value={getEwayBillStatus(
                              form.ewayBillNumber,
                              form.ewayBillValidUpto,
                              cjtoday(),
                            )}
                            readOnly
                            aria-label="Automatically calculated E-Way Bill status"
                          />
                        </label>
                      </div>
                      {documentUpload("ewayBill", "ewayBillFile", "E-WAY BILL")}
                    </div>
                    <div className="trip-movement-document-card trip-pod-full-row">
                      <div className="trip-movement-document-head">
                        <span className="trip-movement-document-icon">
                          <FileText size={16} />
                        </span>
                        <div>
                          <small>PROOF OF DELIVERY</small>
                          <h4>POD Document</h4>
                        </div>
                        <b
                          className={
                            current?.pod?.fileName || form.podFile
                              ? "uploaded"
                              : ""
                          }
                        >
                          {current?.pod?.fileName || form.podFile
                            ? "Uploaded"
                            : "Pending"}
                        </b>
                      </div>
                      <div className="trip-pod-upload-row">
                        <div className="trip-pod-file-info">
                          <span className="trip-pod-file-icon">
                            <FileText size={16} />
                          </span>
                          <div>
                            <small>POD FILE</small>
                            <strong
                              title={
                                form.podFile?.name ||
                                current?.pod?.fileName ||
                                ""
                              }
                            >
                              {form.podFile?.name ||
                                current?.pod?.fileName ||
                                "No POD file selected"}
                            </strong>
                          </div>
                        </div>
                        <div className="trip-pod-actions">
                          <label
                            className={`trip-document-upload-button ${!unloadingCompleted ? "disabled" : ""}`}
                            title={
                              !unloadingCompleted
                                ? "Complete unloading before uploading POD"
                                : ""
                            }
                          >
                            <Upload size={13} />
                            {current?.pod?.fileName ? "Replace" : "Choose File"}
                            <input
                              type="file"
                              accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                              disabled={locked || !unloadingCompleted}
                              onChange={(e) =>
                                setField("podFile", e.target.files?.[0] || null)
                              }
                            />
                          </label>
                          {current?.pod?.fileName && (
                            <button
                              type="button"
                              className="trip-document-view-button"
                              onClick={() => viewPod()}
                            >
                              <Eye size={13} />
                              View
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
                <section
                  className="trip-movement-section cj-total-history"
                  aria-label="Full vehicle movement history"
                >
                  <div className="trip-movement-section-head">
                    <div>
                      <small>ALL TRIPS · SAVED UPDATES</small>
                      <h3>Total Movement History</h3>
                    </div>
                    <span>
                      {totalHistory.length} updates · {journeys.length} trips
                    </span>
                  </div>
                  <div style={{ overflowX: "auto", maxHeight: "380px" }}>
                    <table
                      style={{
                        width: "100%",
                        minWidth: "1100px",
                        borderCollapse: "collapse",
                        fontSize: "11px",
                        textAlign: "left",
                      }}
                    >
                      <thead>
                        <tr>
                          {[
                            "Trip",
                            "Date",
                            "From",
                            "To",
                            "Location",
                            "Start KM",
                            "Today KM",
                            "Daily KM",
                            "Running KM",
                            "Status",
                            "Updated by",
                            "Saved at",
                            "Remarks",
                          ].map((label) => (
                            <th
                              key={label}
                              scope="col"
                              style={{
                                padding: "11px 12px",
                                background: "#edf6f8",
                                color: "#42677b",
                                position: "sticky",
                                top: 0,
                              }}
                            >
                              {label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {totalHistory.map((entry) => (
                          <tr key={entry.rowKey}>
                            {[
                              `Trip ${entry.tripNumber}`,
                              entry.date,
                              entry.origin,
                              entry.destination,
                              entry.currentLocation,
                              entry.dailyStartKm,
                              entry.endKm,
                              entry.dailyKm,
                              entry.runningKm,
                              entry.status,
                              entry.updatedBy,
                              cjformatTime(entry.savedAt || entry.updatedAt),
                              entry.remarks,
                            ].map((value, index) => (
                              <td
                                key={index}
                                style={{
                                  padding: "10px 12px",
                                  borderBottom: "1px solid #e5edf2",
                                  color: "#254b5e",
                                }}
                              >
                                {cjdisplay(value)}
                              </td>
                            ))}
                          </tr>
                        ))}
                        {!totalHistory.length && (
                          <tr>
                            <td
                              colSpan={13}
                              style={{ padding: "24px", textAlign: "center" }}
                            >
                              No saved movement history yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}
          </div>
          <footer className="trip-movement-footer">
            <div className="trip-movement-footer-message" />
            <div className="trip-movement-footer-actions">
              <button
                type="button"
                className="trip-movement-cancel"
                disabled={saving}
                onClick={back}
              >
                Close
              </button>
              <button
                type="submit"
                className="trip-movement-save"
                disabled={
                  locked ||
                  loading ||
                  !vehicle ||
                  (selectedId ? !canEdit : !canAdd)
                }
              >
                <Save size={15} />
                {saving ? "Saving..." : "Save Movement"}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </main>
  );
};

export { CraneJourneyPopup };
export default CraneVehicles;

// Read-only tracking list: owned by CraneVehicles, independent of the operations page.
const craneTableStatus = (item) => {
  const saved = String(
    item.status || item.movementStatus || item.vehicleStatus || "Idle",
  );
  const unloading = String(item.unloading?.status || "").toLowerCase();
  const loading = String(item.loading?.status || "").toLowerCase();
  if (unloading === "completed") return { label: "Unloaded", tone: "complete" };
  if (/breakdown|hold/i.test(saved)) return { label: saved, tone: "hold" };
  if (unloading === "in progress")
    return { label: "Unloading", tone: "arrived" };
  if (/waiting for unloading|reached/i.test(saved))
    return { label: "Waiting for Unloading", tone: "arrived" };
  if (loading === "in progress" || /loading point|^loading$/i.test(saved))
    return { label: "Loading Point / Loading", tone: "waiting" };
  return { label: saved, tone: "idle" };
};
export function CraneTrackingTable({
  origin,
  destination,
  vehicles,
  craneSearch,
  setCraneSearch,
  documentError,
  vehicleId,
  display,
  setSelectedVehicle,
  setDocumentError,
  setActiveTab,
  setCraneDetailOpen,
}) {
  return (
    <section className="crt-panel" aria-label="Crane vehicle list">
      <div className="crt-toolbar">
        <div>
          <h2>
            Allocated vehicles <span>{vehicles.length}</span>
          </h2>
          <p>Select a row to view the vehicle’s details.</p>
        </div>
        <div className="crt-toolbar-actions">
          <label className="crt-search">
            <span className="vdt-sr-only">Search vehicles</span>
            <input
              value={craneSearch}
              onChange={(event) => setCraneSearch(event.target.value)}
              placeholder="Search vehicle, LSP, loaded material, TG…"
            />
          </label>
        </div>
      </div>
      {documentError && (
        <p className="vdt-error" role="alert">
          {documentError}
        </p>
      )}
      <div className="crt-scroll">
        <table className="crt-table">
          <thead>
            <tr>
              {[
                "Vehicle number",
                "Type",
                "LSP",
                "Loaded Material",
                "TG No",
                "Origin",
                "Destination",
                "Current Location",
                "Trip",
                "Loading",
                "Unloading",
                "Weight (tons)",
                "Current Status",
                "Details",
              ].map((label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {vehicles
              .filter((item) =>
                [
                  item.vehicleNumber,
                  item.vehicleNo,
                  item.vehicleType,
                  item.type,
                  item.lsp,
                  item.loadedMaterial,
                  item.tgNo,
                  origin,
                  destination,
                  item.currentLocation,
                  item._craneTripNumber,
                  item.loading?.status,
                  item.unloading?.status,
                  craneTableStatus(item).label,
                ]
                  .filter(Boolean)
                  .join(" ")
                  .toLowerCase()
                  .includes(craneSearch.trim().toLowerCase()),
              )
              .map((item, index) => {
                const openDetails = () => {
                  setSelectedVehicle(vehicleId(item));
                  setDocumentError("");
                  setActiveTab("overview");
                  setCraneDetailOpen(true);
                };
                const status = craneTableStatus(item);
                return (
                  <tr
                    key={vehicleId(item) || index}
                    tabIndex={0}
                    aria-label={`View ${display(item.vehicleNumber || item.vehicleNo)}`}
                    onClick={openDetails}
                    onKeyDown={(event) => {
                      if (
                        event.target === event.currentTarget &&
                        (event.key === "Enter" || event.key === " ")
                      ) {
                        event.preventDefault();
                        openDetails();
                      }
                    }}
                  >
                    <td data-label="Vehicle Number">
                      <strong>
                        {display(item.vehicleNumber || item.vehicleNo)}
                      </strong>
                    </td>
                    <td data-label="Type">{display(item.vehicleType || item.type)}</td>
                    <td data-label="LSP">{display(item.lsp)}</td>
                    <td data-label="Loaded Material">{display(item.loadedMaterial)}</td>
                    <td data-label="TG No">{display(item.tgNo)}</td>
                    <td data-label="Origin">{display(origin)}</td>
                    <td data-label="Destination">{display(destination)}</td>
                    <td data-label="Current Location">{display(item.currentLocation)}</td>
                    <td data-label="Trip">
                      {item._craneTripNumber
                        ? `Trip ${item._craneTripNumber}`
                        : "—"}
                    </td>
                    <td data-label="Loading">
                      {item._craneJourneyId
                        ? display(item.loading?.status)
                        : "—"}
                    </td>
                    <td data-label="Unloading">
                      {item._craneJourneyId
                        ? display(item.unloading?.status)
                        : "—"}
                    </td>
                    <td data-label="Weight (Tons)">
                      {(item.loadedWeightTons ?? item.weight) == null ||
                      (item.loadedWeightTons ?? item.weight) === ""
                        ? "—"
                        : `${item.loadedWeightTons ?? item.weight} TON`}
                    </td>
                    <td data-label="Current Status" className={`crt-status crt-${status.tone}`}>
                      {status.label}
                    </td>
                    <td data-label="Details">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          openDetails();
                        }}
                      >
                        View details
                      </button>
                    </td>
                  </tr>
                );
              })}
            {!vehicles.some((item) =>
              [
                item.vehicleNumber,
                item.vehicleNo,
                item.vehicleType,
                item.type,
                item.lsp,
                item.loadedMaterial,
                item.tgNo,
                origin,
                destination,
                item.currentLocation,
                item._craneTripNumber,
                item.loading?.status,
                item.unloading?.status,
                craneTableStatus(item).label,
              ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
                .includes(craneSearch.trim().toLowerCase()),
            ) && (
              <tr>
                <td colSpan={14} className="crt-empty">
                  {vehicles.length
                    ? "No matching vehicles."
                    : "No vehicles allocated to this trip."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="crt-footer">
        {vehicles.length} allocated vehicles · Click a row to view details
      </div>
    </section>
  );
}
export function CraneTrackingPage({ DetailsPage }) {
  return <DetailsPage CraneTable={CraneTrackingTable} />;
}
