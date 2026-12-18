import React, { useContext, useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  Truck,
  ChevronDown,
  Filter,
  Download,
  FileText,
  BarChart3,
  FileSpreadsheet,
  X,
} from "lucide-react";
import "./projectmovement.css";
import ExcelJS from "exceljs/dist/exceljs.min.js";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  trackingModuleFetch,
  getVerifiedEmployee,
} from "../administration/employeeSessionApi";
import {
  EmployeeAccessContext,
  canEmployeeAction,
} from "../administration/administrationAccess";
const reportDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return `${String(date.getDate()).padStart(2, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${date.getFullYear()}`;
};
const reportStatus = (vehicle) => {
  const unloading = String(vehicle?.unloading?.status || "").toLowerCase();
  const loading = String(vehicle?.loading?.status || "").toLowerCase();
  if (unloading === "in progress") return "Unloading Process";
  if (unloading === "completed") return "Unloading Completed";
  if (loading === "in progress") return "Loading Process";
  return vehicle?.status || vehicle?.vehicleStatus || "Pending";
};

const API =
  (
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    "http://localhost:5000"
  ).replace(/\/+$/, "") + "/api/triporders";
const fetch = (url, options) =>
  trackingModuleFetch(window.location.pathname, url, options);
const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => String(v?.$oid ?? v ?? "");
const materialOf = (order, vehicle) => {
  const requirement = arr(order.vehicleRequirements).find(
    (r) =>
      vehicle.requirementId &&
      str(r.requirementId || r._id) === str(vehicle.requirementId),
  );
  return (
    str(vehicle.materialType || requirement?.materialType || "").trim() ||
    "Not specified"
  );
};
// Resolve the vehicle's own linked requirement and approved quotation.
const linkedRecord = (records, id, field) => {
  const key = str(id).trim();
  return key
    ? arr(records).find((record) =>
        [record[field], record._id].some((value) => str(value).trim() === key),
      )
    : undefined;
};
const firstText = (...values) =>
  values
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .find((value) => value && value !== "—" && value !== "-") || "—";
// Show each saved project route once, including requirements awaiting allocation.
const projectHeaderRoute = (order, groups) => {
  if (!order) return "";
  const origins = new Map();
  const fallback = (field) => firstText(
    order[field], order.orderFinalization?.[field], order.enquiryDetails?.[field],
  );
  const add = (source, requirement) => {
    const from = firstText(source?.origin, requirement?.origin, fallback("origin"));
    const to = firstText(source?.destination, requirement?.destination, fallback("destination"));
    if (to === "—") return;
    const key = from.toLowerCase().replace(/\s+/g, " ");
    if (!origins.has(key)) origins.set(key, { from, destinations: new Map() });
    const destinations = origins.get(key).destinations;
    const destinationKey = to.toLowerCase().replace(/\s+/g, " ");
    if (!destinations.has(destinationKey)) destinations.set(destinationKey, to);
  };
  arr(order.vehicleRequirements).forEach((requirement) => add(requirement));
  arr(order.projectVehicleAllocationRequests).forEach((request) => {
    if (!/^(rejected|cancelled|canceled|replaced)$/i.test(str(request.status).trim())) {
      add(request, linkedRecord(order.vehicleRequirements, request.requirementId, "requirementId"));
    }
  });
  groups.flatMap((group) => group.vehicles).forEach((vehicle) => {
    const confirmation = linkedRecord(order.vehicleConfirmations, vehicle.confirmationId, "confirmationId");
    add(vehicle, linkedRecord(order.vehicleRequirements, vehicle.requirementId || confirmation?.requirementId, "requirementId"));
  });
  if (!origins.size) add(order);
  return [...origins.values()].map(({ from, destinations }) =>
    (from === "—" ? "" : from + " → ") + [...destinations.values()].join(", "),
  ).join("  |  ");
};

