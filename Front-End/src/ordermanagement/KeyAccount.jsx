import { KeyAccountPermission } from "../administration/administrationAccess";
import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { EmployeeAccessContext } from "../administration/administrationAccess";
import { keyAccountFetch, canKeyAccount, keyAccountActor } from "../administration/employeeSessionApi";
import { WorkspaceLoader } from "../icaccounts/ICAccountsSkeleton";
import { useRef } from "react";
import {
  Wallet,
  Download,
  X,
  Search,
  ChevronDown,
  ChevronRight,
  FileText,
  Truck,
  CircleCheckBig,
  MessageSquareText,
  ClipboardList,
  RefreshCw,
} from "lucide-react";
import "../ordermanagement/keyaccount.css";
import Tripcreatemodal from "./Tripcreatemodal";
import { useNavigate, useLocation } from "react-router-dom";
/* =========================================================
  API
========================================================= */
const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");
const TRIP_API_URL = `${API_BASE_URL}/api/triporders`;

// Keep this calculation consistent with Lifecyclemodal's Invoice & Payment tab.
const getOutstandingPayment = (order) => {
  const asAmount = (value) => {
    if (value === null || value === undefined || value === "") return null;
    const parsed = Number(String(value).replace(/[₹,\s]/g, ""));
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };
  const invoice = order?.invoicePayment || {};
  const invoiceBase = asAmount(
    invoice.invoiceAmount ?? invoice.amount ?? invoice.baseAmount,
  );
  const invoiceGst = asAmount(invoice.gstPercentage) ?? 0;
  const serverTotal = asAmount(invoice.totalAmount);
  const originalFinalRate = asAmount(
    order?.orderFinalization?.finalRate ?? order?.finalRate,
  );

  // Saved invoice total takes precedence over the pre-GST final rate.
  // Keep the original final rate as a fallback for orders without an invoice.
  const payable =
    serverTotal !== null
      ? serverTotal
      : invoiceBase !== null
        ? Math.round(invoiceBase * (100 + invoiceGst)) / 100
        : originalFinalRate;
  if (payable === null || payable <= 0) return null;

  const payments =
    Array.isArray(invoice.payments) && invoice.payments.length > 0
      ? invoice.payments
      : invoice.paymentDate && (asAmount(invoice.receivedAmount) ?? 0) > 0
        ? [{ amount: invoice.receivedAmount }]
        : [];
  const receivedCents = payments.reduce(
    (sum, payment) => sum + Math.round((asAmount(payment.amount) ?? 0) * 100),
    0,
  );
  const dueCents = Math.max(0, Math.round(payable * 100) - receivedCents);
  return dueCents > 0 ? dueCents / 100 : null;
};

const invoiceIsFullyPaid = (order) => {
  const invoice = order?.invoicePayment || {};
  const total = Number(invoice.totalAmount);
  if (
    !String(invoice.invoiceNumber || "").trim() ||
    !String(invoice.invoiceDate || "").trim() ||
    invoice.totalAmount == null ||
    !Number.isFinite(total) ||
    total <= 0
  ) {
    return false;
  }
  const payments = Array.isArray(invoice.payments) ? invoice.payments : [];
  const receivedCents = payments.length
    ? payments.reduce(
      (sum, payment) => sum + Math.round(Number(payment.amount || 0) * 100),
      0,
    )
    : Math.round(Number(invoice.receivedAmount || 0) * 100);
  return receivedCents >= Math.round(total * 100);
};

const isVehicleStillMoving = (vehicle) => {
  if (
    String(vehicle?.vehicleStatus || "")
      .trim()
      .toLowerCase() === "replaced"
  )
    return false;
  if (
    String(vehicle?.unloading?.status || "")
      .trim()
      .toLowerCase() === "completed"
  )
    return false;
  const entries = Array.isArray(vehicle?.dailyTracking)
    ? vehicle.dailyTracking
    : [];
  const latest = entries.at(-1);
  return (
    String(latest?.status || vehicle?.status || "")
      .trim()
      .toLowerCase() === "moving"
  );
};

// Invoice date is stored in the invoicePayment subdocument.
// Read the calendar part directly to avoid date shifts caused by timezone conversion.
const getPaymentInvoiceDate = (order) => {
  const raw = order?.invoicePayment?.invoiceDate;
  if (!raw) return "";
  const value = typeof raw === "object" && raw.$date ? raw.$date : raw;
  const dateText = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(dateText) ? dateText : "";
};
const displayPaymentInvoiceDate = (order) => {
  const value = getPaymentInvoiceDate(order);
  if (!value) return "—";
  const [year, month, day] = value.split("-");
  const monthName = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ][Number(month) - 1];
  return monthName ? `${day} ${monthName} ${year}` : "—";
};

const getPaymentInvoiceNumber = (order) =>
  String(
    order?.invoicePayment?.invoiceNumber ||
    order?.invoicePayment?.invoiceNo ||
    "—",
  );

const getInvoicePendingDays = (order, now = new Date()) => {
  const invoiceDate = getPaymentInvoiceDate(order);
  if (!invoiceDate) return null;
  const [year, month, day] = invoiceDate.split("-").map(Number);
  const invoiceUTC = Date.UTC(year, month - 1, day);
  if (
    !Number.isFinite(invoiceUTC) ||
    new Date(invoiceUTC).toISOString().slice(0, 10) !== invoiceDate
  )
    return null;
  const todayUTC = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.floor((todayUTC - invoiceUTC) / 86400000));
};

const formatPendingRupees = (value) =>
  `₹${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
/* =========================================================
  VEHICLE TYPES
========================================================= */
const PRIMARY_VEHICLE_TYPES = [
  "Open Truck",
  "Trailer",
  "Container Truck",
  "Flatbed",
  "Low Bed Trailer",
  "Hydraulic Axle Trailer",
  "Multi Axle Trailer",
  "Tempo / LCV",
  "Pickup Truck",
  "Crane Mounted Truck",
];
/* =========================================================
  EMPTY VEHICLE REQUIREMENT
========================================================= */
const createEmptyVehicleRequirement = () => ({
  requirementId: "",
  vehicleType: "",
  configuration: "",
  classification: "",
  materialType: "",
  origin: "",
  destination: "",
  placementDate: "",
  quantity: "1",
  setQty: "",
  weight: "",
  dimensions: {
    length: "",
    height: "",
    width: "",
  },
});
/* =========================================================
  EMPTY TRIP FORM
========================================================= */
const createEmptyTripForm = (tripId = "") => ({
  tripId,
  movementType: "",
  customer: "",
  contactPerson: "",
  contactNumber: "",
  email: "",
  assignedKam: "",
  enquiryDate: "",
  placementDate: "",
  origin: "",
  destination: "",
  originPincode: "",
  destinationPincode: "",
  weight: "",
  distance: "",
  totalVehicles: "",
  materialType: "",
  remark: "",
  siteLocation: "",
  period: "",
  dieselScope: "",
  routeLocations: [],
  vehicleRequirements: [createEmptyVehicleRequirement()],
});
/* =========================================================
  DATE
========================================================= */
const toDateInput = (value) => {
  if (!value) {
    return "";
  }
  if (typeof value === "object" && value.$date) {
    return toDateInput(value.$date);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    const text = String(value);
    return text.length >= 10 ? text.slice(0, 10) : text;
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
/* =========================================================
  NUMBER
========================================================= */
const numberText = (value) => {
  if (value === null || value === undefined || value === "") {
    return "";
  }
  const number = Number(value);
  return Number.isFinite(number) ? String(number) : "";
};
/* =========================================================
  MONGO ID
========================================================= */
const getMongoId = (value) => {
  if (!value) {
    return "";
  }
  if (typeof value === "object") {
    return String(value.$oid || value.toString?.() || "");
  }
  return String(value);
};
/* =========================================================
  ORDER KEY
========================================================= */
const getOrderKey = (order) =>
  getMongoId(order?._id) || String(order?.tripId || "");
/* =========================================================
  EDIT MOVEMENT TYPE
========================================================= */
const getEditableMovementType = (order = {}) => {
  const normalized = String(order?.movementType || "")
    .trim()
    .toLowerCase();
  if (normalized === "line movement" || normalized === "line") {
    return "Line Movement";
  }
  if (
    normalized === "intercarting" ||
    normalized === "inter carting" ||
    normalized === "inter-carting"
  ) {
    return "Intercarting";
  }
  if (normalized === "crane" || normalized === "crane movement") {
    return "Crane";
  }
  if (normalized === "project movement") {
    return "Project Movement";
  }
  if (order?.dieselScope || order?.siteLocation || order?.period) {
    return "Intercarting";
  }
  const requirements = Array.isArray(order?.vehicleRequirements)
    ? order.vehicleRequirements
    : [];
  const vehicleText = requirements
    .map((requirement) => String(requirement?.vehicleType || "").toLowerCase())
    .join(" ");
  if (vehicleText.includes("crane")) {
    return "Crane";
  }
  const lineKeywords = [
    "low bed",
    "hydraulic axle",
    "multi axle",
    "flatbed trailer",
    "extendable trailer",
    "modular hydraulic",
    "spmt",
  ];
  if (lineKeywords.some((keyword) => vehicleText.includes(keyword))) {
    return "Line Movement";
  }
  return "Project Movement";
};
/* =========================================================
  STAGE CLASS
========================================================= */
const getStageClass = (stage) =>
  `stage-badge stage-${String(stage || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")}`;
/* =========================================================
  DISPLAY STAGE
  Keeps the UI lifecycle stage aligned with PO/Vendor flow
  without changing the raw backend stage.
========================================================= */
/* =========================================================
 DISPLAY STAGE
 Keeps table stage aligned with complete lifecycle
========================================================= */
const getTotalVehicles = (order = {}) => {
  const explicitTotal = Number(order?.totalVehicles);

  if (Number.isFinite(explicitTotal) && explicitTotal > 0) {
    return Math.floor(explicitTotal);
  }

  const requirements = Array.isArray(order?.vehicleRequirements)
    ? order.vehicleRequirements
    : [];

  return requirements.reduce((total, requirement) => {
    const quantity = Number(requirement?.quantity);

    return (
      total +
      (Number.isFinite(quantity) && quantity > 0 ? Math.floor(quantity) : 1)
    );
  }, 0);
};

// Project Movement: operational stage is independent of optional PO and later batches.
const getProjectOperationalStage = (order) => {
  const norm = (value) => String(value || "").trim().toLowerCase();
  if (norm(order?.movementType || order?.movement).replace(/[\s_-]+/g, "") !== "projectmovement") return null;
  const approval = norm(order?.orderApproval?.status);
  if (approval !== "approved") return null;
  const requests = Array.isArray(order.projectVehicleAllocationRequests) ? order.projectVehicleAllocationRequests : [];
  const approved = requests.filter((item) => norm(item.status) === "approved");
  const placed = norm(order?.orderPlaced?.status) === "completed";
  if (placed) {
    const vehicles = (order.allocatedVehicles || []).filter((item) => norm(item.vehicleStatus) !== "replaced");
    const required = Math.max(0, Math.floor(Number(order.totalVehicles) || 0)) || (order.vehicleRequirements || []).reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item.quantity) || 0)), 0);
    const unloaded = required > 0 && vehicles.length >= required && vehicles.every((item) => norm(item.unloading?.status) === "completed" && Boolean(item.unloading?.pointOutDate));
    if (!unloaded) return "Tracking";
    const invoice = order.invoicePayment || {};
    const total = Number(invoice.totalAmount);
    const payments = Array.isArray(invoice.payments) ? invoice.payments : [];
    const received = payments.length ? payments.reduce((sum, item) => sum + Math.round(Number(item.amount || 0) * 100), 0) : Math.round(Number(invoice.receivedAmount || 0) * 100);
    const paid = Boolean(String(invoice.invoiceNumber || "").trim() && invoice.invoiceDate && Number.isFinite(total) && total > 0 && received >= Math.round(total * 100));
    const vendorComplete = requests.length > 0 && approved.length === requests.length && !(order.transportReplacementRequests || []).some((item) => norm(item.status) === "pending");
    return paid && vendorComplete ? "Trip Complete" : "Invoice & Payment";
  }
  if (approved.length) return "Order Placed";
  if (requests.some((item) => norm(item.status) === "pending management")) return "Vendor Finalization";
  return "Vehicle Allocation Request";
};