const vehicleDetailsOf = (order, vehicle) => {
  const confirmation = linkedRecord(
    order.vehicleConfirmations,
    vehicle.confirmationId,
    "confirmationId",
  );
  const requirement = linkedRecord(
    order.vehicleRequirements,
    vehicle.requirementId || confirmation?.requirementId,
    "requirementId",
  );
  const quotation = linkedRecord(
    order.trafficQuotations,
    vehicle.quotationId || confirmation?.quotationId,
    "quotationId",
  );
  return {
    vehicleType: firstText(
      vehicle.vehicleType,
      vehicle.type,
      requirement?.vehicleType,
      quotation?.vehicleType,
    ),
    transporter: firstText(
      quotation?.transporter,
      vehicle.transporter,
      vehicle.lsp,
    ),
  };
};
// Resolve saved set numbers without guessing from vehicle position.
const setNumberOf = (order, vehicle) => {
  const requests = arr(order.projectVehicleAllocationRequests);
  const confirmationId = str(vehicle.confirmationId).trim();
  const exact = requests.filter(
    (r) => confirmationId && str(r.confirmationId).trim() === confirmationId,
  );
  const legacy = requests.filter(
    (r) =>
      vehicle.requirementId &&
      str(r.requirementId) === str(vehicle.requirementId),
  );
  const request =
    exact.length === 1
      ? exact[0]
      : !exact.length && legacy.length === 1 && !legacy[0].confirmationId
        ? legacy[0]
        : undefined;
  const confirmation = linkedRecord(
    order.vehicleConfirmations,
    vehicle.confirmationId,
    "confirmationId",
  );
  for (const source of [request, vehicle, confirmation]) {
    const n = Number(source?.setNumber);
    if (Number.isSafeInteger(n) && n > 0) return String(n);
    const match = str(source?.setId).match(/(?:^|:)SET[:\s_-]*0*(\d+)$/i);
    if (match && Number(match[1]) > 0) return String(Number(match[1]));
  }
  return "";
};
const materialKey = (value) => value.trim().toLowerCase();
function groupsFor(order) {
  const requests = arr(order.projectVehicleAllocationRequests);
  const groups = new Map();
  const batch = (r) => str(r.batchId || r.requestBatchId);
  [...requests]
    .sort(
      (a, b) =>
        (Date.parse(a.requestedAt) || 0) - (Date.parse(b.requestedAt) || 0),
    )
    .forEach((r) => {
      const key = batch(r);
      if (key && !groups.has(key))
        groups.set(key, {
          key,
          label: `Batch ${String(groups.size + 1).padStart(2, "0")}`,
          vehicles: [],
        });
    });
  arr(order.allocatedVehicles)
    .filter((v) => str(v.vehicleStatus).trim().toLowerCase() !== "replaced")
    .forEach((v) => {
      const exact = requests.filter(
        (r) =>
          v.confirmationId && str(r.confirmationId) === str(v.confirmationId),
      );
      const matches = exact.length
        ? exact
        : requests.filter(
            (r) =>
              v.requirementId && str(r.requirementId) === str(v.requirementId),
          );
      const keys = new Set(matches.map(batch).filter(Boolean));
      const key = keys.size === 1 ? [...keys][0] : "unassigned";
      if (!groups.has(key))
        groups.set(key, {
          key,
          label: "Unassigned / legacy vehicles",
          vehicles: [],
        });
      groups.get(key).vehicles.push(v);
    });
  return [...groups.values()];
}
const movementStatus = (v) =>
  str(arr(v.dailyTracking).at(-1)?.status || v.status || "Idle").trim() ||
  "Idle";
// Current Movement sheet: use saved vehicle tracking, never sample values.
const movementSheetDetails = (order, v) => {
  const confirmation = linkedRecord(
    order.vehicleConfirmations,
    v.confirmationId,
    "confirmationId",
  );
  const requirement = linkedRecord(
    order.vehicleRequirements,
    v.requirementId || confirmation?.requirementId,
    "requirementId",
  );
  const entries = [...arr(v.dailyTracking)].sort(
    (a, b) =>
      (Date.parse(a.date || a.updatedAt) || 0) -
      (Date.parse(b.date || b.updatedAt) || 0),
  );
  const latest = entries.at(-1) || v.latestTracking || {};
  const km = (value) => {
    if (value == null || String(value).trim() === "") return null;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  const request = linkedRecord(
    order.projectVehicleAllocationRequests,
    v.confirmationId,
    "confirmationId",
  );
  const total = km(request?.totalKm) ?? km(v.totalKm);
  const distances = entries
    .map((e) => km(e.runningKm))
    .filter((n) => n !== null);
  const running = distances.length
    ? distances.reduce((sum, n) => sum + n, 0)
    : km(latest.runningKm);
  const format = (n) => (n == null ? "—" : Number(n.toFixed(2)));
  const stage = movementStage(v);
  const status =
    stage === 1
      ? "Loading Point / Loading"
      : stage === 4
        ? "Waiting for Unloading"
        : stage === 5
          ? "Unloaded"
          : firstText(latest.status, movementStatus(v));
  const normalized = status.toLowerCase();
  const tone = /unloaded|delivered|unloading completed/.test(normalized)
    ? "complete"
    : /hold|breakdown|delay/.test(normalized)
      ? "hold"
      : /waiting.*unload|reached/.test(normalized)
        ? "arrived"
        : /running|enroute|en route|in transit/.test(normalized)
          ? "running"
          : /waiting.*load|loading/.test(normalized)
            ? "waiting"
            : "idle";
  return {
    origin: firstText(
      v.origin,
      requirement?.origin,
      order.origin,
      order.orderFinalization?.origin,
      order.enquiryDetails?.origin,
    ),
    destination: firstText(
      v.destination,
      requirement?.destination,
      order.destination,
      order.orderFinalization?.destination,
      order.enquiryDetails?.destination,
    ),
    location: firstText(latest.currentLocation, v.currentLocation),
    total: format(total),
    running: format(running),
    balance: format(
      total != null && running != null ? Math.max(0, total - running) : null,
    ),
    status,
    tone,
  };
};
// Mutually exclusive stages; unknown or idle vehicles are not assumed placed.
function movementStage(v) {
  const status = str(
    arr(v.dailyTracking).at(-1)?.status || v.latestTracking?.status || v.status,
  ).toLowerCase();
  const l = v.loading || {},
    u = v.unloading || {};
  const ls = str(l.status).toLowerCase(),
    us = str(u.status).toLowerCase();
  if (
    us === "completed" ||
    u.completedAt ||
    /delivered|unloaded|unloading completed/.test(status)
  )
    return 5;
  if (
    us === "in progress" ||
    u.pointInAt ||
    /waiting.*unload|unloading process|unloading point/.test(status)
  )
    return 4;
  if (
    /en.?route.*(?:u\/p|unload|destination)/.test(status) ||
    l.pointOutAt ||
    ((ls === "completed" || l.completedAt) &&
      /running|en.?route|in transit/.test(status))
  )
    return 3;
  if (ls === "completed" || l.completedAt || /\bloaded\b/.test(status))
    return 2;
  if (
    ls === "in progress" ||
    l.pointInAt ||
    /loading point|waiting.*load|loading process|^loading$/.test(status)
  )
    return 1;
  if (/en.?route.*(?:l\/p|load|origin)|running|in transit/.test(status))
    return 0;
  return -1;
}
function movementSummary(order, groups) {
  const rows = new Map();
  const route = (v) => movementSheetDetails(order, v);
  const rowFor = (material, origin, destination) => {
    const key = JSON.stringify([
      material.toLowerCase(),
      origin.toLowerCase(),
      destination.toLowerCase(),
    ]);
    if (!rows.has(key))
      rows.set(key, {
        material,
        origin,
        destination,
        total: 0,
        stages: [0, 0, 0, 0, 0, 0],
        allocated: 0,
        placed: 0,
      });
    return rows.get(key);
  };
  arr(order.vehicleRequirements).forEach((r) => {
    const row = rowFor(
      firstText(r.materialType, "Not specified"),
      firstText(
        r.origin,
        order.origin,
        order.orderFinalization?.origin,
        order.enquiryDetails?.origin,
      ),
      firstText(
        r.destination,
        order.destination,
        order.orderFinalization?.destination,
        order.enquiryDetails?.destination,
      ),
    );
    const qty = Number(r.quantity);
    if (Number.isFinite(qty) && qty > 0) row.total += qty;
  });
  groups
    .flatMap((g) => g.vehicles)
    .forEach((v) => {
      const d = route(v),
        row = rowFor(materialOf(order, v), d.origin, d.destination);
      row.allocated++;
      const stage = movementStage(v);
      if (stage >= 0) {
        row.stages[stage]++;
        row.placed++;
      }
    });
  return [...rows.values()].map((r) => ({
    ...r,
    pending: Math.max(0, r.total - r.placed),
  }));
}
const isDelivered = (v) => movementStatus(v).toLowerCase() === "delivered";
function viewGroupsFor(order, batches, viewBy) {
  if (viewBy === "batch") return batches;
  const vehicles = batches.flatMap((g) => g.vehicles);
  if (viewBy === "currentMovement") {
    return [{ key: "current", label: "Current Movement", vehicles }];
  }
  const requests = arr(order.projectVehicleAllocationRequests);
  const records = arr(order.projectSetRequests);
  const used = new Set();
  const groups = records.map((record, i) => {
    const ids = new Set(arr(record.requestIds).map(str).filter(Boolean));
    const linked = requests.filter((r) => ids.has(str(r.requestId)));
    const confirmations = new Set(
      linked.map((r) => str(r.confirmationId)).filter(Boolean),
    );
    const matched = vehicles.filter(
      (v) => !used.has(v) && confirmations.has(str(v.confirmationId)),
    );
    matched.forEach((v) => used.add(v));
    const qty = Number(record.setQty) || 0;
    const required = Number(record.requestedQuantity) || ids.size;
    const delivered = new Set(
      matched.filter(isDelivered).map((v) => str(v.confirmationId)),
    ).size;
    const complete = required > 0 && delivered >= required ? qty : 0;
    const batch = batches.find((g) => g.key === str(record.batchId));
    return {
      key: `set-${i}`,
      label: `${batch?.label || "Batch"} · ${record.materialType || "Material"} · ${qty > 0 ? `${qty} Sets` : "Individual Movement"}`,
      vehicles: matched,
      setSummary:
        qty > 0 ? `${complete} / ${qty} sets completed` : "Individual movement",
    };
  });
  const unmatched = vehicles.filter((v) => !used.has(v));
  if (unmatched.length)
    groups.push({
      key: "set-unknown",
      label: "Set information unavailable",
      vehicles: unmatched,
    });
  return groups;
}

export default function ProjectMovement() {
  const employee = useContext(EmployeeAccessContext);
  const canDownload =
    !employee ||
    canEmployeeAction(employee, "tracking.projectMovement", "export");
  const navigate = useNavigate();
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [exportChoiceOpen, setExportChoiceOpen] = useState(false);
  const [documentError, setDocumentError] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [material, setMaterial] = useState("");
  const [selectedSet, setSelectedSet] = useState("");
  const [viewBy, setViewBy] = useState("currentMovement");
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  const [summaryBusy, setSummaryBusy] = useState(false);
  const GroupContainer = viewBy === "currentMovement" ? "section" : "details";
  const GroupHeading = viewBy === "currentMovement" ? "div" : "summary";
  useEffect(() => {
    setSummaryOpen(false);
    setExportChoiceOpen(false);
    setDocumentError("");
    setMaterial("");
    setSelectedSet("");
    setViewBy("currentMovement");
  }, [id]);
  useEffect(() => {
    const controller = new AbortController();
    setOrder(null);
    setError("");
    (async () => {
      try {
        const token = localStorage.getItem("token");
        if (!token && !getVerifiedEmployee())
          throw new Error("Please sign in again.");
        const response = await fetch(
          `${API}/${/^[a-f0-9]{24}$/i.test(id) ? "" : "trip/"}${encodeURIComponent(id)}`,
          {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            signal: controller.signal,
          },
        );
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.message || "Unable to load project.");
        const value =
          data?.data?.trip ||
          data?.data?.order ||
          data?.data ||
          data?.trip ||
          data?.order ||
          data;
        if (!value || (!value._id && !value.tripId))
          throw new Error("Invalid project response.");
        if (!controller.signal.aborted) setOrder(value);
      } catch (e) {
        if (!controller.signal.aborted) setError(e.message);
      }
    })();
    return () => controller.abort();
  }, [id, retry]);
  const groups = order ? groupsFor(order) : [];
  const headerRoute = projectHeaderRoute(order, groups);
  const materials = [
    ...new Map(
      groups
        .flatMap((g) => g.vehicles)
        .map((v) => {
          const label = materialOf(order, v);
          return [materialKey(label), label];
        }),
    ).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const viewGroups = order ? viewGroupsFor(order, groups, viewBy) : [];
  const setOptions = [
    ...new Set(
      groups
        .flatMap((g) => g.vehicles)
        .map((v) => setNumberOf(order, v))
        .filter(Boolean),
    ),
  ].sort((a, b) => Number(a) - Number(b));
  const visibleGroups =
    material || selectedSet
      ? viewGroups
          .map((g) => ({
            ...g,
            vehicles: g.vehicles.filter(
              (v) =>
                (!material || materialKey(materialOf(order, v)) === material) &&
                (!selectedSet || setNumberOf(order, v) === selectedSet),
            ),
          }))
          .filter((g) => g.vehicles.length)
      : viewGroups;
  const visibleCount = visibleGroups.reduce((n, g) => n + g.vehicles.length, 0);
  const summaryRows =
    summaryOpen && order ? movementSummary(order, groups) : [];
  const summaryHeadings = [
    "Materials",
    "Origin",
    "Destination",
    "Total Move Order",
    "En-Route (L/P)",
    "Loading Point",
    "Loaded",
    "En-Route (U/P)",
    "W-U/P",
    "Unloaded",
    "As on Date Total Placed",
    "Pending for Vehicle Placing",
  ];
  const summaryValues = (r) => [r.total, ...r.stages, r.placed, r.pending];
  const summaryTotals = summaryRows.reduce(
    (a, r) => summaryValues(r).map((n, i) => n + a[i]),
    Array(9).fill(0),
  );
  const downloadSummary = async (format) => {
    if (!canDownload) return;
    if (!order || summaryBusy) return;
    setSummaryError("");
    setSummaryBusy(true);
    try {
      const title = `OTC Groups - Movement Summary - ${order.tripId || id} - ${order.customer || ""}`;
      const date = reportDate(new Date());
      const filename = `Movement_Summary_${String(order.tripId || id).replace(/[^a-z0-9_-]/gi, "_")}_${date}`;
      const rows = summaryRows.map((r) => [
        r.material,
        r.origin,
        r.destination,
        ...summaryValues(r),
      ]);
      if (format === "excel") {
        const workbook = new ExcelJS.Workbook();
        workbook.creator = "OTC Groups";
        const sheet = workbook.addWorksheet("Movement Summary", {
          views: [{ state: "frozen", ySplit: 2 }],
          pageSetup: {
            orientation: "landscape",
            paperSize: 8,
            fitToPage: true,
            fitToWidth: 1,
            fitToHeight: 0,
          },
        });
        sheet.columns = [22, 24, 24, 15, 15, 15, 12, 15, 12, 12, 18, 20].map(
          (width) => ({ width }),
        );
        sheet.mergeCells(1, 1, 1, summaryHeadings.length);
        sheet.getCell(1, 1).value = `${title} | ${date}`;
        sheet.getCell(1, 1).font = {
          bold: true,
          size: 15,
          color: { argb: "FF10465E" },
        };
        sheet.getCell(1, 1).alignment = {
          horizontal: "center",
          vertical: "middle",
          wrapText: true,
        };
        sheet.getRow(1).height = 30;
        const border = Object.fromEntries(
          ["top", "bottom", "left", "right"].map((side) => [
            side,
            { style: "thin", color: { argb: "FF333333" } },
          ]),
        );
        const addRow = (values, highlight = false) => {
          const row = sheet.addRow(values);
          row.height = highlight ? 34 : 23;
          row.eachCell({ includeEmpty: true }, (cell) => {
            cell.border = border;
            cell.font = { name: "Calibri", size: 11, bold: highlight };
            cell.alignment = {
              horizontal: "center",
              vertical: "middle",
              wrapText: true,
            };
            if (highlight)
              cell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: "FFFFFF00" },
              };
          });
          return row;
        };
        addRow(summaryHeadings, true);
        rows.forEach((row) => addRow(row));
        const total = addRow(["Grand Total", "", "", ...summaryTotals], true);
        sheet.mergeCells(total.number, 1, total.number, 3);
        const bytes = await workbook.xlsx.writeBuffer();
        const url = URL.createObjectURL(
          new Blob([bytes], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = `${filename}.xlsx`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      } else {
        const doc = new jsPDF({
          orientation: "landscape",
          unit: "mm",
          format: "a3",
        });
        doc.setFontSize(15);
        doc.setTextColor(16, 70, 94);
        doc.text(title, 12, 13, { maxWidth: 396 });
        doc.setFontSize(10);
        doc.text(date, 12, 24);
        autoTable(doc, {
          startY: 29,
          head: [summaryHeadings],
          body: rows,
          foot: [[{ content: "Grand Total", colSpan: 3 }, ...summaryTotals]],
          showFoot: "lastPage",
          theme: "grid",
          styles: {
            fontSize: 9,
            cellPadding: 2,
            halign: "center",
            valign: "middle",
            lineWidth: 0.15,
            lineColor: [51, 51, 51],
            textColor: [17, 17, 17],
            fillColor: [255, 255, 255],
          },
          headStyles: {
            fillColor: [255, 255, 0],
            textColor: [17, 17, 17],
            fontStyle: "bold",
          },
          footStyles: {
            fillColor: [255, 255, 0],
            textColor: [17, 17, 17],
            fontStyle: "bold",
          },
          alternateRowStyles: { fillColor: [255, 255, 255] },
          margin: { top: 12, right: 12, bottom: 12, left: 12 },
        });
        doc.save(`${filename}.pdf`);
      }
    } catch (e) {
      setSummaryError(e.message || "Unable to download summary.");
    } finally {
      setSummaryBusy(false);
    }
  };
  const trip = order;
  const reportMode =
    viewBy === "batch"
      ? "Batch-wise"
      : viewBy === "set"
        ? "Set-wise"
        : "Current Movement";
  const reportSections = () =>
    visibleGroups
      .filter((g) => g.vehicles.length)
      .map((g) => ({
        label: `${g.label}${g.setSummary ? ` · ${g.setSummary}` : ""} · ${g.vehicles.length} allocated vehicles`,
        rows: g.vehicles.map((vehicle, vehicleIndex) => ({
          vehicle: {
            ...vehicle,
            vehicleType: vehicleDetailsOf(order, vehicle).vehicleType,
          },
          vehicleIndex,
          tripNumber: order.tripId || id,
          batchLabel:
            groups.find((batch) => batch.vehicles.includes(vehicle))?.label ||
            "Unassigned / legacy vehicles",
          setNumber: setNumberOf(order, vehicle),
          materialType: materialOf(order, vehicle),
        })),
      }));
  const reportValues = ({
    vehicle,
    vehicleIndex,
    tripNumber,
    batchLabel,
    setNumber,
    materialType,
  }) => {
    const journey = vehicle;
    const loading = journey?.loading || {};
    const unloading = journey?.unloading || {};
    return [
      vehicleIndex + 1,
      tripNumber,
      batchLabel,
      vehicle.vehicleNumber || vehicle.vehicleNo || "",
      vehicle.driver?.contactNumber || vehicle.driverNumber || "",
      vehicle.vehicleType || vehicle.type || "",
      setNumber ? `Set ${setNumber.padStart(2, "0")}` : "",
      materialType,
      journey?.lr?.number || vehicle.lrNumber || "",
      reportDate(loading.pointInAt || loading.pointInDate),
      reportDate(loading.completedAt || loading.loadingDate),
      reportDate(unloading.pointInAt || unloading.pointInDate),
      reportDate(unloading.completedAt || unloading.unloadingDate),
      journey?.currentLocation ||
        vehicle.currentLocation ||
        vehicle.latestTracking?.currentLocation ||
        "",
      journey ? reportStatus(journey) : "Not Started",
    ];
  };
  const downloadVehicleReport = async () => {
    if (!canDownload) return;
    if (!trip) return;
    try {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "OTC Groups";
      workbook.created = new Date();
      const sheet = workbook.addWorksheet("Vehicle Details", {
        pageSetup: {
          orientation: "landscape",
          paperSize: 8,
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
        },
        views: [
          { state: "frozen", ySplit: viewBy === "currentMovement" ? 2 : 1 },
        ],
      });
      const headings = [
        "Si No",
        "Trip No",
        "Batch No",
        "Vehicle NO",
        "Mobile No",
        "Vehicle Type",
        "Set No",
        "Material Type",
        "LR No",
        "L/P In date",
        "Loaded Date",
        "U/P In date",
        "Unloaded Date",
        "Current Location",
        "Status",
      ];
      const widths = [
        8, 14, 25, 20, 17, 17, 12, 18, 20, 16, 16, 16, 18, 22, 23,
      ];
      widths.forEach((width, index) => {
        sheet.getColumn(index + 1).width = width;
      });
      sheet.mergeCells(1, 1, 1, headings.length);
      const reportTitle = `${trip.customer || "Customer"} - ${trip.origin || "Origin"} to ${trip.destination || "Destination"} - ${reportMode} Report - ${reportDate(new Date())}`;
      const titleCell = sheet.getCell("A1");
      titleCell.value = reportTitle;
      titleCell.font = {
        name: "Cambria",
        size: 17,
        bold: true,
        color: { argb: "FF132775" },
      };
      titleCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFC6E0B4" },
      };
      titleCell.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };
      sheet.getRow(1).height = 32;
      const border = {
        top: { style: "thin", color: { argb: "FF222222" } },
        bottom: { style: "thin", color: { argb: "FF222222" } },
        left: { style: "thin", color: { argb: "FF222222" } },
        right: { style: "thin", color: { argb: "FF222222" } },
      };
      const addHead = () => {
        const headRow = sheet.addRow(headings);
        headRow.values = headings;
        headRow.height = 42;
        headRow.eachCell((cell) => {
          cell.font = {
            name: "Cambria",
            bold: true,
            size: 11,
            color: { argb: "FF7030A0" },
          };
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFFFF2CC" },
          };
          cell.alignment = {
            horizontal: "center",
            vertical: "middle",
            wrapText: true,
          };
          cell.border = border;
        });
      };
      reportSections().forEach((section) => {
        if (viewBy !== "currentMovement") {
          const groupRow = sheet.addRow([section.label]);
          sheet.mergeCells(
            groupRow.number,
            1,
            groupRow.number,
            headings.length,
          );
          groupRow.height = 28;
          groupRow.getCell(1).font = {
            name: "Cambria",
            bold: true,
            color: { argb: "FFFFFFFF" },
          };
          groupRow.getCell(1).fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF2D5147" },
          };
          groupRow.getCell(1).alignment = {
            vertical: "middle",
            wrapText: true,
          };
        }
        addHead();
        section.rows.forEach((entry, index) => {
          const row = sheet.addRow(reportValues(entry));
          row.height = 30;
          row.eachCell({ includeEmpty: true }, (cell) => {
            cell.font = {
              name: "Cambria",
              size: 11,
              color: { argb: "FF111111" },
            };
            cell.alignment = {
              horizontal: "center",
              vertical: "middle",
              wrapText: true,
            };
            cell.border = border;
            if (index % 2 === 1) {
              cell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: "FFF7F7F7" },
              };
            }
          });
          row.getCell(4).fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFC9C9C9" },
          };
        });
      });
      const bytes = await workbook.xlsx.writeBuffer();
      const objectUrl = URL.createObjectURL(
        new Blob([bytes], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
      );
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `${reportMode.replace(/ /g, "_")}_Report_${String(trip.tripId || "Project").replace(/[^a-z0-9_-]/gi, "_")}_${reportDate(new Date())}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
      setExportChoiceOpen(false);
    } catch (error) {
      setDocumentError(error.message || "Unable to download vehicle report.");
    }
  };
  const downloadPdfReport = () => {
    if (!canDownload) return;
    if (!trip) return;
    try {
      setDocumentError("");
      const headings = [
        "Si No",
        "Trip No",
        "Batch No",
        "Vehicle NO",
        "Mobile No",
        "Vehicle Type",
        "Set No",
        "Material Type",
        "LR No",
        "L/P In date",
        "Loaded Date",
        "U/P In date",
        "Unloaded Date",
        "Current Location",
        "Status",
      ];
      const doc = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a3",
      });
      const title = `${trip.customer || "Customer"} - ${trip.origin || "Origin"} to ${trip.destination || "Destination"}`;
      const pageWidth = doc.internal.pageSize.getWidth();
      doc.setFillColor(198, 224, 180);
      doc.rect(10, 10, pageWidth - 20, 14, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(19, 39, 117);
      doc.text(title, pageWidth / 2, 16, {
        align: "center",
        maxWidth: pageWidth - 30,
      });
      doc.setFontSize(8);
      doc.text(
        `${reportMode} Report - ${reportDate(new Date())}`,
        pageWidth / 2,
        21,
        { align: "center" },
      );
      let startY = 26;
      reportSections().forEach((section) => {
        const grouped = viewBy !== "currentMovement";
        if (grouped && startY + 32 > doc.internal.pageSize.getHeight() - 16) {
          doc.addPage();
          startY = 15;
        }
        autoTable(doc, {
          startY,
          head: grouped
            ? [
                [
                  {
                    content: section.label,
                    colSpan: headings.length,
                    styles: {
                      fillColor: [45, 81, 71],
                      textColor: [255, 255, 255],
                      halign: "left",
                    },
                  },
                ],
                headings,
              ]
            : [headings],
          body: section.rows.map((entry) =>
            reportValues(entry).map((value) => String(value ?? "")),
          ),
          theme: "grid",
          showHead: "everyPage",
          margin: { top: 15, left: 10, right: 10, bottom: 16 },
          styles: {
            font: "helvetica",
            fontSize: 8,
            cellPadding: 2.5,
            lineColor: [45, 55, 65],
            lineWidth: 0.15,
            valign: "middle",
            halign: "center",
            overflow: "linebreak",
          },
          headStyles: {
            fillColor: [255, 242, 204],
            textColor: [112, 48, 160],
            fontStyle: "bold",
          },
          alternateRowStyles: { fillColor: [247, 247, 247] },
          columnStyles: { 3: { fillColor: [222, 222, 222] } },
        });
        startY = doc.lastAutoTable.finalY + 5;
      });
      const totalPages = doc.getNumberOfPages();
      for (let page = 1; page <= totalPages; page += 1) {
        doc.setPage(page);
        doc.setFontSize(8);
        doc.setTextColor(90, 105, 115);
        doc.text(
          `Page ${page} of ${totalPages}`,
          pageWidth - 12,
          doc.internal.pageSize.getHeight() - 7,
          { align: "right" },
        );
      }
      const safeTripId = String(trip.tripId || "Project").replace(
        /[^a-z0-9_-]/gi,
        "_",
      );
      doc.save(
        `${reportMode.replace(/ /g, "_")}_Report_${safeTripId}_${reportDate(new Date())}.pdf`,
      );
      setExportChoiceOpen(false);
    } catch (error) {
      setDocumentError(error.message || "Unable to download PDF report.");
    }
  };

  return (
    <main className="pm-page">
      <header className="pm-header pm-header-compact">
        <div className="pm-header-left">
          <Link className="pm-back-button" to="/tracking">
            <ArrowLeft size={16} /> Back
          </Link>
          <div className="pm-header-title" style={{ minWidth: 0 }}>
            <h1
              style={{
                whiteSpace: "normal",
                overflowWrap: "anywhere",
                lineHeight: 1.25,
              }}
            >
              {order?.customer && (
                <strong
                  style={{
                    fontSize: "clamp(24px, 2vw, 32px)",
                    fontWeight: 800,
                  }}
                >
                  {order.customer}{" "}
                </strong>
              )}
              <span style={{ fontSize: 17, fontWeight: 600 }}>
                {order?.customer ? "· " : ""}Project Movement
              </span>
            </h1>
            <p>
              {order ? (
                <>{order.tripId || id}{headerRoute && <> · {headerRoute}</>}</>
              ) : "Batch-wise vehicle overview"}
            </p>
          </div>
        </div>
        {order && (
          <section className="pm-summary">
            <div>
              Allocated vehicles
              <strong>
                {groups.reduce((n, g) => n + g.vehicles.length, 0)}
              </strong>
            </div>
          </section>
        )}
        {order && (
          <button
            type="button"
            className="pm-summary-button"
            onClick={() => {
              setSummaryError("");
              setSummaryOpen(true);
            }}
          >
            <BarChart3 size={14} /> Movement Summary
          </button>
        )}
      </header>
      {error ? (
        <section className="pm-panel" role="alert">
          {error}{" "}
          <button className="pm-button" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </section>
      ) : !order ? (
        <section className="pm-panel" role="status">
          Loading project details…
        </section>
      ) : (
        <>
          <section className="pm-filter">
            <div className="pm-filter-field">
              <label htmlFor="pm-view">
                <Filter size={15} /> View By
              </label>
              <select
                id="pm-view"
                value={viewBy}
                onChange={(e) => setViewBy(e.target.value)}
              >
                <option value="batch">Batch</option>
                <option value="set">Set</option>
                <option value="currentMovement">Current Movement</option>
              </select>
            </div>
            <div className="pm-filter-field">
              <label htmlFor="pm-material">Material Type</label>
              <select
                id="pm-material"
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
              >
                <option value="">All Materials</option>
                {materials.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="pm-filter-field">
              <label htmlFor="pm-set">Set</label>
              <select
                id="pm-set"
                value={selectedSet}
                onChange={(e) => setSelectedSet(e.target.value)}
              >
                <option value="">All Sets</option>
                {setOptions.map((n) => (
                  <option key={n} value={n}>
                    Set {n.padStart(2, "0")}
                  </option>
                ))}
              </select>
            </div>
            {(material || selectedSet) && (
              <button
                type="button"
                className="pm-button"
                onClick={() => {
                  setMaterial("");
                  setSelectedSet("");
                }}
              >
                Clear Filter
              </button>
            )}
            <span className="pm-filter-count">
              Showing {visibleCount} of{" "}
              {groups.reduce((n, g) => n + g.vehicles.length, 0)} allocated
              vehicles
            </span>
            {canDownload && (
              <button
                type="button"
                className="pm-button pm-export-button"
                disabled={!visibleCount}
                onClick={() => {
                  setDocumentError("");
                  setExportChoiceOpen(true);
                }}
              >
                <Download size={14} /> Export Report
              </button>
            )}
          </section>
          {(material || selectedSet) && !visibleCount && (
            <section className="pm-panel">
              No vehicles match the selected filters.
            </section>
          )}
          {!groups.length && (
            <section className="pm-panel">No vehicles allocated yet.</section>
          )}
          {visibleGroups.map((g) => (
            <GroupContainer
              className="pm-batch"
              key={`${id}-${g.key}`}
              {...(viewBy !== "currentMovement" ? { open: true } : {})}
            >
              <GroupHeading
                className={
                  viewBy === "currentMovement" ? "pm-static-heading" : undefined
                }
              >
                {viewBy !== "currentMovement" && <ChevronDown size={16} />}
                {g.label}
                <span>
                  {g.setSummary ? `${g.setSummary} · ` : ""}
                  {g.vehicles.length} allocated vehicles
                </span>
              </GroupHeading>
              <div className="pm-scroll">
                <table
                  className={
                    viewBy === "currentMovement"
                      ? "pm-movement-sheet"
                      : undefined
                  }
                >
                  <thead>
                    <tr>
                      {(viewBy === "currentMovement"
                        ? [
                            "#",
                            "Vehicle Number",
                            "Vehicle Type",
                            "Material Type",
                            "Set",
                            "Origin",
                            "Destination",
                            "Current Location",
                            "Driver No.",
                            "Total KM",
                            "Running KM",
                            "Balance KM",
                            "Current Status",
                            "Details",
                          ]
                        : [
                            "#",
                            "Vehicle Number",
                            "Vehicle Type",
                            "Material Type",
                            "Set",
                            "Transporter",
                            "Driver",
                            "Status",
                            "Details",
                          ]
                      ).map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {g.vehicles.map((v, i) => {
                      const details = vehicleDetailsOf(order, v);
                      const allocationId = str(
                        v.allocationId || v._id || v.id || v.vehicleNumber,
                      );
                      const sheet =
                        viewBy === "currentMovement"
                          ? movementSheetDetails(order, v)
                          : null;
                      return (
                        <tr
                          key={allocationId || i}
                          className={
                            allocationId ? "pm-clickable-row" : undefined
                          }
                          tabIndex={allocationId ? 0 : undefined}
                          onClick={() =>
                            allocationId &&
                            navigate(
                              `/vehicle-details/${encodeURIComponent(id)}?allocationId=${encodeURIComponent(allocationId)}`,
                              {
                                state: {
                                  allocationId,
                                  returnTo: `/project-movement/${encodeURIComponent(id)}`,
                                },
                              },
                            )
                          }
                          onKeyDown={(event) => {
                            if (
                              event.target === event.currentTarget &&
                              allocationId &&
                              ["Enter", " "].includes(event.key)
                            ) {
                              event.preventDefault();
                              event.currentTarget.click();
                            }
                          }}
                        >
                          <td>{i + 1}</td>
                          <td>{v.vehicleNumber || v.vehicleNo || "—"}</td>
                          <td>{details.vehicleType}</td>
                          <td>{materialOf(order, v)}</td>
                          <td className={sheet ? "pm-sheet-set" : undefined}>
                            {setNumberOf(order, v)
                              ? `Set ${setNumberOf(order, v).padStart(2, "0")}`
                              : "—"}
                          </td>
                          {sheet ? (
                            <>
                              <td>{sheet.origin}</td>
                              <td>{sheet.destination}</td>
                              <td>{sheet.location}</td>
                              <td>
                                {v.driver?.contactNumber ||
                                  v.driverNumber ||
                                  "—"}
                              </td>
                              <td>{sheet.total}</td>
                              <td>{sheet.running}</td>
                              <td>{sheet.balance}</td>
                              <td
                                className={`pm-sheet-status pm-sheet-${sheet.tone}`}
                              >
                                {sheet.status}
                              </td>
                            </>
                          ) : (
                            <>
                              <td>{details.transporter}</td>
                              <td>{v.driver?.name || "—"}</td>
                              <td>{movementStatus(v)}</td>
                            </>
                          )}
                          <td>
                            <button
                              type="button"
                              className="pm-button pm-view-details"
                              disabled={!allocationId}
                              onClick={(event) => {
                                event.stopPropagation();
                                navigate(
                                  `/vehicle-details/${encodeURIComponent(id)}?allocationId=${encodeURIComponent(allocationId)}`,
                                  {
                                    state: {
                                      allocationId,
                                      returnTo: `/project-movement/${encodeURIComponent(id)}`,
                                    },
                                  },
                                );
                              }}
                            >
                              View details
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {!g.vehicles.length && (
                      <tr>
                        <td colSpan={viewBy === "currentMovement" ? 14 : 9}>
                          No allocated vehicles in this view.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </GroupContainer>
          ))}
        </>
      )}
      {summaryOpen && order && (
        <div
          className="pm-export-overlay"
          onClick={() => setSummaryOpen(false)}
        >
          <section
            className="pm-movement-summary-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Movement Summary"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") setSummaryOpen(false);
            }}
          >
            <header className="pm-summary-header">
              <div>
                <h2>Movement Summary</h2>
                <p>
                  {order.tripId || id} · {order.customer || "—"}
                </p>
              </div>
              <div className="pm-summary-downloads">
                {canDownload && (
                  <button
                    type="button"
                    className="pm-summary-download pm-summary-excel"
                    disabled={summaryBusy}
                    onClick={() => downloadSummary("excel")}
                    title="Download Excel"
                  >
                    <FileSpreadsheet size={13} /> Excel
                  </button>
                )}
                {canDownload && (
                  <button
                    type="button"
                    className="pm-summary-download pm-summary-pdf"
                    disabled={summaryBusy}
                    onClick={() => downloadSummary("pdf")}
                    title="Download PDF"
                  >
                    <FileText size={13} /> PDF
                  </button>
                )}
                <button
                  autoFocus
                  type="button"
                  className="pm-summary-close"
                  aria-label="Close summary"
                  title="Close"
                  onClick={() => setSummaryOpen(false)}
                >
                  <X size={15} />
                </button>
              </div>
            </header>
            {summaryError && (
              <p role="alert" className="pm-summary-error">
                {summaryError}
              </p>
            )}
            <div className="pm-scroll">
              <table className="pm-summary-sheet">
                <thead>
                  <tr>
                    {summaryHeadings.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {summaryRows.map((r, i) => (
                    <tr key={i}>
                      <td>{r.material}</td>
                      <td>{r.origin}</td>
                      <td>{r.destination}</td>
                      {summaryValues(r).map((n, j) => (
                        <td key={j}>{n}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}>Grand Total</td>
                    {summaryTotals.map((n, i) => (
                      <td key={i}>{n}</td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="pm-summary-note">
              Whole order · Placed counts vehicles with a recorded movement
              stage; idle or unknown vehicles are excluded. Order quantities
              come from saved vehicle requirements.
            </p>
          </section>
        </div>
      )}
      {exportChoiceOpen && canDownload && (
        <div
          className="pm-export-overlay"
          onClick={() => setExportChoiceOpen(false)}
        >
          <div
            className="pm-export-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pm-export-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="pm-export-dialog-heading">
              <span className="pm-export-dialog-icon">
                <Download size={19} />
              </span>
              <div>
                <h3 id="pm-export-title">Download Movement Report</h3>
                <p>
                  {visibleCount} allocated vehicles matching the selected
                  filters.
                </p>
              </div>
            </div>
            <div className="pm-export-formats">
              <button type="button" onClick={downloadVehicleReport}>
                <FileText size={19} />
                <span>
                  <strong>Excel (.xlsx)</strong>
                  <small>Editable spreadsheet</small>
                </span>
                <Download size={15} />
              </button>
              <button type="button" onClick={downloadPdfReport}>
                <FileText size={19} />
                <span>
                  <strong>PDF (.pdf)</strong>
                  <small>Printable report</small>
                </span>
                <Download size={15} />
              </button>
            </div>
            <button
              type="button"
              className="pm-export-cancel"
              onClick={() => setExportChoiceOpen(false)}
            >
              Cancel
            </button>
            {documentError && (
              <p role="alert" className="pm-export-error">
                {documentError}
              </p>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