const getDisplayStage = (order = {}) => {
  const projectStage = getProjectOperationalStage(order);
  if (projectStage) return projectStage;
  const requirements = Array.isArray(order?.vehicleRequirements)
    ? order.vehicleRequirements
    : [];
  const confirmations = Array.isArray(order?.vehicleConfirmations)
    ? order.vehicleConfirmations
    : [];
  const allocatedVehicles = Array.isArray(order?.allocatedVehicles)
    ? order.allocatedVehicles
    : [];
  const approvedConfirmations = confirmations.filter(
    (confirmation) =>
      String(confirmation?.status || "")
        .trim()
        .toLowerCase() === "approved",
  );
  const rawStage = String(order?.stage || "")
    .trim()
    .toLowerCase();
  /* FIRST APPROVAL */
  const orderApprovalCompleted =
    String(order?.orderApproval?.status || "")
      .trim()
      .toLowerCase() === "approved";
  /* QUOTATION / VEHICLE APPROVAL */
  const vehicleApprovalCompleted =
    requirements.length > 0 &&
    requirements.every((requirement) => {
      const requiredQuantity = Math.max(1, Number(requirement?.quantity) || 1);
      const approvedQuantity = approvedConfirmations
        .filter(
          (confirmation) =>
            String(confirmation?.requirementId || "") ===
            String(requirement?.requirementId || ""),
        )
        .reduce((total, confirmation) => {
          const quotation = Array.isArray(order?.trafficQuotations)
            ? order.trafficQuotations.find(
              (item) => item?.quotationId === confirmation?.quotationId,
            )
            : null;
          return total + Math.max(1, Number(quotation?.quantity) || 1);
        }, 0);
      return approvedQuantity >= requiredQuantity;
    });
  /* PO DOCUMENT - keep aligned with lifecycle validation */
  const poCompleted = Boolean(
    String(order?.poDocument?.status || "")
      .trim()
      .toLowerCase() === "completed" &&
    String(order?.poDocument?.poNumber || "").trim() &&
    String(order?.poDocument?.poValidityPeriod || "").trim() &&
    String(order?.poDocument?.billingGstin || "").trim() &&
    (order?.poDocument?.fileName ||
      order?.poDocument?.documentName ||
      order?.poDocument?.fileUrl ||
      order?.poDocument?.documentUrl),
  );
  /* VENDOR FINALIZATION */
  const vendorCompleted =
    !Array.isArray(order?.transportReplacementRequests) ||
      !order.transportReplacementRequests.some(
        (request) =>
          String(request?.status || "")
            .trim()
            .toLowerCase() === "pending",
      )
      ? vehicleApprovalCompleted
      : false;
  /* ORDER PLACED */
  const orderPlacedCompleted =
    String(order?.orderPlaced?.status || "")
      .trim()
      .toLowerCase() === "completed";
  /* REQUIRED VEHICLE COUNT */
  const requirementVehicleCount = requirements.reduce(
    (total, requirement) =>
      total + Math.max(0, Math.floor(Number(requirement?.quantity) || 0)),
    0,
  );
  const explicitTotalVehicles = Math.max(
    0,
    Math.floor(Number(order?.totalVehicles) || 0),
  );
  const requiredVehicleCount =
    explicitTotalVehicles > 0 ? explicitTotalVehicles : requirementVehicleCount;
  /* ALL REQUIRED VEHICLES MUST BE ALLOCATED */
  const activeAllocatedVehicles = allocatedVehicles.filter(
    (vehicle) =>
      String(vehicle?.vehicleStatus || "")
        .trim()
        .toLowerCase() !== "replaced",
  );
  const allRequiredVehiclesAllocated =
    requiredVehicleCount > 0 &&
    activeAllocatedVehicles.length >= requiredVehicleCount;
  /* EVERY ALLOCATED VEHICLE MUST COMPLETE UNLOADING */
  const allAllocatedVehiclesUnloaded =
    activeAllocatedVehicles.length > 0 &&
    activeAllocatedVehicles.every(
      (vehicle) =>
        String(vehicle?.unloading?.status || "")
          .trim()
          .toLowerCase() === "completed" &&
        Boolean(vehicle?.unloading?.pointOutDate),
    );
  /* FINAL TRIP COMPLETE RULE */
  const tripCompleted =
    orderApprovalCompleted &&
    poCompleted &&
    vendorCompleted &&
    orderPlacedCompleted &&
    allRequiredVehiclesAllocated &&
    allAllocatedVehiclesUnloaded &&
    invoiceIsFullyPaid(order);
  if (tripCompleted) {
    return "Trip Complete";
  }
  /* Never trust a stale backend Trip Complete value over missing prerequisites. */
  if (!orderApprovalCompleted) {
    const backendStage = String(order?.stage || "").trim();
    if (backendStage.toLowerCase() === "first approval management") {
      return "Order Approval";
    }
    return backendStage || "Order Approval";
  }
  if (!poCompleted) {
    return "PO Document";
  }
  if (!vendorCompleted) {
    return "Vendor Finalization";
  }
  if (!orderPlacedCompleted) {
    return "Order Placed";
  }
  if (allRequiredVehiclesAllocated && allAllocatedVehiclesUnloaded) {
    return "Invoice & Payment";
  }
  /* Once order is placed, remain in Tracking until every required vehicle unloads. */
  if (
    orderPlacedCompleted ||
    rawStage === "tracking" ||
    rawStage === "trip complete" ||
    rawStage === "completed"
  ) {
    return "Tracking";
  }
  const backendStage = String(order?.stage || "").trim();
  if (backendStage.toLowerCase() === "second approval management") {
    return "Quotation Approval";
  }
  return backendStage || "Order Approval";
};
/* =========================================================
  ORDER APPROVAL STATUS
  IMPORTANT:
  This is FIRST approval only.
  Key Account
        ↓
  Approval Management
        ↓
  Traffic
========================================================= */
const getDisplayOrderStatus = (order) => {
  const status = order?.orderApproval?.status || "Pending";
  if (status === "Approved") {
    return "Approved";
  }
  if (status === "Rejected") {
    return "Rejected";
  }
  return "Pending";
};
const getOrderStatusClass = (order) => {
  const status = getDisplayOrderStatus(order);
  return `order-status-badge order-status-${status.toLowerCase()}`;
};
/* =========================================================
  NEXT TRIP ID
========================================================= */
const getNextTripId = (orders = []) => {
  const year = new Date().getFullYear();
  // Common Order ID for every movement:
  // 2026-1, 2026-2, 2026-3...
  // Movement type is never included in the Order ID.
  const pattern = new RegExp(`^${year}-(\\d+)$`);
  const highestNumber = orders.reduce((highest, order) => {
    const tripId = String(order?.tripId || "").trim();
    const match = tripId.match(pattern);
    if (!match) {
      return highest;
    }
    const sequence = Number(match[1]);
    if (!Number.isInteger(sequence) || sequence < 1) {
      return highest;
    }
    return Math.max(highest, sequence);
  }, 0);
  return `${year}-${highestNumber + 1}`;
};
/* =========================================================
  NORMALIZE VEHICLE REQUIREMENT
========================================================= */
const normalizeRequirement = (requirement = {}) => ({
  requirementId: requirement.requirementId || "",
  vehicleType: requirement.vehicleType || "",
  configuration: requirement.configuration || "",
  classification: requirement.classification || "",
  materialType: requirement.materialType || "",
  origin: requirement.origin || "",
  destination: requirement.destination || "",
  placementDate: toDateInput(requirement.placementDate),
  quantity: numberText(requirement.quantity ?? 1) || "1",
  setQty: requirement.setQty ? String(requirement.setQty) : "",
  weight: numberText(requirement.weight),
  dimensions: {
    length: numberText(requirement?.dimensions?.length),
    height: numberText(requirement?.dimensions?.height),
    width: numberText(requirement?.dimensions?.width),
  },
});
/* =========================================================
  DATABASE -> UI
========================================================= */
const mapDbTripToOrder = (trip = {}) => {
  const vehicleRequirements = Array.isArray(trip.vehicleRequirements)
    ? trip.vehicleRequirements.map(normalizeRequirement)
    : [];
  return {
    ...trip,
    _id: getMongoId(trip._id),
    id: trip.tripId || getMongoId(trip._id),
    tripId: trip.tripId || "",
    movementType: trip.movementType || "",
    customer: trip.customer || "",
    contactPerson: trip.contactPerson || "",
    contactNumber: trip.contactNumber || "",
    email: trip.email || "",
    assignedKam: trip.assignedKam || "",
    enquiryDate: toDateInput(trip.enquiryDate),
    placementDate: toDateInput(trip.placementDate),
    origin: trip.origin || "",
    destination: trip.destination || "",
    distance: trip.distance ?? "",
    totalVehicles: trip.totalVehicles ?? "",
    routeLocations: Array.isArray(trip.routeLocations)
      ? trip.routeLocations
      : [],
    materialType: trip.materialType || "",
    remark: trip.remark || "",
    siteLocation: trip.siteLocation || "",
    period: trip.period || "",
    dieselScope: trip.dieselScope || "",
    status: trip.status || "Pending",
    stage: trip.stage || "Order Approval",
    orderApproval: {
      status: trip.orderApproval?.status || "Pending",
      approvedBy: trip.orderApproval?.approvedBy || "",
      approvedAt: trip.orderApproval?.approvedAt || null,
      remarks: trip.orderApproval?.remarks || "",
      rejectionReason: trip.orderApproval?.rejectionReason || "",
    },
    vehicleRequirements,
    trafficQuotations: Array.isArray(trip.trafficQuotations)
      ? trip.trafficQuotations
      : [],
    vehicleConfirmations: Array.isArray(trip.vehicleConfirmations)
      ? trip.vehicleConfirmations
      : [],
    allocatedVehicles: Array.isArray(trip.allocatedVehicles)
      ? trip.allocatedVehicles
      : [],
  };
};
/* =========================================================
  API RESPONSE
========================================================= */
const getResponseData = (data) => {
  if (Array.isArray(data)) {
    return data;
  }
  if (Array.isArray(data?.data)) {
    return data.data;
  }
  if (Array.isArray(data?.trips)) {
    return data.trips;
  }
  if (data?.data && typeof data.data === "object") {
    return data.data;
  }
  if (data?.trip && typeof data.trip === "object") {
    return data.trip;
  }
  return data;
};
/* =========================================================
  API REQUEST
========================================================= */
const kamFetch = async (url, options = {}) => {
  const headers = new Headers(options.headers || {});
  // The browser sets the multipart boundary for file uploads.
  if (options.body instanceof FormData) {
    headers.delete("Content-Type");
  }
  const response = await keyAccountFetch(url, { ...options, headers });
  if (response.status === 401) {

    throw new Error("Your session expired. Please use Main Login.");
  }
  return response;
};
const apiRequest = async (url, options = {}) => {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await kamFetch(url, { ...options, headers });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      data?.message ||
      data?.error ||
      `Request failed with status ${response.status}`,
    );
  }
  return getResponseData(data);
};
/* =========================================================
  PROFESSIONAL PDF EXPORT
  REPORT FORMAT ONLY - NO UI / FUNCTION FLOW CHANGES
========================================================= */
const pdfText = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object" && value.$date) return pdfText(value.$date);
  return String(value);
};
const pdfDate = (value) => {
  if (!value) return "—";
  const date = new Date(value?.$date || value);
  if (Number.isNaN(date.getTime())) return pdfText(value);
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};
const pdfAmount = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (Number.isNaN(amount)) return pdfText(value);
  return `INR ${amount.toLocaleString("en-IN")}`;
};
const hasPdfValue = (value) =>
  value !== null && value !== undefined && value !== "" && value !== "—";
const loadPdfLibraries = async () => {
  const [pdf, table] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  return { jsPDF: pdf.default, autoTable: table.default };
};

const downloadOrderPdf = async (order = {}) => {
  const { jsPDF, autoTable } = await loadPdfLibraries();
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const W = 210, H = 297, M = 14, CW = W - 2 * M;
  const navy = [16, 47, 68], teal = [13, 124, 115], muted = [95, 116, 130];
  const arr = v => Array.isArray(v) ? v : [];
  const present = v => v !== null && v !== undefined && v !== "";
  const label = k => k.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ").replace(/^./, c => c.toUpperCase());
  const text = v => !present(v) ? "Not recorded" : typeof v === "boolean" ? (v ? "Yes" : "No") : String(v).replace(/₹/g, "INR ").replace(/—/g, "-");
  const skip = /^(?:_id|__v|password|passwordHash|token|secret|authorization|buffer|base64|fileData|documentData|binary|data|filePath|storagePath)$/i;
  const fields = (obj, prefix = "") => Object.entries(obj || {}).flatMap(([k, v]) => {
    if (skip.test(k) || !present(v)) return [];
    const name = prefix + label(k);
    if (typeof v === "string" && (/^data:/i.test(v) || /(?:url|path)$/i.test(k))) return [[name, "Reference available"]];
    if (v && typeof v === "object" && v.$date) return [[name, pdfDate(v.$date)]];
    if (Array.isArray(v)) return v.flatMap((item, i) => typeof item === "object" && item !== null ? fields(item, `${name} ${i + 1} / `) : [[`${name} ${i + 1}`, text(item)]]);
    if (typeof v === "object") return fields(v, name + " / ");
    return [[name, /(?:date|At)$/i.test(k) && /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? pdfDate(v) : text(v)]];
  });
  let y = 34, section = 0;
  const header = () => {
    doc.setFillColor(...navy); doc.rect(0, 0, W, 25, "F");
    doc.setFillColor(...teal); doc.rect(0, 25, W, 1.2, "F");
    doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.text("OTC GROUPS", M, 11);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.text("Thinking the way forward...", M, 17);
    doc.text("ORDER LIFECYCLE REPORT", W - M, 10, { align: "right" });
    doc.text("Internal / Confidential", W - M, 17, { align: "right" });
  };
  const space = n => { if (y + n > H - 19) { doc.addPage(); y = 34; } };
  const heading = title => { space(26); doc.setFillColor(231, 245, 242); doc.roundedRect(M, y, CW, 9, 1, 1, "F"); doc.setTextColor(...teal); doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text(`${String(++section).padStart(2, "0")} / ${title}`, M + 3, y + 6); y += 12; };
  const table = (head, body, widths) => {
    autoTable(doc, { startY: y, head: [head], body: body.length ? body : [["No records available", ...head.slice(1).map(() => "")]], margin: { top: 34, bottom: 19, left: M, right: M }, tableWidth: CW, theme: "grid", showHead: "everyPage", rowPageBreak: "avoid", styles: { font: "helvetica", fontSize: 9, cellPadding: 2.5, overflow: "linebreak", textColor: navy, lineColor: [220, 230, 234], lineWidth: 0.15 }, headStyles: { fillColor: teal, textColor: 255, fontStyle: "bold" }, alternateRowStyles: { fillColor: [247, 250, 251] }, columnStyles: widths || {} });
    y = doc.lastAutoTable.finalY + 5;
  };
  const kv = (title, rows) => { heading(title); table(["Information", "Details"], rows.map(([k, v]) => [k, text(v)]), { 0: { cellWidth: 60, fontStyle: "bold" }, 1: { cellWidth: 122 } }); };
  const records = (title, items, name) => { heading(title); if (!items.length) { table(["Information", "Details"], []); return; } items.forEach((item, i) => { space(24); doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...navy); doc.text(doc.splitTextToSize(`${i + 1}. ${text(name(item, i))}`, CW), M, y + 4); y += 10; table(["Information", "Details"], fields(item), { 0: { cellWidth: 66 }, 1: { cellWidth: 116 } }); }); };
  const vehicles = arr(order.allocatedVehicles), active = vehicles.filter(v => String(v.vehicleStatus || "").toLowerCase() !== "replaced");
  doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.setTextColor(...navy); doc.text("Order Lifecycle Report", M, y + 5); y += 13;
  doc.setFontSize(10); doc.setFont("helvetica", "normal"); doc.setTextColor(...muted); doc.text(`Order ${text(order.tripId)}  |  Generated ${new Date().toLocaleDateString("en-IN")}`, M, y); y += 7;
  const metrics = [["Required vehicles", getTotalVehicles(order)], ["Allocated (active)", active.length], ["Unloaded", active.filter(v => String(v.unloading?.status || "").toLowerCase() === "completed").length]];
  metrics.forEach(([k, v], i) => { const w = (CW - 6) / 3, x = M + i * (w + 3); doc.setFillColor(240, 247, 248); doc.roundedRect(x, y, w, 23, 2, 2, "F"); doc.setTextColor(...muted); doc.setFontSize(8); doc.text(k, x + 3, y + 6); doc.setTextColor(...navy); doc.setFont("helvetica", "bold"); doc.setFontSize(19); doc.text(String(v), x + 3, y + 17); }); y += 29;
  kv("Order overview", [["Order ID", order.tripId], ["Customer", order.customer], ["Movement", order.movementType], ["Current stage", getDisplayStage(order)], ["Approval", getDisplayOrderStatus(order)], ["Assigned KAM", order.assignedKam], ["Enquiry date", pdfDate(order.enquiryDate)], ["Placement date", pdfDate(order.placementDate)]]);
  kv("Customer and route", [["Contact person", order.contactPerson], ["Contact number", order.contactNumber], ["Email", order.email], ["Origin", order.origin], ["Origin pincode", order.originPincode], ["Destination", order.destination], ["Destination pincode", order.destinationPincode], ["Distance (KM)", order.distance], ["Material", order.materialType], ["Site", order.siteLocation], ["Period", order.period], ["Diesel scope", order.dieselScope], ["Remarks", order.remark], ...fields({ routeLocations: order.routeLocations })]);
  records("Vehicle requirements", arr(order.vehicleRequirements), v => v.materialType || v.vehicleType || "Requirement");
  kv("Order finalization", fields(order.orderFinalization));
  kv("Management approval", fields(order.orderApproval));
  kv("Purchase order", fields(order.poDocument));
  records("Transport quotations", arr(order.trafficQuotations), v => v.transporter || v.vendorName || "Quotation");
  records("Vehicle confirmations", arr(order.vehicleConfirmations), v => v.status || "Confirmation");
  const requests = arr(order.projectVehicleAllocationRequests).slice().sort((a, b) => String(a.batchId || a.requestBatchId || "").localeCompare(String(b.batchId || b.requestBatchId || ""), undefined, { numeric: true }));
  if (requests.length || String(order.movementType).toLowerCase() === "project movement") records("Project allocation requests - batch order", requests, v => `Batch ${v.batchId || v.requestBatchId || "Not recorded"} / ${v.materialType || "Vehicle request"}`);
  kv("Vendor finalization and placement", fields({ vendorFinalization: order.vendorFinalization, orderPlaced: order.orderPlaced }));
  if (arr(order.transportReplacementRequests).length) records("Transport replacements", order.transportReplacementRequests, () => "Replacement request");
  heading("Allocated vehicle register"); table(["Vehicle no.", "Material / type", "Transporter", "Driver", "Status"], vehicles.map(v => [v.vehicleNumber, v.materialType || v.vehicleType, v.transportProvider || v.selectedTransport || v.vendorName, v.driverName, v.vehicleStatus || v.dailyTracking?.at(-1)?.status || v.status].map(text)));
  vehicles.forEach((v, i) => { const { dailyTracking, ...details } = v; kv(`Vehicle ${i + 1} - ${text(v.vehicleNumber)}`, fields(details)); const tracks = arr(dailyTracking); if (tracks.length) { heading(`Tracking history - ${text(v.vehicleNumber)}`); table(["Date", "Location", "Today KM", "Status", "Remarks"], tracks.map(t => [pdfDate(t.date || t.trackingDate || t.createdAt), text(t.currentLocation || t.todayLocation), text(t.todayKm), text(t.status), text(t.remarks || t.remark)])); records("Detailed tracking entries", tracks, t => pdfDate(t.date || t.trackingDate || t.createdAt)); } });
  kv("Invoice and payment", [...fields(order.invoicePayment), ["Outstanding (INR)", getOutstandingPayment(order) ?? (invoiceIsFullyPaid(order) ? 0 : "Not established")]]);
  const extra = Object.fromEntries(Object.entries(order).filter(([k]) => /document|pod|eway|crane|journey/i.test(k) && k !== "poDocument")); if (Object.keys(extra).length) kv("Additional documents and movement details", fields(extra));
  const pages = doc.getNumberOfPages(); for (let i = 1; i <= pages; i++) { doc.setPage(i); header(); doc.setDrawColor(220, 230, 234); doc.line(M, H - 13, W - M, H - 13); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...muted); doc.text("OTC Groups | Internal operational report", M, H - 8); doc.text(`Page ${i} of ${pages}`, W - M, H - 8, { align: "right" }); }
  doc.save(`OTC-Order-Report-${String(order.tripId || "order").replace(/[^a-z0-9_-]/gi, "-")}.pdf`);
};
const buildMovementReport = (order) => {
  const pick = (...values) => values.find(v => v !== undefined && v !== null && v !== "") ?? "";
  const str = v => Array.isArray(v) ? v.map(str).join(", ") : typeof v === "object" && v !== null ? "" : v ?? "";
  const date = v => v ? pdfDate(v) : "";
  const num = v => v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v);
  const days = (a, b) => { const x = Date.parse(a), y = Date.parse(b); return Number.isFinite(x) && Number.isFinite(y) && y >= x ? Math.round((y - x) / 86400000) : ""; };
  const vehicles = (order.allocatedVehicles || []).filter(v => String(v.vehicleStatus || "").toLowerCase() !== "replaced");
  const tracks = v => (v.dailyTracking || []).slice().sort((a, b) => String(a.date || a.trackingDate || a.createdAt || "").localeCompare(String(b.date || b.trackingDate || b.createdAt || "")));
  const dayCount = Math.max(10, ...vehicles.map(v => tracks(v).length));
  const groups = [
    ["Vehicle information", ["Batch No", "Set No", "Vehicle No", "Vehicle Type", "Configuration", "Component Description", "Transporter", "Driver", "Driver Mobile"]],
    ["Documents", ["Invoice Number", "Invoice Date", "E-Way Bill No", "E-Way Bill Expiry", "LR No", "LR Date", "LR Remark", "POD Status", "POD Date"]],
    ["Route and loading", ["From", "To", "Request Date", "Loading In Date", "Loaded Date", "Loading Out Date", "Loading Delay Reason", "Loading Halting Days"]],
    ["Daily status and unloading", ["Today's Position", "Yesterday's Position", "Daily Status", "Last Updated", "Unloading In Date", "Unloading Out Date", "Unloading Status", "Unloading Halting Days", "Unloading Delay Reason"]],
    ["Detention", ["Total Halting Days", "Loading Free Days", "Unloading Free Days", "Total Free Days", "After Free Days", "Detention Rate / Day", "Days Paid / Recovered", "Detention Amount"]],
    ["KM tracking", ["Planned KM", ...Array.from({ length: dayCount }, (_, i) => `Day ${i + 1} KM`), "Total KM Covered", "Remaining KM", "Remarks"]]
  ];
  const rows = vehicles.map(v => {
    const l = v.loading || {}, u = v.unloading || {}, lr = v.lr || {}, e = v.ewayBill || {}, inv = v.invoice || v.invoiceDetails || {}, p = v.pod || {}, d = v.detention || {};
    const t = tracks(v), last = t.at(-1) || {}, prev = t.at(-2) || {};
    const li = pick(l.inDate, l.loadingInDate, v.loadingInDate), lo = pick(l.outDate, l.loadingOutDate, v.loadingOutDate), ui = pick(u.inDate, u.unloadingInDate, v.unloadingInDate), uo = pick(u.outDate, u.unloadingOutDate, v.unloadingOutDate);
    const lh = pick(l.haltingDays, v.loadingHaltingDays, days(li, lo)), uh = pick(u.haltingDays, v.unloadingHaltingDays, days(ui, uo));
    const sum = (a, b) => num(a) !== null && num(b) !== null ? num(a) + num(b) : "";
    const total = pick(d.totalHaltingDays, sum(lh, uh)), lf = pick(d.loadingFreeDays, l.freeDays), uf = pick(d.unloadingFreeDays, u.freeDays), free = pick(d.totalFreeDays, sum(lf, uf));
    const charge = pick(d.chargeableDays, num(total) !== null && num(free) !== null ? Math.max(0, num(total) - num(free)) : ""), rate = pick(d.ratePerDay, d.detentionChargesPerDay, v.detentionChargesPerDay);
    const km = t.map(x => pick(x.todayKm, x.km)), covered = km.length && km.every(x => num(x) !== null) ? km.reduce((a, b) => a + num(b), 0) : "", planned = pick(v.distance, v.totalKm, order.distance);
    return [pick(v.batchId, v.requestBatchId), pick(v.setNo, v.setNumber, v.setId), v.vehicleNumber, v.vehicleType, pick(v.configurationModel, v.configuration), pick(v.materialType, v.componentDescription, order.materialType), pick(v.transportProvider, v.selectedTransport, v.vendorName), v.driverName, pick(v.driverMobile, v.driverNumber, v.driverContact), pick(inv.number, inv.invoiceNumber, v.invoiceNumber), date(pick(inv.date, inv.invoiceDate, v.invoiceDate)), e.number, date(e.validUpto), lr.number, date(lr.date), pick(lr.remark, lr.remarks), pick(p.status, p.fileName || p.fileUrl || p.filePath ? "Available" : ""), date(pick(p.receivedDate, p.date)), pick(v.origin, order.origin), pick(v.destination, order.destination), date(pick(l.requestDate, v.requestDate)), date(li), date(pick(l.loadedDate, v.loadedDate)), date(lo), pick(l.delayReason, l.reasonForDelay), lh, pick(last.currentLocation, last.todayLocation), pick(last.yesterdayLocation, prev.currentLocation, prev.todayLocation), pick(last.status, v.status, v.vehicleStatus), date(pick(last.date, last.updatedAt)), date(ui), date(uo), u.status, uh, pick(u.delayReason, u.reasonForDelay), total, lf, uf, free, charge, rate, pick(d.daysPaid, d.daysRecovered), pick(d.totalAmount, num(charge) !== null && num(rate) !== null ? num(charge) * num(rate) : ""), planned, ...Array.from({ length: dayCount }, (_, i) => km[i] ?? ""), covered, num(planned) !== null && num(covered) !== null ? Math.max(0, num(planned) - num(covered)) : "", pick(last.remarks, last.remark, v.remarks)].map(str);
  });
  const overview = [["Order ID", order.tripId], ["Customer", order.customer], ["Contact person", order.contactPerson], ["Contact number", order.contactNumber], ["Email", order.email], ["Movement", order.movementType], ["Origin", order.origin], ["Destination", order.destination], ["Stage", getDisplayStage(order)], ["Order status", getDisplayOrderStatus(order)], ["Required vehicles", getTotalVehicles(order)], ["Allocated vehicles", vehicles.length], ["Placement date", date(order.placementDate)], ["Report date", new Date().toLocaleDateString("en-IN")], ["Remarks", order.remark]].map(r => r.map(str));
  return { groups, rows, overview };
};
const movementFilename = order => `OTC-Movement-${String(order.tripId || "order").replace(/[^a-z0-9_-]/gi, "-")}`;
const downloadMovementExcel = async order => {
  const mod = await import("exceljs"), ExcelJS = mod.default || mod;
  const wb = new ExcelJS.Workbook(), { groups, rows, overview } = buildMovementReport(order);
  const headers = groups.flatMap(g => g[1]);
  const materialIndex = headers.indexOf("Component Description");
  const buckets = new Map();
  const canonical = value => {
    const raw = String(value || "").trim();
    const key = raw.toLowerCase().replace(/\s*\([^)]*\)\s*$/g, "").trim();
    return ({ hub: "Hub", "drive train": "Drive-Train", "drive-train": "Drive-Train", drivetrain: "Drive-Train", nacelle: "Nacelle", blade: "Blade", tower: "Tower", accessories: "Accessories" })[key] || raw || "Unspecified";
  };
  rows.forEach(r => { const name = canonical(r[materialIndex]); if (!buckets.has(name)) buckets.set(name, []); buckets.get(name).push(r); });
  const used = new Set(["summary"]);
  const styleHeader = (row, color = "FF10384B") => { row.height = 30; row.eachCell({ includeEmpty: true }, cell => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: color } }; cell.font = { bold: true, color: { argb: color === "FF9FC5E3" ? "FF10384B" : "FFFFFFFF" } }; cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }; }); };
  const preferred = ["Hub", "Drive-Train", "Nacelle", "Blade", "Tower", "Accessories"];
  const names = [...buckets.keys()].sort((a, b) => (preferred.includes(a) ? preferred.indexOf(a) : 99) - (preferred.includes(b) ? preferred.indexOf(b) : 99) || a.localeCompare(b));
  names.forEach(name => {
    const base = name.replace(/[\\/?:*\[\]]/g, "-").replace(/^'+|'+$/g, "").slice(0, 31) || "Material";
    let sheetName = base, n = 2; while (used.has(sheetName.toLowerCase())) { const suffix = `-${n++}`; sheetName = base.slice(0, 31 - suffix.length) + suffix; } used.add(sheetName.toLowerCase());
    const ws = wb.addWorksheet(sheetName, { views: [{ state: "frozen", xSplit: 2, ySplit: 8 }] });
    const spec = [
      ["Set No", "Set No", 6], ["Vehicle no", "Vehicle No", 19], ["Vehicle Type", "Vehicle Type", 19], ["Component description", "Component Description", 19],
      ["Invoice Number", "Invoice Number", 33], ["Invoice Date", "Invoice Date", 14], ["E-Waybill no", "E-Way Bill No", 33], ["E-Way Bill expire date", "E-Way Bill Expiry", 15],
      ["LR NO", "LR No", 16], ["LR Date", "LR Date", 14], ["From (Place)", "From", 17], ["To (Place)", "To", 17],
      ["Request date", "Request Date", 14], ["In date", "Loading In Date", 14], ["Loaded Date", "Loaded Date", 14], ["Out date", "Loading Out Date", 14],
      ["Reason for delay at loading point", "Loading Delay Reason", 18], ["Loading Point Halting(Days)", "Loading Halting Days", 16],
      ["Today's Position", "Today's Position", 30], ["Yesterday's Position", "Yesterday's Position", 30],
      ["In date", "Unloading In Date", 14], ["Out Date", "Unloading Out Date", 14], ["Unloading Point Halting(Days)", "Unloading Halting Days", 16],
      ["Reason for delay at unloading point", "Unloading Delay Reason", 19], ["Total no. of days Halting", "Total Halting Days", 13],
      ["Total Free days LP & UP", "Total Free Days", 13], ["After Free Days", "After Free Days", 12], ["Detention charges per day", "Detention Rate / Day", 15],
      ["Total Days to be paid/recovered", "Days Paid / Recovered", 16], ["LR Remark", "LR Remark", 17], ["Total KM", "Planned KM", 12],
      ...headers.filter(h => /^Day \d+ KM$/.test(h)).map(h => [h.replace(" KM", ""), h, 11]), ["Total KM", "Total KM Covered", 12], ["To be Covered", "Remaining KM", 14]
    ];
    ws.columns = spec.map(x => ({ width: x[2] }));
    const meta = Object.fromEntries(overview);
    const mergeText = (row, c1, c2, value) => { ws.mergeCells(row, c1, row, c2); const cell = ws.getCell(row, c1); cell.value = value; cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF102B40" } }; cell.alignment = { vertical: "middle", wrapText: true }; };
    mergeText(1, 1, 12, `OTC GROUPS | DAILY PROGRESS REPORT | ${name}`); ws.getRow(1).height = 28; ws.getCell(1, 1).font = { name: "Calibri", size: 16, bold: true, color: { argb: "FF102B40" } };
    const common = [[["Order ID", meta["Order ID"]], ["Customer", meta.Customer], ["Movement", meta.Movement]], [["Contact person", meta["Contact person"]], ["Contact number", meta["Contact number"]], ["Email", meta.Email]], [["Origin", meta.Origin], ["Destination", meta.Destination], ["Report date", meta["Report date"]]], [["Order status", meta["Order status"]], ["Stage", meta.Stage], ["Material", name]], [["Required vehicles", meta["Required vehicles"]], ["Material vehicles", buckets.get(name).length], ["Placement date", meta["Placement date"]]]];
    common.forEach((items, i) => { ws.getRow(i + 2).height = 23; items.forEach(([label, value], j) => mergeText(i + 2, j * 4 + 1, j * 4 + 4, `${label}: ${value ?? ""}`)); });
    const top = 7, bottom = 8;
    const mergedGroups = [[13, 16, "loading Point"], [19, 20, "Daily Status"], [21, 22, "Unloading Point"]];
    mergedGroups.forEach(([start, end, label]) => { ws.mergeCells(top, start, top, end); ws.getCell(top, start).value = label; });
    spec.forEach(([label], i) => { const col = i + 1; if (mergedGroups.some(([a, b]) => col >= a && col <= b)) { ws.getCell(bottom, col).value = label; } else { ws.mergeCells(top, col, bottom, col); ws.getCell(top, col).value = label; } });
    const edge = { style: "thin", color: { argb: "FF000000" } };
    const border = { top: edge, bottom: edge, left: edge, right: edge };
    for (let r = top; r <= bottom; r++) { ws.getRow(r).height = r === top ? 30 : 27; for (let c = 1; c <= spec.length; c++) { const cell = ws.getCell(r, c); cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: r === bottom && c === 19 ? "FFFFFF00" : "FF9CC2E5" } }; cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } }; cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }; cell.border = border; } }
    const index = Object.fromEntries(headers.map((h, i) => [h, i]));
    buckets.get(name).forEach(r => {
      const get = h => r[index[h]] ?? "";
      const values = spec.map(([, key]) => get(key));
      const status = String(get("Unloading Status") || get("Daily Status")).toLowerCase();
      if (["unloaded", "completed"].includes(status)) values[18] = "Unloaded";
      else if (!values[18]) values[18] = get("Daily Status");
      const lf = get("Loading Free Days"), uf = get("Unloading Free Days"); if (lf !== "" && uf !== "") values[25] = `${lf}+${uf}`;
      const row = ws.addRow(values); row.height = 24;
      for (let c = 1; c <= spec.length; c++) { const cell = row.getCell(c); cell.font = { name: "Calibri", size: 10, color: { argb: "FF000000" } }; cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }; cell.border = border; if ((c === 19 || c === 20) && String(cell.value).trim().toLowerCase() === "unloaded") cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF92D050" } }; }
    });
    ws.pageSetup = { orientation: "landscape", paperSize: 8, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "7:8" };
  });
  const summary = wb.addWorksheet("Summary"); summary.columns = [{ width: 32 }, { width: 65 }]; summary.mergeCells("A1:B1"); summary.getCell("A1").value = "OTC GROUPS | DPR SUMMARY"; styleHeader(summary.getRow(1)); overview.forEach(r => summary.addRow(r)); const materialHeader = summary.addRow(["Material", "Allocated vehicles"]); styleHeader(materialHeader); names.forEach(name => summary.addRow([name, buckets.get(name).length])); summary.addRow(["Total", rows.length]);
  const buffer = await wb.xlsx.writeBuffer(), url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })); const a = document.createElement("a"); a.href = url; a.download = movementFilename(order) + ".xlsx"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const downloadMovementPdf = async order => {
  const { jsPDF, autoTable } = await loadPdfLibraries();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const { groups, rows, overview } = buildMovementReport(order);
  const headers = groups.flatMap(g => g[1]), idx = Object.fromEntries(headers.map((h, i) => [h, i]));
  const get = (r, h) => r[idx[h]] ?? '';
  const navy = [16, 56, 75], teal = [13, 124, 115], muted = [90, 110, 125];
  const W = 297, H = 210, M = 12;
  let y = 34;
  const ensure = h => { if (y + h > H - 17) { doc.addPage(); y = 34; } };
  const heading = label => { ensure(16); doc.setFillColor(...navy); doc.roundedRect(M, y, W - 2 * M, 8, 1, 1, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(255); doc.text(label, M + 3, y + 5.5); y += 11; };
  const table = (head, body) => { ensure(16); autoTable(doc, { startY: y, head: [head], body: body.length ? body : [['No records available', ...head.slice(1).map(() => '')]], margin: { top: 34, bottom: 18, left: M, right: M }, theme: 'grid', styles: { fontSize: 8, cellPadding: 2.1, overflow: 'linebreak', textColor: navy, lineColor: [220, 230, 234], lineWidth: .15 }, headStyles: { fillColor: teal, textColor: 255, fontStyle: 'bold' }, alternateRowStyles: { fillColor: [246, 249, 250] }, showHead: 'everyPage', rowPageBreak: 'avoid', didParseCell: ({ cell, section }) => { if (section === 'body' && /^(unloaded|completed)$/i.test(cell.text.join(' '))) { cell.styles.textColor = [22, 131, 92]; cell.styles.fontStyle = 'bold'; } } }); y = doc.lastAutoTable.finalY + 6; };
  const status = r => String(get(r, 'Unloading Status') || get(r, 'Daily Status')).trim().toLowerCase();
  const unloaded = r => ['unloaded', 'completed'].includes(status(r));
  heading('01  Order & customer information');
  const pairs = []; for (let i = 0; i < overview.length; i += 2)pairs.push([...overview[i], ...(overview[i + 1] || ['', ''])]);
  table(['Information', 'Details', 'Information', 'Details'], pairs);
  ensure(25);
  const metrics = [['Allocated vehicles', rows.length], ['Unloaded', rows.filter(unloaded).length], ['Waiting', rows.filter(r => status(r).includes('waiting')).length], ['Moving', rows.filter(r => status(r) === 'moving').length]];
  const cw = (W - 2 * M - 9) / 4; metrics.forEach(([label, value], i) => { const x = M + i * (cw + 3); doc.setFillColor(240, 246, 248); doc.roundedRect(x, y, cw, 21, 2, 2, 'F'); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...muted); doc.text(label, x + 4, y + 7); doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.setTextColor(...navy); doc.text(String(value), x + 4, y + 16); }); y += 27;
  const buckets = new Map(); rows.forEach(r => { const name = String(get(r, 'Component Description') || 'Unspecified').replace(/\s*\([^)]*\)\s*$/, '').trim() || 'Unspecified'; if (!buckets.has(name)) buckets.set(name, []); buckets.get(name).push(r); });
  heading('02  Material-wise movement summary'); table(['Material', 'Allocated', 'Unloaded', 'Not confirmed unloaded'], [...buckets].map(([name, rs]) => [name, rs.length, rs.filter(unloaded).length, rs.filter(r => !unloaded(r)).length]));
  let section = 3;
  for (const [material, rs] of buckets) {
    doc.addPage(); y = 34; heading(`${String(section++).padStart(2, '0')}  ${material} | Vehicle register`);
    table(['Batch', 'Set', 'Vehicle No', 'Vehicle Type', 'Component', 'LR No', 'Current Status'], rs.map(r => ['Batch No', 'Set No', 'Vehicle No', 'Vehicle Type', 'Component Description', 'LR No', 'Daily Status'].map(h => get(r, h))));
    for (const [name, cols] of groups) {
      const fields = cols.filter(h => h !== 'Vehicle No');
      for (let start = 0; start < fields.length; start += 7) { const part = fields.slice(start, start + 7); heading(`${material} | ${name}${fields.length > 7 ? ' (' + (Math.floor(start / 7) + 1) + ')' : ''}`); table(['Vehicle No', ...part], rs.map(r => [get(r, 'Vehicle No'), ...part.map(h => get(r, h))])); }
    }
  }
  const pages = doc.getNumberOfPages(); for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFillColor(...navy); doc.rect(0, 0, W, 25, 'F'); doc.setFillColor(...teal); doc.rect(0, 25, W, 1.5, 'F'); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.text('OTC GROUPS', M, 11); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text('Thinking the way forward...', M, 18); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text('DAILY PROGRESS REPORT', W - M, 10, { align: 'right' }); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(`Order: ${order.tripId || ''} | ${new Date().toLocaleDateString('en-IN')}`, W - M, 18, { align: 'right' }); doc.setDrawColor(220, 230, 234); doc.line(M, H - 13, W - M, H - 13); doc.setTextColor(...muted); doc.setFontSize(8); doc.text('OTC Groups | Daily Progress Report', M, H - 7); doc.text(`Page ${i} of ${pages}`, W - M, H - 7, { align: 'right' }); }
  doc.save(movementFilename(order) + '.pdf');
};
/* =========================================================
  MAIN COMPONENT
========================================================= */
const KeyAccount = () => {
  const employee = useContext(EmployeeAccessContext);
  const navigate = useNavigate();
  const location = useLocation();
  const [refreshing, setRefreshing] = useState(false);
  const loggedInName = employee?.employeeName || keyAccountActor();
  const profileInitials =
    loggedInName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "KA";
  const [orders, setOrders] = useState([]);
  const [search, setSearch] = useState(location.state?.listState?.search || "");
  const [stageFilter, setStageFilter] = useState(
    location.state?.listState?.stageFilter || "All Stages",
  );
  const [showTripModal, setShowTripModal] = useState(false);
  const [tripForm, setTripForm] = useState(() => createEmptyTripForm());
  const [toast, setToast] = useState("");
  const [tripUpload, setTripUpload] = useState([]);
  const [editingOrderId, setEditingOrderId] = useState(null);
  const [paymentAlertsOpen, setPaymentAlertsOpen] = useState(false);
  const [paymentSearch, setPaymentSearch] = useState("");
  const [paymentCustomerFilter, setPaymentCustomerFilter] = useState("All");
  const [paymentDueFilter, setPaymentDueFilter] = useState("All");
  const [paymentInvoiceFrom, setPaymentInvoiceFrom] = useState("");
  const [paymentInvoiceTo, setPaymentInvoiceTo] = useState("");
  const [paymentSort, setPaymentSort] = useState("high");
  const [paymentExportFormat, setPaymentExportFormat] = useState("pdf");
  const [selectedPaymentOrderIds, setSelectedPaymentOrderIds] = useState([]);
  const pendingPaymentOrders = useMemo(
    () =>
      orders
        .map((order) => ({ order, due: getOutstandingPayment(order) }))
        .filter((entry) => entry.due !== null)
        .sort((a, b) => b.due - a.due),
    [orders],
  );
  const pendingPaymentTotal = useMemo(
    () => pendingPaymentOrders.reduce((sum, item) => sum + item.due, 0),
    [pendingPaymentOrders],
  );
  const paymentCustomers = useMemo(
    () =>
      [
        ...new Set(
          pendingPaymentOrders.map(({ order }) =>
            String(order.customer || "—"),
          ),
        ),
      ].sort((a, b) => a.localeCompare(b)),
    [pendingPaymentOrders],
  );
  const filteredPaymentOrders = useMemo(() => {
    const query = paymentSearch.trim().toLowerCase();
    const filtered = pendingPaymentOrders.filter(({ order, due }) => {
      const matchesText =
        !query ||
        [
          order.tripId,
          order.id,
          order.customer,
          order.poDocument?.poNumber,
          getPaymentInvoiceNumber(order),
        ].some((value) =>
          String(value || "")
            .toLowerCase()
            .includes(query),
        );
      const matchesCustomer =
        paymentCustomerFilter === "All" ||
        String(order.customer || "—") === paymentCustomerFilter;
      const matchesDue =
        paymentDueFilter === "All" ||
        (paymentDueFilter === "under1" && due < 100000) ||
        (paymentDueFilter === "1to5" && due >= 100000 && due <= 500000) ||
        (paymentDueFilter === "over5" && due > 500000);
      const invoiceDate = getPaymentInvoiceDate(order);
      const matchesInvoiceDate =
        (!paymentInvoiceFrom ||
          (invoiceDate && invoiceDate >= paymentInvoiceFrom)) &&
        (!paymentInvoiceTo || (invoiceDate && invoiceDate <= paymentInvoiceTo));
      return matchesText && matchesCustomer && matchesDue && matchesInvoiceDate;
    });
    return filtered.sort((a, b) =>
      paymentSort === "low"
        ? a.due - b.due
        : paymentSort === "customer"
          ? String(a.order.customer || "").localeCompare(
            String(b.order.customer || ""),
          )
          : b.due - a.due,
    );
  }, [
    pendingPaymentOrders,
    paymentSearch,
    paymentCustomerFilter,
    paymentDueFilter,
    paymentSort,
    paymentInvoiceFrom,
    paymentInvoiceTo,
  ]);
  const filteredPaymentTotal = useMemo(
    () => filteredPaymentOrders.reduce((sum, item) => sum + item.due, 0),
    [filteredPaymentOrders],
  );
  const selectedVisiblePaymentIds = filteredPaymentOrders
    .map(({ order }) => getOrderKey(order))
    .filter((id) => selectedPaymentOrderIds.includes(id));
  const allVisiblePaymentsSelected =
    filteredPaymentOrders.length > 0 &&
    selectedVisiblePaymentIds.length === filteredPaymentOrders.length;
  const downloadPaymentAlerts = async () => {
    try { await apiRequest(TRIP_API_URL + "?purpose=payment-export"); }
    catch (error) { setToast(error.message || "Payment export is unavailable."); return; }
    const exportOrders = selectedPaymentOrderIds.length
      ? pendingPaymentOrders.filter(({ order }) =>
        selectedPaymentOrderIds.includes(getOrderKey(order)),
      )
      : filteredPaymentOrders;
    const exportDetails = exportOrders.map(({ order, due }) => {
      const invoice = order?.invoicePayment || {};
      const payments =
        Array.isArray(invoice.payments) && invoice.payments.length
          ? invoice.payments
          : Number(invoice.receivedAmount) > 0 && invoice.paymentDate
            ? [
              {
                amount: invoice.receivedAmount,
                paymentDate: invoice.paymentDate,
                remarks: invoice.paymentRemarks || "",
                receivedBy: invoice.updatedBy || "",
              },
            ]
            : [];
      const received =
        payments.reduce(
          (sum, payment) => sum + Math.round(Number(payment.amount || 0) * 100),
          0,
        ) / 100;
      const explicitTotal = Number(invoice.totalAmount);
      const base = Number(
        invoice.invoiceAmount ?? invoice.amount ?? invoice.baseAmount,
      );
      const gst = Number(invoice.gstPercentage || 0);
      const total =
        Number.isFinite(explicitTotal) && explicitTotal > 0
          ? explicitTotal
          : Number.isFinite(base) && base > 0
            ? Math.round(base * (100 + gst)) / 100
            : received + due;
      const days = getInvoicePendingDays(order);
      return {
        order,
        due,
        total,
        received,
        days: days === null ? "—" : `${days} Days`,
        payments,
      };
    });
    const rows = exportDetails.map(({ order, due, total, received, days }) => [
      String(order.tripId || order.id || "—"),
      String(order.customer || "—"),
      String(order.poDocument?.poNumber || "—"),
      getPaymentInvoiceNumber(order),
      displayPaymentInvoiceDate(order),
      days,
      total.toFixed(2),
      received.toFixed(2),
      Number(due).toFixed(2),
    ]);
    const headers = [
      "Order No.",
      "Customer",
      "PO Number",
      "Invoice Number",
      "Invoice Date",
      "Days Pending",
      "Invoice Total (INR)",
      "Received (INR)",
      "Amount Due (INR)",
    ];
    if (paymentExportFormat === "pdf") {
      let libraries;
      try {
        libraries = await loadPdfLibraries();
      } catch (error) {
        console.error("PDF download error:", error);
        setToast("Unable to generate PDF report.");
        return;
      }
      const { jsPDF, autoTable } = libraries;
      const doc = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
      });
      exportDetails.forEach((detail, index) => {
        if (index > 0) doc.addPage();
        const orderNumber = String(
          detail.order.tripId || detail.order.id || "—",
        );
        doc.setFillColor(10, 55, 72);
        doc.rect(0, 0, 297, 30, "F");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(16);
        doc.setTextColor(255, 255, 255);
        doc.text(`PAYMENT DETAILS — ORDER ${orderNumber}`, 14, 16);
        doc.setFontSize(9);
        doc.text(
          `${index + 1} of ${exportDetails.length} orders  |  Customer: ${String(detail.order.customer || "—")}`,
          14,
          24,
        );
        autoTable(doc, {
          startY: 36,
          head: [headers],
          body: [rows[index]],
          styles: { fontSize: 9, cellPadding: 4 },
          headStyles: { fillColor: [207, 231, 230], textColor: [18, 59, 75] },
          alternateRowStyles: { fillColor: [250, 252, 253] },
          margin: { left: 14, right: 14 },
        });
        const historyRows = detail.payments.length
          ? detail.payments.map((payment, paymentIndex) => [
            String(paymentIndex + 1),
            String(payment.paymentDate || "—"),
            Number(payment.amount || 0).toFixed(2),
            String(payment.remarks || "—"),
            String(payment.receivedBy || "—"),
          ])
          : [["—", "—", "0.00", "No payments recorded", "—"]];
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.setTextColor(18, 59, 75);
        doc.text("RECEIVED PAYMENT HISTORY", 14, doc.lastAutoTable.finalY + 10);
        autoTable(doc, {
          startY: doc.lastAutoTable.finalY + 13,
          head: [
            ["#", "Received Date", "Amount (INR)", "Remarks", "Received By"],
          ],
          body: historyRows,
          styles: { fontSize: 8, cellPadding: 3 },
          headStyles: { fillColor: [207, 231, 230], textColor: [18, 59, 75] },
          alternateRowStyles: { fillColor: [250, 252, 253] },
          margin: { left: 14, right: 14 },
        });
      });
      doc.save("pending-payments.pdf");
      return;
    }
    const safeCell = (value) =>
      `"${String(value ?? "")
        .replace(/^[=+@-]/, "'$&")
        .replace(/"/g, '""')}"`;
    const csvHeaders = [
      ...headers,
      "Receipt Date",
      "Receipt Amount (INR)",
      "Receipt Remarks",
      "Received By",
    ];
    const csvRows = exportDetails.flatMap(
      ({ order, due, total, received, days, payments }) => {
        const base = [
          String(order.tripId || order.id || "—"),
          String(order.customer || "—"),
          String(order.poDocument?.poNumber || "—"),
          getPaymentInvoiceNumber(order),
          displayPaymentInvoiceDate(order),
          days,
          total.toFixed(2),
          received.toFixed(2),
          Number(due).toFixed(2),
        ];
        return payments.length
          ? payments.map((payment) => [
            ...base,
            payment.paymentDate || "—",
            Number(payment.amount || 0).toFixed(2),
            payment.remarks || "—",
            payment.receivedBy || "—",
          ])
          : [[...base, "—", "—", "No payments recorded", "—"]];
      },
    );
    const csv =
      "\uFEFF" +
      [csvHeaders, ...csvRows]
        .map((row) => row.map(safeCell).join(","))
        .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "pending-payments.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  useEffect(() => {
    if (!paymentAlertsOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setPaymentAlertsOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [paymentAlertsOpen]);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingOrders, setIsLoadingOrders] = useState(true);
  const [ordersError, setOrdersError] = useState("");
  const loadSerial = useRef(0), submitting = useRef(false);
  const [openActionMenu, setOpenActionMenu] = useState(null);
  const [actionMenuPosition, setActionMenuPosition] = useState(null);
  /* =======================================================
    LOAD ORDERS
  ======================================================= */
  const loadOrders = useCallback(async (isRefresh = false) => {
    const request = ++loadSerial.current;
    const manualRefresh = isRefresh === true;
    if (manualRefresh) setRefreshing(true);
    else setIsLoadingOrders(true);
    try {
      const data = await apiRequest(TRIP_API_URL);
      if (request !== loadSerial.current) return;
      if (!Array.isArray(data)) throw new Error("Unable to read your orders. Please retry.");
      const list = data;
      setOrders(list.map(mapDbTripToOrder));
      setOrdersError("");
    } catch (error) {
      if (request !== loadSerial.current) return;
      console.error("Load trip orders error:", error);
      setOrdersError(error.message || "Unable to load your orders.");
      setToast(error.message || "Unable to load orders.");
    } finally {
      if (request === loadSerial.current) { setIsLoadingOrders(false); setRefreshing(false); }
    }
  }, []);
  useEffect(() => {
    const sequence = loadSerial;
    loadOrders();
    return () => { sequence.current++; };
  }, [loadOrders]);
  /* =======================================================
    TOAST
  ======================================================= */
  useEffect(() => {
    if (!toast) {
      return undefined;
    }
    const timer = window.setTimeout(() => setToast(""), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);
  /* =======================================================
    ACTION MENU
  ======================================================= */
  useEffect(() => {
    if (!openActionMenu) {
      return undefined;
    }
    const closeMenu = () => {
      setOpenActionMenu(null);
      setActionMenuPosition(null);
    };
    document.addEventListener("click", closeMenu);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    return () => {
      document.removeEventListener("click", closeMenu);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, [openActionMenu]);
  /* =======================================================
    SELECTED ORDER
  ======================================================= */

  /* =======================================================
    STAGES
  ======================================================= */
  const displayStagesByOrder = useMemo(
    () => new Map(orders.map((order) => [order, getDisplayStage(order)])),
    [orders],
  );
  const stages = useMemo(
    () => [
      "All Stages",
      ...Array.from(
        new Set(
          orders
            .map((order) => displayStagesByOrder.get(order))
            .filter(Boolean),
        ),
      ),
    ],
    [orders, displayStagesByOrder],
  );
  /* =======================================================
    FILTER
  ======================================================= */
  const filteredOrders = useMemo(() => {
    const searchText = search.trim().toLowerCase();
    return orders.filter((order) => {
      const requirementData = Array.isArray(order.vehicleRequirements)
        ? order.vehicleRequirements.flatMap((requirement) => [
          requirement.requirementId,
          requirement.vehicleType,
          requirement.configuration,
          requirement.classification,
          requirement.quantity,
          requirement.weight,
        ])
        : [];
      const haystack = [
        order.tripId,
        order.movementType,
        order.customer,
        order.contactPerson,
        order.contactNumber,
        order.email,
        order.assignedKam,
        order.materialType,
        order.origin,
        order.destination,
        order.distance,
        order.totalVehicles,
        displayStagesByOrder.get(order),
        order.status,
        order.orderApproval?.status,
        order.enquiryDate,
        order.placementDate,
        order.siteLocation,
        order.period,
        order.dieselScope,
        order.remark,
        ...requirementData,
      ]
        .filter((value) => value !== undefined && value !== null)
        .join(" ")
        .toLowerCase();
      const matchesSearch = !searchText || haystack.includes(searchText);
      const matchesStage =
        stageFilter === "All Stages" ||
        displayStagesByOrder.get(order) === stageFilter;
      return matchesSearch && matchesStage;
    });
  }, [orders, search, stageFilter, displayStagesByOrder]);
  /* =======================================================
    STATS
  ======================================================= */
  const stats = useMemo(() => {
    const active = orders.filter(
      (order) =>
        Array.isArray(order?.allocatedVehicles) &&
        order.allocatedVehicles.some(isVehicleStillMoving),
    ).length;
    const approvalPending = orders.filter(
      (order) => (order.orderApproval?.status || "Pending") === "Pending",
    ).length;
    const quotationPending = orders.filter((order) => {
      if (order.orderApproval?.status !== "Approved") {
        return false;
      }
      const confirmations = Array.isArray(order.vehicleConfirmations)
        ? order.vehicleConfirmations
        : [];
      return !confirmations.some(
        (confirmation) => confirmation.status === "Approved",
      );
    }).length;
    const poPending = orders.filter((order) => {
      const approved =
        String(order?.orderApproval?.status || "")
          .trim()
          .toLowerCase() === "approved";
      const confirmed =
        Array.isArray(order?.vehicleConfirmations) &&
        order.vehicleConfirmations.some(
          (item) =>
            String(item?.status || "")
              .trim()
              .toLowerCase() === "approved",
        );
      const po = order?.poDocument;
      const poCompleted =
        String(po?.status || "")
          .trim()
          .toLowerCase() === "completed" &&
        String(po?.poNumber || "").trim() &&
        String(po?.poValidityPeriod || "").trim() &&
        String(po?.billingGstin || "").trim() &&
        (po?.fileName || po?.documentName || po?.fileUrl || po?.documentUrl);
      return approved && confirmed && !poCompleted;
    }).length;
    return {
      total: orders.length,
      active,
      approvalPending,
      quotationPending,
      poPending,
    };
  }, [orders]);
  /* =======================================================
    OPEN ORDER
  ======================================================= */
  const openLifecycle = (order, options = {}) => {
    const id = getMongoId(order?._id);
    if (!id) {
      setToast("Order database ID is missing.");
      return;
    }
    navigate(`/trip-dashboard/key-account/orders/${encodeURIComponent(id)}`, {
      state: { ...options, listState: { search, stageFilter } },
    });
  };
  const handleOrderClick = (order) => { if (canKeyAccount("lifecycle.view")) openLifecycle(order); };
  /* =======================================================
    NEW TRIP
  ======================================================= */
  const handleOpenTripModal = () => {
    if (!canKeyAccount("orders.add")) return;
    setEditingOrderId(null);
    setTripForm(createEmptyTripForm(getNextTripId(orders)));
    setTripUpload([]);
    setShowTripModal(true);
  };
  /* =======================================================
    EDIT TRIP
    All orders can be edited.
  ======================================================= */
  const handleEditTrip = (order) => {
    if (getDisplayStage(order) === "Trip Complete") {
      setToast("Completed trips are read-only.");
      return;
    }
    setOpenActionMenu(null);
    setActionMenuPosition(null);

    const normalized = mapDbTripToOrder(order);
    setTripForm({
      ...createEmptyTripForm(normalized.tripId),
      ...normalized,
      totalVehicles: String(getTotalVehicles(normalized)),
      vehicleRequirements: normalized.vehicleRequirements.length
        ? normalized.vehicleRequirements.map((requirement) => ({
          ...createEmptyVehicleRequirement(),
          ...requirement,
          quantity: String(requirement.quantity ?? 1),
        }))
        : [createEmptyVehicleRequirement()],
    });
    setTripUpload([]);
    setEditingOrderId(getMongoId(order._id));
    setShowTripModal(true);
  };
  const handleEditLifecycle = (order) => {
    if (!canKeyAccount("lifecycle.edit")) return;
    if (getDisplayStage(order) === "Trip Complete") {
      setToast("Completed trips are read-only.");
      return;
    }
    setOpenActionMenu(null);
    setActionMenuPosition(null);

    setShowTripModal(false);
    setEditingOrderId(null);
    openLifecycle(order, { initialEdit: true });
  };
  /* =======================================================
    CLOSE MODAL
  ======================================================= */
  const handleCloseTripModal = () => {
    if (isSaving || submitting.current) {
      return;
    }
    setShowTripModal(false);
    setEditingOrderId(null);
    setTripForm(createEmptyTripForm());
    setTripUpload([]);
  };
  const handleTripOverlayClick = (event) => {
    if (event.target === event.currentTarget) {
      handleCloseTripModal();
    }
  };
  /* =======================================================
    FORM FIELD
  ======================================================= */
  const handleTripFieldChange = (field) => (event) => {
    setTripForm((previous) => ({
      ...previous,
      [field]: event.target.value,
    }));
  };
  const handleMovementTypeChange = (event) => {
    const movementType = event.target.value;
    setTripForm((previous) => ({
      ...previous,
      movementType,
    }));
    setTripUpload([]);
  };
  // Crane supporting files: several files, appended one pick at a time.
  const handleAddTripFiles = (files) => {
    const incoming = Array.from(files || []);
    if (!incoming.length) return;
    setTripUpload((previous) => [
      ...(Array.isArray(previous) ? previous : []),
      ...incoming,
    ]);
  };
  const handleTripFileChange = (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    handleAddTripFiles(files);
  };
  const removeTripFile = (index) => {
    setTripUpload((previous) =>
      (Array.isArray(previous) ? previous : []).filter((_, i) => i !== index),
    );
  };
  // Edit mode: files already saved on the order (metadata only).
  const editingCraneFiles = editingOrderId
    ? orders.find((order) => getMongoId(order._id) === editingOrderId)
      ?.craneDocuments || []
    : [];
  const handleCraneTripUpdated = (updatedTrip) => {
    if (!updatedTrip) return;
    const mapped = mapDbTripToOrder(updatedTrip);
    setOrders((previous) =>
      previous.map((order) =>
        getMongoId(order._id) === getMongoId(mapped._id) ? mapped : order,
      ),
    );
  };
  /* =======================================================
    REQUIREMENT FIELD
  ======================================================= */
  const handleVehicleFieldChange = (index, field) => (event) => {
    const value = event.target.value;
    setTripForm((previous) => ({
      ...previous,
      vehicleRequirements: previous.vehicleRequirements.map(
        (requirement, requirementIndex) => {
          if (requirementIndex !== index) {
            return requirement;
          }
          if (["length", "height", "width"].includes(field)) {
            return {
              ...requirement,
              dimensions: {
                ...requirement.dimensions,
                [field]: value,
              },
            };
          }
          return {
            ...requirement,
            [field]: value,
          };
        },
      ),
    }));
  };
  /* =======================================================
    ADD REQUIREMENT
  ======================================================= */
  const handleAddVehicle = () => {
    setTripForm((previous) => ({
      ...previous,
      vehicleRequirements: [
        ...previous.vehicleRequirements,
        createEmptyVehicleRequirement(),
      ],
    }));
  };
  /* =======================================================
    REMOVE REQUIREMENT
  ======================================================= */
  const handleRemoveVehicle = (index) => {
    setTripForm((previous) => {
      if (previous.vehicleRequirements.length <= 1) {
        return previous;
      }
      return {
        ...previous,
        vehicleRequirements: previous.vehicleRequirements.filter(
          (_, requirementIndex) => requirementIndex !== index,
        ),
      };
    });
  };
  /* =======================================================
    VALIDATION
  ======================================================= */
  const validateTripForm = () => {
    const requiredFields = [
      tripForm.tripId,
      tripForm.movementType,
      tripForm.customer,
      tripForm.contactPerson,
      tripForm.contactNumber,
      tripForm.email,
      tripForm.enquiryDate,
    ];
    if (requiredFields.some((value) => !String(value ?? "").trim())) {
      return "Please complete all required customer and order details.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(tripForm.email).trim())) {
      return "Please enter a valid email address.";
    }
    if (tripForm.movementType === "Line Movement") {
      const totalVehicles = Number(tripForm.totalVehicles);
      if (!Number.isInteger(totalVehicles) || totalVehicles < 1) {
        return "Please enter a valid Total Vehicles value.";
      }
    }
    /*
     * Crane movement uses an uploaded vehicle requirement document.
     * Existing Line / Intercarting / Project Movement validation stays unchanged.
     */
    if (tripForm.movementType === "Crane") {
      if (
        !editingOrderId &&
        (!Array.isArray(tripUpload) || !tripUpload.length)
      ) {
        return "Upload at least one Crane supporting document.";
      }
      if (
        [tripForm.originPincode, tripForm.destinationPincode].some(
          (pin) =>
            String(pin || "").trim() && !/^\d{6}$/.test(String(pin).trim()),
        )
      ) {
        return "Pincodes must be exactly 6 digits.";
      }
      return "";
    }
    if (
      !Array.isArray(tripForm.vehicleRequirements) ||
      !tripForm.vehicleRequirements.length
    ) {
      return "Add at least one vehicle requirement.";
    }
    if (tripForm.movementType === "Project Movement" && tripForm.vehicleRequirements.some(({ setQty, quantity }) => setQty != null && setQty !== "" && (!Number.isSafeInteger(Number(setQty)) || Number(setQty) < 1 || Number(setQty) > Number(quantity)))) {
      return "Set Qty must be a whole number between 1 and NOS, or left empty.";
    }
    const invalidRequirement = tripForm.vehicleRequirements.some(
      (requirement) => {
        if (!String(requirement.vehicleType || "").trim()) {
          return true;
        }
        const quantity = Number(requirement.quantity);
        if (!Number.isInteger(quantity) || quantity < 1) {
          return true;
        }
        if (
          requirement.weight !== "" &&
          (!Number.isFinite(Number(requirement.weight)) ||
            Number(requirement.weight) < 0)
        ) {
          return true;
        }
        return false;
      },
    );
    if (invalidRequirement) {
      return "Please enter a valid Vehicle Type, Quantity and Weight for every vehicle requirement.";
    }
    return "";
  };
  /* =======================================================
    BUILD REQUIREMENTS
  ======================================================= */
  const buildVehicleRequirements = () =>
    tripForm.vehicleRequirements.map((requirement, index) => ({
      requirementId:
        requirement.requirementId || `${tripForm.tripId}-REQ-${index + 1}`,

      vehicleType: String(requirement.vehicleType || "").trim(),
      configuration: String(requirement.configuration || "").trim(),
      classification: String(requirement.classification || "").trim(),

      // Save material type for Project Movement and Line Movement
      materialType: String(requirement.materialType || "").trim(),

      // These fields are specific to Line Movement
      ...(tripForm.movementType === "Line Movement" && {
        origin: String(requirement.origin || "").trim(),
        destination: String(requirement.destination || "").trim(),
        placementDate: requirement.placementDate || null,
      }),

      quantity: Number(requirement.quantity || 1),
      ...(tripForm.movementType === "Project Movement" && {
        setQty: requirement.setQty == null || requirement.setQty === "" ? null : Number(requirement.setQty),
      }),
      weight: Number(requirement.weight || 0),

      dimensions: {
        length:
          requirement.dimensions?.length === "" ||
            requirement.dimensions?.length === undefined
            ? null
            : Number(requirement.dimensions.length),

        height:
          requirement.dimensions?.height === "" ||
            requirement.dimensions?.height === undefined
            ? null
            : Number(requirement.dimensions.height),

        width:
          requirement.dimensions?.width === "" ||
            requirement.dimensions?.width === undefined
            ? null
            : Number(requirement.dimensions.width),
      },
    }));
  /* =======================================================
    BUILD PAYLOAD
    IMPORTANT:
    No orderApproval.
    No trafficQuotations.
    No vehicleConfirmations.
    No allocatedVehicles.
    No workflow status manipulation.
    Backend controls workflow.
  ======================================================= */
  const buildTripPayload = () => ({
    tripId: tripForm.tripId.trim().toUpperCase(),
    movementType: tripForm.movementType.trim(),
    customer: tripForm.customer.trim(),
    contactPerson: tripForm.contactPerson.trim(),
    contactNumber: tripForm.contactNumber.trim(),
    email: tripForm.email.trim(),
    assignedKam: tripForm.assignedKam.trim(),
    enquiryDate: tripForm.enquiryDate || null,
    placementDate: tripForm.placementDate || null,
    origin: tripForm.origin.trim(),
    destination: tripForm.destination.trim(),
    distance: Number(tripForm.distance || 0),
    totalVehicles:
      tripForm.totalVehicles === "" ||
        tripForm.totalVehicles === null ||
        tripForm.totalVehicles === undefined
        ? 0
        : Number(tripForm.totalVehicles),
    routeLocations: Array.isArray(tripForm.routeLocations)
      ? tripForm.routeLocations
        .map((location) =>
          typeof location === "string"
            ? location.trim()
            : String(location?.name || "").trim(),
        )
        .filter(Boolean)
      : [],
    materialType: tripForm.materialType.trim(),
    ...(tripForm.movementType === "Crane" && {
      weight: Number(tripForm.weight || 0),
      originPincode: String(tripForm.originPincode || "").trim(),
      destinationPincode: String(tripForm.destinationPincode || "").trim(),
    }),
    remark: tripForm.remark.trim(),
    siteLocation: tripForm.siteLocation.trim(),
    period: tripForm.period.trim(),
    dieselScope: tripForm.dieselScope.trim(),
    vehicleRequirements: buildVehicleRequirements(),
  });
  /* =======================================================
    CREATE / UPDATE
  ======================================================= */
  const handleCreateTrip = async () => {
    if (isSaving || submitting.current) {
      return;
    }
    const validationError = validateTripForm();
    if (validationError) {
      setToast(validationError);
      return;
    }
    const duplicate = orders.some(
      (order) =>
        getMongoId(order._id) !== editingOrderId &&
        String(order.tripId || "")
          .trim()
          .toLowerCase() ===
        String(tripForm.tripId || "")
          .trim()
          .toLowerCase(),
    );
    if (duplicate) {
      setToast("Trip ID already exists.");
      return;
    }
    const payload = buildTripPayload();
    submitting.current = true;
    setIsSaving(true);
    try {
      let savedData;
      if (editingOrderId) {
        savedData = await apiRequest(`${TRIP_API_URL}/${editingOrderId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else if (tripForm.movementType === "Crane") {
        /*
         * Crane creation is intentionally separate.
         * Old JSON createTrip flow is not changed.
         */
        const formData = new FormData();
        formData.append("data", JSON.stringify(payload));
        (Array.isArray(tripUpload) ? tripUpload : []).forEach((file) =>
          formData.append("documents", file),
        );
        const response = await kamFetch(`${TRIP_API_URL}/crane`, {
          method: "POST",
          body: formData,
        });
        let responseData = null;
        try {
          responseData = await response.json();
        } catch {
          responseData = null;
        }
        if (!response.ok) {
          throw new Error(
            responseData?.message ||
            responseData?.error ||
            `Request failed with status ${response.status}`,
          );
        }
        savedData = getResponseData(responseData);
      } else {
        savedData = await apiRequest(TRIP_API_URL, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      const savedOrder = mapDbTripToOrder(savedData);
      setOrders((previous) => {
        if (editingOrderId) {
          return previous.map((order) =>
            getMongoId(order._id) === editingOrderId ? savedOrder : order,
          );
        }
        return [savedOrder, ...previous];
      });
      openLifecycle(savedOrder);
      setToast(
        editingOrderId
          ? `${savedOrder.tripId} updated successfully.`
          : `${savedOrder.tripId} created and sent for approval.`,
      );
      setShowTripModal(false);
      setEditingOrderId(null);
      setTripForm(createEmptyTripForm());
      setTripUpload([]);
    } catch (error) {
      console.error("Save trip order error:", error);
      setToast(error.message || "Unable to save order.");
    } finally {
      submitting.current = false;
      setIsSaving(false);
    }
  };
  /* =======================================================
    DELETE
  ======================================================= */
  const handleDeleteTrip = async (order) => {
    if (employee) return;
    const orderId = getMongoId(order?._id);
    if (!orderId) {
      setToast("Order database ID is missing.");
      return;
    }
    const tripLabel = order.tripId || "this trip";
    const confirmed = window.confirm(
      `Are you sure you want to delete ${tripLabel}?`,
    );
    if (!confirmed) {
      return;
    }
    try {
      await apiRequest(`${TRIP_API_URL}/${orderId}`, {
        method: "DELETE",
      });
      setOrders((previous) =>
        previous.filter((item) => getMongoId(item._id) !== orderId),
      );

      if (editingOrderId === orderId) {
        setShowTripModal(false);
        setEditingOrderId(null);
      }
      setToast(`${tripLabel} deleted successfully.`);
    } catch (error) {
      console.error("Delete trip error:", error);
      setToast(error.message || "Unable to delete order.");
    }
  };
  /* =======================================================
    CLEAR FILTER
  ======================================================= */
  const handleClearFilters = () => {
    setSearch("");
    setStageFilter("All Stages");
  };
  if (isLoadingOrders || (ordersError && !orders.length)) return <WorkspaceLoader variant="orders" message="Loading your orders..." error={ordersError} retry={loadOrders} />;
  /* =======================================================
    PAGE
  ======================================================= */
  return (
    <div className="key-account-page">
      {ordersError && orders.length > 0 && <p role="alert">{ordersError}<button onClick={() => loadOrders(true)}>Retry</button></p>}
      {toast && (
        <div
          className={`kam-toast ${/success|created|updated|deleted|sent for approval/i.test(toast)
              ? "kam-toast-success"
              : /required|missing|complete|valid|exists/i.test(toast)
                ? "kam-toast-warning"
                : "kam-toast-error"
            }`}
          role="status"
          aria-live="polite"
        >
          <span className="kam-toast-icon" aria-hidden="true">
            {/success|created|updated|deleted|sent for approval/i.test(toast)
              ? "✓"
              : /required|missing|complete|valid|exists/i.test(toast)
                ? "!"
                : "×"}
          </span>
          <div className="kam-toast-content">
            <strong>
              {/success|created|updated|deleted|sent for approval/i.test(toast)
                ? "Success"
                : /required|missing|complete|valid|exists/i.test(toast)
                  ? "Required"
                  : "Action Failed"}
            </strong>
            <span>{toast}</span>
          </div>
          <button
            type="button"
            className="kam-toast-close"
            onClick={() => setToast("")}
            aria-label="Close notification"
          >
            ×
          </button>
        </div>
      )}
      <div className="key-account-shell">
        {/* =================================================
              HEADER
          ================================================= */}
        {paymentAlertsOpen && (
          <div
            className="kam-payment-modal-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget)
                setPaymentAlertsOpen(false);
            }}
          >
            <div
              className="kam-payment-modal"
              id="kam-pending-payments-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="kam-payment-modal-title"
            >
              <div className="kam-payment-modal-head">
                <div>
                  <small>PAYMENT FOLLOW-UP</small>
                  <h2 id="kam-payment-modal-title">Payment Alerts</h2>
                  <p>{pendingPaymentOrders.length} orders need follow-up</p>
                </div>
                <button
                  className="kam-payment-modal-close"
                  type="button"
                  onClick={() => setPaymentAlertsOpen(false)}
                  aria-label="Close payment alerts"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="kam-payment-modal-summary">
                <div>
                  <small>TOTAL PENDING ORDERS</small>
                  <strong>{pendingPaymentOrders.length}</strong>
                </div>
                <div>
                  <small>OUTSTANDING AMOUNT</small>
                  <strong>{formatPendingRupees(pendingPaymentTotal)}</strong>
                </div>
                <div>
                  <small>FILTERED AMOUNT</small>
                  <strong>{formatPendingRupees(filteredPaymentTotal)}</strong>
                </div>
              </div>
              <div className="kam-payment-modal-filters">
                <label className="kam-payment-search-label">
                  <span>Search</span>
                  <span className="kam-payment-search-wrap">
                    <Search size={15} />
                    <input
                      value={paymentSearch}
                      onChange={(e) => setPaymentSearch(e.target.value)}
                      placeholder="Order, customer or PO number"
                    />
                  </span>
                </label>
                <label>
                  <span>Customer</span>
                  <select
                    value={paymentCustomerFilter}
                    onChange={(e) => setPaymentCustomerFilter(e.target.value)}
                  >
                    <option value="All">All Customers</option>
                    {paymentCustomers.map((customer) => (
                      <option key={customer} value={customer}>
                        {customer}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Due Amount</span>
                  <select
                    value={paymentDueFilter}
                    onChange={(e) => setPaymentDueFilter(e.target.value)}
                  >
                    <option value="All">All Amounts</option>
                    <option value="under1">Below ₹1 lakh</option>
                    <option value="1to5">₹1–5 lakh</option>
                    <option value="over5">Above ₹5 lakh</option>
                  </select>
                </label>
                <label>
                  <span>Invoice From</span>
                  <input
                    type="date"
                    value={paymentInvoiceFrom}
                    onChange={(e) => setPaymentInvoiceFrom(e.target.value)}
                  />
                </label>
                <label>
                  <span>Invoice To</span>
                  <input
                    type="date"
                    min={paymentInvoiceFrom || undefined}
                    value={paymentInvoiceTo}
                    onChange={(e) => setPaymentInvoiceTo(e.target.value)}
                  />
                </label>
                <label>
                  <span>Sort By</span>
                  <select
                    value={paymentSort}
                    onChange={(e) => setPaymentSort(e.target.value)}
                  >
                    <option value="high">Highest Due</option>
                    <option value="low">Lowest Due</option>
                    <option value="customer">Customer A–Z</option>
                  </select>
                </label>
              </div>
              <div className="kam-payment-modal-actions">
                <span>
                  Showing <b>{filteredPaymentOrders.length}</b> of{" "}
                  {pendingPaymentOrders.length} orders
                </span>
                <div>
                  <button
                    className="kam-payment-clear"
                    type="button"
                    onClick={() => {
                      setPaymentSearch("");
                      setPaymentCustomerFilter("All");
                      setPaymentDueFilter("All");
                      setPaymentInvoiceFrom("");
                      setPaymentInvoiceTo("");
                      setPaymentSort("high");
                    }}
                  >
                    Clear Filters
                  </button>
                  <select
                    aria-label="Download format"
                    value={paymentExportFormat}
                    onChange={(e) => setPaymentExportFormat(e.target.value)}
                  >
                    <option value="pdf">PDF</option>
                    <option value="csv">Excel (CSV)</option>
                  </select>
                  <KeyAccountPermission permission="orders.export"><button
                    type="button"
                    className="kam-payment-download"
                    onClick={downloadPaymentAlerts}
                    disabled={
                      !filteredPaymentOrders.length &&
                      !selectedPaymentOrderIds.length
                    }
                  >
                    <Download size={15} /> Download
                    {selectedPaymentOrderIds.length > 0 &&
                      ` (${selectedPaymentOrderIds.length})`}
                  </button></KeyAccountPermission>
                </div>
              </div>
              <div className="kam-payment-modal-list">
                <div className="kam-payment-modal-columns">
                  <span>
                    <input
                      type="checkbox"
                      aria-label="Select all visible orders"
                      checked={allVisiblePaymentsSelected}
                      onChange={(event) => {
                        const visibleIds = filteredPaymentOrders.map(
                          ({ order }) => getOrderKey(order),
                        );
                        setSelectedPaymentOrderIds((current) =>
                          event.target.checked
                            ? [...new Set([...current, ...visibleIds])]
                            : current.filter((id) => !visibleIds.includes(id)),
                        );
                      }}
                    />
                  </span>
                  <span>ORDER NO.</span>
                  <span>CUSTOMER</span>
                  <span>PO NUMBER</span>
                  <span>INVOICE NO.</span>
                  <span>INVOICE DATE</span>
                  <span>DAYS PENDING</span>
                  <span>AMOUNT</span>
                  <span></span>
                </div>
                {filteredPaymentOrders.length === 0 ? (
                  <div className="kam-payment-alert-empty">
                    No pending payments match these filters.
                  </div>
                ) : (
                  filteredPaymentOrders.map(({ order, due }) => (
                    <div
                      className="kam-payment-alert-item"
                      type="button"
                      key={getOrderKey(order)}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        openLifecycle(order, {
                          initialStep: "invoice-payment",
                        });
                        setPaymentAlertsOpen(false);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          event.currentTarget.click();
                        }
                      }}
                    >
                      <span className="kam-payment-alert-item-grid">
                        <span className="kam-payment-order-select">
                          <input
                            type="checkbox"
                            aria-label={`Select order ${order.tripId || order.id || ""}`}
                            checked={selectedPaymentOrderIds.includes(
                              getOrderKey(order),
                            )}
                            onClick={(event) => event.stopPropagation()}
                            onKeyDown={(event) => event.stopPropagation()}
                            onChange={(event) => {
                              const id = getOrderKey(order);
                              setSelectedPaymentOrderIds((current) =>
                                event.target.checked
                                  ? [...new Set([...current, id])]
                                  : current.filter((item) => item !== id),
                              );
                            }}
                          />
                        </span>
                        <span>
                          <small>Order No.</small>
                          <b>{order.tripId || order.id || "—"}</b>
                        </span>
                        <span>
                          <small>Customer</small>
                          <b>{order.customer || "—"}</b>
                        </span>
                        <span>
                          <small>PO Number</small>
                          <b>{order.poDocument?.poNumber || "—"}</b>
                        </span>
                        <span>
                          <small>Invoice Number</small>
                          <b>{getPaymentInvoiceNumber(order)}</b>
                        </span>
                        <span>
                          <small>Invoice Date</small>
                          <b>{displayPaymentInvoiceDate(order)}</b>
                        </span>
                        <span>
                          <small>Days Pending</small>
                          <b
                            className={`kam-invoice-days ${getInvoicePendingDays(order) === null ? "unknown" : getInvoicePendingDays(order) > 30 ? "danger" : getInvoicePendingDays(order) > 15 ? "warning" : "normal"}`}
                          >
                            {getInvoicePendingDays(order) === null
                              ? "—"
                              : `${getInvoicePendingDays(order)} Days`}
                          </b>
                        </span>
                        <span>
                          <small>Amount</small>
                          <b className="kam-payment-alert-due">
                            {formatPendingRupees(due)} Due
                          </b>
                        </span>
                        <ChevronRight size={16} aria-hidden="true" />
                      </span>
                    </div>
                  ))
                )}
              </div>
              <div className="kam-payment-modal-footer">
                <span>
                  {selectedPaymentOrderIds.length
                    ? `${selectedPaymentOrderIds.length} order${selectedPaymentOrderIds.length === 1 ? "" : "s"} selected for download. Click an order row to open Invoice & Payment.`
                    : "Select orders to download, or click an order row to open Invoice & Payment."}
                </span>
                <button
                  type="button"
                  onClick={() => setPaymentAlertsOpen(false)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
        <section className="kam-page-heading">
          <div>
            <h1>Order Management</h1>
            <p>
              Manage customer orders, vehicle requirements, approvals and trip
              readiness from one operational workspace.
            </p>
          </div>
          <div className="kam-heading-actions kam-unified-toolbar">
            <div className="kam-segmented-actions">
              <button
                type="button"
                className="dashboard-refresh-btn"
                onClick={() => loadOrders(true)}
                disabled={refreshing}
                aria-label="Refresh key account orders"
              >
                <RefreshCw
                  size={16}
                  className={refreshing ? "refresh-spinning" : ""}
                />
                <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
              </button>
              <span className="kam-actions-divider" aria-hidden="true" />
              <div className="kam-payment-alerts">
                <KeyAccountPermission permission="payments.view"><button
                  type="button"
                  className={`kam-payment-alert-button ${paymentAlertsOpen ? "is-open" : ""}`}
                  aria-expanded={paymentAlertsOpen}
                  aria-haspopup="dialog"
                  aria-controls="kam-pending-payments-dialog"
                  onClick={() => setPaymentAlertsOpen(true)}
                >
                  <Wallet size={17} strokeWidth={2} aria-hidden="true" />
                  <span>Payment Alerts</span>
                  {pendingPaymentOrders.length > 0 && (
                    <span className="kam-payment-alert-count">
                      {pendingPaymentOrders.length > 99
                        ? "99+"
                        : pendingPaymentOrders.length}
                    </span>
                  )}
                </button></KeyAccountPermission>
              </div>
            </div>
            {loggedInName && (
              <div className="kam-user-profile">
                <span className="kam-user-avatar" aria-hidden="true">
                  {profileInitials}
                </span>
                <div className="kam-user-info">
                  <strong>{loggedInName}</strong>
                  <span>Key Account</span>
                </div>
                <ChevronDown
                  className="kam-profile-chevron"
                  size={15}
                  aria-hidden="true"
                />
              </div>
            )}
            <KeyAccountPermission permission="orders.add"><button
              type="button"
              className="new-trip-button"
              onClick={handleOpenTripModal}
            >
              <span className="new-trip-plus">+</span>
              New Trip
            </button></KeyAccountPermission>
          </div>
        </section>
        {/* =================================================
              STATS
          ================================================= */}
        <section className="kam-stat-grid">
          <SummaryCard
            label="Total Orders"
            value={stats.total}
            caption="All orders"
            icon={<FileText size={18} strokeWidth={2} />}
          />
          <SummaryCard
            label="Active Movement"
            value={stats.active}
            caption="Vehicles in tracking"
            icon={<Truck size={18} strokeWidth={2} />}
          />
          <SummaryCard
            label="Approval Pending"
            value={stats.approvalPending}
            caption="Awaiting order approval"
            icon={<CircleCheckBig size={18} strokeWidth={2} />}
          />
          <SummaryCard
            label="Quotation Pending"
            value={stats.quotationPending}
            caption="Awaiting transporter confirmation"
            icon={<MessageSquareText size={18} strokeWidth={2} />}
          />
          <KeyAccountPermission permission="documents.view"><SummaryCard
            label="PO Pending"
            value={stats.poPending}
            caption="Awaiting PO document"
            icon={<ClipboardList size={18} strokeWidth={2} />}
          /></KeyAccountPermission>
        </section>
        {/* =================================================
              ORDER LIST
          ================================================= */}
        <section className="key-account-container">
          <div className="key-account-filters">
            <h2 className="kam-list-title">Running Order List</h2>
            <div className="key-search-box">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M16 16l4 4" />
              </svg>
              <input
                type="text"
                placeholder="Search order, customer, material, route, status..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div className="key-stage-select">
              <select
                value={stageFilter}
                onChange={(event) => setStageFilter(event.target.value)}
              >
                {stages.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage}
                  </option>
                ))}
              </select>
              <svg
                className="select-arrow"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </div>
            {(search || stageFilter !== "All Stages") && (
              <button
                type="button"
                className="kam-clear-filter"
                onClick={handleClearFilters}
              >
                Clear
              </button>
            )}
            <div className="order-count">
              <strong>{filteredOrders.length}</strong>
              <span>of {orders.length} orders</span>
            </div>
          </div>
          {/* ===============================================
                TABLE
            =============================================== */}
          <div className="key-account-table-wrapper">
            <table className="key-account-table">
              <thead>
                <tr>
                  <th>ORDER ID</th>
                  <th>CUSTOMER</th>
                  <th>MOVEMENT</th>
                  <th>TOTAL VEHICLES</th>
                  <th>STAGE</th>
                  <th>ORDER STATUS</th>
                  <th>ASSIGNED KAM</th>
                  <th className="kam-actions-column">ACTION</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.length > 0 ? (
                  filteredOrders.map((order, index) => {
                    const orderStatus = getDisplayOrderStatus(order);
                    const menuId = getOrderKey(order);
                    return (
                      <tr
                        key={menuId}
                        className="key-account-row"
                        onClick={() => handleOrderClick(order)}
                      >
                        {/* ORDER ID */}
                        <td>
                          <div className="order-id">{order.tripId}</div>
                        </td>
                        {/* CUSTOMER */}
                        <td>
                          <div className="client-name">
                            {order.customer || "—"}
                          </div>
                          {order.contactPerson && (
                            <span className="order-subtext">
                              Contact Person: {order.contactPerson}
                            </span>
                          )}
                        </td>
                        {/* MOVEMENT */}
                        <td>
                          <div
                            className={`kam-movement-type kam-movement-${String(
                              order.movementType || "other",
                            )
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, "-")}`}
                          >
                            {order.movementType || "—"}
                          </div>
                        </td>

                        {/* TOTAL VEHICLES */}
                        <td>
                          <div className="kam-vehicle-count">
                            <Truck
                              size={13}
                              strokeWidth={1.8}
                              aria-hidden="true"
                            />
                            <strong>{getTotalVehicles(order)} NOS</strong>
                          </div>
                        </td>
                        {/* STAGE */}
                        <td>
                          <span
                            className={getStageClass(
                              displayStagesByOrder.get(order),
                            )}
                          >
                            <span className="stage-dot" />
                            {displayStagesByOrder.get(order)}
                          </span>
                        </td>
                        {/* ORDER STATUS */}
                        <td>
                          <span className={getOrderStatusClass(order)}>
                            <span className="order-status-dot" />
                            {orderStatus}
                          </span>
                        </td>
                        {/* ASSIGNED KAM */}
                        <td>
                          <div className="role-responsible">
                            {order.assignedKam || "—"}
                          </div>
                        </td>
                        {/* ACTION */}
                        <td
                          className="kam-actions-cell"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <div className="kam-action-menu-wrap">
                            <button
                              type="button"
                              className={`kam-three-dot-btn ${openActionMenu === menuId ? "active" : ""
                                }`}
                              aria-label={`Actions for ${order.tripId}`}
                              aria-expanded={openActionMenu === menuId}
                              onClick={(event) => {
                                event.stopPropagation();
                                if (openActionMenu === menuId) {
                                  setOpenActionMenu(null);
                                  setActionMenuPosition(null);
                                  return;
                                }
                                const rect =
                                  event.currentTarget.getBoundingClientRect();
                                const menuWidth = 150;
                                const menuHeight = 112;
                                const gap = 6;
                                const edge = 10;
                                const spaceBelow =
                                  window.innerHeight - rect.bottom;
                                const openUp =
                                  spaceBelow < menuHeight + gap + edge &&
                                  rect.top > menuHeight + gap + edge;
                                const top = openUp
                                  ? Math.max(edge, rect.top - menuHeight - gap)
                                  : Math.min(
                                    window.innerHeight - menuHeight - edge,
                                    rect.bottom + gap,
                                  );
                                const left = Math.min(
                                  window.innerWidth - menuWidth - edge,
                                  Math.max(edge, rect.right - menuWidth),
                                );
                                setActionMenuPosition({
                                  top,
                                  left,
                                  openUp,
                                });
                                setOpenActionMenu(menuId);
                              }}
                            >
                              <span />
                              <span />
                              <span />
                            </button>
                            {openActionMenu === menuId && (
                              <div
                                className={`kam-action-dropdown kam-action-dropdown-fixed ${actionMenuPosition?.openUp
                                    ? "kam-action-dropdown-up"
                                    : ""
                                  }`}
                                style={{
                                  top: actionMenuPosition?.top ?? 0,
                                  left: actionMenuPosition?.left ?? 0,
                                }}
                                role="menu"
                                onClick={(event) => event.stopPropagation()}
                              >
                                {/* EDIT LIFECYCLE */}
                                <KeyAccountPermission permission="lifecycle.edit"><button
                                  type="button"
                                  className="kam-dropdown-item"
                                  role="menuitem"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    handleEditLifecycle(order);
                                  }}
                                >
                                  <span className="kam-action-item-icon">
                                    <ClipboardList
                                      size={16}
                                      strokeWidth={2}
                                      aria-hidden="true"
                                    />
                                  </span>
                                  <span className="kam-action-item-text">
                                    <strong>Edit Lifecycle</strong>
                                  </span>
                                </button></KeyAccountPermission>
                                {/* DOWNLOAD PDF */}
                                <KeyAccountPermission permission="orders.export"><button
                                  type="button"
                                  className="kam-dropdown-item"
                                  role="menuitem"
                                  onClick={async (event) => {
                                    event.stopPropagation();
                                    setOpenActionMenu(null);
                                    setActionMenuPosition(null);
                                    try {
                                      const fullOrder = await apiRequest(`${TRIP_API_URL}/${encodeURIComponent(getOrderKey(order))}?purpose=export`);
                                      await downloadMovementPdf({ ...order, ...fullOrder });
                                      setToast(
                                        `${order.tripId || "Order"} PDF downloaded successfully.`,
                                      );
                                    } catch (error) {
                                      console.error(
                                        "PDF download error:",
                                        error,
                                      );
                                      setToast(
                                        "Unable to generate PDF report.",
                                      );
                                    }
                                  }}
                                >
                                  <span className="kam-action-item-icon">
                                    <svg
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      aria-hidden="true"
                                    >
                                      <path d="M12 3v12" />
                                      <path d="m7 10 5 5 5-5" />
                                      <path d="M5 21h14" />
                                    </svg>
                                  </span>
                                  <span className="kam-action-item-text">
                                    <strong>Download PDF</strong>
                                  </span>
                                </button></KeyAccountPermission>
                                {/* DOWNLOAD EXCEL */}
                                <KeyAccountPermission permission="orders.export"><button
                                  type="button"
                                  className="kam-dropdown-item"
                                  role="menuitem"
                                  onClick={async (event) => {
                                    event.stopPropagation();
                                    setOpenActionMenu(null);
                                    setActionMenuPosition(null);
                                    try {
                                      const fullOrder = await apiRequest(`${TRIP_API_URL}/${encodeURIComponent(getOrderKey(order))}`);
                                      await downloadMovementExcel({ ...order, ...fullOrder });
                                      setToast(
                                        `${order.tripId || "Order"} Excel downloaded successfully.`,
                                      );
                                    } catch (error) {
                                      console.error(
                                        "Excel download error:",
                                        error,
                                      );
                                      setToast(
                                        "Unable to generate Excel report.",
                                      );
                                    }
                                  }}
                                >
                                  <span className="kam-action-item-icon">
                                    <svg
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      aria-hidden="true"
                                    >
                                      <path d="M12 3v12" />
                                      <path d="m7 10 5 5 5-5" />
                                      <path d="M5 21h14" />
                                    </svg>
                                  </span>
                                  <span className="kam-action-item-text">
                                    <strong>Download Excel</strong>
                                  </span>
                                </button></KeyAccountPermission>
                                {/* Whole-order deletion is not a common employee entitlement. */}
                                {!employee && <button
                                  type="button"
                                  className="kam-dropdown-item kam-dropdown-delete"
                                  role="menuitem"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setOpenActionMenu(null);
                                    handleDeleteTrip(order);
                                  }}
                                >
                                  <span className="kam-action-item-icon">
                                    <svg
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      aria-hidden="true"
                                    >
                                      <path d="M3 6h18" />
                                      <path d="M8 6V4h8v2" />
                                      <path d="M19 6l-1 14H6L5 6" />
                                      <path d="M10 11v5" />
                                      <path d="M14 11v5" />
                                    </svg>
                                  </span>
                                  <span className="kam-action-item-text">
                                    <strong>Delete</strong>
                                  </span>
                                </button>}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan="7" className="no-orders">
                      <div className="no-orders-icon">⌕</div>
                      <strong>
                        {isLoadingOrders
                          ? "Loading orders..."
                          : "No matching orders found"}
                      </strong>
                      <span>
                        {isLoadingOrders
                          ? "Loading orders from the server."
                          : "Try changing search or stage filter."}
                      </span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* ===================================================
            CREATE / EDIT
        =================================================== */}
      <Tripcreatemodal
        showTripModal={showTripModal}
        tripForm={tripForm}
        tripUpload={tripUpload}
        primaryVehicleTypes={PRIMARY_VEHICLE_TYPES}
        handleTripOverlayClick={handleTripOverlayClick}
        handleMovementTypeChange={handleMovementTypeChange}
        handleCloseTripModal={handleCloseTripModal}
        handleTripFieldChange={handleTripFieldChange}
        handleAddVehicle={handleAddVehicle}
        handleVehicleFieldChange={handleVehicleFieldChange}
        handleRemoveVehicle={handleRemoveVehicle}
        handleTripFileChange={handleTripFileChange}
        handleAddTripFiles={handleAddTripFiles}
        removeTripFile={removeTripFile}
        apiBase={API_BASE_URL}
        orderDbId={editingOrderId || ""}
        existingCraneFiles={editingCraneFiles}
        onCraneTripUpdated={handleCraneTripUpdated}
        handleCreateTrip={handleCreateTrip}
        isEditing={Boolean(editingOrderId)}
        isSaving={isSaving}
      />
    </div>
  );
};
/* =========================================================
  SUMMARY CARD
========================================================= */
const SummaryCard = ({ label, value, caption, icon }) => (
  <article className="kam-stat-card">
    <div className="kam-stat-wave" aria-hidden="true">
      <svg viewBox="0 0 400 40" preserveAspectRatio="none">
        <path
          d="M0 14 C65 -3 110 35 190 20 S310 -2 400 18 L400 40 L0 40 Z"
          fill="currentColor"
        />
      </svg>
    </div>
    <div className="kam-stat-icon">{icon}</div>
    <div>
      <span className="kam-stat-label">{label}</span>
      <strong className="kam-stat-value">{value}</strong>
      <span className="kam-stat-caption">{caption}</span>
    </div>
  </article>
);
export default function KeyAccountEntry() {
  const identity = useContext(EmployeeAccessContext);
  return <KeyAccount key={identity ? identity.id + JSON.stringify(identity.effectivePermissions) : "admin"} />;
}
