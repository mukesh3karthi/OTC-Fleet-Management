import {
  EmployeeAccessContext,
  KeyAccountPermission,
} from "../administration/administrationAccess";
import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  keyAccountFetch,
  canKeyAccount,
  keyAccountActor,
  canViewLifecycleStep,
} from "../administration/employeeSessionApi";
import { ICButtonBusy } from "../icaccounts/ICAccountsSkeleton";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { createPortal } from "react-dom";
import "./lifecyclemodal.css";
/* =========================================================
   API
========================================================= */
const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");
const TRIP_API_URL = `${API_BASE_URL}/api/triporders`;
/* =========================================================
   HELPERS
========================================================= */
const lifecycleApiFetch = (url, options = {}) => keyAccountFetch(url, options);
const CraneDocumentActions = ({ order }) => {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  // Multiple Crane documents are stored in order.craneDocuments.
  const multipleDocuments = Array.isArray(order?.craneDocuments)
    ? order.craneDocuments
    : [];

  // Keep support for older orders that stored one file in craneDocument.
  const legacyDocument = order?.craneDocument;
  const documents = [
    ...multipleDocuments.map((file) => ({ ...file, legacy: false })),
    ...(legacyDocument?.fileName &&
    !multipleDocuments.some(
      (file) => file?.fileName === legacyDocument.fileName,
    )
      ? [{ ...legacyDocument, legacy: true }]
      : []),
  ].filter((file) => file?.fileName);

  const openDocument = async (file, download) => {
    if (!order?._id || !file?.fileName) return;

    const preview = download ? null : window.open("about:blank", "_blank");
    if (preview) preview.opener = null;

    const fileKey = String(file._id || file.fileName);
    setBusy(fileKey);
    setError("");

    try {
      if (!download && !preview) {
        throw new Error("Allow popups to view this document.");
      }

      const disposition = download ? "attachment" : "inline";
      const url = file.legacy
        ? `${TRIP_API_URL}/${encodeURIComponent(order._id)}/crane-document/file?disposition=${disposition}`
        : `${TRIP_API_URL}/${encodeURIComponent(order._id)}/crane-documents/${encodeURIComponent(file._id)}/file?disposition=${disposition}`;

      if (!file.legacy && !file._id) {
        throw new Error(`Document ID is missing for ${file.fileName}.`);
      }

      const response = await lifecycleApiFetch(url);
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(
          payload.message ||
            `Unable to ${download ? "download" : "view"} ${file.fileName}.`,
        );
      }

      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);

      if (download) {
        const link = window.document.createElement("a");
        link.href = blobUrl;
        link.download = file.fileName;
        window.document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        preview.location.replace(blobUrl);
      }

      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 300000);
    } catch (requestError) {
      if (preview) preview.close();
      setError(
        requestError.message || "Unable to open the Crane supporting document.",
      );
    } finally {
      setBusy("");
    }
  };

  if (!documents.length) {
    return <small>No Crane supporting document is available.</small>;
  }

  return (
    <div className="kam-crane-document-list">
      <small className="kam-crane-document-count">
        {documents.length} document{documents.length === 1 ? "" : "s"} uploaded
      </small>

      {documents.map((file, index) => {
        const fileKey = String(file._id || file.fileName || index);
        return (
          <div className="kam-crane-document-actions" key={fileKey}>
            <div className="kam-crane-document-info">
              <strong>{file.documentName || file.fileName}</strong>
              {file.fileSize ? (
                <small>{(Number(file.fileSize) / 1024).toFixed(1)} KB</small>
              ) : null}
            </div>

            <div className="kam-crane-document-buttons">
              <KeyAccountPermission permission="documents.download">
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => openDocument(file, false)}
                >
                  {busy === fileKey ? "Loading..." : "View"}
                </button>
              </KeyAccountPermission>
              <KeyAccountPermission permission="documents.download">
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => openDocument(file, true)}
                >
                  Download
                </button>
              </KeyAccountPermission>
            </div>
          </div>
        );
      })}

      {error && <small role="alert">{error}</small>}
    </div>
  );
};
const safeArray = (value) => (Array.isArray(value) ? value : []);
// Display recorded action owners, not the identity of the person viewing the order.
const lifecycleActorNames = (values) => [...new Set(
  values.map(value => String(value ?? "").trim()).filter(Boolean)
)].join(", ");

const getLifecycleActorDetails = (order, stepKey) => {
  const enquiry = order?.enquiryApproval || {};
  const finalization = order?.orderFinalization || {};
  const approval = order?.orderApproval || {};
  const status = value => String(value || "").trim().toLowerCase();
  const projectRequests = safeArray(order?.projectVehicleAllocationRequests);
  const quotations = safeArray(order?.trafficQuotations);
  const confirmations = safeArray(order?.vehicleConfirmations);
  const replacements = safeArray(order?.transportReplacementRequests);
  const vehicles = safeArray(order?.allocatedVehicles);
  const vendorQuotes = projectRequests.flatMap(request =>
    safeArray(request?.vendorQuotations).length
      ? safeArray(request.vendorQuotations)
      : request?.vendorName ? [request] : []
  );
  const trackingUpdates = () => vehicles.flatMap(vehicle => [
    vehicle.lastUpdatedBy,
    ...safeArray(vehicle.dailyTracking).map(log => log.updatedBy),
    ...safeArray(vehicle.craneTrips).flatMap(journey => [
      journey.updatedBy,
      ...safeArray(journey.history).map(log => log.updatedBy),
    ]),
  ]);
  const invoice = order?.invoicePayment || {};
  const invoiceRecords = safeArray(invoice.invoices);
  const paymentRecords = invoiceRecords.length
    ? invoiceRecords.flatMap(item => safeArray(item.payments))
    : safeArray(invoice.payments);
  const rows = [];
  const add = (label, values, showMissing = false) => {
    const names = lifecycleActorNames(values);
    if (names || showMissing) rows.push({ label, names: names || "Not recorded" });
  };
  const isDecision = item => ["approved", "rejected"].includes(status(item.status));
  switch (stepKey) {
    case "enquiry-details":
      add("Enquiry created by", [order?.createdByEmployeeName || order?.createdByAdminUsername], Boolean(order?.tripId));
      add("Amount given by", [enquiry.updatedBy], status(enquiry.status) === "sent");
      break;
    case "order-finalization":
      add("Enquiry amount given by", [enquiry.updatedBy], status(enquiry.status) === "sent");
      add("Final rate updated by", [finalization.updatedBy], Boolean(finalization.updatedAt));
      if (isDecision(approval)) {
        add(status(approval.status) === "rejected" ? "Order rejected by" : "Order approved by", [approval.approvedBy], true);
      }
      break;
    case "po-document": {
      const documents = [order?.poDocument, ...safeArray(order?.additionalPoDocuments)]
        .filter(item => item && (item.poNumber || item.fileName || status(item.status) === "completed"));
      add("PO recorded by", documents.map(item => item.uploadedBy), documents.length > 0);
      break;
    }
    case "vehicle-allocation-request":
      add("Allocation requested by", projectRequests.map(item => item.requestedBy), projectRequests.length > 0);
      break;
    case "vendor-finalization":
    case "order-placed": {
      add("Transport allocated by", [...quotations, ...vendorQuotes].map(item => item.allocatedBy || item.quotedBy), quotations.length + vendorQuotes.length > 0);
      const approved = [...confirmations, ...projectRequests].filter(item => status(item.status) === "approved");
      const rejected = [...confirmations, ...projectRequests].filter(item => status(item.status) === "rejected");
      add("Transport approved by", approved.map(item => item.confirmedBy || item.managementConfirmedBy), approved.length > 0);
      add("Transport rejected by", rejected.map(item => item.confirmedBy || item.managementConfirmedBy), rejected.length > 0);
      add("Replacement requested by", replacements.map(item => item.requestedBy), replacements.length > 0);
      ["approved", "rejected"].forEach(decision => {
        const reviewed = replacements.filter(item => status(item.status) === decision);
        add(decision === "approved" ? "Replacement approved by" : "Replacement rejected by", reviewed.map(item => item.reviewedBy), reviewed.length > 0);
      });
      if (stepKey === "order-placed")
        add("Order placed by", [order?.orderPlaced?.placedBy], status(order?.orderPlaced?.status) === "completed");
      break;
    }
    case "tracking":
      add("Vehicle allocated by", vehicles.map(item => item.allocatedBy), vehicles.length > 0);
      add("Tracking updated by", trackingUpdates());
      add("Vehicle replaced by", vehicles.map(item => item.replacedBy));
      break;
    case "invoice-payment":
      if (canKeyAccount("invoices.view"))
        add("Invoice / payment last updated by", invoiceRecords.length ? invoiceRecords.map(item => item.updatedBy) : [invoice.updatedBy], Boolean(invoice.invoiceNumber || invoiceRecords.length));
      if (canKeyAccount("payments.view"))
        add("Payment recorded by", paymentRecords.map(item => item.receivedBy), paymentRecords.length > 0);
      break;
    case "trip-complete":
      // Completion is derived by the existing workflow, not a separate employee action.
      add("Order placed by", [order?.orderPlaced?.placedBy], status(order?.orderPlaced?.status) === "completed");
      if (canViewLifecycleStep("tracking")) add("Tracking updated by", trackingUpdates());
      if (canViewLifecycleStep("invoice-payment") && canKeyAccount("payments.view"))
        add("Payment recorded by", paymentRecords.map(item => item.receivedBy), paymentRecords.length > 0);
      break;
    default:
      break;
  }
  return rows;
};


const LifecycleActorDetails = ({ order, stepKey }) => {
  const details = getLifecycleActorDetails(order, stepKey);
  if (!details.length) return null;
  return (
    <div className="kam-lifecycle-actor-details" aria-label="Recorded employee names">
      {details.map(({ label, names }) => (
        <div key={label} className="kam-lifecycle-actor-item">
          <span>{label}: </span>
          <strong>{names}</strong>
        </div>
      ))}
    </div>
  );
};

const LifecycleAllocationName = ({ value }) => value ? (
  <small className="kam-lifecycle-allocator-name">Allocated by: {value}</small>
) : null;


// Line Movement uses the existing vehicle workflow.
const isLineMovement = (trip) =>
  ["linemovement"].includes(
    String(trip?.movementType || "")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, ""),
  );
const isCurrentTrackingAllocation = (allocation) =>
  String(allocation?.vehicleStatus || "")
    .trim()
    .toLowerCase() !== "replaced";

const buildCurrentTrackingAllocations = (allocations, approvedRows) => {
  const text = (value) => String(value ?? "").trim();
  const result = [];
  const used = new Set();
  const active = safeArray(allocations).filter(isCurrentTrackingAllocation);

  // Match explicit links first. Legacy records are safe only when exactly
  // one approved transporter exists for their requirement.
  approvedRows.forEach((row) => {
    const requirementId = text(row.requirementId);
    if (!requirementId) return;
    const confirmationId = text(row.confirmation?.confirmationId);
    const quotationId = text(row.quotation?.quotationId);
    const siblings = approvedRows.filter(
      (item) => text(item.requirementId) === requirementId,
    );
    const candidates = active
      .filter((allocation) => {
        if (
          text(allocation.requirementId || allocation.vehicleRequirementId) !==
          requirementId
        )
          return false;
        const ownConfirmation = text(allocation.confirmationId);
        const ownQuotation = text(allocation.quotationId);
        if (ownConfirmation && ownConfirmation !== confirmationId) return false;
        if (ownQuotation && ownQuotation !== quotationId) return false;
        if (!ownConfirmation && !ownQuotation) return siblings.length === 1;
        return true;
      })
      .sort((a, b) => {
        const linked = (item) =>
          Boolean(text(item.confirmationId) || text(item.quotationId));
        return Number(linked(b)) - Number(linked(a));
      });
    let accepted = 0;
    candidates.forEach((allocation) => {
      if (accepted >= row.approvedQuantity) return;
      const key = text(allocation.allocationId || allocation._id) || allocation;
      if (used.has(key)) return;
      used.add(key);
      result.push(allocation);
      accepted += 1;
    });
  });
  return result;
};

const formatDateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});
const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return formatDateFormatter.format(date);
};
const formatDateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const formatDateTime = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return formatDateTimeFormatter.format(date);
};
const formatAmountFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const formatAmount = (value) => {
  if (value === "" || value === null || value === undefined) {
    return "—";
  }
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return "—";
  }
  return formatAmountFormatter.format(number);
};
// Line rates are available only after Management has entered a valid amount
// for EVERY vehicle requirement and sent the complete enquiry allocation.
const hasCompleteLineApprovalAmounts = (trip) => {
  const usesVehicleAmounts =
    isLineMovement(trip) ||
    isIntercartingMovement(trip) ||
    isProjectMovement(trip);
  if (!usesVehicleAmounts) return true;
  if (
    String(trip?.enquiryApproval?.status || "")
      .trim()
      .toLowerCase() !== "sent"
  )
    return false;
  const vehicles = safeArray(trip?.vehicleRequirements);
  if (!vehicles.length) return false;
  const amounts = vehicles.map((vehicle, index) => {
    const key = String(vehicle?.requirementId || index);
    return Number(
      vehicle?.approvalAmount ?? trip?.enquiryApproval?.amounts?.[key],
    );
  });
  if (!amounts.every((amount) => Number.isFinite(amount) && amount > 0))
    return false;
  const managementTotal = Number(trip?.enquiryApproval?.totalAmount);
  return (
    Number.isFinite(managementTotal) &&
    managementTotal > 0 &&
    Math.abs(
      amounts.reduce((sum, amount) => sum + amount, 0) - managementTotal,
    ) < 0.01
  );
};

// Other movement types keep their existing quoted-rate behavior.
const getLineApprovalQuotedRate = (trip) => {
  if (
    !(isLineMovement(trip) || isProjectMovement(trip)) ||
    !hasCompleteLineApprovalAmounts(trip)
  )
    return null;
  const total = Number(trip?.enquiryApproval?.totalAmount);
  return Number.isFinite(total) && total > 0 ? String(total) : null;
};
const getCraneApprovalQuotedRate = (trip) => {
  const movement = String(trip?.movementType || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
  if (!["crane", "cranemovement"].includes(movement)) return null;
  if (
    String(trip?.enquiryApproval?.status || "")
      .trim()
      .toLowerCase() !== "sent"
  )
    return null;
  const requirements = safeArray(trip?.vehicleRequirements);
  if (!requirements.length) return null;
  const amounts = requirements.map((requirement) =>
    Number(requirement?.approvalAmount),
  );
  if (!amounts.every((amount) => Number.isFinite(amount) && amount > 0))
    return null;
  const total = Number(trip?.enquiryApproval?.totalAmount);
  if (!Number.isFinite(total) || total <= 0) return null;
  if (
    Math.abs(amounts.reduce((sum, amount) => sum + amount, 0) - total) >= 0.01
  )
    return null;
  return String(total);
};
const getIntercartingApprovalQuotedRate = (trip) => {
  if (!isIntercartingMovement(trip) || !hasCompleteLineApprovalAmounts(trip))
    return null;
  const total = Number(trip?.enquiryApproval?.totalAmount);
  return Number.isFinite(total) && total > 0 ? String(total) : null;
};
const getManagementQuotedRate = (trip) =>
  getLineApprovalQuotedRate(trip) ??
  getCraneApprovalQuotedRate(trip) ??
  getIntercartingApprovalQuotedRate(trip);
const formatNumber = (value, suffix = "") => {
  if (value === "" || value === null || value === undefined) {
    return "—";
  }
  return `${value}${suffix}`;
};
const formatDimensions = (dimensions = {}) => {
  const { length, height, width } = dimensions;
  const hasValue = [length, height, width].some(
    (value) => value !== "" && value !== null && value !== undefined,
  );
  if (!hasValue) {
    return "—";
  }
  return `${length ?? "—"} × ${height ?? "—"} × ${width ?? "—"}`;
};
const getStatusClass = (status) => {
  const value = String(status || "Pending")
    .trim()
    .toLowerCase();
  if (value === "approved" || value === "completed" || value === "tracking") {
    return "approved";
  }
  if (value === "rejected") {
    return "rejected";
  }
  if (value === "moving") {
    return "moving";
  }
  if (value === "idle") {
    return "idle";
  }
  if (value === "reached") {
    return "reached";
  }
  if (value === "breakdown") {
    return "breakdown";
  }
  if (value === "stopped") {
    return "stopped";
  }
  return "pending";
};
const getRequirement = (order, requirementId) =>
  safeArray(order?.vehicleRequirements).find(
    (requirement) => requirement.requirementId === requirementId,
  );
const getQuotation = (order, quotationId) =>
  safeArray(order?.trafficQuotations).find(
    (quotation) => quotation.quotationId === quotationId,
  );
const getApprovedConfirmation = (order, requirementId) =>
  safeArray(order?.vehicleConfirmations).find(
    (confirmation) =>
      confirmation.requirementId === requirementId &&
      confirmation.status === "Approved",
  );
const getTransportReplacementRequests = (order) =>
  safeArray(order?.transportReplacementRequests);
const hasPendingTransportReplacement = (order) =>
  getTransportReplacementRequests(order).some(
    (request) =>
      String(request?.status || "")
        .trim()
        .toLowerCase() === "pending",
  );
const getLatestTracking = (allocation) => {
  const history = safeArray(allocation?.dailyTracking);
  if (!history.length) {
    return allocation?.latestTracking || null;
  }
  // Tracking entries can arrive out of order. Vehicle Details sorts them by
  // their recorded date before choosing the current status, so do the same
  // here to keep the lifecycle table in sync.
  const dateValue = (entry) => {
    const raw = entry?.date || entry?.updatedAt;
    const value = raw && typeof raw === "object" ? raw.$date : raw;
    const time = value ? new Date(value).getTime() : 0;
    return Number.isFinite(time) ? time : 0;
  };
  // Match stable-sort behavior: the last entry wins when dates tie.
  let latest = history[0];
  let latestTime = dateValue(latest);
  for (let index = 1; index < history.length; index += 1) {
    const entry = history[index];
    const time = dateValue(entry);
    if (time >= latestTime) {
      latest = entry;
      latestTime = time;
    }
  }
  return latest;
};
const isPoDocumentComplete = (order) => {
  const po = order?.poDocument || {};
  const hasPoNumber = Boolean(String(po?.poNumber || "").trim());
  const hasValidity = Boolean(po?.poValidityPeriod);
  const hasBillingGstin = Boolean(String(po?.billingGstin || "").trim());
  const hasDocument = Boolean(po?.fileName || po?.fileUrl || po?.documentUrl);
  return hasPoNumber && hasValidity && hasBillingGstin && hasDocument;
};
/* =========================================================
   LIFECYCLE STATUS
========================================================= */
const isIntercartingMovement = (order) =>
  String(order?.movementType || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "") === "intercarting";
const isProjectMovement = (order) =>
  String(order?.movementType || order?.movement || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "") === "projectmovement";

const invoiceIsFullyPaid = (order) => {
  const invoice = order?.invoicePayment || {};
  if (safeArray(invoice.invoices).length) {
    const invoices = safeArray(invoice.invoices);
    return (
      invoices.length > 0 &&
      invoices.every((item) => {
        const total = Number(item.totalAmount);
        const received = safeArray(item.payments).reduce(
          (sum, payment) => sum + Math.round(Number(payment.amount || 0) * 100),
          0,
        );
        return (
          String(item.invoiceNumber || "").trim() &&
          String(item.invoiceDate || "").trim() &&
          item.totalAmount != null &&
          Number.isFinite(total) &&
          total > 0 &&
          received >= Math.round(total * 100)
        );
      })
    );
  }
  const total = Number(invoice.totalAmount);
  const payments = safeArray(invoice.payments);
  const received = payments.length
    ? payments.reduce(
        (sum, payment) => sum + Math.round(Number(payment.amount || 0) * 100),
        0,
      )
    : Math.round(Number(invoice.receivedAmount || 0) * 100);
  return Boolean(
    String(invoice.invoiceNumber || "").trim() &&
    String(invoice.invoiceDate || "").trim() &&
    invoice.totalAmount != null &&
    Number.isFinite(total) &&
    total > 0 &&
    received >= Math.round(total * 100),
  );
};

const getLifecycleProjectRows = (order, includePending = false) => {
  const seen = new Set();
  const numbers = new Map();
  return safeArray(order?.projectVehicleAllocationRequests).flatMap(
    (request, index) => {
      const key = request.requestId || request._id || index;
      if (seen.has(key)) return [];
      seen.add(key);
      const requirement = getRequirement(order, request.requirementId) || {};
      const number = (numbers.get(request.requirementId) || 0) + 1;
      numbers.set(request.requirementId, number);
      if (!includePending && request.status !== "Approved") return [];
      const confirmation = safeArray(order.vehicleConfirmations).find(
        (item) =>
          item.confirmationId === request.confirmationId &&
          item.status === "Approved",
      );
      const quotation =
        confirmation && getQuotation(order, confirmation.quotationId);
      const vendor =
        safeArray(request.vendorQuotations).find(
          (item) =>
            item.quotationId === request.selectedVendorQuotationId &&
            item.status === "Approved",
        ) ||
        safeArray(request.vendorQuotations).find(
          (item) => item.status === "Approved",
        );
      const approved =
        request.status === "Approved" &&
        Boolean(quotation || vendor || request.vendorName);
      if (!includePending && !approved) return [];
      const history = getTransportReplacementRequests(order).filter(
        (item) =>
          request.confirmationId &&
          item.confirmationId === request.confirmationId,
      );
      return [
        {
          key,
          request,
          requirement,
          number,
          confirmation,
          quotation,
          vendor,
          history,
          approved,
        },
      ];
    },
  );
};
const getLifecycleProjectRequired = (order) =>
  getLifecycleProjectRows(order, true).length;
const getLifecycleProjectConfirmed = (order) =>
  getLifecycleProjectRows(order).length;

// Set membership is explicit; never infer it from vehicle order or quantity.
const projectSetLabel = (item) => {
  const n = Number(item?.setNumber);
  if (Number.isSafeInteger(n) && n > 0)
    return `Set ${String(n).padStart(2, "0")}`;
  return item?.setId ? `Set ${item.setId}` : "Individual / set not assigned";
};
const projectSetGroups = (items, source = (item) => item.request) => {
  const groups = new Map();
  items.forEach((item) => {
    const label = projectSetLabel(source(item));
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(item);
  });
  return [...groups];
};
const ProjectSetRow = ({ label, count, columns }) => (
  <tr className="kam-project-set-row">
    <td colSpan={columns}>
      <div>
        <strong>{label}</strong>
        <span>{count} Vehicles</span>
      </div>
    </td>
  </tr>
);

const ProjectPlacedTransport = ({ order }) => {
  const batches = new Map();
  getLifecycleProjectRows(order, true).forEach((row) => {
    const id = row.request.batchId || row.request.requestBatchId;
    const key = id ? `batch:${id}` : "legacy";
    if (!batches.has(key))
      batches.set(key, { key, id, date: row.request.requestedAt, rows: [] });
    batches.get(key).rows.push(row);
  });
  let number = 0;
  const groups = [...batches.values()]
    .sort((a, b) => (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0))
    .map((batch) => ({
      ...batch,
      label: batch.id
        ? `Batch ${String(++number).padStart(2, "0")}`
        : "Unassigned / legacy requests",
    }));
  if (!groups.some((batch) => batch.rows.some((row) => row.approved))) {
    return (
      <div className="kam-lifecycle-empty">
        No approved transporter details are available.
      </div>
    );
  }
  return (
    <div className="kam-placed-batches">
      {groups.map((batch) => {
        const approved = batch.rows.filter((row) => row.approved);
        if (!approved.length) return null;
        return (
          <section className="kam-placed-batch" key={batch.key}>
            <div className="kam-placed-batch-head">
              <div>
                <strong>{batch.label}</strong>
                <small>Requested on: {formatDate(batch.date)}</small>
              </div>
              <div className="kam-placed-batch-counts">
                <span>{batch.rows.length} Requested</span>
                <span className="is-approved">{approved.length} Approved</span>
                <span
                  className={
                    batch.rows.length > approved.length ? "is-pending" : ""
                  }
                >
                  {batch.rows.length - approved.length} Pending
                </span>
              </div>
            </div>
            <div
              className="kam-place-order-table-wrap kam-placed-batch-scroll"
              tabIndex={0}
              role="region"
              aria-label={`${batch.label} approved transporters`}
            >
              <table className="kam-place-order-table">
                <thead>
                  <tr>
                    {[
                      "#",
                      "Vehicle Type",
                      "Configuration",
                      "Qty",
                      "Transporter",
                      "Confirmed Amount",
                      "Confirmed By",
                    ].map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {projectSetGroups(approved).map(([label, items]) => (
                    <React.Fragment key={label}>
                      <ProjectSetRow
                        label={label}
                        count={items.length}
                        columns={7}
                      />
                      {items.map((row, index) => (
                        <tr key={row.key}>
                          <td>
                            <span className="kam-client-row-no">
                              {index + 1}
                            </span>
                          </td>
                          <td>
                            <strong>
                              {row.requirement.vehicleType ||
                                row.request.vehicleType ||
                                "—"}
                            </strong>
                          </td>
                          <td>
                            {row.requirement.configuration ||
                              row.request.configuration ||
                              "—"}
                          </td>
                          <td>
                            <strong>
                              {formatNumber(
                                row.quotation?.quantity ??
                                  row.quotation?.vehicleQuantity ??
                                  1,
                              )}
                            </strong>
                          </td>
                          <td>
                            <strong>
                              {row.quotation?.transporter ||
                                row.vendor?.vendorName ||
                                row.request.vendorName ||
                                "—"}
                            </strong>
                            <LifecycleAllocationName value={row.quotation?.allocatedBy || row.vendor?.allocatedBy || row.quotation?.quotedBy || row.vendor?.quotedBy || row.request.quotedBy} />
                          </td>
                          <td>
                            {formatAmount(
                              row.quotation?.amount ??
                                row.vendor?.vendorAmount ??
                                row.request.vendorAmount,
                            )}
                          </td>
                          <td>
                            {row.confirmation?.confirmedBy ||
                              row.vendor?.managementConfirmedBy ||
                              "—"}
                          </td>
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
};

const ProjectTrackingBatches = ({ order, approvedRows, allocations }) => {
  const groups = new Map();
  const requests = getLifecycleProjectRows(order, true);
  const keyFor = (row) => {
    const id = row.request.batchId || row.request.requestBatchId;
    return id ? `batch:${id}` : "legacy";
  };
  const ensure = (key, date) => {
    if (!groups.has(key))
      groups.set(key, { key, date, approved: [], allocations: [] });
    return groups.get(key);
  };
  requests.forEach((row) => ensure(keyFor(row), row.request.requestedAt));
  const str = (value) => String(value ?? "").trim();
  const links = (item, row) =>
    (str(item.confirmation?.confirmationId || item.confirmationId) &&
      str(item.confirmation?.confirmationId || item.confirmationId) ===
        str(row.request.confirmationId || row.confirmation?.confirmationId)) ||
    (str(item.quotation?.quotationId || item.quotationId) &&
      str(item.quotation?.quotationId || item.quotationId) ===
        str(
          row.quotation?.quotationId || row.request.selectedVendorQuotationId,
        ));
  const approved = requests.filter((row) => row.approved);
  const allocationSet = (item) => {
    if (item.setNumber || item.setId) return item;
    const matches = approved.filter((row) => links(item, row));
    return matches.length === 1 ? matches[0].request : {};
  };
  const resolve = (item) => {
    const matches = approved.filter((row) => links(item, row));
    const keys = [...new Set(matches.map(keyFor))];
    if (keys.length === 1) return keys[0];
    if (keys.length > 1) return "legacy";
    const req = str(item.requirementId || item.vehicleRequirementId);
    const candidates = approved.filter(
      (row) => req && str(row.request.requirementId) === req,
    );
    const fallback = [...new Set(candidates.map(keyFor))];
    return fallback.length === 1 ? fallback[0] : "legacy";
  };
  approvedRows.forEach((item) => ensure(resolve(item)).approved.push(item));
  allocations.forEach((item) => ensure(resolve(item)).allocations.push(item));
  let number = 0;
  const batches = [...groups.values()]
    .sort((a, b) => (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0))
    .map((batch) => ({
      ...batch,
      label:
        batch.key === "legacy"
          ? "Unassigned / legacy vehicles"
          : `Batch ${String(++number).padStart(2, "0")}`,
    }));
  return (
    <section className="kam-client-vehicle-section">
      <SectionHeading
        title="Batch-wise Tracking"
        description="Allocated vehicles and pending requirements by batch."
        count={allocations.length}
      />
      <div className="kam-placed-batches kam-tracking-batches">
        {batches
          .filter((batch) => batch.approved.length || batch.allocations.length)
          .map((batch) => {
            const required = batch.approved.reduce(
              (sum, item) => sum + item.approvedQuantity,
              0,
            );
            const pending = Math.max(0, required - batch.allocations.length);
            const requirements = new Map();
            batch.approved.forEach((item) => {
              const id = str(item.requirementId);
              requirements.set(
                id,
                (requirements.get(id) || 0) + item.approvedQuantity,
              );
            });
            return (
              <section className="kam-placed-batch" key={batch.key}>
                <div className="kam-placed-batch-head">
                  <div>
                    <strong>{batch.label}</strong>
                    <small>Requested on: {formatDate(batch.date)}</small>
                  </div>
                  <div className="kam-placed-batch-counts">
                    <span>{required} Approved</span>
                    <span className="is-approved">
                      {batch.allocations.length} Allocated
                    </span>
                    <span className={pending ? "is-pending" : ""}>
                      {pending} Pending
                    </span>
                  </div>
                </div>
                <div className="kam-tracking-batch-label">
                  Allocated Vehicles
                </div>
                {batch.allocations.length ? (
                  <div
                    className="kam-client-vehicle-table-wrap kam-placed-batch-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label={`${batch.label} allocated vehicles`}
                  >
                    <table className="kam-client-vehicle-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Vehicle Number</th>
                          <th>Requirement</th>
                          <th>Transporter</th>
                          <th>Driver</th>
                          <th>Current Location</th>
                          <th>Day</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {projectSetGroups(batch.allocations, allocationSet).map(
                          ([label, items]) => (
                            <React.Fragment key={label}>
                              <ProjectSetRow
                                label={label}
                                count={items.length}
                                columns={8}
                              />
                              {items.map((allocation, index) => {
                                const requirement = getRequirement(
                                  order,
                                  allocation.requirementId,
                                );
                                const confirmation =
                                  safeArray(order.vehicleConfirmations).find(
                                    (item) =>
                                      item.confirmationId ===
                                      allocation.confirmationId,
                                  ) ||
                                  getApprovedConfirmation(
                                    order,
                                    allocation.requirementId,
                                  );
                                const quotation = getQuotation(
                                  order,
                                  allocation.quotationId ||
                                    confirmation?.quotationId,
                                );
                                const latest = getLatestTracking(allocation);
                                const unloadingCompleted =
                                  String(allocation?.unloading?.status || "")
                                    .trim()
                                    .toLowerCase() === "completed";
                                const vehicleStatus = unloadingCompleted
                                  ? "Reached"
                                  : latest?.status ||
                                    allocation?.latestTracking?.status ||
                                    allocation?.status ||
                                    "Idle";
                                return (
                                  <tr key={allocation.allocationId || index}>
                                    <td>
                                      <span className="kam-client-row-no">
                                        {index + 1}
                                      </span>
                                    </td>
                                    <td>
                                      <div className="kam-simple-vehicle-number">
                                        <strong>
                                          {allocation.vehicleNumber || "—"}
                                        </strong>
                                        {safeArray(
                                          allocation.replacementHistory,
                                        ).length > 0 &&
                                          (() => {
                                            const history = safeArray(
                                              allocation.replacementHistory,
                                            );
                                            const vehicleChain = [
                                              history[0]?.oldVehicleNumber,
                                              ...history.map(
                                                (item) =>
                                                  item?.newVehicleNumber,
                                              ),
                                            ].filter(Boolean);
                                            const uniqueVehicleChain =
                                              vehicleChain.filter(
                                                (vehicleNumber, index, array) =>
                                                  index === 0 ||
                                                  vehicleNumber !==
                                                    array[index - 1],
                                              );
                                            return (
                                              <div
                                                className="kam-simple-replacement-chain"
                                                title={uniqueVehicleChain.join(
                                                  " → ",
                                                )}
                                              >
                                                {uniqueVehicleChain.map(
                                                  (vehicleNumber, index) => (
                                                    <React.Fragment
                                                      key={`${allocation.allocationId || allocation._id}-replacement-${vehicleNumber}-${index}`}
                                                    >
                                                      <span
                                                        className={
                                                          index ===
                                                          uniqueVehicleChain.length -
                                                            1
                                                            ? "current"
                                                            : "previous"
                                                        }
                                                      >
                                                        {vehicleNumber}
                                                      </span>
                                                      {index <
                                                        uniqueVehicleChain.length -
                                                          1 && <b>→</b>}
                                                    </React.Fragment>
                                                  ),
                                                )}
                                              </div>
                                            );
                                          })()}
                                      </div>
                                    </td>
                                    <td>
                                      {requirement?.vehicleType ||
                                        allocation.requirementId ||
                                        "—"}
                                    </td>
                                    <td>
                                      {quotation?.transporter ||
                                        confirmation?.selectedTransport ||
                                        confirmation?.transporter ||
                                        "—"}
                                    </td>
                                    <td>
                                      <strong>
                                        {allocation?.driver?.name ||
                                          allocation?.driverName ||
                                          "—"}
                                      </strong>
                                      {(allocation?.driver?.contactNumber ||
                                        allocation?.driverNumber) && (
                                        <small style={{ display: "block" }}>
                                          {allocation?.driver?.contactNumber ||
                                            allocation?.driverNumber}
                                        </small>
                                      )}
                                    </td>
                                    <td>
                                      {latest?.currentLocation ||
                                        allocation?.todayLocation ||
                                        "—"}
                                    </td>
                                    <td>{latest?.day || "—"}</td>
                                    <td>
                                      <span
                                        className={`approval-status ${getStatusClass(
                                          vehicleStatus,
                                        )}`}
                                      >
                                        {vehicleStatus}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </React.Fragment>
                          ),
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="kam-lifecycle-empty">
                    No allocated vehicles yet.
                  </div>
                )}
                <div className="kam-tracking-batch-label">
                  Allocation Pending Vehicles
                </div>
                {pending ? (
                  <div
                    className="kam-client-vehicle-table-wrap kam-placed-batch-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label={`${batch.label} pending vehicles`}
                  >
                    <table className="kam-client-vehicle-table">
                      <thead>
                        <tr>
                          {[
                            "#",
                            "Requirement ID",
                            "Vehicle Requirement",
                            "Required",
                            "Allocated",
                            "Pending",
                            "Status",
                          ].map((label) => (
                            <th key={label}>{label}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {[...requirements]
                          .map(([id, qty]) => {
                            const allocated = Math.min(
                              qty,
                              batch.allocations.filter(
                                (item) =>
                                  str(
                                    item.requirementId ||
                                      item.vehicleRequirementId,
                                  ) === id,
                              ).length,
                            );
                            return { id, qty, allocated };
                          })
                          .filter((item) => item.qty > item.allocated)
                          .map((item, index) => {
                            const requirement = getRequirement(order, item.id);
                            return (
                              <tr key={item.id}>
                                <td>{index + 1}</td>
                                <td>{item.id || "—"}</td>
                                <td>
                                  {requirement?.vehicleType || "—"}
                                  <small style={{ display: "block" }}>
                                    {requirement?.configuration}
                                  </small>
                                </td>
                                <td>{item.qty}</td>
                                <td>{item.allocated}</td>
                                <td>{item.qty - item.allocated}</td>
                                <td>Allocation Pending</td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="kam-lifecycle-empty">
                    No allocation pending.
                  </div>
                )}
              </section>
            );
          })}
        {!approvedRows.length && !allocations.length && (
          <div className="kam-lifecycle-empty">
            No approved vehicles available for tracking.
          </div>
        )}
      </div>
    </section>
  );
};

const ProjectConfirmedTransporters = ({ order }) => {
  const rows = getLifecycleProjectRows(order, true);
  const batches = new Map();
  safeArray(order.projectVehicleAllocationRequests).forEach(
    (request, index) => {
      const id = request.batchId || request.requestBatchId;
      const key = id
        ? `batch:${id}`
        : `legacy:${request.requestId || request._id || index}`;
      if (!batches.has(key))
        batches.set(key, {
          key,
          id,
          date: request.requestedAt,
          requests: [],
          rows: [],
        });
      batches.get(key).requests.push(request);
    },
  );
  rows.forEach((row) => {
    const batch = [...batches.values()].find((item) =>
      item.requests.includes(row.request),
    );
    if (batch) batch.rows.push(row);
  });
  let batchNumber = 0;
  return (
    <div className="kam-project-vendor-batches">
      {[...batches.values()]
        .sort((a, b) => (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0))
        .map((batch) => {
          const label = batch.id
            ? `Batch ${String(++batchNumber).padStart(2, "0")}`
            : "Individual request (legacy)";
          if (!batch.rows.length) return null;
          const groups = projectSetGroups(batch.rows);
          return (
            <details open className="kam-project-vendor-batch" key={batch.key}>
              <summary>
                <div>
                  <strong>{label}</strong>
                  <small>Requested on: {formatDate(batch.date)}</small>
                </div>
                <span>
                  {batch.rows.filter((row) => row.approved).length} Approved ·{" "}
                  {batch.rows.filter((row) => !row.approved).length} Pending ·{" "}
                  {batch.rows.length} Required
                </span>
              </summary>
              <div className="kam-client-vehicle-table-wrap">
                <table className="kam-client-vehicle-table kam-project-vendor-table">
                  <thead>
                    <tr>
                      {[
                        "Vehicle",
                        "Material Type",
                        "Origin",
                        "Destination",
                        "Placement Date",
                        "Current Transporter",
                        "Current Amount",
                        "Status",
                        "Confirmed By",
                        "Confirmed At",
                        "Replacement History",
                      ].map((label) => (
                        <th key={label}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...groups].map(([type, items]) => (
                      <React.Fragment key={type}>
                        <tr className="kam-project-set-row">
                          <td colSpan={11}>
                            <strong>{type}</strong>
                            <span>
                              {items.length} vehicle
                              {items.length === 1 ? "" : "s"}
                            </span>
                          </td>
                        </tr>
                        {items.map((row) => (
                          <tr key={row.key}>
                            <td>
                              <strong>Vehicle {row.number}</strong>
                              <small className="kam-vendor-config">
                                {row.requirement.configuration}
                              </small>
                            </td>
                            <td>
                              {row.requirement.materialType ||
                                row.request.materialType ||
                                "—"}
                            </td>
                            <td>{row.request.origin || "—"}</td>
                            <td>{row.request.destination || "—"}</td>
                            <td>
                              {formatDate(
                                row.request.placementDate ||
                                  row.request.customerRequiredDate,
                              )}
                            </td>
                            <td>
                              <strong>
                                {row.approved
                                  ? row.quotation?.transporter ||
                                    row.vendor?.vendorName ||
                                    row.request.vendorName ||
                                    "—"
                                  : "—"}
                              </strong>
                              {row.approved && <LifecycleAllocationName value={row.quotation?.allocatedBy || row.vendor?.allocatedBy || row.quotation?.quotedBy || row.vendor?.quotedBy || row.request.quotedBy} />}
                            </td>
                            <td>
                              <strong className="kam-vendor-current-amount">
                                {formatAmount(
                                  row.approved
                                    ? (row.quotation?.amount ??
                                        row.vendor?.vendorAmount ??
                                        row.request.vendorAmount)
                                    : null,
                                )}
                              </strong>
                            </td>
                            <td>
                              <span
                                className={`kam-vehicle-vendor-status ${!row.approved ? (row.request.status === "Rejected" ? "rejected" : "approval-pending") : row.history.some((item) => item.status === "Pending") ? "approval-pending" : "approved"}`}
                              >
                                {!row.approved
                                  ? row.request.status === "Pending Traffic"
                                    ? "Quotation Pending"
                                    : row.request.status ===
                                        "Pending Management"
                                      ? "Approval Pending"
                                      : row.request.status === "Rejected"
                                        ? "Rejected"
                                        : "Pending"
                                  : row.history.some(
                                        (item) => item.status === "Pending",
                                      )
                                    ? "Replacement Pending"
                                    : "Approved"}
                              </span>
                            </td>
                            <td>
                              {row.confirmation?.confirmedBy ||
                                row.vendor?.managementConfirmedBy ||
                                "—"}
                            </td>
                            <td>
                              {formatDateTime(
                                row.confirmation?.confirmedAt ||
                                  row.vendor?.managementConfirmedAt,
                              )}
                            </td>
                            <td>
                              {row.history.length
                                ? row.history.map((item, index) => (
                                    <div key={item.requestId || index}>
                                      {item.currentTransporter || "—"} →{" "}
                                      {item.proposedTransporter || "—"}
                                      <small className="kam-vendor-config">
                                        {formatAmount(item.currentAmount)} →{" "}
                                        {formatAmount(item.proposedAmount)} ·{" "}
                                        {item.status} ·{" "}
                                        {formatDateTime(
                                          item.reviewedAt || item.requestedAt,
                                        )}
                                      </small>
                                    </div>
                                  ))
                                : "—"}
                            </td>
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          );
        })}
      {!rows.length && (
        <div className="kam-lifecycle-empty">No vehicle requests yet.</div>
      )}
    </div>
  );
};

const ProjectRequestStatus = ({ order }) => {
  const [selected, setSelected] = useState(null);
  const closeRef = useRef(null);
  const triggerRef = useRef(null);
  const rows = getLifecycleProjectRows(order, true);
  const quantity = (row) => Number(row.request.requestedQuantity) || 1;
  const count = (items) => items.reduce((sum, row) => sum + quantity(row), 0);
  const groups = new Map();
  const batches = new Map();
  rows.forEach((row) => {
    const id = row.request.requirementId;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
    const batchId = row.request.batchId || row.request.requestBatchId;
    const key = batchId ? `batch:${batchId}` : `legacy:${row.key}`;
    if (!batches.has(key))
      batches.set(key, {
        key,
        batchId,
        date: row.request.requestedAt,
        rows: [],
      });
    batches.get(key).rows.push(row);
  });
  let batchNumber = 0;
  const orderedBatches = [...batches.values()]
    .sort((a, b) => (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0))
    .map((batch) => ({
      ...batch,
      label: batch.batchId
        ? `Batch ${String(++batchNumber).padStart(2, "0")}`
        : "Individual request (legacy)",
    }));
  const items = groups.get(selected) || [];
  const requirement = items[0]?.requirement || {};
  const close = () => {
    setSelected(null);
    triggerRef.current?.focus();
  };
  useEffect(() => {
    if (selected === null) return;
    closeRef.current?.focus();
    const handleKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setSelected(null);
        triggerRef.current?.focus();
      }
      if (event.key === "Tab") {
        const dialog = closeRef.current?.closest('[role="dialog"]');
        const buttons = dialog?.querySelectorAll("button:not([disabled])");
        if (!buttons?.length) return;
        const first = buttons[0],
          last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKey, true);
    return () => document.removeEventListener("keydown", handleKey, true);
  }, [selected]);
  const stats = (items) => (
    <div className="kam-prs-stats">
      {[
        ["Requested", count(items)],
        ["Approved", count(items.filter((r) => r.approved))],
        [
          "Pending",
          count(
            items.filter((r) => !r.approved && r.request.status !== "Rejected"),
          ),
        ],
        [
          "Rejected",
          count(items.filter((r) => r.request.status === "Rejected")),
        ],
      ].map(([label, value]) => (
        <div key={label}>
          <small>{label}</small>
          <strong>{value} NOS</strong>
        </div>
      ))}
    </div>
  );
  return (
    <div className="kam-project-allocation-history kam-prs">
      <div className="kam-project-allocation-history-heading">
        <div>
          <strong>Vehicle Request Status</strong>
          <span>
            View submitted vehicle requests and vendor approval progress.
          </span>
        </div>
        <span>{count(rows)} Requested</span>
      </div>
      {stats(rows)}
      <div className="kam-project-allocation-table-wrap">
        <table className="kam-project-allocation-table kam-prs-table">
          <thead>
            <tr>
              {[
                "Vehicle Requirement",
                "Material Type",
                "Requested",
                "Approved",
                "Pending",
                "Rejected",
                "Action",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...groups].map(([id, group]) => {
              const req = group[0].requirement;
              return (
                <tr key={id}>
                  <td>
                    <strong>{req.vehicleType || id}</strong>
                    <small>{req.configuration || "—"}</small>
                  </td>
                  <td>
                    {req.materialType || group[0].request.materialType || "—"}
                  </td>
                  <td>{count(group)} NOS</td>
                  <td className="kam-prs-approved">
                    {count(group.filter((r) => r.approved))} NOS
                  </td>
                  <td className="kam-prs-pending">
                    {count(
                      group.filter(
                        (r) => !r.approved && r.request.status !== "Rejected",
                      ),
                    )}{" "}
                    NOS
                  </td>
                  <td>
                    {count(
                      group.filter((r) => r.request.status === "Rejected"),
                    )}{" "}
                    NOS
                  </td>
                  <td>
                    <button
                      type="button"
                      className="kam-prs-view"
                      onClick={(event) => {
                        triggerRef.current = event.currentTarget;
                        setSelected(id);
                      }}
                    >
                      View Details
                    </button>
                  </td>
                </tr>
              );
            })}
            {!rows.length && (
              <tr>
                <td colSpan={7}>No vehicle allocation requests raised yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {selected !== null &&
        createPortal(
          <div
            className="kam-prs-overlay"
            onClick={(event) => {
              event.stopPropagation();
              if (event.target === event.currentTarget) close();
            }}
          >
            <div
              className="kam-prs-dialog"
              role="dialog"
              aria-modal="true"
              aria-label="Vehicle request details"
            >
              <header className="kam-prs-header">
                <div>
                  <small>VEHICLE REQUEST DETAILS</small>
                  <h3>{requirement.vehicleType || selected}</h3>
                  <span>
                    {requirement.configuration || "—"} ·{" "}
                    {requirement.materialType ||
                      items[0]?.request.materialType ||
                      "—"}
                  </span>
                </div>
                <button
                  type="button"
                  ref={closeRef}
                  onClick={close}
                  aria-label="Close vehicle details"
                >
                  ×
                </button>
              </header>
              <div className="kam-prs-body">
                {stats(items)}
                {orderedBatches.map((batch) => {
                  const matching = batch.rows.filter(
                    (row) => row.request.requirementId === selected,
                  );
                  if (!matching.length) return null;
                  return (
                    <section className="kam-prs-batch" key={batch.key}>
                      <div className="kam-prs-batch-heading">
                        <div>
                          <strong>{batch.label}</strong>
                          <small>Requested on: {formatDate(batch.date)}</small>
                        </div>
                        <span>{count(matching)} vehicles</span>
                      </div>
                      <div className="kam-project-allocation-table-wrap">
                        <table className="kam-project-allocation-table kam-prs-table">
                          <thead>
                            <tr>
                              {[
                                "Vehicle",
                                "Material Type",
                                "Qty",
                                "Origin",
                                "Destination",
                                "Placement Date",
                                "Traffic Vendor",
                                "Vendor Amount",
                                "Status",
                              ].map((h) => (
                                <th key={h}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {projectSetGroups(matching).map(
                              ([label, items]) => (
                                <React.Fragment key={label}>
                                  <ProjectSetRow
                                    label={label}
                                    count={items.length}
                                    columns={9}
                                  />
                                  {items.map((row) => (
                                    <tr key={row.key}>
                                      <td>Vehicle {row.number}</td>
                                      <td>
                                        {row.requirement.materialType ||
                                          row.request.materialType ||
                                          "—"}
                                      </td>
                                      <td>{quantity(row)}</td>
                                      <td>{row.request.origin || "—"}</td>
                                      <td>{row.request.destination || "—"}</td>
                                      <td>
                                        {formatDate(
                                          row.request.placementDate ||
                                            row.request.customerRequiredDate,
                                        )}
                                      </td>
                                      <td>
                                        {row.quotation?.transporter ||
                                          row.vendor?.vendorName ||
                                          row.request.vendorName ||
                                          "Awaiting Traffic"}
                                      </td>
                                      <td>
                                        {formatAmount(
                                          row.quotation?.amount ??
                                            row.vendor?.vendorAmount ??
                                            row.request.vendorAmount,
                                        )}
                                      </td>
                                      <td>
                                        <span
                                          className={`kam-project-request-status ${String(
                                            row.request.status || "Pending",
                                          )
                                            .toLowerCase()
                                            .replace(/\s+/g, "-")}`}
                                        >
                                          {row.request.status || "Pending"}
                                        </span>
                                        {row.request.rejectionReason && (
                                          <small>
                                            {row.request.rejectionReason}
                                          </small>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </React.Fragment>
                              ),
                            )}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  );
                })}
              </div>
              <footer className="kam-prs-footer">
                <strong>Project Movement</strong>
                <button type="button" onClick={close}>
                  Close
                </button>
              </footer>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};

const buildLifecycle = (order) => {
  const requirements = safeArray(order?.vehicleRequirements);
  const confirmations = safeArray(order?.vehicleConfirmations);
  const quotations = safeArray(order?.trafficQuotations);
  const allocations = safeArray(order?.allocatedVehicles).filter(
    isCurrentTrackingAllocation,
  );
  const approvedConfirmations = confirmations.filter(
    (confirmation) =>
      String(confirmation?.status || "")
        .trim()
        .toLowerCase() === "approved",
  );
  const enquiryStatus = requirements.length > 0 ? "Completed" : "Pending";
  const approvalStatus = String(order?.orderApproval?.status || "")
    .trim()
    .toLowerCase();
  const orderFinalizationStatus =
    approvalStatus === "rejected"
      ? "Rejected"
      : approvalStatus === "approved"
        ? "Completed"
        : approvalStatus === "pending" && order?.orderApproval?.requestedAt
          ? "Pending"
          : order?.orderFinalization?.status || "Pending";
  const poDocumentStatus = isPoDocumentComplete(order)
    ? "Completed"
    : "Pending";
  const projectRequests = safeArray(order?.projectVehicleAllocationRequests);
  const activeProjectRequests = projectRequests.filter((item) =>
    ["pending traffic", "pending management", "approved"].includes(
      String(item?.status || "")
        .trim()
        .toLowerCase(),
    ),
  );
  const requiredProjectRequirements = requirements.filter(
    (item) => Number(item.quantity) > 0,
  );
  const projectAllocationComplete =
    requiredProjectRequirements.length > 0 &&
    requiredProjectRequirements.every(
      (requirement) =>
        activeProjectRequests
          .filter((item) => item.requirementId === requirement.requirementId)
          .reduce(
            (sum, item) => sum + (Number(item.requestedQuantity) || 0),
            0,
          ) >= Number(requirement.quantity),
    );
  const projectAllocationStatus = projectAllocationComplete
    ? "Completed"
    : "Pending";
  const requiredVendorVehicleCount = requirements.reduce(
    (total, requirement) => {
      const quantity = Number(
        requirement?.quantity ??
          requirement?.vehicleQuantity ??
          requirement?.requiredQuantity ??
          requirement?.noOfVehicles ??
          requirement?.numberOfVehicles ??
          0,
      );
      return total + (Number.isFinite(quantity) && quantity > 0 ? quantity : 0);
    },
    0,
  );
  const approvedVendorVehicleCount = approvedConfirmations.reduce(
    (total, confirmation) => {
      const confirmationQuotationId = String(
        confirmation?.quotationId || confirmation?.trafficQuotationId || "",
      ).trim();
      const quotation = quotations.find((quote) => {
        const quoteId = String(
          quote?.quotationId || quote?._id || quote?.id || "",
        ).trim();
        return (
          quoteId &&
          confirmationQuotationId &&
          quoteId === confirmationQuotationId
        );
      });
      if (!quotation) return total;
      const quantity = Number(
        quotation?.quantity ??
          quotation?.vehicleQuantity ??
          quotation?.approvedQuantity ??
          quotation?.allocatedQuantity ??
          1,
      );
      return total + (Number.isFinite(quantity) && quantity > 0 ? quantity : 1);
    },
    0,
  );
  const transportReplacementPending = hasPendingTransportReplacement(order);
  const vendorFinalizationStatus = isProjectMovement(order)
    ? transportReplacementPending
      ? "Replacement Pending"
      : getLifecycleProjectRequired(order) > 0 &&
          getLifecycleProjectConfirmed(order) >=
            getLifecycleProjectRequired(order)
        ? "Completed"
        : "Pending"
    : transportReplacementPending
      ? "Replacement Pending"
      : requiredVendorVehicleCount > 0 &&
          approvedVendorVehicleCount >= requiredVendorVehicleCount
        ? "Completed"
        : "Pending";
  const orderPlacedStatus =
    String(order?.orderPlaced?.status || "")
      .trim()
      .toLowerCase() === "completed"
      ? "Completed"
      : "Pending";
  const requiredVehicleCount =
    Math.max(0, Math.floor(Number(order?.totalVehicles) || 0)) ||
    requirements.reduce((total, requirement) => {
      const quantity = Number(requirement?.quantity || 0);
      return (
        total +
        (Number.isFinite(quantity) && quantity > 0 ? Math.floor(quantity) : 0)
      );
    }, 0);
  const allRequiredVehiclesAllocated =
    requiredVehicleCount > 0 && allocations.length >= requiredVehicleCount;
  const allAllocatedVehiclesUnloaded =
    allocations.length > 0 &&
    allocations.every(
      (allocation) =>
        String(allocation?.unloading?.status || "")
          .trim()
          .toLowerCase() === "completed" &&
        (!isProjectMovement(order) ||
          Boolean(allocation?.unloading?.pointOutDate)),
    );
  const hasTracking = allocations.some(
    (allocation) =>
      safeArray(allocation?.dailyTracking).length > 0 ||
      String(allocation?.loading?.status || "")
        .trim()
        .toLowerCase() === "completed" ||
      String(allocation?.unloading?.status || "")
        .trim()
        .toLowerCase() === "completed",
  );
  const orderFinalizationCompleted = orderFinalizationStatus === "Completed";
  const poCompleted = poDocumentStatus === "Completed";
  const vendorCompleted = vendorFinalizationStatus === "Completed";
  const orderPlacedCompleted = orderPlacedStatus === "Completed";
  const tripCompleted =
    orderFinalizationCompleted &&
    (isProjectMovement(order) || poCompleted) &&
    vendorCompleted &&
    orderPlacedCompleted &&
    allRequiredVehiclesAllocated &&
    allAllocatedVehiclesUnloaded &&
    invoiceIsFullyPaid(order);
  const transportCompleted =
    orderPlacedCompleted &&
    allRequiredVehiclesAllocated &&
    allAllocatedVehiclesUnloaded;
  const trackingStatus = transportCompleted
    ? "Completed"
    : orderPlacedCompleted && hasTracking
      ? "Tracking"
      : orderPlacedCompleted
        ? "Pending"
        : "Pending";
  const tripCompleteStatus = tripCompleted ? "Completed" : "Pending";
  return [
    { key: "enquiry-details", title: "Enquiry Details", status: enquiryStatus },
    {
      key: "order-finalization",
      title: "Order Finalization",
      status: orderFinalizationStatus,
    },
    { key: "po-document", title: "PO Document", status: poDocumentStatus },
    ...(isProjectMovement(order)
      ? [
          {
            key: "vehicle-allocation-request",
            title: "Vehicle Allocation Request",
            status: projectAllocationStatus,
          },
        ]
      : []),
    {
      key: "vendor-finalization",
      title: "Vendor Finalization",
      status: vendorFinalizationStatus,
    },
    { key: "order-placed", title: "Order Placed", status: orderPlacedStatus },
    { key: "tracking", title: "Tracking", status: trackingStatus },
    {
      key: "invoice-payment",
      title: "Invoice & Payment",
      status: tripCompleted ? "Completed" : "Pending",
    },
    {
      key: "trip-complete",
      title: "Trip Complete",
      status: tripCompleteStatus,
    },
  ];
};
/* =========================================================
   CURRENT LIFECYCLE INDEX
========================================================= */
// Project Movement: operational stage is independent of optional PO and later batches.
const getProjectOperationalStage = (order) => {
  const norm = (value) =>
    String(value || "")
      .trim()
      .toLowerCase();
  if (
    norm(order?.movementType || order?.movement).replace(/[\s_-]+/g, "") !==
    "projectmovement"
  )
    return null;
  const approval = norm(order?.orderApproval?.status);
  if (approval !== "approved") return null;
  const requests = Array.isArray(order.projectVehicleAllocationRequests)
    ? order.projectVehicleAllocationRequests
    : [];
  const approved = requests.filter((item) => norm(item.status) === "approved");
  const placed = norm(order?.orderPlaced?.status) === "completed";
  if (placed) {
    const vehicles = (order.allocatedVehicles || []).filter(
      (item) => norm(item.vehicleStatus) !== "replaced",
    );
    const required =
      Math.max(0, Math.floor(Number(order.totalVehicles) || 0)) ||
      (order.vehicleRequirements || []).reduce(
        (sum, item) =>
          sum + Math.max(0, Math.floor(Number(item.quantity) || 0)),
        0,
      );
    const unloaded =
      required > 0 &&
      vehicles.length >= required &&
      vehicles.every(
        (item) =>
          norm(item.unloading?.status) === "completed" &&
          Boolean(item.unloading?.pointOutDate),
      );
    if (!unloaded) return "Tracking";
    const invoice = order.invoicePayment || {};
    const total = Number(invoice.totalAmount);
    const payments = Array.isArray(invoice.payments) ? invoice.payments : [];
    const received = payments.length
      ? payments.reduce(
          (sum, item) => sum + Math.round(Number(item.amount || 0) * 100),
          0,
        )
      : Math.round(Number(invoice.receivedAmount || 0) * 100);
    const paid = Boolean(
      String(invoice.invoiceNumber || "").trim() &&
      invoice.invoiceDate &&
      Number.isFinite(total) &&
      total > 0 &&
      received >= Math.round(total * 100),
    );
    const vendorComplete =
      requests.length > 0 &&
      approved.length === requests.length &&
      !(order.transportReplacementRequests || []).some(
        (item) => norm(item.status) === "pending",
      );
    return paid && vendorComplete ? "Trip Complete" : "Invoice & Payment";
  }
  if (approved.length) return "Order Placed";
  if (requests.some((item) => norm(item.status) === "pending management"))
    return "Vendor Finalization";
  return "Vehicle Allocation Request";
};

const getLifecycleCurrentIndex = (order, lifecycle) => {
  const projectStage = getProjectOperationalStage(order);
  if (projectStage) {
    const step = lifecycle.findIndex((item) => item.title === projectStage);
    if (step >= 0) return step;
  }
  const indexOf = (key) => lifecycle.findIndex((step) => step.key === key);
  const getStepStatus = (key) =>
    String(lifecycle.find((step) => step.key === key)?.status || "Pending")
      .trim()
      .toLowerCase();
  if (getStepStatus("trip-complete") === "completed")
    return indexOf("trip-complete");
  if (
    isIntercartingMovement(order) &&
    getStepStatus("order-placed") === "completed"
  )
    return indexOf("order-placed");
  if (
    getStepStatus("order-finalization") === "rejected" ||
    getStepStatus("order-finalization") !== "completed"
  )
    return indexOf("order-finalization");
  if (isProjectMovement(order)) {
    const hasApprovedProjectRequest = safeArray(
      order?.projectVehicleAllocationRequests,
    ).some(
      (item) =>
        String(item?.status || "")
          .trim()
          .toLowerCase() === "approved",
    );
    if (!hasApprovedProjectRequest)
      return indexOf("vehicle-allocation-request");
  } else if (getStepStatus("po-document") !== "completed") {
    return indexOf("po-document");
  }
  if (
    !isProjectMovement(order) &&
    getStepStatus("vendor-finalization") !== "completed"
  )
    return indexOf("vendor-finalization");
  if (getStepStatus("order-placed") !== "completed")
    return indexOf("order-placed");
  if (getStepStatus("tracking") === "completed")
    return indexOf("invoice-payment");
  return indexOf("tracking");
};
/* =========================================================
   READ ONLY FIELD
========================================================= */
const ReadOnlyField = ({
  label,
  value,
  suffix = "",
  editing = false,
  fieldKey,
  inputValue,
  onEdit,
}) => {
  const hasValue = value !== "" && value !== null && value !== undefined;
  return (
    <div
      className={`kam-client-trip-field${["customer", "contactPerson", "contactNumber", "email", "totalVehicles", "enquiryDate"].includes(fieldKey) ? " kam-customer-size-field" : ""}`}
    >
      <span>{label}</span>
      {editing && fieldKey ? (
        <input
          className="kam-original-edit-input"
          type={
            ["enquiryDate", "placementDate"].includes(fieldKey)
              ? "date"
              : ["distance", "totalVehicles", "weight"].includes(fieldKey)
                ? "number"
                : "text"
          }
          min={fieldKey === "weight" ? "0" : undefined}
          step={fieldKey === "weight" ? "0.01" : undefined}
          value={inputValue ?? ""}
          onChange={(event) => onEdit(fieldKey, event.target.value)}
        />
      ) : (
        <strong title={hasValue ? `${value}${suffix}` : "—"}>{hasValue ? `${value}${suffix}` : "—"}</strong>
      )}
    </div>
  );
};
/* =========================================================
   SECTION HEADING
========================================================= */
const SectionHeading = ({ title, description, count, action }) => (
  <div className="kam-client-vehicle-heading">
    <div>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
    </div>
    {action && (
      <div style={{ marginLeft: "auto", marginRight: 10 }}>{action}</div>
    )}
    {count !== undefined && <span>{count}</span>}
  </div>
);
/* =========================================================
   COMMON DETAILS
   READ ONLY ON ALL PAGES AFTER ENQUIRY
========================================================= */
const ProjectOverviewDetails = ({
  order,
  editing = false,
  editForm = {},
  onEdit,
  editRequirementsLocked = false,
  enquiry = false,
}) => {
  const fields = [
    ["Customer", "customer", order.customer],
    ["Contact Person", "contactPerson", order.contactPerson],
    ["Contact Number", "contactNumber", order.contactNumber],
    ["Email", "email", order.email],
    ...(enquiry
      ? [
          [
            "Total Vehicles",
            "totalVehicles",
            editing && !editRequirementsLocked
              ? editForm.totalVehicles
              : order.totalVehicles,
          ],
          ["Enquiry Date", "enquiryDate", formatDate(order.enquiryDate)],
        ]
      : []),
  ];
  return (
    <div
      className={`kam-client-trip-grid kam-project-overview-grid${enquiry ? "" : " kam-project-overview-common"}`}
    >
      {fields.map(([label, key, value]) => (
        <ReadOnlyField
          key={key}
          label={label}
          fieldKey={key}
          value={value}
          editing={editing && key !== "totalVehicles"}
          inputValue={editForm[key]}
          onEdit={onEdit}
          suffix={
            key === "totalVehicles" &&
            order.totalVehicles !== "" &&
            order.totalVehicles != null
              ? " NOS"
              : ""
          }
        />
      ))}
      {order.siteLocation && (
        <ReadOnlyField label="Site Location" value={order.siteLocation} />
      )}
      {order.period && <ReadOnlyField label="Period" value={order.period} />}
      {order.dieselScope && (
        <ReadOnlyField label="Diesel Scope" value={order.dieselScope} />
      )}
    </div>
  );
};
const CommonStepDetails = ({
  order,
  totalRequiredVehicles,
  editing = false,
  editForm = {},
  onEdit,
}) => {
  const isLine = isLineMovement(order);
  const isProject = isProjectMovement(order);
  if (isProject) return <ProjectOverviewDetails order={order} />;
  if (isLine) {
    const total = Number(order?.totalVehicles) || totalRequiredVehicles;
    const fields = [
      ["Customer", "customer", order?.customer],
      ["Contact Person", "contactPerson", order?.contactPerson],
      ["Contact Number", "contactNumber", order?.contactNumber],
      ["Email", "email", order?.email],
      ["Enquiry Date", "enquiryDate", formatDate(order?.enquiryDate)],
      ["Total Vehicles", "totalVehicles", total > 0 ? total + " NOS" : "—"],
    ];
    return (
      <div className="kam-line-common-strip">
        {fields.map(([label, key, value]) => (
          <div className="kam-line-common-cell" key={key}>
            <span>{label}</span>
            {editing ? (
              <input
                disabled={
                  !canKeyAccount("lifecycle.edit") ||
                  !canKeyAccount("orders.edit")
                }
                type={
                  key === "enquiryDate"
                    ? "date"
                    : key === "totalVehicles"
                      ? "number"
                      : "text"
                }
                value={editForm[key] ?? ""}
                onChange={(event) => onEdit?.(key, event.target.value)}
              />
            ) : (
              <strong title={String(value ?? "—")}>{value || "—"}</strong>
            )}
          </div>
        ))}
      </div>
    );
  }
  const isIntercarting = String(order?.movementType || "")
    .toLowerCase()
    .includes("intercart");
  const isCrane = ["crane", "cranemovement"].includes(
    String(order?.movementType || "")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, ""),
  );
  const craneWeight =
    order?.weight ??
    safeArray(order?.vehicleRequirements).find(
      (requirement) => Number(requirement?.weight) > 0,
    )?.weight;
  const storedTotalVehicles = Number(order?.totalVehicles) || 0;
  const displayTotalVehicles =
    storedTotalVehicles > 0 ? storedTotalVehicles : totalRequiredVehicles;
  return (
    <div
      className={`kam-common-step-details${isIntercarting ? " kam-intercarting-common-strip" : ""}`}
      style={
        isIntercarting || isCrane
          ? {
              display: "grid",
              gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
            }
          : undefined
      }
    >
      <div className="kam-common-step-item">
        <span>Customer</span>
        <strong title={order?.customer || ""}>{order?.customer || "—"}</strong>
      </div>
      {!isIntercarting && !isProject && (
        <div className="kam-common-step-item">
          <span>Material Type</span>
          <strong title={order?.materialType || ""}>
            {order?.materialType || "—"}
          </strong>
        </div>
      )}
      <div className="kam-common-step-item">
        <span>{isCrane ? "Weight in Tons" : "Total Vehicles"}</span>
        <strong>
          {isCrane
            ? craneWeight != null && craneWeight !== ""
              ? `${craneWeight} TON`
              : "—"
            : displayTotalVehicles > 0
              ? `${displayTotalVehicles} NOS`
              : "—"}
        </strong>
      </div>
      {!isIntercarting && !isProject && (
        <div className="kam-common-step-item">
          <span>Origin</span>
          <strong title={order?.origin || ""}>{order?.origin || "—"}</strong>
        </div>
      )}
      {!isIntercarting && !isProject && (
        <div className="kam-common-step-item">
          <span>Destination</span>
          <strong title={order?.destination || ""}>
            {order?.destination || "—"}
          </strong>
        </div>
      )}
      {!isProject && !isCrane && (
        <div className="kam-common-step-item">
          <span>Placement Date</span>
          <strong>{formatDate(order?.placementDate)}</strong>
        </div>
      )}
      {isIntercarting && (
        <>
          <div className="kam-common-step-item" style={{ minWidth: 0 }}>
            <span>Contact Person</span>
            <strong
              title={order?.contactPerson || ""}
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                minWidth: 0,
              }}
            >
              {order?.contactPerson || "—"}
            </strong>
          </div>
          <div className="kam-common-step-item" style={{ minWidth: 0 }}>
            <span>Contact Number</span>
            <strong
              title={order?.contactNumber || ""}
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                minWidth: 0,
              }}
            >
              {order?.contactNumber || "—"}
            </strong>
          </div>
        </>
      )}
    </div>
  );
};
/* =========================================================
   MAIN COMPONENT
========================================================= */
const isCompletedTrip = (trip) =>
  buildLifecycle(trip || {}).find((step) => step.key === "trip-complete")
    ?.status === "Completed";
const Lifecyclemodal = ({
  order,
  onClose,
  onOrderUpdated,
  initialEdit = false,
  initialStep = null,
  pageMode = false,
  preloaded = false,
}) => {
  const [localOrder, setLocalOrder] = useState(null);
  const [latestOrderLoading, setLatestOrderLoading] = useState(!preloaded);
  const [editOpen, setEditOpen] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [editForm, setEditForm] = useState({});
  const autoEditOpenedRef = useRef(false);
  const editBaselineRef = useRef("");
  const poBaselineRef = useRef("");
  // Initialize PO state before unsaved-change calculations use it.
  const [poForm, setPoForm] = useState({
    poNumber: order?.poDocument?.poNumber || "",
    poValidityPeriod: order?.poDocument?.poValidityPeriod || "",
    billingGstin: order?.poDocument?.billingGstin || "",
  });
  const [poFile, setPoFile] = useState(null);
  const [poSaving, setPoSaving] = useState(false);
  const [poMessage, setPoMessage] = useState("");
  const [poError, setPoError] = useState("");
  const [projectAllocationRows, setProjectAllocationRows] = useState({});
  const [placementPopup, setPlacementPopup] = useState(null);
  const [projectAllocationSaving, setProjectAllocationSaving] = useState(false);
  const [projectAllocationError, setProjectAllocationError] = useState("");
  const workingOrder = latestOrderLoading ? null : localOrder || order;
  const openLifecycleEditor = () => {
    if (!canKeyAccount("lifecycle.edit")) return;
    const o = workingOrder || order;
    if (isCompletedTrip(o)) {
      setEditOpen(false);
      showToast("Completed trips are read-only.", "error");
      return;
    }
    const initialEditForm = {
      customer: o.customer || "",
      contactPerson: o.contactPerson || "",
      contactNumber: o.contactNumber || "",
      email: o.email || "",
      assignedKam: o.assignedKam || "",
      origin: o.origin || "",
      destination: o.destination || "",
      materialType: o.materialType || "",
      weight:
        o.weight ??
        safeArray(o.vehicleRequirements).find(
          (requirement) => Number(requirement?.weight) > 0,
        )?.weight ??
        "",
      remark: o.remark || "",
      siteLocation: o.siteLocation || "",
      period: o.period || "",
      dieselScope: o.dieselScope || "",
      distance: o.distance ?? "",
      totalVehicles: safeArray(o.vehicleRequirements).length,
      enquiryDate: o.enquiryDate ? String(o.enquiryDate).slice(0, 10) : "",
      placementDate: o.placementDate
        ? String(o.placementDate).slice(0, 10)
        : "",
      orderFinalization: {
        quotedRate:
          getManagementQuotedRate(o) ?? o.orderFinalization?.quotedRate ?? "",
        finalRate: o.orderFinalization?.finalRate ?? "",
        commercialTerms: o.orderFinalization?.commercialTerms || "",
        deliveryCommitments: o.orderFinalization?.deliveryCommitments || "",
        clientConfirmationNotes:
          o.orderFinalization?.clientConfirmationNotes || "",
      },
      vehicleRequirements: safeArray(o.vehicleRequirements).map((r) => ({
        requirementId: r.requirementId,
        vehicleType: r.vehicleType || "",
        configuration: r.configuration || "",
        classification: r.classification || "",
        materialType: r.materialType || "",
        origin: r.origin || "",
        destination: r.destination || "",
        placementDate: r.placementDate
          ? String(r.placementDate).slice(0, 10)
          : "",
        quantity: r.quantity ?? 1,
        weight: r.weight ?? 0,
        dimensions: {
          length: r.dimensions?.length ?? "",
          height: r.dimensions?.height ?? "",
          width: r.dimensions?.width ?? "",
        },
      })),
      allocatedVehicles: safeArray(o.allocatedVehicles).map((v) => ({
        allocationId: v.allocationId,
        vehicleNumber: v.vehicleNumber,
        driver: {
          name: v.driver?.name || "",
          contactNumber: v.driver?.contactNumber || "",
        },
        escort: {
          name: v.escort?.name || "",
          contactNumber: v.escort?.contactNumber || "",
          vehicleNumber: v.escort?.vehicleNumber || "",
        },
        supervisor: {
          name: v.supervisor?.name || "",
          contactNumber: v.supervisor?.contactNumber || "",
        },
      })),
    };
    setEditForm(initialEditForm);
    editBaselineRef.current = JSON.stringify(initialEditForm);
    poBaselineRef.current = JSON.stringify(poForm);
    setEditError("");
    setEditOpen(true);
  };
  const isLineOrder = isLineMovement(workingOrder || order);
  const isIntercartingOrder = isIntercartingMovement(workingOrder || order);
  const craneMovementKey = String((workingOrder || order)?.movementType || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
  const isCraneOrder = ["crane", "cranemovement"].includes(craneMovementKey);
  const isProjectOrder = isProjectMovement(workingOrder || order);
  const isPerVehicleAmountOrder =
    isLineOrder || isIntercartingOrder || isProjectOrder;
  const isIntercartingEdit = String((workingOrder || order)?.movementType || "")
    .toLowerCase()
    .includes("intercart");
  const editRequirementsLocked =
    String(
      (workingOrder || order)?.orderApproval?.status || "",
    ).toLowerCase() === "approved" ||
    safeArray((workingOrder || order)?.trafficQuotations).length > 0 ||
    safeArray((workingOrder || order)?.allocatedVehicles).length > 0;
  const inlineTripFields = [
    ["customer", "Customer"],
    ["contactPerson", "Contact Person"],
    ["contactNumber", "Contact Number"],
    ["email", "Email"],
    ...(!isIntercartingEdit && !isProjectOrder
      ? [["materialType", "Material Type"]]
      : []),
    ["enquiryDate", "Enquiry Date"],
    ...(!isProjectOrder ? [["placementDate", "Placement Date"]] : []),
    ...(!isIntercartingEdit && !isProjectOrder
      ? [
          ["origin", "Origin"],
          ["destination", "Destination"],
        ]
      : []),
    ...(!isIntercartingEdit && !isProjectOrder
      ? [["distance", "Distance (km)"]]
      : []),
  ];
  const inlineEditor = (stage) => (
    <section className="kam-inline-edit-panel">
      <div className="kam-inline-edit-heading">
        <h3>
          {stage === 0
            ? "Edit Enquiry Details"
            : stage === 1
              ? "Edit Commercial Details"
              : stage === 5
                ? "Edit Allocated Vehicle Details"
                : "Edit Stage Details"}
        </h3>
        <span>Editing in Order Lifecycle</span>
      </div>
      {stage === 0 && (
        <>
          <div className="kam-inline-edit-grid">
            {inlineTripFields.map(([key, label]) => (
              <label key={key}>
                <span>{label}</span>
                <input
                  disabled={
                    !canKeyAccount("lifecycle.edit") ||
                    !canKeyAccount("orders.edit")
                  }
                  type={
                    ["enquiryDate", "placementDate"].includes(key)
                      ? "date"
                      : ["distance", "totalVehicles"].includes(key)
                        ? "number"
                        : "text"
                  }
                  value={editForm[key] ?? ""}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, [key]: e.target.value }))
                  }
                />
              </label>
            ))}
          </div>
          {editForm.vehicleRequirements?.map((r, i) => (
            <div
              className="kam-inline-edit-requirement"
              key={r.requirementId || i}
            >
              <h4>Vehicle {i + 1}</h4>
              {editRequirementsLocked && (
                <p>
                  Vehicle requirements are locked after quotation, approval or
                  allocation.
                </p>
              )}
              <div className="kam-inline-edit-grid">
                {[
                  ["vehicleType", "Vehicle Type"],
                  ["configuration", "Configuration Model"],
                  ["classification", "Movement Classification"],
                  ["weight", "Weight (Ton)"],
                ].map(([key, label]) => (
                  <label key={key}>
                    <span>{label}</span>
                    <input
                      disabled={editRequirementsLocked}
                      value={r[key] ?? ""}
                      onChange={(e) =>
                        changeEditArray(
                          "vehicleRequirements",
                          i,
                          null,
                          key,
                          e.target.value,
                        )
                      }
                    />
                  </label>
                ))}
                {!isIntercartingEdit &&
                  ["length", "height", "width"].map((key) => (
                    <label key={key}>
                      <span>{key}</span>
                      <input
                        disabled={editRequirementsLocked}
                        value={r.dimensions?.[key] ?? ""}
                        onChange={(e) =>
                          changeEditArray(
                            "vehicleRequirements",
                            i,
                            "dimensions",
                            key,
                            e.target.value,
                          )
                        }
                      />
                    </label>
                  ))}
              </div>
            </div>
          ))}
          <label className="kam-inline-edit-remarks">
            <span>Remarks</span>
            <textarea
              disabled={
                !canKeyAccount("lifecycle.edit") ||
                !canKeyAccount("orders.edit")
              }
              value={editForm.remark ?? ""}
              onChange={(e) =>
                setEditForm((prev) => ({ ...prev, remark: e.target.value }))
              }
            />
          </label>
        </>
      )}
      {stage === 5 && (
        <>
          {editForm.allocatedVehicles?.length ? (
            editForm.allocatedVehicles.map((v, i) => (
              <div
                className="kam-inline-edit-requirement"
                key={v.allocationId || i}
              >
                <h4>{v.vehicleNumber || `Vehicle ${i + 1}`}</h4>
                <div className="kam-inline-edit-grid">
                  {[
                    ["driver", "name", "Driver Name"],
                    ["driver", "contactNumber", "Driver Contact"],
                    ["escort", "name", "Escort Name"],
                    ["escort", "contactNumber", "Escort Contact"],
                    ["escort", "vehicleNumber", "Escort Vehicle"],
                    ["supervisor", "name", "Supervisor Name"],
                    ["supervisor", "contactNumber", "Supervisor Contact"],
                  ].map(([group, key, label]) => (
                    <label key={group + key}>
                      <span>{label}</span>
                      <input
                        value={v[group]?.[key] ?? ""}
                        onChange={(e) =>
                          changeEditArray(
                            "allocatedVehicles",
                            i,
                            group,
                            key,
                            e.target.value,
                          )
                        }
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))
          ) : (
            <p>No allocated vehicles yet.</p>
          )}
        </>
      )}
      {[2, 3, 4, 6].includes(stage) && (
        <p>
          Use the existing stage controls below to update this stage. Approval,
          vendor confirmation, order placement, and completion status are
          handled by their dedicated workflows.
        </p>
      )}
    </section>
  );
  const originalVehicleEdit = (index, key, value, nested = false) => {
    const editable = editOpen && !editRequirementsLocked;
    if (!editable) return value;
    const row = editForm.vehicleRequirements?.[index];
    return (
      <input
        className="kam-original-edit-input kam-original-vehicle-input"
        style={{
          display: "block",
          width: "100%",
          minWidth: 0,
          maxWidth: "100%",
          boxSizing: "border-box",
          margin: 0,
        }}
        value={nested ? (row?.dimensions?.[key] ?? "") : (row?.[key] ?? "")}
        onChange={(e) =>
          changeEditArray(
            "vehicleRequirements",
            index,
            nested ? "dimensions" : null,
            key,
            e.target.value,
          )
        }
      />
    );
  };
  const changeEditNested = (section, key, value) =>
    setEditForm((prev) => ({
      ...prev,
      [section]: { ...prev[section], [key]: value },
    }));
  const changeEditArray = (section, index, group, key, value) =>
    setEditForm((prev) => {
      const rows = prev[section].map((row, i) =>
        i !== index
          ? row
          : group
            ? { ...row, [group]: { ...row[group], [key]: value } }
            : { ...row, [key]: value },
      );
      return {
        ...prev,
        [section]: rows,
        ...(section === "vehicleRequirements"
          ? {
              totalVehicles: rows.length,
            }
          : {}),
      };
    });
  const addEnquiryVehicle = () => {
    if (editRequirementsLocked || !editOpen) return;
    setEditForm((prev) => {
      const rows = [
        ...safeArray(prev.vehicleRequirements),
        {
          requirementId: `${(workingOrder || order)?.tripId || "ORDER"}-REQ-${Date.now()}`,
          vehicleType: "",
          configuration: "",
          classification: "",
          materialType: "",
          quantity: 1,
          weight: "",
          origin: "",
          destination: "",
          placementDate: "",
          dimensions: { length: "", height: "", width: "" },
        },
      ];
      return { ...prev, vehicleRequirements: rows, totalVehicles: rows.length };
    });
  };
  const removeEnquiryVehicle = (index) => {
    if (editRequirementsLocked || !editOpen) return;
    setEditForm((prev) => {
      if (safeArray(prev.vehicleRequirements).length <= 1) return prev;
      const rows = prev.vehicleRequirements.filter((_, i) => i !== index);
      return { ...prev, vehicleRequirements: rows, totalVehicles: rows.length };
    });
  };
  const saveLifecycleCorrections = async () => {
    if (isCompletedTrip(workingOrder || order)) {
      setEditOpen(false);
      setEditError("Completed trips cannot be edited.");
      return;
    }
    if (!editForm.customer?.trim()) {
      setEditError("Customer is required.");
      return;
    }
    setEditSaving(true);
    setEditError("");
    try {
      const response = await lifecycleApiFetch(
        `${TRIP_API_URL}/${(workingOrder || order)._id}/lifecycle-corrections`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...editForm,
            weight: isCraneOrder ? editForm.weight : undefined,
            ...(isIntercartingEdit
              ? {
                  materialType: undefined,
                  origin: undefined,
                  destination: undefined,
                  distance: undefined,
                }
              : {}),
            siteLocation: undefined,
            period: undefined,
            dieselScope: undefined,
            totalVehicles: editRequirementsLocked
              ? undefined
              : editForm.totalVehicles,
            vehicleRequirements: editRequirementsLocked
              ? undefined
              : editForm.vehicleRequirements.map((r) =>
                  isIntercartingEdit
                    ? { ...r, quantity: 1, dimensions: undefined }
                    : { ...r, quantity: 1 },
                ),
          }),
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(payload.message || "Unable to save changes.");
      const updated = payload.data || payload.trip || payload.order;
      if (!updated) throw new Error("Server did not return the updated order.");
      setLocalOrder(updated);
      if (typeof onOrderUpdated === "function") onOrderUpdated(updated);
      setEditOpen(false);
      showToast("Order changes saved successfully.");
    } catch (error) {
      setEditError(error.message || "Unable to save changes.");
    } finally {
      setEditSaving(false);
    }
  };
  // One footer action saves all modified sections, regardless of the selected stage.
  // Each section retains its existing API contract; only one user click is required.
  const saveAllLifecycleEdits = async () => {
    if (editSaving || poSaving || isCompletedTrip(workingOrder || order))
      return;
    const trip = workingOrder || order;
    const updatedBy = keyAccountActor();
    const correctionsChanged =
      JSON.stringify(editForm) !== editBaselineRef.current;
    const poChanged =
      JSON.stringify(poForm) !== poBaselineRef.current || Boolean(poFile);
    if (!correctionsChanged && !poChanged) {
      setEditOpen(false);
      showToast("No changes to save.");
      return;
    }
    if (correctionsChanged && !String(editForm.customer || "").trim()) {
      setEditError("Customer is required.");
      return;
    }
    if (
      poChanged &&
      (!poForm.poNumber?.trim() ||
        !poForm.poValidityPeriod ||
        !poForm.billingGstin?.trim())
    ) {
      setEditError(
        "Complete PO Number, PO Validity and Billing GSTIN before saving.",
      );
      return;
    }
    setEditSaving(true);
    setEditError("");
    let latest = trip;
    let correctionsSaved = false;
    try {
      if (correctionsChanged) {
        const corrections = {
          ...editForm,
          weight: isCraneOrder ? editForm.weight : undefined,
          updatedBy,
          ...(isIntercartingEdit
            ? {
                materialType: undefined,
                origin: undefined,
                destination: undefined,
                distance: undefined,
              }
            : {}),
          siteLocation: undefined,
          period: undefined,
          dieselScope: undefined,
          totalVehicles: editRequirementsLocked
            ? undefined
            : editForm.totalVehicles,
          vehicleRequirements: editRequirementsLocked
            ? undefined
            : editForm.vehicleRequirements.map((r) =>
                isIntercartingEdit
                  ? { ...r, quantity: 1, dimensions: undefined }
                  : { ...r, quantity: 1 },
              ),
        };
        const response = await lifecycleApiFetch(
          `${TRIP_API_URL}/${trip._id}/lifecycle-corrections`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(corrections),
          },
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok)
          throw new Error(
            payload.message || "Unable to save order corrections.",
          );
        latest = payload.data || payload.trip || payload.order;
        if (!latest?._id)
          throw new Error(
            "Order corrections were submitted, but the server did not return the updated order.",
          );
        correctionsSaved = true;
        editBaselineRef.current = JSON.stringify(editForm);
        setLocalOrder(latest);
      }
      if (poChanged) {
        const formData = new FormData();
        formData.append("poNumber", poForm.poNumber.trim());
        formData.append("poValidityPeriod", poForm.poValidityPeriod);
        formData.append(
          "billingGstin",
          poForm.billingGstin.trim().toUpperCase(),
        );
        const complete = Boolean(
          poForm.poNumber.trim() &&
          poForm.poValidityPeriod &&
          poForm.billingGstin.trim() &&
          (poFile ||
            trip?.poDocument?.fileName ||
            trip?.poDocument?.fileUrl ||
            trip?.poDocument?.documentUrl),
        );
        formData.append("status", complete ? "Completed" : "Pending");
        formData.append("updatedBy", updatedBy);
        formData.append(
          "documentName",
          poFile?.name ||
            trip?.poDocument?.documentName ||
            trip?.poDocument?.fileName ||
            "PO Document",
        );
        formData.append("uploadedBy", keyAccountActor());
        if (poFile) formData.append("document", poFile);
        const response = await lifecycleApiFetch(
          `${TRIP_API_URL}/${trip._id}/po-document`,
          {
            method: "PUT",
            body: formData,
          },
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok)
          throw new Error(payload.message || "Unable to save PO details.");
        latest = payload.data || payload.trip || payload.order;
        if (!latest?._id)
          throw new Error(
            "PO was submitted, but the server did not return the updated order.",
          );
        poBaselineRef.current = JSON.stringify(poForm);
        setPoFile(null);
      }
      setLocalOrder(latest);
      if (typeof onOrderUpdated === "function") onOrderUpdated(latest);
      setEditOpen(false);
      showToast("All changes saved successfully.");
    } catch (error) {
      if (correctionsSaved) {
        if (typeof onOrderUpdated === "function") onOrderUpdated(latest);
        setEditError(
          `Order details were saved, but PO changes failed: ${error.message}. Retry Save Changes.`,
        );
      } else {
        setEditError(error.message || "Unable to save changes.");
      }
    } finally {
      setEditSaving(false);
    }
  };
  useEffect(() => {
    if (preloaded) return;
    let cancelled = false;
    setLatestOrderLoading(true);
    setLocalOrder(null);
    const loadLatestOrder = async () => {
      if (!order?._id) {
        if (!cancelled) {
          setLocalOrder(order || null);
          setLatestOrderLoading(false);
        }
        return;
      }
      try {
        const response = await lifecycleApiFetch(
          `${TRIP_API_URL}/${order._id}`,
          {
            method: "GET",
            headers: {
              Accept: "application/json",
            },
          },
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload?.message || "Unable to fetch latest order.");
        }
        const latestOrder =
          payload?.data || payload?.trip || payload?.order || payload;
        if (!cancelled) {
          setLocalOrder(latestOrder);
          setLatestOrderLoading(false);
        }
      } catch (error) {
        console.error("Load Latest Order Error:", error);
        // Keep the order received from the list as a safe fallback.
        if (!cancelled) {
          setLocalOrder(order || null);
          setLatestOrderLoading(false);
        }
      }
    };
    loadLatestOrder();
    return () => {
      cancelled = true;
    };
  }, [order?._id, preloaded]);
  // Do not fall back to the stale table-row order while the latest
  // MongoDB order is loading. This prevents the PO page flashing first.
  const lifecycle = useMemo(
    () => buildLifecycle(workingOrder || {}),
    [workingOrder],
  );
  const completedCurrentOrder =
    lifecycle.find((step) => step.key === "trip-complete")?.status ===
    "Completed";
  const completedDisplayedOrder = workingOrder
    ? completedCurrentOrder
    : isCompletedTrip(order);
  const currentLifecycleIndex = useMemo(
    () => getLifecycleCurrentIndex(workingOrder || {}, lifecycle),
    [workingOrder, lifecycle],
  );
  const [activeStepIndex, setRawStepIndex] = useState(0);
  const setActiveStepIndex = (index) => {
    const candidate =
      typeof index === "function" ? index(activeStepIndex) : index;
    setRawStepIndex(
      canViewLifecycleStep(lifecycle[candidate]?.key)
        ? candidate
        : Math.max(
            0,
            lifecycle.findIndex((step) => canViewLifecycleStep(step.key)),
          ),
    );
  };
  const [invoicePaymentForm, setInvoicePaymentForm] = useState({
    invoiceNumber: "",
    invoiceDate: "",
    amount: "",
    gstPercentage: "0",
  });
  const [invoiceDocument, setInvoiceDocument] = useState(null);
  const invoiceDocumentInputRef = useRef(null);
  // Intercarting-only invoice entry popup and invoice-level remarks.
  const [intercartingInvoiceModalOpen, setIntercartingInvoiceModalOpen] =
    useState(false);
  const [intercartingInvoiceRemarks, setIntercartingInvoiceRemarks] =
    useState("");
  const [invoiceSaving, setInvoiceSaving] = useState(false);
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentEntryOpen, setPaymentEntryOpen] = useState(false);
  const [paymentEntry, setPaymentEntry] = useState({
    amount: "",
    paymentDate: "",
    remarks: "",
  });
  const [selectedIntercartingInvoiceId, setSelectedIntercartingInvoiceId] =
    useState("");
  // Close confirmation is only displayed when edits would be lost.
  const [showUnsavedClose, setShowUnsavedClose] = useState(false);
  const [invoiceFormReadyForOrder, setInvoiceFormReadyForOrder] =
    useState(null);
  const invoiceData = workingOrder?.invoicePayment || {};
  const storedIntercartingInvoices = safeArray(invoiceData.invoices);
  const intercartingInvoices = storedIntercartingInvoices.length
    ? storedIntercartingInvoices
    : String(invoiceData.invoiceNumber || "").trim()
      ? [
          {
            _id: "legacy",
            invoiceNumber: invoiceData.invoiceNumber,
            invoiceDate: invoiceData.invoiceDate,
            invoiceAmount:
              invoiceData.invoiceAmount ??
              invoiceData.amount ??
              invoiceData.baseAmount,
            gstPercentage: invoiceData.gstPercentage ?? 0,
            gstAmount: invoiceData.gstAmount ?? 0,
            totalAmount: invoiceData.totalAmount,
            invoiceDocument: invoiceData.invoiceDocument,
            payments: safeArray(invoiceData.payments).length
              ? invoiceData.payments
              : Number(invoiceData.receivedAmount) > 0 &&
                  invoiceData.paymentDate
                ? [
                    {
                      amount: invoiceData.receivedAmount,
                      paymentDate: invoiceData.paymentDate,
                      remarks: invoiceData.paymentRemarks,
                      receivedBy: invoiceData.updatedBy,
                    },
                  ]
                : [],
          },
        ]
      : [];
  const selectedIntercartingInvoice = intercartingInvoices.find(
    (item) => String(item._id) === String(selectedIntercartingInvoiceId),
  );
  const intercartingTotals = intercartingInvoices.reduce(
    (totals, item) => ({
      gross: totals.gross + Number(item.invoiceAmount || 0),
      gst: totals.gst + Number(item.gstAmount || 0),
      net: totals.net + Number(item.totalAmount || 0),
      received:
        totals.received +
        safeArray(item.payments).reduce(
          (sum, payment) => sum + Number(payment.amount || 0),
          0,
        ),
    }),
    { gross: 0, gst: 0, net: 0, received: 0 },
  );
  const intercartingInvoiceReceived = selectedIntercartingInvoice
    ? safeArray(selectedIntercartingInvoice.payments).reduce(
        (sum, item) => sum + Math.round(Number(item.amount || 0) * 100),
        0,
      ) / 100
    : 0;
  const intercartingInvoiceDue = selectedIntercartingInvoice
    ? Math.max(
        0,
        Math.round(
          Number(selectedIntercartingInvoice.totalAmount || 0) * 100 -
            intercartingInvoiceReceived * 100,
        ) / 100,
      )
    : 0;
  const finalRateString = String(
    workingOrder?.orderFinalization?.finalRate ?? workingOrder?.finalRate ?? "",
  ).replace(/[₹,\s]/g, "");
  const amountInput = Number(invoicePaymentForm.amount);
  const gstInput = Number(invoicePaymentForm.gstPercentage);
  const validAmount =
    invoicePaymentForm.amount !== "" &&
    Number.isFinite(amountInput) &&
    amountInput > 0;
  const validGst =
    invoicePaymentForm.gstPercentage !== "" &&
    Number.isFinite(gstInput) &&
    gstInput >= 0 &&
    gstInput <= 100;
  const baseAmount = validAmount ? Math.round(amountInput * 100) / 100 : 0;
  const gstPercentage = validGst ? gstInput : 0;
  const gstAmount = Math.round(baseAmount * gstPercentage) / 100;
  const totalPayable = Math.round((baseAmount + gstAmount) * 100) / 100;
  const hasFinalRate = validAmount && validGst;
  const savedAmount = Number(
    invoiceData.invoiceAmount ??
      invoiceData.amount ??
      invoiceData.baseAmount ??
      finalRateString,
  );
  const savedGst = Number(invoiceData.gstPercentage ?? 0);
  // Prefer the server-calculated total to avoid rounding/readback differences.
  const storedTotal = Number(invoiceData.totalAmount);
  const savedTotal =
    invoiceData.totalAmount !== null &&
    invoiceData.totalAmount !== undefined &&
    Number.isFinite(storedTotal)
      ? storedTotal
      : Math.round(savedAmount * (100 + savedGst)) / 100;
  const hasUnsavedInvoiceAmount = Math.abs(totalPayable - savedTotal) > 0.005;
  const payments =
    Array.isArray(invoiceData.payments) && invoiceData.payments.length
      ? invoiceData.payments
      : Number(invoiceData.receivedAmount) > 0 && invoiceData.paymentDate
        ? [
            {
              _id: "previous-payment",
              amount: Number(invoiceData.receivedAmount),
              paymentDate: invoiceData.paymentDate,
              remarks: invoiceData.paymentRemarks || "",
              receivedBy: invoiceData.updatedBy || "",
            },
          ]
        : [];
  const receivedTotal =
    payments.reduce(
      (sum, item) => sum + Math.round(Number(item.amount || 0) * 100),
      0,
    ) / 100;
  const dueBalance = hasFinalRate
    ? Math.max(0, Math.round(totalPayable * 100 - receivedTotal * 100) / 100)
    : 0;
  const formatRupees = (amount) =>
    `₹${Number(amount || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  useEffect(() => {
    if (isIntercartingMovement(workingOrder)) {
      setInvoicePaymentForm({
        invoiceNumber: "",
        invoiceDate: "",
        amount: "",
        gstPercentage: "0",
      });
      setInvoiceFormReadyForOrder(workingOrder?._id ?? null);
      return;
    }
    setInvoicePaymentForm((previous) => ({
      ...previous,
      invoiceNumber: invoiceData.invoiceNumber || "",
      invoiceDate: invoiceData.invoiceDate
        ? String(invoiceData.invoiceDate).slice(0, 10)
        : "",
      amount: String(
        invoiceData.invoiceAmount ??
          invoiceData.amount ??
          invoiceData.baseAmount ??
          finalRateString,
      ),
      gstPercentage: String(invoiceData.gstPercentage ?? 0),
    }));
    setInvoiceFormReadyForOrder(workingOrder?._id ?? null);
  }, [
    workingOrder?._id,
    workingOrder?.movementType,
    invoiceData.invoiceNumber,
    invoiceData.invoiceDate,
    invoiceData.invoiceAmount,
    invoiceData.totalAmount,
    invoiceData.amount,
    invoiceData.baseAmount,
    invoiceData.gstPercentage,
    finalRateString,
  ]);
  // Compare against the actual persisted data, rather than marking the form
  // dirty merely because it was opened. Reverting a value clears the warning.
  const persistedInvoice = {
    invoiceNumber: invoiceData.invoiceNumber || "",
    invoiceDate: invoiceData.invoiceDate
      ? String(invoiceData.invoiceDate).slice(0, 10)
      : "",
    amount: isIntercartingOrder
      ? ""
      : String(
          invoiceData.invoiceAmount ??
            invoiceData.amount ??
            invoiceData.baseAmount ??
            finalRateString,
        ),
    gstPercentage: String(invoiceData.gstPercentage ?? 0),
  };
  const invoiceFormDirty =
    invoiceFormReadyForOrder === workingOrder?._id &&
    (Object.keys(persistedInvoice).some(
      (key) => String(invoicePaymentForm[key] ?? "") !== persistedInvoice[key],
    ) ||
      Boolean(invoiceDocument) ||
      (isIntercartingOrder && Boolean(intercartingInvoiceRemarks.trim())));
  const unfinishedPayment =
    paymentEntryOpen &&
    [paymentEntry.amount, paymentEntry.paymentDate, paymentEntry.remarks].some(
      (value) => String(value || "").trim() !== "",
    );
  const unsavedInlineEdits =
    editOpen &&
    (JSON.stringify(editForm) !== editBaselineRef.current ||
      JSON.stringify(poForm) !== poBaselineRef.current ||
      Boolean(poFile));
  const unsavedProjectRequests = Object.values(projectAllocationRows).some(
    (row) => Number(row?.requestedQuantity) > 0 || Number(row?.setQty) > 0,
  );
  const hasUnsavedChanges =
    invoiceFormDirty ||
    unfinishedPayment ||
    unsavedInlineEdits ||
    unsavedProjectRequests;

  const requestLifecycleClose = () => {
    if (invoiceSaving || paymentSaving || editSaving || poSaving) return;
    if (hasUnsavedChanges) {
      setShowUnsavedClose(true);
      return;
    }
    onClose();
  };

  // Browsers display their own generic message for refresh/tab close.
  useEffect(() => {
    if (!hasUnsavedChanges) return undefined;
    const warnBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [hasUnsavedChanges]);

  const saveInvoiceDetails = async () => {
    if (!workingOrder?._id) return;
    if (!validAmount || !validGst || !Number.isFinite(totalPayable)) {
      return showToast(
        "Enter a valid amount and GST percentage between 0 and 100.",
        "error",
      );
    }
    if (
      !isIntercartingMovement(workingOrder) &&
      totalPayable + 0.005 < receivedTotal
    ) {
      return showToast(
        "Total amount cannot be less than payments already received.",
        "error",
      );
    }
    setInvoiceSaving(true);
    try {
      const form = new FormData();
      form.append("invoiceNumber", invoicePaymentForm.invoiceNumber.trim());
      form.append("invoiceDate", invoicePaymentForm.invoiceDate);
      if (invoiceDocument) form.append("invoiceDocument", invoiceDocument);
      if (isIntercartingOrder)
        form.append("remarks", intercartingInvoiceRemarks.trim());
      form.append("amount", baseAmount.toFixed(2));
      form.append("gstPercentage", String(gstPercentage));
      form.append("gstAmount", gstAmount.toFixed(2));
      form.append("totalAmount", totalPayable.toFixed(2));
      const response = await lifecycleApiFetch(
        `${TRIP_API_URL}/${workingOrder._id}/invoice-payment`,
        {
          method: "PUT",
          body: form,
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(payload.message || "Unable to save invoice details.");
      const updated = payload.data || payload.trip || payload.order;
      if (!updated?._id) throw new Error("Updated order was not returned.");
      setLocalOrder(updated);
      if (typeof onOrderUpdated === "function") onOrderUpdated(updated);
      setInvoiceDocument(null);
      if (isIntercartingMovement(workingOrder)) {
        setInvoicePaymentForm({
          invoiceNumber: "",
          invoiceDate: "",
          amount: "",
          gstPercentage: "0",
        });
        setIntercartingInvoiceRemarks("");
        setIntercartingInvoiceModalOpen(false);
        const updatedInvoices = safeArray(updated.invoicePayment?.invoices);
        setSelectedIntercartingInvoiceId(
          String(updatedInvoices.at(-1)?._id || ""),
        );
      }
      if (invoiceDocumentInputRef.current)
        invoiceDocumentInputRef.current.value = "";
      showToast("Invoice details saved successfully.");
    } catch (error) {
      showToast(error.message || "Unable to save invoice details.", "error");
    } finally {
      setInvoiceSaving(false);
    }
  };
  const openIntercartingInvoiceDocument = async (invoice, download = false) => {
    if (!workingOrder?._id || !invoice?._id) return;
    const preview = download ? null : window.open("about:blank", "_blank");
    if (preview) preview.opener = null;
    try {
      if (!download && !preview)
        throw new Error("Please allow popups to view the invoice.");
      const query = new URLSearchParams({
        invoiceId: String(invoice._id),
        disposition: download ? "attachment" : "inline",
      });
      const response = await lifecycleApiFetch(
        `${TRIP_API_URL}/${encodeURIComponent(workingOrder._id)}/invoice-payment/invoiceDocument/file?${query.toString()}`,
      );
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || "Unable to open invoice document.");
      }
      const blobUrl = URL.createObjectURL(await response.blob());
      if (download) {
        const link = window.document.createElement("a");
        link.href = blobUrl;
        link.download =
          invoice.invoiceDocument?.fileName ||
          `invoice-${invoice.invoiceNumber}`;
        window.document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        preview.location.replace(blobUrl);
      }
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 300000);
    } catch (error) {
      if (preview) preview.close();
      showToast(error.message || "Unable to open invoice document.", "error");
    }
  };

  const savePaymentInstallment = async () => {
    const amount = Number(paymentEntry.amount);
    const isIntercartingInvoice = isIntercartingMovement(workingOrder);
    const paymentDue = isIntercartingInvoice
      ? intercartingInvoiceDue
      : dueBalance;
    if (isIntercartingInvoice && !selectedIntercartingInvoice)
      return showToast("Choose an invoice before recording payment.", "error");
    if (
      (!isIntercartingInvoice && !hasFinalRate) ||
      (isIntercartingInvoice &&
        !(Number(selectedIntercartingInvoice?.totalAmount) > 0))
    )
      return showToast(
        "Enter the invoice amount and valid GST percentage first.",
        "error",
      );
    if (!isIntercartingInvoice && hasUnsavedInvoiceAmount)
      return showToast(
        "Save the updated invoice amount and GST before recording payment.",
        "error",
      );
    if (
      !paymentEntry.amount ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001
    )
      return showToast(
        "Enter a positive amount with up to two decimals.",
        "error",
      );
    if (Math.round(amount * 100) > Math.round(paymentDue * 100))
      return showToast("Payment exceeds the remaining balance.", "error");
    if (!paymentEntry.paymentDate)
      return showToast("Select a payment date.", "error");
    setPaymentSaving(true);
    try {
      const response = await lifecycleApiFetch(
        `${TRIP_API_URL}/${workingOrder._id}/invoice-payment/payments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...paymentEntry,
            ...(isIntercartingInvoice
              ? { invoiceId: selectedIntercartingInvoice._id }
              : {}),
          }),
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(payload.message || "Unable to add payment.");
      const updated = payload.data || payload.trip || payload.order;
      if (!updated?._id) throw new Error("Updated order was not returned.");
      setLocalOrder(updated);
      if (typeof onOrderUpdated === "function") onOrderUpdated(updated);
      setPaymentEntry({ amount: "", paymentDate: "", remarks: "" });
      setPaymentEntryOpen(false);
      showToast("Partial payment saved successfully.");
    } catch (error) {
      showToast(error.message || "Unable to add payment.", "error");
    } finally {
      setPaymentSaving(false);
    }
  };
  useEffect(() => {
    // Invoice values are initialized by the persisted-data effect above.
    // Do not overwrite them with empty values when opening an order.
    setInvoiceDocument(null);
    setIntercartingInvoiceRemarks("");
    setIntercartingInvoiceModalOpen(false);
    if (invoiceDocumentInputRef.current)
      invoiceDocumentInputRef.current.value = "";
  }, [order?._id, order?.tripId]);
  const updateInvoicePaymentField = (field, value) => {
    setInvoicePaymentForm((previous) => ({ ...previous, [field]: value }));
  };

  const [approvalRequested, setApprovalRequested] = useState(
    order?.orderApproval?.status === "Pending" &&
      Boolean(order?.orderApproval?.requestedAt),
  );
  const [finalizationSaving, setFinalizationSaving] = useState(false);
  const [finalizationMessage, setFinalizationMessage] = useState("");
  const [finalizationError, setFinalizationError] = useState("");
  const [placeOrderSaving, setPlaceOrderSaving] = useState(false);
  const [placeOrderMessage, setPlaceOrderMessage] = useState("");
  const [placeOrderError, setPlaceOrderError] = useState("");
  /* =========================================================
     TOAST NOTIFICATION
  ========================================================= */
  const [toast, setToast] = useState(null);
  const showToast = (message, type = "success") => {
    setToast({
      message,
      type,
      id: Date.now(),
    });
  };
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => {
      setToast(null);
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (
      !initialEdit ||
      latestOrderLoading ||
      !workingOrder ||
      autoEditOpenedRef.current
    )
      return;
    autoEditOpenedRef.current = true;
    if (!completedCurrentOrder) openLifecycleEditor();
  }, [initialEdit, latestOrderLoading, workingOrder]);
  /* =========================================================
     ORDER FINALIZATION INPUT DATA
  ========================================================= */
  const [finalizationForm, setFinalizationForm] = useState({
    quotedRate:
      getManagementQuotedRate(order) ??
      order?.orderFinalization?.quotedRate ??
      order?.quotedRate ??
      "",
    finalRate: order?.orderFinalization?.finalRate ?? order?.finalRate ?? "",
    commercialTerms:
      order?.orderFinalization?.commercialTerms ?? order?.commercialTerms ?? "",
    deliveryCommitments:
      order?.orderFinalization?.deliveryCommitments ??
      order?.deliveryCommitments ??
      "",
    clientConfirmationNotes:
      order?.orderFinalization?.clientConfirmationNotes ??
      order?.clientConfirmationNotes ??
      "",
  });
  const [lineFinalVehicleAmounts, setLineFinalVehicleAmounts] = useState({});
  useEffect(() => {
    const next = {};
    for (const [index, vehicle] of (
      workingOrder?.vehicleRequirements || []
    ).entries()) {
      next[vehicle.requirementId || String(index)] = String(
        vehicle.finalAmount ?? vehicle.approvalAmount ?? "",
      );
    }
    setLineFinalVehicleAmounts(next);
  }, [
    workingOrder?._id,
    workingOrder?.orderFinalization?.updatedAt,
    workingOrder?.enquiryApproval?.updatedAt,
  ]);
  useEffect(() => {
    if (workingOrder) {
      const requestedIndex =
        typeof initialStep === "string"
          ? lifecycle.findIndex((step) => step.key === initialStep)
          : -1;
      setActiveStepIndex(
        requestedIndex >= 0 ? requestedIndex : currentLifecycleIndex,
      );
    }
  }, [
    initialStep,
    currentLifecycleIndex,
    workingOrder?._id,
    workingOrder?.stage,
    workingOrder?.poDocument?.status,
    workingOrder?.orderPlaced?.status,
  ]);
  useEffect(() => {
    const status = String(workingOrder?.orderApproval?.status || "")
      .trim()
      .toLowerCase();
    if (status === "rejected") {
      setApprovalRequested(false);
      return;
    }
    setApprovalRequested(
      status === "pending" && Boolean(workingOrder?.orderApproval?.requestedAt),
    );
  }, [
    workingOrder?.orderApproval?.status,
    workingOrder?.orderApproval?.requestedAt,
  ]);
  /* =========================================================
     KEEP INPUT VALUES SYNCED WHEN ORDER CHANGES
  ========================================================= */
  useEffect(() => {
    setFinalizationForm({
      quotedRate:
        getManagementQuotedRate(workingOrder) ??
        workingOrder?.orderFinalization?.quotedRate ??
        workingOrder?.quotedRate ??
        "",
      finalRate:
        workingOrder?.orderFinalization?.finalRate ??
        workingOrder?.finalRate ??
        "",
      commercialTerms:
        workingOrder?.orderFinalization?.commercialTerms ??
        workingOrder?.commercialTerms ??
        "",
      deliveryCommitments:
        workingOrder?.orderFinalization?.deliveryCommitments ??
        workingOrder?.deliveryCommitments ??
        "",
      clientConfirmationNotes:
        workingOrder?.orderFinalization?.clientConfirmationNotes ??
        workingOrder?.clientConfirmationNotes ??
        "",
    });
  }, [workingOrder]);
  useEffect(() => {
    const savedValidity = workingOrder?.poDocument?.poValidityPeriod;
    setPoForm({
      poNumber: workingOrder?.poDocument?.poNumber || "",
      poValidityPeriod: savedValidity ? String(savedValidity).slice(0, 10) : "",
      billingGstin: workingOrder?.poDocument?.billingGstin || "",
    });
    setPoFile(null);
    setPoMessage("");
    setPoError("");
  }, [workingOrder]);
  if (latestOrderLoading) {
    return (
      <div className="kam-lifecycle-modal-overlay">
        <div className="kam-lifecycle-modal">
          <div
            style={{
              minHeight: "220px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "column",
              gap: "10px",
              fontWeight: 700,
            }}
          >
            <div>Loading latest order...</div>
            <small style={{ fontWeight: 500, opacity: 0.65 }}>
              Checking the current lifecycle stage
            </small>
          </div>
        </div>
      </div>
    );
  }
  if (!workingOrder) {
    return null;
  }
  // From this point onward all lifecycle rendering and actions use the
  // freshest order returned by the backend.
  order = workingOrder;
  /* =========================================================
     SAVED / LOCKED STATES
     - Order Finalization locks after a successful Save Changes
       because the backend writes orderFinalization.updatedAt.
     - PO Document locks after a successful save because its
       status is stored as Completed.
  ========================================================= */
  const orderApprovalStatus = String(order?.orderApproval?.status || "")
    .trim()
    .toLowerCase();
  const orderApprovalRejected = orderApprovalStatus === "rejected";
  const orderApprovalApproved = orderApprovalStatus === "approved";
  const orderApprovalPending =
    orderApprovalStatus === "pending" &&
    Boolean(order?.orderApproval?.requestedAt);
  // Pending/Approved orders are read-only. Rejected orders reopen for editing.
  const finalizationLocked =
    !editOpen && (orderApprovalApproved || orderApprovalPending);
  const lineAmountsReady =
    !isPerVehicleAmountOrder || hasCompleteLineApprovalAmounts(workingOrder);
  const lineFinalRateRaw = editOpen
    ? editForm.orderFinalization?.finalRate
    : finalizationForm.finalRate;
  // Individual Key Account vehicle amounts are editable after Management sends
  // the allocation. The final rate is their calculated sum, not a manual field.
  const lineVehicleFinalTotal = safeArray(
    workingOrder?.vehicleRequirements,
  ).reduce((sum, vehicle, index) => {
    const key = vehicle.requirementId || String(index);
    const amount = lineFinalVehicleAmounts[key];
    return sum + (amount === "" || amount == null ? 0 : Number(amount) || 0);
  }, 0);
  const lineVehicleAmountsComplete =
    safeArray(workingOrder?.vehicleRequirements).length > 0 &&
    safeArray(workingOrder?.vehicleRequirements).every((vehicle, index) => {
      const raw =
        lineFinalVehicleAmounts[vehicle.requirementId || String(index)];
      return (
        raw !== "" &&
        raw != null &&
        Number.isFinite(Number(raw)) &&
        Number(raw) >= 0
      );
    });
  const effectiveFinalRate =
    isPerVehicleAmountOrder && lineAmountsReady
      ? String(Math.round(lineVehicleFinalTotal * 100) / 100)
      : finalizationForm.finalRate;
  const poLocked =
    !editOpen &&
    String(order?.poDocument?.status || "")
      .trim()
      .toLowerCase() === "completed";
  const savedPo = workingOrder?.poDocument || {};
  const hasPoFile = Boolean(
    poFile || savedPo.fileName || savedPo.fileUrl || savedPo.documentUrl,
  );
  const isPoFormComplete = Boolean(
    poForm.poNumber.trim() &&
    poForm.poValidityPeriod &&
    poForm.billingGstin.trim() &&
    hasPoFile,
  );
  const automaticPoStatus = isPoFormComplete ? "Completed" : "Pending";

  const getPoDocumentBlob = async () => {
    if (poFile) return poFile;
    const storedUrl = savedPo.fileUrl || savedPo.documentUrl;
    if (!storedUrl) {
      throw new Error(
        "The saved PO has no file URL. Configure a backend PO document view/download endpoint.",
      );
    }
    const url = new URL(storedUrl, `${API_BASE_URL}/`);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new Error("Unsupported PO document URL.");
    }
    const response =
      url.origin === new URL(API_BASE_URL).origin
        ? await lifecycleApiFetch(url.toString())
        : await fetch(url.toString());
    if (!response.ok) throw new Error("Unable to retrieve PO document.");
    const blob = await response.blob();
    if (blob.type.includes("json") || blob.type.includes("html")) {
      throw new Error("The document endpoint returned data instead of a file.");
    }
    return blob;
  };
  const handleViewPoDocument = async () => {
    // Opening the tab immediately avoids popup blocking after the fetch.
    const preview = window.open("", "_blank");
    if (!preview) {
      showToast("Allow pop-ups to view the PO document.", "warning");
      return;
    }
    try {
      const blob = await getPoDocumentBlob();
      const objectUrl = URL.createObjectURL(blob);
      preview.location.href = objectUrl;
      setTimeout(() => URL.revokeObjectURL(objectUrl), 120000);
    } catch (error) {
      preview.close();
      showToast(error.message || "Unable to view PO document.", "error");
    }
  };
  const handleDownloadPoDocument = async () => {
    try {
      const blob = await getPoDocumentBlob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download =
        poFile?.name ||
        savedPo.fileName ||
        savedPo.documentName ||
        "PO-Document";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 120000);
    } catch (error) {
      showToast(error.message || "Unable to download PO document.", "error");
    }
  };
  /* =========================================================
     INPUT CHANGE
  ========================================================= */
  const handleFinalizationChange = (event) => {
    const { name, value } = event.target;
    setFinalizationForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };
  const handlePoChange = (event) => {
    const { name, value } = event.target;
    setPoForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };
  const savePoDocument = async () => {
    if (!order?._id) {
      const message = "Order ID is missing.";
      setPoError(message);
      showToast(message, "error");
      return;
    }
    if (!poForm.poNumber.trim()) {
      const message = "Enter the PO number before saving.";
      setPoError(message);
      showToast(message, "warning");
      return;
    }
    if (!poForm.poValidityPeriod) {
      const message = "Select the PO validity period before saving.";
      setPoError(message);
      showToast(message, "warning");
      return;
    }
    if (!poForm.billingGstin.trim()) {
      const message = "Enter the Billing GSTIN before saving.";
      setPoError(message);
      showToast(message, "warning");
      return;
    }
    if (
      !poFile &&
      !order?.poDocument?.fileName &&
      !order?.poDocument?.fileUrl &&
      !order?.poDocument?.documentUrl
    ) {
      const message = "Select a PO document before saving.";
      setPoError(message);
      showToast(message, "warning");
      return;
    }
    try {
      setPoSaving(true);
      setPoError("");
      setPoMessage("");
      const formData = new FormData();
      formData.append("poNumber", poForm.poNumber.trim());
      formData.append("poValidityPeriod", poForm.poValidityPeriod);
      formData.append("billingGstin", poForm.billingGstin.trim().toUpperCase());
      formData.append("status", automaticPoStatus);
      formData.append(
        "documentName",
        poFile?.name ||
          savedPo.documentName ||
          savedPo.fileName ||
          "PO Document",
      );
      formData.append("uploadedBy", keyAccountActor());
      if (poFile) {
        formData.append("document", poFile);
      }
      const response = await lifecycleApiFetch(
        `${TRIP_API_URL}/${order._id}/po-document`,
        {
          method: "PUT",
          body: formData,
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.message || "Unable to save PO document.");
      }
      const updatedOrder =
        payload?.data || payload?.trip || payload?.order || payload;
      setPoForm((previous) => ({
        ...previous,
        status: automaticPoStatus,
      }));
      setPoMessage("PO document saved successfully.");
      showToast("PO document saved successfully.", "success");
      // Immediately use the fresh backend order inside this modal.
      // This makes PO Number, PO Validity and Billing GSTIN appear on
      // Order Placed without closing/reopening the lifecycle modal.
      setLocalOrder(updatedOrder);
      if (typeof onOrderUpdated === "function") {
        onOrderUpdated(updatedOrder);
      }
      /*
       * AFTER PO SAVE:
       * - If Vendor Finalization was already approved -> Order Placed.
       * - Otherwise -> Vendor Finalization.
       *
       * Use updatedOrder returned by the backend so this does not depend
       * on stale React state.
       */
      const updatedRequirements = safeArray(updatedOrder?.vehicleRequirements);
      const updatedApprovedConfirmations = safeArray(
        updatedOrder?.vehicleConfirmations,
      ).filter((confirmation) => confirmation?.status === "Approved");
      const updatedQuotations = safeArray(updatedOrder?.trafficQuotations);
      const updatedRequiredVehicleCount = updatedRequirements.reduce(
        (total, requirement) => {
          const quantity = Number(
            requirement?.quantity ??
              requirement?.vehicleQuantity ??
              requirement?.requiredQuantity ??
              requirement?.noOfVehicles ??
              requirement?.numberOfVehicles ??
              0,
          );
          return (
            total + (Number.isFinite(quantity) && quantity > 0 ? quantity : 0)
          );
        },
        0,
      );
      const updatedApprovedVehicleCount = updatedApprovedConfirmations.reduce(
        (total, confirmation) => {
          const confirmationQuotationId = String(
            confirmation?.quotationId || confirmation?.trafficQuotationId || "",
          ).trim();
          const quotation = updatedQuotations.find((quote) => {
            const quoteId = String(
              quote?.quotationId || quote?._id || quote?.id || "",
            ).trim();
            return (
              quoteId &&
              confirmationQuotationId &&
              quoteId === confirmationQuotationId
            );
          });
          if (!quotation) {
            return total;
          }
          const quantity = Number(
            quotation?.quantity ??
              quotation?.vehicleQuantity ??
              quotation?.approvedQuantity ??
              quotation?.allocatedQuantity ??
              1,
          );
          return (
            total + (Number.isFinite(quantity) && quantity > 0 ? quantity : 1)
          );
        },
        0,
      );
      const updatedVehicleApprovalCompleted =
        updatedRequiredVehicleCount > 0 &&
        updatedApprovedVehicleCount >= updatedRequiredVehicleCount;
      const hasAtLeastOneConfirmedTransporter = safeArray(
        updatedOrder?.vehicleConfirmations,
      ).some(
        (confirmation) =>
          String(confirmation?.status || "")
            .trim()
            .toLowerCase() === "approved",
      );
      if (isProjectMovement(updatedOrder)) {
        setActiveStepIndex(3);
      } else if (hasAtLeastOneConfirmedTransporter) {
        setActiveStepIndex(4);
      } else {
        setActiveStepIndex(3);
      }
    } catch (error) {
      const message = error.message || "Unable to save PO document.";
      setPoError(message);
      showToast(message, "error");
    } finally {
      setPoSaving(false);
    }
  };
  const submitProjectVehicleAllocationRequest = async () => {
    if (!workingOrder?._id) return;
    const requirements = safeArray(workingOrder?.vehicleRequirements);
    const activeStatuses = [
      "pending traffic",
      "pending management",
      "approved",
    ];
    const pendingBatch = requirements
      .map((requirement) => {
        const requirementId = requirement?.requirementId;
        const relatedRequests = safeArray(
          workingOrder?.projectVehicleAllocationRequests,
        ).filter(
          (item) =>
            item?.requirementId === requirementId &&
            activeStatuses.includes(
              String(item?.status || "")
                .trim()
                .toLowerCase(),
            ),
        );
        const alreadyRequested = relatedRequests.reduce(
          (sum, item) => sum + (Number(item?.requestedQuantity) || 0),
          0,
        );
        const remaining = Math.max(
          0,
          (Number(requirement?.quantity) || 0) - alreadyRequested,
        );
        const row = projectAllocationRows[requirementId] || {};
        const requestedQuantity = Number(row.requestedQuantity ?? 0);
        return {
          requirementId,
          requestedQuantity,
          setQty: Number(requirement.setQty || 0),
          vehicles: Array.from(
            {
              length: Math.max(
                0,
                Math.min(remaining, Math.floor(requestedQuantity) || 0),
              ),
            },
            (_, index) => row.vehicles?.[index] || {},
          ),
          remaining,
          vehicleLabel: requirement?.vehicleType || requirementId,
        };
      })
      .filter((row) => row.requestedQuantity > 0);

    if (!pendingBatch.length) {
      setProjectAllocationError(
        "Enter a request quantity for at least one vehicle requirement.",
      );
      return;
    }
    const invalidSetRow = pendingBatch.find(
      (row) => !Number.isSafeInteger(row.setQty) || row.setQty < 0,
    );
    if (invalidSetRow) {
      setProjectAllocationError(
        `${invalidSetRow.vehicleLabel}: Set Qty must be a non-negative whole number.`,
      );
      return;
    }
    const invalidRow = pendingBatch.find(
      (row) =>
        !row.requirementId ||
        !Number.isInteger(row.requestedQuantity) ||
        row.requestedQuantity < 1 ||
        row.requestedQuantity > row.remaining ||
        row.vehicles.some(
          (v) =>
            !v.origin?.trim() ||
            !v.destination?.trim() ||
            !v.placementDate ||
            (row.setQty > 0 &&
              (!Number.isInteger(v.setNumber) ||
                v.setNumber < 1 ||
                v.setNumber > row.setQty)),
        ),
    );
    if (invalidRow) {
      setProjectAllocationError(
        `${invalidRow.vehicleLabel}: enter a valid quantity (up to ${invalidRow.remaining}) and complete origin, destination, placement date and set selection (when applicable) for every vehicle.`,
      );
      return;
    }

    if (projectAllocationSaving) return;
    let latestOrder = workingOrder;
    let submittedCount = 0;
    const clearSubmittedRow = (requirementId) => {
      setProjectAllocationRows((previous) => {
        const next = { ...previous };
        delete next[requirementId];
        return next;
      });
    };
    const refreshSubmittedOrder = async () => {
      const response = await lifecycleApiFetch(
        `${TRIP_API_URL}/${workingOrder._id}`,
        {
          method: "GET",
          cache: "no-store",
          headers: { Accept: "application/json" },
        },
      );
      const payload = await response.json().catch(() => ({}));
      const fresh =
        payload?.data?.trip ||
        payload?.data?.order ||
        payload?.data ||
        payload?.trip ||
        payload?.order ||
        payload;
      if (!response.ok || !fresh?._id)
        throw new Error("Unable to refresh the saved order.");
      latestOrder = fresh;
      setLocalOrder(fresh);
    };
    try {
      setProjectAllocationSaving(true);
      setProjectAllocationError("");
      const batchId =
        globalThis.crypto?.randomUUID?.() ||
        `PB-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      for (const row of pendingBatch) {
        const response = await lifecycleApiFetch(
          `${TRIP_API_URL}/${workingOrder._id}/project-vehicle-allocation-requests`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({
              batchId,
              requirementId: row.requirementId,
              requestedQuantity: row.requestedQuantity,
              setQty: row.setQty,
              vehicles: row.vehicles.map((vehicle) => ({
                ...vehicle,
                setNumber: row.setQty ? vehicle.setNumber : null,
              })),
              customerRequiredDate: row.vehicles[0].placementDate,
              requestedBy: keyAccountActor(),
            }),
          },
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok)
          throw new Error(
            payload.message || `Unable to submit ${row.vehicleLabel}.`,
          );
        const updated =
          payload?.data?.trip ||
          payload?.data?.order ||
          payload?.data ||
          payload?.trip ||
          payload?.order ||
          payload;
        submittedCount += 1;
        clearSubmittedRow(row.requirementId);
        if (updated?._id) {
          latestOrder = updated;
          setLocalOrder(updated);
        } else {
          await refreshSubmittedOrder();
        }
      }
      await refreshSubmittedOrder();
      if (latestOrder?._id) {
        setLocalOrder(latestOrder);
        onOrderUpdated?.(latestOrder);
      }
      setProjectAllocationRows({});
      showToast(
        `${submittedCount} vehicle requirement${submittedCount === 1 ? "" : "s"} submitted to Traffic successfully.`,
        "success",
      );
    } catch (error) {
      if (submittedCount > 0) {
        try {
          await refreshSubmittedOrder();
        } catch (refreshError) {
          console.error(refreshError);
        }
        onOrderUpdated?.(latestOrder);
      }
      const message =
        submittedCount > 0
          ? `${submittedCount} requirement(s) saved. ${error.message || "Unable to finish submission."} Check remaining quantities before retrying.`
          : error.message || "Unable to submit vehicle allocation requests.";
      setProjectAllocationError(message);
      showToast(message, "error");
    } finally {
      setProjectAllocationSaving(false);
    }
  };
  const placeOrder = async () => {
    if (!order?._id) {
      const message = "Order ID is missing.";
      setPlaceOrderError(message);
      showToast(message, "error");
      return;
    }
    const orderApproved =
      String(order?.orderApproval?.status || "")
        .trim()
        .toLowerCase() === "approved";
    if (!orderApproved) {
      const message =
        "Order approval must be completed before placing the order.";
      setPlaceOrderError(message);
      showToast(message, "warning");
      return;
    }
    // Place Order is allowed once at least ONE transporter is confirmed.
    // Actual vehicle allocation happens later in Tracking.
    const confirmedTransporterCount = safeArray(
      order?.vehicleConfirmations,
    ).filter(
      (confirmation) =>
        String(confirmation?.status || "")
          .trim()
          .toLowerCase() === "approved",
    ).length;
    if (confirmedTransporterCount < 1) {
      const message =
        "Confirm at least one transporter before placing the order.";
      setPlaceOrderError(message);
      showToast(message, "warning");
      return;
    }
    if (hasPendingTransportReplacement(order)) {
      const message =
        "Transport replacement approval is pending. Complete the replacement approval before placing the order.";
      setPlaceOrderError(message);
      showToast(message, "warning");
      return;
    }
    /*
     * IMPORTANT:
     * Place Order requires at least one confirmed transporter.
     * All remaining transporter confirmations may be completed later.
     * Actual vehicle allocation happens after Order Placed, in Tracking.
     */
    try {
      setPlaceOrderSaving(true);
      setPlaceOrderError("");
      setPlaceOrderMessage("");
      const placedBy = keyAccountActor();
      const body = {
        ...(isIntercartingMovement(order)
          ? { stage: "Order Placed" }
          : { stage: "Tracking", status: "Tracking" }),
        orderPlaced: {
          status: "Completed",
          placedAt: new Date().toISOString(),
          placedBy,
        },
      };
      // Prefer a dedicated order-placement endpoint when available.
      let response = await lifecycleApiFetch(
        `${TRIP_API_URL}/${order._id}/order-placed`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        },
      );
      // Backward-compatible fallback for projects using the generic updateTrip route.
      if (response.status === 404) {
        response = await lifecycleApiFetch(`${TRIP_API_URL}/${order._id}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        });
      }
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.message || "Unable to place the order.");
      }
      const updatedOrder =
        payload?.data || payload?.trip || payload?.order || payload;
      // Keep this modal synced with the fresh backend response.
      setLocalOrder(updatedOrder);
      const successMessage = isIntercartingMovement(order)
        ? "Order placed successfully. Available on the Intercarting Orders page."
        : "Order placed successfully. The trip is now in Tracking.";
      setPlaceOrderMessage(successMessage);
      showToast(successMessage, "success");
      if (typeof onOrderUpdated === "function") {
        onOrderUpdated(updatedOrder);
      }
      setActiveStepIndex(
        isIntercartingMovement(order) ? 4 : isProjectMovement(order) ? 6 : 5,
      );
    } catch (error) {
      const message = error.message || "Unable to place the order.";
      setPlaceOrderError(message);
      showToast(message, "error");
    } finally {
      setPlaceOrderSaving(false);
    }
  };
  const saveOrderFinalization = async (requestApproval = false) => {
    if (!order?._id) {
      const message = "Order ID is missing.";
      setFinalizationError(message);
      showToast(message, "error");
      return;
    }
    if (isPerVehicleAmountOrder && !lineAmountsReady) {
      const message =
        "Wait for Approval Management to enter and send an amount for every vehicle before entering rates or requesting approval.";
      setFinalizationError(message);
      showToast(message, "warning");
      return;
    }
    if (isPerVehicleAmountOrder) {
      if (!lineVehicleAmountsComplete || lineVehicleFinalTotal <= 0) {
        const message =
          "Enter a valid amount for every vehicle. Final Rate is calculated automatically.";
        setFinalizationError(message);
        showToast(message, "warning");
        return;
      }
    }
    if (requestApproval) {
      const quotedRate = String(
        getManagementQuotedRate(workingOrder) ??
          finalizationForm.quotedRate ??
          "",
      ).trim();
      const finalRate = String(effectiveFinalRate ?? "").trim();
      const commercialTerms = String(
        finalizationForm.commercialTerms ?? "",
      ).trim();
      const deliveryCommitments = String(
        finalizationForm.deliveryCommitments ?? "",
      ).trim();
      if (
        !quotedRate ||
        !finalRate ||
        !commercialTerms ||
        !deliveryCommitments
      ) {
        const message =
          "Complete Quoted Rate, Final Rate, Commercial Terms & Payment SLAs, and Delivery Commitments & Transit SLAs before requesting approval.";
        setFinalizationError(message);
        showToast(message, "warning");
        return;
      }
    }
    setFinalizationSaving(true);
    setFinalizationMessage("");
    setFinalizationError("");
    try {
      const response = await lifecycleApiFetch(
        `${TRIP_API_URL}/${order._id}/order-finalization`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            quotedRate:
              getManagementQuotedRate(workingOrder) ??
              finalizationForm.quotedRate,
            finalRate: effectiveFinalRate,
            commercialTerms: finalizationForm.commercialTerms,
            deliveryCommitments: finalizationForm.deliveryCommitments,
            clientConfirmationNotes: finalizationForm.clientConfirmationNotes,
            ...(isPerVehicleAmountOrder &&
            getManagementQuotedRate(workingOrder) !== null
              ? {
                  vehicleFinalAmounts: requirements.map((vehicle, index) => ({
                    requirementId: vehicle.requirementId,
                    amount: Number(
                      lineFinalVehicleAmounts[
                        vehicle.requirementId || String(index)
                      ],
                    ),
                  })),
                }
              : {}),
            updatedBy: keyAccountActor(),
            requestApproval,
          }),
        },
      );
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(
          payload?.message || "Unable to save order finalization.",
        );
      }
      const updatedOrder =
        payload?.data || payload?.trip || payload?.order || payload;
      // Use the fresh backend response immediately. This makes
      // the saved fields read-only without closing the modal.
      setLocalOrder(updatedOrder);
      const successMessage = requestApproval
        ? "Order finalization saved and sent for approval."
        : "Order finalization saved successfully.";
      setFinalizationMessage(successMessage);
      showToast(successMessage, "success");
      if (requestApproval) {
        setApprovalRequested(true);
      }
      if (typeof onOrderUpdated === "function") {
        onOrderUpdated(updatedOrder);
      }
    } catch (error) {
      const message = error.message || "Unable to save order finalization.";
      setFinalizationError(message);
      showToast(message, "error");
    } finally {
      setFinalizationSaving(false);
    }
  };
  const handleStepClick = (index) => {
    if (!canViewLifecycleStep(lifecycle[index]?.key)) return;
    if (isIntercartingMovement(order) && index === 5) return;
    // Trip Complete can never be opened from a stale backend stage/status.
    // It is available only when buildLifecycle() has independently validated
    // every prerequisite and every required vehicle unloading.
    if (
      index === (isProjectMovement(order) ? 8 : 7) &&
      String(
        lifecycle.find((step) => step.key === "trip-complete")?.status || "",
      )
        .trim()
        .toLowerCase() !== "completed"
    ) {
      return;
    }
    const orderApproved =
      String(order?.orderApproval?.status || "")
        .trim()
        .toLowerCase() === "approved";
    const orderPlacedCompleted =
      String(order?.orderPlaced?.status || "")
        .trim()
        .toLowerCase() === "completed" ||
      String(order?.stage || "")
        .trim()
        .toLowerCase() === "tracking" ||
      currentLifecycleIndex >= (isProjectMovement(order) ? 6 : 5);
    const canOpenOptionalOrOrderPlaced =
      orderApproved &&
      (index === 2 ||
        index === 3 ||
        index === 4 ||
        (isProjectMovement(order) && index === 5));
    const canOpenTracking =
      orderPlacedCompleted &&
      (index === (isProjectMovement(order) ? 6 : 5) ||
        index === (isProjectMovement(order) ? 7 : 6));
    if (
      index <= currentLifecycleIndex ||
      canOpenOptionalOrOrderPlaced ||
      canOpenTracking
    ) {
      setActiveStepIndex(index);
    }
  };
  /* Derived order collections used by lifecycle logic */
  const requirements =
    editOpen && !editRequirementsLocked
      ? safeArray(editForm.vehicleRequirements)
      : safeArray(order?.vehicleRequirements);
  const craneRequestWeight =
    order?.weight ??
    requirements.find((requirement) => Number(requirement?.weight) > 0)?.weight;
  // Keep ALL confirmations because Vendor Finalization needs to match
  // every quotation with its Approved / Rejected / Pending confirmation.
  const confirmations = safeArray(order?.vehicleConfirmations);
  const approvedConfirmations = confirmations.filter(
    (confirmation) =>
      String(confirmation?.status || "")
        .trim()
        .toLowerCase() === "approved",
  );
  const allocations = safeArray(order?.allocatedVehicles).filter(
    isCurrentTrackingAllocation,
  );
  // Traffic quotations used by Vendor Finalization.
  const quotations = safeArray(order?.trafficQuotations);
  // Transport replacement requests used by Vendor Finalization history.
  const replacementRequests = safeArray(order?.transportReplacementRequests);
  const normalizeText = (value) => String(value ?? "").trim();
  const normalizeLower = (value) => normalizeText(value).toLowerCase();
  const getReplacementRequirementKey = (item) =>
    normalizeText(
      item?.requirementId ||
        item?.vehicleRequirementId ||
        item?.requirement?.requirementId ||
        item?.requirement?.id ||
        item?.requirement?._id ||
        "",
    );
  const getReplacementRequestsForRequirement = (requirementId) =>
    replacementRequests
      .filter(
        (item) =>
          getReplacementRequirementKey(item) === normalizeText(requirementId),
      )
      .sort((a, b) => {
        const aDate = new Date(
          a?.requestedAt || a?.createdAt || a?.updatedAt || 0,
        ).getTime();
        const bDate = new Date(
          b?.requestedAt || b?.createdAt || b?.updatedAt || 0,
        ).getTime();
        return aDate - bDate;
      });
  const findConfirmationForRequirement = (requirementId) => {
    const requirementKey = normalizeText(requirementId);
    const matches = confirmations.filter(
      (confirmation) =>
        normalizeText(
          confirmation?.requirementId || confirmation?.vehicleRequirementId,
        ) === requirementKey,
    );
    if (!matches.length) {
      return null;
    }
    const approved = [...matches]
      .reverse()
      .find(
        (confirmation) => normalizeLower(confirmation?.status) === "approved",
      );
    return approved || matches[matches.length - 1];
  };
  const findQuotationForConfirmation = (confirmation, requirementId) => {
    if (!confirmation) {
      return null;
    }
    const confirmationQuotationId = normalizeText(
      confirmation?.quotationId || confirmation?.trafficQuotationId,
    );
    const directMatch = quotations.find(
      (quotation) =>
        normalizeText(
          quotation?.quotationId ||
            quotation?.trafficQuotationId ||
            quotation?._id ||
            quotation?.id,
        ) === confirmationQuotationId,
    );
    if (directMatch) {
      return directMatch;
    }
    return (
      quotations.find(
        (quotation) =>
          normalizeText(
            quotation?.requirementId || quotation?.vehicleRequirementId,
          ) === normalizeText(requirementId) &&
          normalizeLower(quotation?.status) !== "rejected",
      ) || null
    );
  };
  const getReplacementOldTransporter = (item, fallback = "—") =>
    normalizeText(
      item?.previousTransporter ||
        item?.previousTransportName ||
        item?.oldTransporter ||
        item?.oldTransportName ||
        item?.currentTransporter ||
        item?.currentTransportName ||
        item?.fromTransporter ||
        item?.fromTransportName,
    ) || fallback;
  const getReplacementNewTransporter = (item) =>
    normalizeText(
      item?.proposedTransporter ||
        item?.proposedTransportName ||
        item?.replacementTransporter ||
        item?.replacementTransportName ||
        item?.newTransporter ||
        item?.newTransportName ||
        item?.selectedTransporter ||
        item?.selectedTransport ||
        item?.toTransporter ||
        item?.toTransportName,
    ) || "—";
  const getReplacementOldAmount = (item, fallback) => {
    const value =
      item?.previousAmount ??
      item?.oldAmount ??
      item?.previousQuotedAmount ??
      item?.currentAmount ??
      item?.fromAmount ??
      fallback;
    return value;
  };
  const getReplacementNewAmount = (item) =>
    item?.proposedAmount ??
    item?.replacementAmount ??
    item?.newAmount ??
    item?.quotedAmount ??
    item?.approvedAmount ??
    item?.selectedAmount ??
    item?.toAmount ??
    null;
  const getVehicleVendorStatus = (requirementId, confirmation) => {
    const history = getReplacementRequestsForRequirement(requirementId);
    const latestReplacement =
      history.length > 0 ? history[history.length - 1] : null;
    const replacementStatus = normalizeLower(latestReplacement?.status);
    if (replacementStatus === "pending") {
      return {
        label: "Replacement Pending",
        className: "replacement-pending",
      };
    }
    if (
      replacementStatus === "approved" ||
      replacementStatus === "completed" ||
      replacementStatus === "replaced"
    ) {
      return {
        label: "Replaced",
        className: "replaced",
      };
    }
    if (normalizeLower(confirmation?.status) === "approved") {
      return {
        label: "Approved",
        className: "approved",
      };
    }
    return {
      label: "Approval Pending",
      className: "approval-pending",
    };
  };
  // IMPORTANT:
  // Total order quantity is still the original enquiry requirement quantity.
  const totalRequiredVehicles = requirements.reduce(
    (total, requirement) =>
      total +
      Math.max(
        Number(
          requirement?.quantity ??
            requirement?.vehicleQuantity ??
            requirement?.requiredQuantity ??
            requirement?.noOfVehicles ??
            requirement?.numberOfVehicles ??
            0,
        ) || 0,
        0,
      ),
    0,
  );
  /*
   * QUOTATION VEHICLE STATUS
   * Pending here means vehicles whose requirement quantity is not yet
   * covered by an APPROVED vehicle confirmation/quotation.
   */
  const getRequirementQuantity = (requirement) => {
    const value =
      requirement?.quantity ??
      requirement?.vehicleQuantity ??
      requirement?.requiredQuantity ??
      requirement?.noOfVehicles ??
      requirement?.numberOfVehicles ??
      1;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  };
  const getRequirementKey = (item) =>
    String(
      item?.requirementId ||
        item?.vehicleRequirementId ||
        item?.requirement?.id ||
        item?.requirement?._id ||
        item?.id ||
        item?._id ||
        "",
    ).trim();
  const getQuotationKey = (item) =>
    String(
      item?.quotationId ||
        item?.trafficQuotationId ||
        item?._id ||
        item?.id ||
        "",
    ).trim();
  const getApprovedQuotationQuantity = (confirmation) => {
    const status = String(confirmation?.status || "")
      .trim()
      .toLowerCase();
    if (status !== "approved") {
      return 0;
    }
    const confirmationQuotationKey = getQuotationKey(confirmation);
    const quotation = quotations.find((quote) => {
      const quoteKey = getQuotationKey(quote);
      if (
        quoteKey &&
        confirmationQuotationKey &&
        quoteKey === confirmationQuotationKey
      ) {
        return true;
      }
      return (
        getRequirementKey(quote) &&
        getRequirementKey(quote) === getRequirementKey(confirmation) &&
        String(quote?.transporter || "")
          .trim()
          .toLowerCase() ===
          String(
            confirmation?.transporter || confirmation?.transportProvider || "",
          )
            .trim()
            .toLowerCase()
      );
    });
    if (!quotation) {
      return 0;
    }
    const quantity = Number(
      quotation?.quantity ??
        quotation?.vehicleQuantity ??
        quotation?.approvedQuantity ??
        quotation?.allocatedQuantity ??
        1,
    );
    return Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
  };
  const approvedQuotationVehicleCount = isProjectMovement(order)
    ? getLifecycleProjectConfirmed(order)
    : approvedConfirmations.reduce(
        (total, confirmation) =>
          total + getApprovedQuotationQuantity(confirmation),
        0,
      );
  const quotationPendingVehicleCount = Math.max(
    (isProjectMovement(order)
      ? getLifecycleProjectRequired(order)
      : totalRequiredVehicles) - approvedQuotationVehicleCount,
    0,
  );
  /*
   * TRACKING CAPACITY
   * Tracking must use only Approved confirmation + Approved quotation quantity.
   * Unconfirmed requirement quantity must never become allocatable.
   */
  const approvedTrackingRows = approvedConfirmations
    .map((confirmation) => {
      const confirmationQuotationKey = getQuotationKey(confirmation);
      const quotation = quotations.find(
        (quote) =>
          getQuotationKey(quote) &&
          getQuotationKey(quote) === confirmationQuotationKey,
      );
      if (!quotation) {
        return null;
      }
      const approvedQuantity = Number(
        quotation?.quantity ??
          quotation?.vehicleQuantity ??
          quotation?.approvedQuantity ??
          quotation?.allocatedQuantity ??
          0,
      );
      if (!Number.isFinite(approvedQuantity) || approvedQuantity <= 0) {
        return null;
      }
      return {
        confirmation,
        quotation,
        requirementId:
          confirmation?.requirementId || quotation?.requirementId || "",
        approvedQuantity,
      };
    })
    .filter(Boolean);
  const approvedTrackingVehicleCount = approvedTrackingRows.reduce(
    (total, item) => total + item.approvedQuantity,
    0,
  );
  // Archived vehicles remain in saved history, never in current allocations.
  const validTrackingAllocations = buildCurrentTrackingAllocations(
    allocations,
    approvedTrackingRows,
  );
  const totalAllocatedVehicles = validTrackingAllocations.length;
  const pendingVehicleCount = Math.max(
    approvedTrackingVehicleCount - totalAllocatedVehicles,
    0,
  );
  /*
   * Requirement-wise allocation count.
   * Used by the Tracking pending table so a requirement with quantity 2
   * correctly becomes 0 / 2, 1 / 2, then 2 / 2.
   */
  const getAllocatedQuantityForRequirement = (requirementId) => {
    const key = String(requirementId || "").trim();
    return validTrackingAllocations.filter(
      (allocation) =>
        String(
          allocation?.requirementId || allocation?.vehicleRequirementId || "",
        ).trim() === key,
    ).length;
  };
  /* =========================================================
     VEHICLE APPROVAL COMPLETED
     Every vehicle requirement must have one approved
     transporter quotation. Rejected balance quotations
     do not block Vendor Finalization.
  ========================================================= */
  const vehicleApprovalCompleted = isProjectMovement(order)
    ? getLifecycleProjectRequired(order) > 0 &&
      getLifecycleProjectConfirmed(order) >=
        getLifecycleProjectRequired(order) &&
      !hasPendingTransportReplacement(order)
    : totalRequiredVehicles > 0 &&
      approvedQuotationVehicleCount >= totalRequiredVehicles;
  const displayCurrentStage = (() => {
    const shift = isProjectMovement(order) ? 1 : 0;
    if (isProjectMovement(order))
      return lifecycle?.[currentLifecycleIndex]?.title || "Enquiry Details";
    if (currentLifecycleIndex >= 7 + shift) return "Trip Complete";
    if (currentLifecycleIndex >= 6 + shift) return "Invoice & Payment";
    if (currentLifecycleIndex >= 5 + shift) return "Tracking";
    if (currentLifecycleIndex >= 4 + shift) return "Order Placed";
    return (
      lifecycle?.[currentLifecycleIndex]?.title ||
      order?.stage ||
      "Enquiry Details"
    );
  })();
  return (
    <div
      className={pageMode ? "kam-lifecycle-page" : "kam-workflow-modal-overlay"}
      role="presentation"
      onMouseDown={pageMode ? undefined : requestLifecycleClose}
    >
      <section
        className={`kam-workflow-modal ${pageMode ? "kam-workflow-page" : ""} ${completedDisplayedOrder ? "kam-trip-readonly" : ""}`}
        role={pageMode ? "region" : "dialog"}
        aria-modal={pageMode ? undefined : true}
        aria-label={`Order lifecycle ${order.tripId || ""}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {/* =================================================
            TOOLBAR
        ================================================= */}
        <div className="kam-detail-toolbar">
          <div className="kam-modal-toolbar-left">
            <button
              type="button"
              className="kam-back-btn"
              onClick={requestLifecycleClose}
              aria-label="Back"
            >
              {pageMode ? "← Back" : "←"}
            </button>
            <div className="kam-modal-heading">
              <span>ORDER LIFECYCLE</span>
              <strong>{order.customer || "—"}</strong>
            </div>
          </div>
          <div className="kam-modal-toolbar-right">
            <div className="kam-detail-meta">
              <span>{order.movementType || "—"}</span>
              <strong>{order.tripId || "—"}</strong>
            </div>
            {!pageMode && (
              <button
                type="button"
                className="kam-workflow-close"
                onClick={requestLifecycleClose}
                aria-label="Close"
              >
                ×
              </button>
            )}
          </div>
        </div>
        {/* =================================================
            LIFECYCLE STEPPER
        ================================================= */}
        <div
          className="kam-top-lifecycle"
          role="navigation"
          aria-label="Order lifecycle progress"
        >
          <div className="kam-top-lifecycle-track">
            {lifecycle.map((step, index) => {
              if (!canViewLifecycleStep(step.key)) return null;
              if (isIntercartingMovement(order) && step.key === "tracking")
                return null;
              const statusClass = getStatusClass(step.status);
              const rejected = statusClass === "rejected";
              const optionalPending =
                (step.key === "po-document" ||
                  step.key === "vendor-finalization" ||
                  (step.key === "vehicle-allocation-request" &&
                    isProjectMovement(order))) &&
                statusClass === "pending" &&
                String(order?.orderApproval?.status || "")
                  .trim()
                  .toLowerCase() === "approved";
              const isCurrent = index === activeStepIndex;
              // A step is completed only when its own calculated lifecycle
              // status says Completed/Approved. Never mark earlier steps complete
              // only because a later page was selected or because MongoDB contains
              // a stale stage value.
              const completed =
                !rejected && !optionalPending && statusClass === "approved";
              return (
                <React.Fragment key={step.key}>
                  {index > 0 && (
                    <span
                      className={`kam-top-step-line ${
                        lifecycle.slice(0, index).every(
                          (previousStep) =>
                            String(previousStep?.status || "")
                              .trim()
                              .toLowerCase() === "completed",
                        )
                          ? "completed"
                          : ""
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => handleStepClick(index)}
                    disabled={(() => {
                      const tripCompleteValidated =
                        String(
                          lifecycle.find((item) => item.key === "trip-complete")
                            ?.status || "",
                        )
                          .trim()
                          .toLowerCase() === "completed";
                      if (
                        index === (isProjectMovement(order) ? 8 : 7) &&
                        !tripCompleteValidated
                      ) {
                        return true;
                      }
                      const orderApproved =
                        String(order?.orderApproval?.status || "")
                          .trim()
                          .toLowerCase() === "approved";
                      const orderPlacedCompleted =
                        String(order?.orderPlaced?.status || "")
                          .trim()
                          .toLowerCase() === "completed" ||
                        String(order?.stage || "")
                          .trim()
                          .toLowerCase() === "tracking" ||
                        currentLifecycleIndex >=
                          (isProjectMovement(order) ? 6 : 5);
                      const canOpenOptionalOrOrderPlaced =
                        orderApproved &&
                        (index === 2 ||
                          index === 3 ||
                          index === 4 ||
                          (isProjectMovement(order) && index === 5));
                      const canOpenTracking =
                        orderPlacedCompleted &&
                        (index === (isProjectMovement(order) ? 6 : 5) ||
                          index === (isProjectMovement(order) ? 7 : 6));
                      return !(
                        index <= currentLifecycleIndex ||
                        canOpenOptionalOrOrderPlaced ||
                        canOpenTracking
                      );
                    })()}
                    className={[
                      "kam-top-step",
                      completed ? "completed" : "",
                      isCurrent ? "active" : "",
                      rejected ? "rejected" : "",
                      optionalPending ? "warning" : "",
                      activeStepIndex === index ? "selected" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    aria-current={isCurrent ? "step" : undefined}
                    aria-pressed={activeStepIndex === index}
                    title={`${step.title}: ${step.status}`}
                  >
                    <span className="kam-top-step-marker">
                      {completed ? (
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            d="M5 12.5 9.2 17 19 7"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      ) : rejected || optionalPending ? (
                        "!"
                      ) : (
                        index + 1
                      )}
                    </span>
                    <span className="kam-top-step-text">{step.title}</span>
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </div>
        {/* =================================================
            CONTENT
        ================================================= */}
        <div
          className="kam-workflow-content"
          hidden={!canViewLifecycleStep(lifecycle[activeStepIndex]?.key)}
        >
          {editOpen && editError && (
            <p className="kam-inline-edit-error" role="alert">
              {editError}
            </p>
          )}
          {/* =================================================
              COMMON DATA
              READ ONLY
              NOT SHOWN IN ENQUIRY
          ================================================= */}
          {activeStepIndex > 0 && (
            <>
              <CommonStepDetails
                order={order}
                totalRequiredVehicles={totalRequiredVehicles}
              />
              <LifecycleActorDetails order={order} stepKey={lifecycle[activeStepIndex]?.key} />
            </>
          )}
          {/* =================================================
              ENQUIRY
              EVERYTHING READ ONLY
          ================================================= */}
          {activeStepIndex === 0 && (
            <div className="kam-step-page kam-step-page-order-summary">
              <section className="kam-client-enquiry-section">
                <div className="kam-client-enquiry-heading kam-professional-order-heading">
                  <div className="kam-order-title-block">
                    <span className="kam-order-eyebrow">ORDER OVERVIEW</span>
                    <div className="kam-order-title-row">
                      <h2>{order.tripId || "—"}</h2>
                      <span className="kam-order-readonly-badge">
                        {editOpen ? "EDITING" : "READ ONLY"}
                      </span>
                    </div>
                  </div>
                </div>
                {isProjectOrder ? (
                  <ProjectOverviewDetails
                    order={order}
                    enquiry
                    editing={editOpen}
                    editForm={editForm}
                    editRequirementsLocked={editRequirementsLocked}
                    onEdit={(key, value) =>
                      setEditForm((previous) => ({ ...previous, [key]: value }))
                    }
                  />
                ) : isLineOrder ? (
                  <CommonStepDetails
                    order={order}
                    totalRequiredVehicles={totalRequiredVehicles}
                    editing={editOpen}
                    editForm={editForm}
                    onEdit={(key, value) =>
                      setEditForm((previous) => ({ ...previous, [key]: value }))
                    }
                  />
                ) : (
                  <div
                    className="kam-client-trip-grid"
                    style={
                      isCraneOrder
                        ? {
                            display: "grid",
                            gridTemplateColumns: "repeat(6, minmax(0, 1fr))",
                          }
                        : undefined
                    }
                  >
                    <ReadOnlyField
                      label="Customer"
                      editing={editOpen}
                      fieldKey="customer"
                      inputValue={editForm.customer}
                      onEdit={(key, value) =>
                        setEditForm((prev) => ({ ...prev, [key]: value }))
                      }
                      value={order.customer}
                    />
                    <ReadOnlyField
                      label="Contact Person"
                      editing={editOpen}
                      fieldKey="contactPerson"
                      inputValue={editForm.contactPerson}
                      onEdit={(key, value) =>
                        setEditForm((prev) => ({ ...prev, [key]: value }))
                      }
                      value={order.contactPerson}
                    />
                    <ReadOnlyField
                      label="Contact Number"
                      editing={editOpen}
                      fieldKey="contactNumber"
                      inputValue={editForm.contactNumber}
                      onEdit={(key, value) =>
                        setEditForm((prev) => ({ ...prev, [key]: value }))
                      }
                      value={order.contactNumber}
                    />
                    <ReadOnlyField
                      label="Email"
                      editing={editOpen}
                      fieldKey="email"
                      inputValue={editForm.email}
                      onEdit={(key, value) =>
                        setEditForm((prev) => ({ ...prev, [key]: value }))
                      }
                      value={order.email}
                    />
                    {!isIntercartingEdit && !isProjectOrder && (
                      <ReadOnlyField
                        label="Material Type"
                        editing={editOpen}
                        fieldKey="materialType"
                        inputValue={editForm.materialType}
                        onEdit={(key, value) =>
                          setEditForm((prev) => ({ ...prev, [key]: value }))
                        }
                        value={order.materialType}
                      />
                    )}
                    {!isCraneOrder && (
                      <ReadOnlyField
                        label="Total Vehicles"
                        editing={false}
                        fieldKey="totalVehicles"
                        inputValue={editForm.totalVehicles}
                        onEdit={(key, value) =>
                          setEditForm((prev) => ({ ...prev, [key]: value }))
                        }
                        value={
                          editOpen && !editRequirementsLocked
                            ? editForm.totalVehicles
                            : order.totalVehicles
                        }
                        suffix={
                          order.totalVehicles !== "" &&
                          order.totalVehicles !== null &&
                          order.totalVehicles !== undefined
                            ? " NOS"
                            : ""
                        }
                      />
                    )}
                    {isCraneOrder && (
                      <ReadOnlyField
                        label="Weight in Tons"
                        editing={editOpen}
                        fieldKey="weight"
                        inputValue={editForm.weight}
                        onEdit={(key, value) =>
                          setEditForm((prev) => ({ ...prev, [key]: value }))
                        }
                        value={craneRequestWeight}
                        suffix={craneRequestWeight != null ? " TON" : ""}
                      />
                    )}
                    {!isIntercartingEdit && !isProjectOrder && (
                      <ReadOnlyField
                        label="Origin"
                        editing={editOpen}
                        fieldKey="origin"
                        inputValue={editForm.origin}
                        onEdit={(key, value) =>
                          setEditForm((prev) => ({ ...prev, [key]: value }))
                        }
                        value={order.origin}
                      />
                    )}
                    {isCraneOrder && (
                      <ReadOnlyField
                        label="Origin Pincode"
                        value={order.originPincode || "—"}
                      />
                    )}
                    {!isIntercartingEdit && !isProjectOrder && (
                      <ReadOnlyField
                        label="Destination"
                        editing={editOpen}
                        fieldKey="destination"
                        inputValue={editForm.destination}
                        onEdit={(key, value) =>
                          setEditForm((prev) => ({ ...prev, [key]: value }))
                        }
                        value={order.destination}
                      />
                    )}
                    {isCraneOrder && (
                      <ReadOnlyField
                        label="Destination Pincode"
                        value={order.destinationPincode || "—"}
                      />
                    )}
                    {!isIntercartingEdit && !isProjectOrder && (
                      <ReadOnlyField
                        label="Distance"
                        editing={editOpen}
                        fieldKey="distance"
                        inputValue={editForm.distance}
                        onEdit={(key, value) =>
                          setEditForm((prev) => ({ ...prev, [key]: value }))
                        }
                        value={order.distance}
                        suffix={
                          order.distance !== "" &&
                          order.distance !== null &&
                          order.distance !== undefined
                            ? " KM"
                            : ""
                        }
                      />
                    )}
                    <ReadOnlyField
                      label="Enquiry Date"
                      editing={editOpen}
                      fieldKey="enquiryDate"
                      inputValue={editForm.enquiryDate}
                      onEdit={(key, value) =>
                        setEditForm((prev) => ({ ...prev, [key]: value }))
                      }
                      value={formatDate(order.enquiryDate)}
                    />
                    {!isProjectOrder && !isCraneOrder && (
                      <ReadOnlyField
                        label="Placement Date"
                        editing={editOpen}
                        fieldKey="placementDate"
                        inputValue={editForm.placementDate}
                        onEdit={(key, value) =>
                          setEditForm((prev) => ({ ...prev, [key]: value }))
                        }
                        value={formatDate(order.placementDate)}
                      />
                    )}
                    {!isCraneOrder && order.siteLocation && (
                      <ReadOnlyField
                        label="Site Location"
                        value={order.siteLocation}
                      />
                    )}
                    {!isCraneOrder && order.period && (
                      <ReadOnlyField label="Period" value={order.period} />
                    )}
                    {!isCraneOrder && order.dieselScope && (
                      <ReadOnlyField
                        label="Diesel Scope"
                        value={order.dieselScope}
                      />
                    )}
                  </div>
                )}
                <LifecycleActorDetails order={order} stepKey="enquiry-details" />
                {(order.remark || editOpen) && (
                  <div className="kam-professional-remark">
                    <div
                      className="kam-professional-remark-icon"
                      aria-hidden="true"
                    >
                      <svg viewBox="0 0 24 24">
                        <path
                          d="M5 4.5h14A1.5 1.5 0 0 1 20.5 6v9A1.5 1.5 0 0 1 19 16.5h-7.2L7 20v-3.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5Z"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M7.5 9h9M7.5 12.5h6"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                    <div className="kam-professional-remark-copy">
                      <span>ADDITIONAL INFORMATION</span>
                      <strong>Remarks</strong>
                      <p>
                        {editOpen ? (
                          <textarea
                            disabled={
                              !canKeyAccount("lifecycle.edit") ||
                              !canKeyAccount("orders.edit")
                            }
                            className="kam-original-edit-textarea"
                            value={editForm.remark ?? ""}
                            onChange={(e) =>
                              setEditForm((prev) => ({
                                ...prev,
                                remark: e.target.value,
                              }))
                            }
                          />
                        ) : (
                          order.remark
                        )}
                      </p>
                    </div>
                  </div>
                )}
                {isCraneOrder && (
                  <div className="kam-crane-document-card">
                    <span>SUPPORTING DOCUMENT</span>
                    <CraneDocumentActions order={order} />
                  </div>
                )}
                {isCraneOrder && (
                  <div className="kam-crane-enquiry-amounts">
                    <div className="kam-crane-enquiry-amounts-head">
                      <div>
                        <span>APPROVAL MANAGEMENT &amp; KEY ACCOUNT</span>
                        <strong>Quoted Amounts</strong>
                      </div>
                      <b
                        className={
                          order.enquiryApproval?.status === "Sent"
                            ? "sent"
                            : "pending"
                        }
                      >
                        {order.enquiryApproval?.status === "Sent"
                          ? "Received"
                          : "Awaiting Amount"}
                      </b>
                    </div>
                    {order.enquiryApproval?.status === "Sent" ? (
                      <>
                        <div className="kam-crane-enquiry-amount-list">
                          {requirements.map((requirement, index) => (
                            <div
                              className="kam-crane-enquiry-amount-row"
                              key={requirement.requirementId || index}
                            >
                              <span>Crane requirement {index + 1}</span>
                              <div>
                                <small>Quoted</small>
                                <strong>
                                  {formatAmount(requirement.approvalAmount)}
                                </strong>
                              </div>
                            </div>
                          ))}
                        </div>
                        {requirements.length > 1 && (
                          <div className="kam-crane-enquiry-amount-total">
                            <span>Total amounts</span>
                            <div>
                              <span>
                                Quoted{" "}
                                <strong>
                                  {formatAmount(
                                    order.enquiryApproval.totalAmount,
                                  )}
                                </strong>
                              </span>
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      <p>
                        Approval Management will enter and send the quote here.
                      </p>
                    )}
                  </div>
                )}
              </section>
            </div>
          )}
          {/* =================================================
              VEHICLE REQUIREMENTS
              ENQUIRY READ ONLY
          ================================================= */}
          {activeStepIndex === 0 && !isCraneOrder && (
            <div className="kam-step-page kam-step-page-vehicle-requirements">
              <section className="kam-client-vehicle-section">
                <SectionHeading
                  title="Vehicle Requirements"
                  description="Vehicle requirements entered during New Trip Creation."
                  count={requirements.length}
                  action={
                    editOpen && !editRequirementsLocked ? (
                      <KeyAccountPermission permission="orders.edit">
                        <button
                          type="button"
                          onClick={addEnquiryVehicle}
                          style={{
                            border: "1px solid #b9dedb",
                            borderRadius: 7,
                            background: "#eefaf8",
                            color: "#087e77",
                            padding: "7px 11px",
                            fontSize: 11,
                            fontWeight: 750,
                            whiteSpace: "nowrap",
                            cursor: "pointer",
                          }}
                        >
                          + Add Vehicle
                        </button>
                      </KeyAccountPermission>
                    ) : null
                  }
                />
                {requirements.length > 0 ? (
                  isLineOrder ? (
                    editOpen && !editRequirementsLocked ? (
                      <div className="kam-line-create-style-wrap">
                        <table className="kam-line-create-style-table">
                          <thead>
                            <tr>
                              <th>No.</th>
                              <th>Vehicle Type</th>
                              <th>Configuration Model</th>
                              <th>Material Type</th>
                              <th>Weight</th>
                              <th>Origin</th>
                              <th>Destination</th>
                              <th>Placement Date</th>
                              <th>Dimensions (L × H × W)</th>
                              <th aria-label="Remove vehicle" />
                            </tr>
                          </thead>
                          <tbody>
                            {requirements.map((requirement, index) => (
                              <tr key={requirement.requirementId || index}>
                                <td className="kam-line-create-row-index">
                                  {index + 1}
                                </td>
                                {[
                                  ["vehicleType", "Enter vehicle type"],
                                  ["configuration", "Enter configuration"],
                                  ["materialType", "Material"],
                                  ["weight", "0.00"],
                                  ["origin", "Origin"],
                                  ["destination", "Destination"],
                                ].map(([key, placeholder]) => (
                                  <td key={key}>
                                    <div className="kam-line-create-input-wrap">
                                      <input
                                        disabled={
                                          !canKeyAccount("lifecycle.edit") ||
                                          !canKeyAccount("orders.edit")
                                        }
                                        value={
                                          editForm.vehicleRequirements?.[
                                            index
                                          ]?.[key] ?? ""
                                        }
                                        placeholder={placeholder}
                                        type={
                                          key === "weight" ? "number" : "text"
                                        }
                                        min={key === "weight" ? "0" : undefined}
                                        onChange={(event) =>
                                          changeEditArray(
                                            "vehicleRequirements",
                                            index,
                                            null,
                                            key,
                                            event.target.value,
                                          )
                                        }
                                      />
                                      {key === "weight" && (
                                        <span className="kam-line-create-unit">
                                          TON
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                ))}
                                <td>
                                  <input
                                    disabled={
                                      !canKeyAccount("lifecycle.edit") ||
                                      !canKeyAccount("orders.edit")
                                    }
                                    className="kam-line-create-date"
                                    type="date"
                                    value={
                                      editForm.vehicleRequirements?.[index]
                                        ?.placementDate || ""
                                    }
                                    onChange={(event) =>
                                      changeEditArray(
                                        "vehicleRequirements",
                                        index,
                                        null,
                                        "placementDate",
                                        event.target.value,
                                      )
                                    }
                                  />
                                </td>
                                <td>
                                  <div className="kam-line-create-dimensions">
                                    {["length", "height", "width"].map(
                                      (key, i) => (
                                        <React.Fragment key={key}>
                                          {i > 0 && <span>×</span>}
                                          <input
                                            disabled={
                                              !canKeyAccount(
                                                "lifecycle.edit",
                                              ) || !canKeyAccount("orders.edit")
                                            }
                                            type="number"
                                            min="0"
                                            placeholder={key[0].toUpperCase()}
                                            value={
                                              editForm.vehicleRequirements?.[
                                                index
                                              ]?.dimensions?.[key] ?? ""
                                            }
                                            onChange={(event) =>
                                              changeEditArray(
                                                "vehicleRequirements",
                                                index,
                                                "dimensions",
                                                key,
                                                event.target.value,
                                              )
                                            }
                                          />
                                        </React.Fragment>
                                      ),
                                    )}
                                    <span className="kam-line-create-unit">
                                      FT
                                    </span>
                                  </div>
                                </td>
                                <td className="kam-line-create-remove">
                                  <KeyAccountPermission permission="orders.edit">
                                    <button
                                      type="button"
                                      aria-label={`Remove vehicle ${index + 1}`}
                                      disabled={requirements.length <= 1}
                                      onClick={() =>
                                        removeEnquiryVehicle(index)
                                      }
                                    >
                                      ×
                                    </button>
                                  </KeyAccountPermission>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <div className="kam-line-create-total">
                          Total Vehicles:{" "}
                          <strong>{requirements.length} NOS</strong>
                        </div>
                      </div>
                    ) : (
                      <div className="kam-client-vehicle-table-wrap kam-line-enquiry-table-wrap">
                        <table className="kam-client-vehicle-table kam-line-enquiry-table">
                          <thead>
                            <tr>
                              {[
                                "#",
                                "Requirement ID",
                                "Vehicle Type",
                                "Configuration",
                                "Material",
                                "Weight",
                                "Origin",
                                "Destination",
                                "Placement Date",
                                "L × H × W",
                                "Approval Amount",
                              ].map((label) => (
                                <th key={label}>{label}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {requirements.map((requirement, index) => (
                              <tr key={requirement.requirementId || index}>
                                <td>
                                  <span className="kam-client-row-no">
                                    {index + 1}
                                  </span>
                                </td>
                                <td className="kam-line-requirement-id">
                                  {requirement.requirementId || "—"}
                                  {editOpen &&
                                    !editRequirementsLocked &&
                                    requirements.length > 1 && (
                                      <KeyAccountPermission permission="orders.edit">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            removeEnquiryVehicle(index)
                                          }
                                          style={{
                                            display: "block",
                                            marginTop: 6,
                                            padding: 0,
                                            border: 0,
                                            background: "transparent",
                                            color: "#b42332",
                                            fontSize: 10,
                                            fontWeight: 700,
                                            cursor: "pointer",
                                          }}
                                        >
                                          Remove
                                        </button>
                                      </KeyAccountPermission>
                                    )}
                                </td>
                                <td>
                                  {originalVehicleEdit(
                                    index,
                                    "vehicleType",
                                    requirement.vehicleType || "—",
                                  )}
                                </td>
                                <td>
                                  {originalVehicleEdit(
                                    index,
                                    "configuration",
                                    requirement.configuration || "—",
                                  )}
                                </td>
                                <td>
                                  {originalVehicleEdit(
                                    index,
                                    "materialType",
                                    requirement.materialType ||
                                      order.materialType ||
                                      "—",
                                  )}
                                </td>
                                <td>
                                  {originalVehicleEdit(
                                    index,
                                    "weight",
                                    formatNumber(requirement.weight, " TON"),
                                  )}
                                </td>
                                <td>
                                  {originalVehicleEdit(
                                    index,
                                    "origin",
                                    requirement.origin || order.origin || "—",
                                  )}
                                </td>
                                <td>
                                  {originalVehicleEdit(
                                    index,
                                    "destination",
                                    requirement.destination ||
                                      order.destination ||
                                      "—",
                                  )}
                                </td>
                                <td>
                                  {editOpen && !editRequirementsLocked ? (
                                    <input
                                      disabled={
                                        !canKeyAccount("lifecycle.edit") ||
                                        !canKeyAccount("orders.edit")
                                      }
                                      type="date"
                                      className="kam-original-edit-input kam-original-vehicle-input"
                                      style={{
                                        display: "block",
                                        width: "100%",
                                        minWidth: 0,
                                        boxSizing: "border-box",
                                      }}
                                      value={
                                        editForm.vehicleRequirements?.[index]
                                          ?.placementDate || ""
                                      }
                                      onChange={(e) =>
                                        changeEditArray(
                                          "vehicleRequirements",
                                          index,
                                          null,
                                          "placementDate",
                                          e.target.value,
                                        )
                                      }
                                    />
                                  ) : (
                                    formatDate(
                                      requirement.placementDate ||
                                        order.placementDate,
                                    )
                                  )}
                                </td>
                                <td>
                                  {editOpen && !editRequirementsLocked ? (
                                    <div
                                      className="kam-original-dimensions"
                                      style={{
                                        display: "grid",
                                        gridTemplateColumns:
                                          "repeat(3, minmax(0, 1fr))",
                                        gap: 4,
                                        width: "100%",
                                        minWidth: 0,
                                      }}
                                    >
                                      {["length", "height", "width"].map(
                                        (key) => (
                                          <label
                                            key={key}
                                            style={{ minWidth: 0, fontSize: 9 }}
                                          >
                                            {key[0].toUpperCase()}
                                            {originalVehicleEdit(
                                              index,
                                              key,
                                              "",
                                              true,
                                            )}
                                          </label>
                                        ),
                                      )}
                                    </div>
                                  ) : (
                                    formatDimensions(requirement.dimensions)
                                  )}
                                </td>
                                <td>
                                  <span className="kam-line-enquiry-amount">
                                    {order.enquiryApproval?.status === "Sent"
                                      ? formatAmount(requirement.approvalAmount)
                                      : "Pending Amount"}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr>
                              <td colSpan={5} style={{ textAlign: "right" }}>
                                <strong>Total Required</strong>
                              </td>
                              <td>
                                <strong>{requirements.length} NOS</strong>
                              </td>
                              <td colSpan={3} style={{ textAlign: "right" }}>
                                <strong>Total Approval Amount</strong>
                              </td>
                              <td
                                colSpan={2}
                                style={{ color: "#078b83", fontWeight: 800 }}
                              >
                                {order.enquiryApproval?.status === "Sent"
                                  ? formatAmount(
                                      order.enquiryApproval.totalAmount,
                                    )
                                  : "Pending Amount"}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    )
                  ) : (
                    <div className="kam-client-vehicle-table-wrap">
                      <table className="kam-client-vehicle-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Requirement ID</th>
                            <th>Vehicle Type</th>
                            <th>Configuration</th>
                            <th>Classification</th>
                            {isProjectOrder && <th>Material Type</th>}
                            {isProjectOrder && <th>NOS</th>}
                            <th>Weight</th>
                            <th>L × H × W</th>
                            {(isIntercartingOrder || isProjectOrder) && (
                              <th>Approval Amount</th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {requirements.map((requirement, index) => (
                            <tr key={requirement.requirementId || index}>
                              <td>
                                <span className="kam-client-row-no">
                                  {index + 1}
                                </span>
                              </td>
                              <td>
                                <strong>
                                  {requirement.requirementId || "—"}
                                </strong>
                                {editOpen &&
                                  !editRequirementsLocked &&
                                  requirements.length > 1 && (
                                    <KeyAccountPermission permission="orders.edit">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          removeEnquiryVehicle(index)
                                        }
                                        style={{
                                          display: "block",
                                          marginTop: 6,
                                          padding: 0,
                                          border: 0,
                                          background: "transparent",
                                          color: "#b42332",
                                          fontSize: 10,
                                          fontWeight: 700,
                                          cursor: "pointer",
                                        }}
                                      >
                                        Remove
                                      </button>
                                    </KeyAccountPermission>
                                  )}
                              </td>
                              <td>
                                <strong>
                                  {originalVehicleEdit(
                                    index,
                                    "vehicleType",
                                    requirement.vehicleType || "—",
                                  )}
                                </strong>
                              </td>
                              <td>
                                {originalVehicleEdit(
                                  index,
                                  "configuration",
                                  requirement.configuration || "—",
                                )}
                              </td>
                              <td>
                                {editOpen && !editRequirementsLocked ? (
                                  originalVehicleEdit(
                                    index,
                                    "classification",
                                    requirement.classification || "—",
                                  )
                                ) : requirement.classification ? (
                                  <span className="kam-client-classification">
                                    {requirement.classification}
                                  </span>
                                ) : (
                                  "—"
                                )}
                              </td>
                              {isProjectOrder && (
                                <>
                                  <td>
                                    {requirement.materialType ||
                                      order.materialType ||
                                      "—"}
                                  </td>
                                  <td>
                                    {Number(
                                      requirement.quantity ??
                                        requirement.nos ??
                                        1,
                                    )}{" "}
                                    NOS
                                  </td>
                                </>
                              )}
                              <td>
                                {originalVehicleEdit(
                                  index,
                                  "weight",
                                  formatNumber(requirement.weight, " TON"),
                                )}
                              </td>
                              <td>
                                {editOpen && !editRequirementsLocked ? (
                                  <div
                                    className="kam-original-dimensions"
                                    style={{
                                      display: "grid",
                                      gridTemplateColumns:
                                        "repeat(3, minmax(0, 1fr))",
                                      gap: 4,
                                      width: "100%",
                                      minWidth: 0,
                                    }}
                                  >
                                    {["length", "height", "width"].map(
                                      (key) => (
                                        <label
                                          key={key}
                                          style={{ minWidth: 0, fontSize: 9 }}
                                        >
                                          {key[0].toUpperCase()}
                                          {originalVehicleEdit(
                                            index,
                                            key,
                                            "",
                                            true,
                                          )}
                                        </label>
                                      ),
                                    )}
                                  </div>
                                ) : (
                                  formatDimensions(requirement.dimensions)
                                )}
                              </td>
                              {(isIntercartingOrder || isProjectOrder) && (
                                <td>
                                  {order.enquiryApproval?.status === "Sent"
                                    ? formatAmount(requirement.approvalAmount)
                                    : "Pending Amount"}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <td
                              colSpan={isProjectOrder ? 6 : 4}
                              style={{
                                textAlign: "right",
                              }}
                            >
                              <strong>Total Required</strong>
                            </td>
                            <td>
                              <strong>
                                {isProjectOrder
                                  ? requirements.reduce(
                                      (sum, item) =>
                                        sum +
                                        Math.max(
                                          0,
                                          Number(
                                            item.quantity ?? item.nos ?? 1,
                                          ) || 0,
                                        ),
                                      0,
                                    )
                                  : requirements.length}{" "}
                                NOS
                              </strong>
                            </td>
                            <td colSpan="2" />
                            {(isIntercartingOrder || isProjectOrder) && (
                              <td>
                                {order.enquiryApproval?.status === "Sent"
                                  ? formatAmount(
                                      order.enquiryApproval.totalAmount,
                                    )
                                  : "Pending Amount"}
                              </td>
                            )}
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )
                ) : (
                  <div className="kam-lifecycle-empty">
                    No vehicle requirements available.
                  </div>
                )}
              </section>
            </div>
          )}
          {/* =================================================
              ORDER FINALIZATION
              EDITABLE INPUT FIELDS
          ================================================= */}
          {activeStepIndex === 1 && (
            <div className="kam-step-page kam-step-page-first-approval">
              <section className="kam-client-vehicle-section">
                {orderApprovalRejected && (
                  <div
                    className="kam-finalization-error"
                    style={{
                      display: "block",
                      marginBottom: "14px",
                      padding: "12px 14px",
                      border: "1px solid #fecaca",
                      borderLeft: "4px solid #dc2626",
                      borderRadius: "8px",
                      background: "#fff7f7",
                      color: "#991b1b",
                      lineHeight: 1.45,
                    }}
                  >
                    <strong style={{ display: "block", marginBottom: "3px" }}>
                      Approval Rejected - Edit and Resubmit
                    </strong>
                    <span>
                      {order?.orderApproval?.remarks ||
                        order?.orderApproval?.rejectionRemarks ||
                        order?.orderApproval?.comments ||
                        "Please update the required details and request approval again."}
                    </span>
                  </div>
                )}
                <div
                  className={`kam-client-trip-grid${isPerVehicleAmountOrder ? " kam-line-finalization-grid" : ""}`}
                >
                  {/* QUOTED RATE */}
                  <div className="kam-client-trip-field">
                    <span>Quoted Rate *</span>
                    <input
                      type="number"
                      name="quotedRate"
                      value={
                        !lineAmountsReady
                          ? ""
                          : (getManagementQuotedRate(workingOrder) ??
                            (editOpen
                              ? editForm.orderFinalization?.quotedRate
                              : finalizationForm.quotedRate))
                      }
                      onChange={
                        editOpen
                          ? (event) =>
                              changeEditNested(
                                "orderFinalization",
                                event.target.name,
                                event.target.value,
                              )
                          : handleFinalizationChange
                      }
                      placeholder={
                        !lineAmountsReady
                          ? "Pending Management vehicle amounts"
                          : isCraneOrder &&
                              getCraneApprovalQuotedRate(workingOrder) === null
                            ? "Pending Approval Management quoted amount"
                            : isIntercartingOrder &&
                                getIntercartingApprovalQuotedRate(
                                  workingOrder,
                                ) === null
                              ? "Pending Approval Management vehicle amounts"
                              : "Enter quoted rate"
                      }
                      readOnly={getManagementQuotedRate(workingOrder) !== null}
                      title={
                        getManagementQuotedRate(workingOrder) !== null
                          ? "Automatically fetched from Approval Management enquiry amounts"
                          : ""
                      }
                      disabled={
                        !lineAmountsReady ||
                        (isCraneOrder &&
                          getCraneApprovalQuotedRate(workingOrder) === null) ||
                        (isIntercartingOrder &&
                          getIntercartingApprovalQuotedRate(workingOrder) ===
                            null) ||
                        (!editOpen && finalizationLocked) ||
                        !canKeyAccount("orders.confirmRate") ||
                        !canKeyAccount("orders.confirmRate")
                      }
                    />
                  </div>
                  {/* FINAL RATE */}
                  <div className="kam-client-trip-field">
                    <span>Customer Final Amount *</span>
                    <input
                      type="number"
                      name="finalRate"
                      value={
                        !lineAmountsReady
                          ? ""
                          : isPerVehicleAmountOrder
                            ? effectiveFinalRate
                            : editOpen
                              ? editForm.orderFinalization?.finalRate
                              : finalizationForm.finalRate
                      }
                      onChange={
                        editOpen
                          ? (event) =>
                              changeEditNested(
                                "orderFinalization",
                                event.target.name,
                                event.target.value,
                              )
                          : handleFinalizationChange
                      }
                      placeholder={
                        !lineAmountsReady
                          ? "Pending Management vehicle amounts"
                          : "Enter final rate"
                      }
                      readOnly={isPerVehicleAmountOrder}
                      disabled={
                        !lineAmountsReady ||
                        (!editOpen && finalizationLocked) ||
                        !canKeyAccount("orders.confirmRate") ||
                        !canKeyAccount("orders.confirmRate")
                      }
                    />
                  </div>
                  {isPerVehicleAmountOrder && (
                    <div className="kam-line-final-vehicle-panel">
                      <div className="kam-line-final-vehicle-heading">
                        <strong>Vehicle Requirements &amp; Amounts</strong>
                        <span>
                          {lineAmountsReady
                            ? "Enter each vehicle amount; Final Rate updates automatically"
                            : "Waiting for Management vehicle amounts"}
                        </span>
                      </div>
                      <div className="kam-line-final-vehicle-wrap">
                        <table
                          className={`kam-line-final-vehicle-table${isIntercartingOrder ? " kam-intercarting-final-vehicle-table" : ""}`}
                        >
                          <thead>
                            <tr>
                              {(isProjectOrder
                                ? [
                                    "#",
                                    "Vehicle Type",
                                    "Configuration Model",
                                    "Classification",
                                    "Material Type",
                                    "NOS",
                                    "Weight",
                                    "Dimensions (L × H × W)",
                                    "Customer Final Amount (₹)",
                                  ]
                                : isIntercartingOrder
                                  ? [
                                      "#",
                                      "Vehicle Type",
                                      "Configuration",
                                      "Classification",
                                      "Weight",
                                      "Dimensions (L × H × W)",
                                      "Customer Final Amount (₹)",
                                    ]
                                  : [
                                      "#",
                                      "Vehicle Type",
                                      "Configuration",
                                      "Material",
                                      "Weight",
                                      "Origin",
                                      "Destination",
                                      "Placement",
                                      "L × H × W",
                                      "Customer Final Amount (₹)",
                                    ]
                              ).map((heading) => (
                                <th key={heading}>{heading}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {requirements.map((vehicle, index) => {
                              const key =
                                vehicle.requirementId || String(index);
                              return (
                                <tr key={key}>
                                  <td>{index + 1}</td>
                                  <td>{vehicle.vehicleType || "—"}</td>
                                  <td>{vehicle.configuration || "—"}</td>
                                  {isProjectOrder ? (
                                    <>
                                      <td>{vehicle.classification || "—"}</td>
                                      <td>
                                        {vehicle.materialType ||
                                          order.materialType ||
                                          "—"}
                                      </td>
                                      <td>
                                        {Number(
                                          vehicle.quantity ?? vehicle.nos ?? 1,
                                        )}{" "}
                                        NOS
                                      </td>
                                      <td>
                                        {formatNumber(vehicle.weight, " TON")}
                                      </td>
                                      <td>
                                        {formatDimensions(vehicle.dimensions)}
                                      </td>
                                    </>
                                  ) : isIntercartingOrder ? (
                                    <>
                                      <td>{vehicle.classification || "—"}</td>
                                      <td>
                                        {formatNumber(vehicle.weight, " TON")}
                                      </td>
                                      <td>
                                        {formatDimensions(vehicle.dimensions)}
                                      </td>
                                    </>
                                  ) : (
                                    <>
                                      <td>{vehicle.materialType || "—"}</td>
                                      <td>
                                        {formatNumber(vehicle.weight, " TON")}
                                      </td>
                                      <td>{vehicle.origin || "—"}</td>
                                      <td>{vehicle.destination || "—"}</td>
                                      <td>
                                        {formatDate(vehicle.placementDate)}
                                      </td>
                                      <td>
                                        {formatDimensions(vehicle.dimensions)}
                                      </td>
                                    </>
                                  )}
                                  <td>
                                    {lineAmountsReady ? (
                                      <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        aria-label={`Customer final amount for vehicle ${index + 1}`}
                                        value={
                                          lineFinalVehicleAmounts[key] ?? ""
                                        }
                                        onChange={(event) =>
                                          setLineFinalVehicleAmounts(
                                            (previous) => ({
                                              ...previous,
                                              [key]: event.target.value,
                                            }),
                                          )
                                        }
                                        disabled={
                                          finalizationLocked && !editOpen
                                        }
                                      />
                                    ) : (
                                      <span className="kam-line-final-amount-readonly">
                                        {formatAmount(vehicle.approvalAmount)}
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      <div className="kam-line-final-vehicle-total">
                        <span>Total Customer Final Amount</span>
                        <strong>{formatAmount(lineVehicleFinalTotal)}</strong>
                        {lineAmountsReady && !lineVehicleAmountsComplete && (
                          <span className="is-unmatched">
                            Enter all vehicle amounts
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                  {/* COMMERCIAL TERMS */}
                  <div
                    className={`kam-client-trip-field${isPerVehicleAmountOrder ? " kam-line-final-note" : ""}`}
                  >
                    <span>Commercial Terms & Payment SLAs *</span>
                    <textarea
                      name="commercialTerms"
                      value={
                        editOpen
                          ? editForm.orderFinalization?.commercialTerms
                          : finalizationForm.commercialTerms
                      }
                      onChange={
                        editOpen
                          ? (event) =>
                              changeEditNested(
                                "orderFinalization",
                                event.target.name,
                                event.target.value,
                              )
                          : handleFinalizationChange
                      }
                      placeholder="Enter commercial terms and payment SLAs"
                      rows={3}
                      disabled={
                        (editOpen ? false : finalizationLocked) ||
                        !canKeyAccount("orders.edit")
                      }
                    />
                  </div>
                  {/* DELIVERY COMMITMENTS */}
                  <div
                    className={`kam-client-trip-field${isPerVehicleAmountOrder ? " kam-line-final-note" : ""}`}
                  >
                    <span>Delivery Commitments & Transit SLAs *</span>
                    <textarea
                      name="deliveryCommitments"
                      value={
                        editOpen
                          ? editForm.orderFinalization?.deliveryCommitments
                          : finalizationForm.deliveryCommitments
                      }
                      onChange={
                        editOpen
                          ? (event) =>
                              changeEditNested(
                                "orderFinalization",
                                event.target.name,
                                event.target.value,
                              )
                          : handleFinalizationChange
                      }
                      placeholder="Enter delivery commitments and transit SLAs"
                      rows={3}
                      disabled={
                        (editOpen ? false : finalizationLocked) ||
                        !canKeyAccount("orders.edit")
                      }
                    />
                  </div>
                  {/* CLIENT CONFIRMATION */}
                  <div
                    className={`kam-client-trip-field${isPerVehicleAmountOrder ? " kam-line-final-note" : ""}`}
                    style={
                      orderApprovalApproved && !isLineOrder
                        ? { gridColumn: "auto" }
                        : undefined
                    }
                  >
                    <span>Client Confirmation Notes</span>
                    <textarea
                      name="clientConfirmationNotes"
                      value={
                        editOpen
                          ? editForm.orderFinalization?.clientConfirmationNotes
                          : finalizationForm.clientConfirmationNotes
                      }
                      onChange={
                        editOpen
                          ? (event) =>
                              changeEditNested(
                                "orderFinalization",
                                event.target.name,
                                event.target.value,
                              )
                          : handleFinalizationChange
                      }
                      placeholder="Enter client confirmation notes"
                      rows={3}
                      disabled={
                        (editOpen ? false : finalizationLocked) ||
                        !canKeyAccount("orders.discussion") ||
                        !canKeyAccount("orders.discussion")
                      }
                    />
                  </div>
                  {/* APPROVAL REMARKS — READ ONLY, AFTER CLIENT CONFIRMATION */}
                  {orderApprovalApproved && (
                    <div
                      className="kam-client-trip-field"
                      style={{ gridColumn: "1 / -1" }}
                    >
                      <span>Approval Remarks</span>
                      <textarea
                        value={
                          order?.orderApproval?.remarks ||
                          "No approval remarks provided."
                        }
                        rows={3}
                        readOnly
                        disabled
                      />
                    </div>
                  )}
                </div>
                <div className="kam-finalization-actions">
                  <div className="kam-finalization-feedback">
                    {finalizationError && (
                      <span className="kam-finalization-error">
                        {finalizationError}
                      </span>
                    )}
                    {finalizationMessage && (
                      <span className="kam-finalization-success">
                        {finalizationMessage}
                      </span>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}
          {/* =================================================
              VENDOR FINALIZATION
              CONFIRMED TRANSPORTERS + QUOTATION VEHICLE STATUS
          ================================================= */}
          {activeStepIndex === (isProjectMovement(order) ? 4 : 3) && (
            <>
              {quotationPendingVehicleCount > 0 && (
                <div className="kam-optional-commercial-warning kam-vendor-warning">
                  <strong>⚠ Optional items pending</strong>
                  <span>Vendor Finalization</span>
                  <small>
                    {quotationPendingVehicleCount} vehicle
                    {quotationPendingVehicleCount > 1 ? "s are" : " is"} still
                    pending transporter confirmation. You can place the order
                    and start tracking. These items can be completed later.
                  </small>
                </div>
              )}
              {/* =================================================
                  CONFIRMED TRANSPORTERS
              ================================================= */}
              <div className="kam-step-page kam-step-page-confirmed-transporters">
                <section className="kam-client-vehicle-section">
                  <SectionHeading
                    title={
                      isProjectMovement(order)
                        ? "Required Vehicle Status"
                        : "Confirmed Transporters"
                    }
                    description={
                      isProjectMovement(order)
                        ? "Batch-wise approved and pending status for requested vehicles."
                        : "Approved transporter quotation for each vehicle requirement."
                    }
                    count={
                      isProjectMovement(order)
                        ? getLifecycleProjectRequired(order)
                        : requirements.length
                    }
                  />
                  {isProjectMovement(order) ? (
                    <ProjectConfirmedTransporters order={order} />
                  ) : requirements.length > 0 ? (
                    <div className="kam-client-vehicle-table-wrap">
                      <table className="kam-client-vehicle-table kam-vendor-history-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Vehicle Requirement</th>
                            <th>Current Transporter</th>
                            <th>Current Amount</th>
                            <th>Status</th>
                            <th>Confirmed By</th>
                            <th>Confirmed At</th>
                            <th>Replacement History</th>
                          </tr>
                        </thead>
                        <tbody>
                          {requirements.map((requirement, index) => {
                            const requirementId =
                              requirement?.requirementId ||
                              requirement?._id ||
                              requirement?.id ||
                              "";
                            const confirmation =
                              findConfirmationForRequirement(requirementId);
                            const quotation = findQuotationForConfirmation(
                              confirmation,
                              requirementId,
                            );
                            const history =
                              getReplacementRequestsForRequirement(
                                requirementId,
                              );
                            const latestReplacement =
                              history.length > 0
                                ? history[history.length - 1]
                                : null;
                            const latestReplacementStatus = normalizeLower(
                              latestReplacement?.status,
                            );
                            const currentTransporter =
                              latestReplacement &&
                              (latestReplacementStatus === "approved" ||
                                latestReplacementStatus === "completed" ||
                                latestReplacementStatus === "replaced")
                                ? getReplacementNewTransporter(
                                    latestReplacement,
                                  )
                                : quotation?.transporter ||
                                  confirmation?.transporter ||
                                  confirmation?.transportProvider ||
                                  "—";
                            const currentAmount =
                              latestReplacement &&
                              (latestReplacementStatus === "approved" ||
                                latestReplacementStatus === "completed" ||
                                latestReplacementStatus === "replaced")
                                ? (getReplacementNewAmount(latestReplacement) ??
                                  quotation?.amount)
                                : (quotation?.amount ??
                                  confirmation?.amount ??
                                  confirmation?.confirmedAmount);
                            const vehicleStatus = getVehicleVendorStatus(
                              requirementId,
                              confirmation,
                            );
                            return (
                              <tr key={requirementId || `vendor-row-${index}`}>
                                <td>
                                  <span className="kam-client-row-no">
                                    {index + 1}
                                  </span>
                                </td>
                                <td>
                                  <strong>
                                    {requirement?.vehicleType ||
                                      requirementId ||
                                      "—"}
                                  </strong>
                                  {requirement?.configuration && (
                                    <small className="kam-vendor-config">
                                      {requirement.configuration}
                                    </small>
                                  )}
                                </td>
                                <td>
                                  <strong>{currentTransporter}</strong>
                                  <LifecycleAllocationName value={
                                    latestReplacement && ["approved", "completed", "replaced"].includes(latestReplacementStatus)
                                      ? latestReplacement.requestedBy
                                      : quotation?.allocatedBy || quotation?.quotedBy
                                  } />
                                </td>
                                <td>
                                  <strong className="kam-vendor-current-amount">
                                    {formatAmount(currentAmount)}
                                  </strong>
                                </td>
                                <td>
                                  <span
                                    className={`kam-vehicle-vendor-status ${vehicleStatus.className}`}
                                  >
                                    <span className="kam-vehicle-vendor-status-dot" />
                                    {vehicleStatus.label}
                                  </span>
                                </td>
                                <td>{confirmation?.confirmedBy || "—"}</td>
                                <td>
                                  {formatDateTime(confirmation?.confirmedAt)}
                                </td>
                                <td>
                                  {history.length > 0 ? (
                                    <div className="kam-replacement-history">
                                      {history.map((item, historyIndex) => {
                                        const historyStatus = normalizeLower(
                                          item?.status,
                                        );
                                        const previousItem =
                                          historyIndex > 0
                                            ? history[historyIndex - 1]
                                            : null;
                                        const previousNewTransporter =
                                          previousItem
                                            ? getReplacementNewTransporter(
                                                previousItem,
                                              )
                                            : currentTransporter;
                                        const previousNewAmount = previousItem
                                          ? getReplacementNewAmount(
                                              previousItem,
                                            )
                                          : currentAmount;
                                        const oldTransporter =
                                          getReplacementOldTransporter(
                                            item,
                                            previousNewTransporter,
                                          );
                                        const newTransporter =
                                          getReplacementNewTransporter(item);
                                        const oldAmount =
                                          getReplacementOldAmount(
                                            item,
                                            previousNewAmount,
                                          );
                                        const newAmount =
                                          getReplacementNewAmount(item);
                                        const historyLabel =
                                          historyStatus === "approved" ||
                                          historyStatus === "completed" ||
                                          historyStatus === "replaced"
                                            ? "Replaced"
                                            : historyStatus === "rejected"
                                              ? "Rejected"
                                              : "Pending";
                                        const historyClass =
                                          historyStatus === "approved" ||
                                          historyStatus === "completed" ||
                                          historyStatus === "replaced"
                                            ? "replaced"
                                            : historyStatus === "rejected"
                                              ? "rejected"
                                              : "pending";
                                        return (
                                          <div
                                            className={`kam-replacement-timeline-item ${historyClass}`}
                                            key={
                                              item?._id ||
                                              item?.requestId ||
                                              `${requirementId}-replacement-${historyIndex}`
                                            }
                                          >
                                            <div className="kam-replacement-timeline-rail">
                                              <span className="kam-replacement-timeline-dot">
                                                {historyClass === "replaced"
                                                  ? "✓"
                                                  : historyClass === "rejected"
                                                    ? "×"
                                                    : ""}
                                              </span>
                                              {historyIndex <
                                                history.length - 1 && (
                                                <span className="kam-replacement-timeline-line" />
                                              )}
                                            </div>
                                            <div className="kam-replacement-timeline-content">
                                              <div className="kam-replacement-timeline-route">
                                                <div className="kam-replacement-timeline-party old">
                                                  <strong
                                                    title={oldTransporter}
                                                  >
                                                    {oldTransporter}
                                                  </strong>
                                                  <span>
                                                    {formatAmount(oldAmount)}
                                                  </span>
                                                </div>
                                                <span className="kam-replacement-timeline-arrow">
                                                  →
                                                </span>
                                                <div className="kam-replacement-timeline-party current">
                                                  <strong
                                                    title={newTransporter}
                                                  >
                                                    {newTransporter}
                                                  </strong>
                                                  <span>
                                                    {formatAmount(newAmount)}
                                                  </span>
                                                </div>
                                              </div>
                                              <div className="kam-replacement-timeline-meta">
                                                <span
                                                  className={`kam-replacement-timeline-state ${historyClass}`}
                                                >
                                                  {historyLabel}
                                                </span>
                                                <time>
                                                  {formatDateTime(
                                                    item?.approvedAt ||
                                                      item?.replacedAt ||
                                                      item?.requestedAt ||
                                                      item?.updatedAt ||
                                                      item?.createdAt,
                                                  )}
                                                </time>
                                              </div>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <span className="kam-no-replacement-history">
                                      —
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="kam-lifecycle-empty">
                      No vehicle requirements are available.
                    </div>
                  )}
                </section>
              </div>
              {/* =================================================
                  QUOTATION VEHICLE STATUS
              ================================================= */}
              {!isProjectMovement(order) && (
                <div className="kam-step-page kam-step-page-pending-vehicles">
                  <section className="kam-client-vehicle-section">
                    <SectionHeading
                      title="Quotation Vehicle Status"
                      description="Required, quotation confirmed and quotation pending vehicles for this order."
                      count={quotationPendingVehicleCount}
                    />
                    <div className="kam-client-vehicle-table-wrap">
                      <table className="kam-client-vehicle-table">
                        <thead>
                          <tr>
                            <th>Required Vehicles</th>
                            <th>Quotation Confirmed</th>
                            <th>Quotation Pending</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>
                              <strong>
                                {isProjectMovement(order)
                                  ? getLifecycleProjectRequired(order)
                                  : totalRequiredVehicles}
                              </strong>
                            </td>
                            <td>
                              <strong>{approvedQuotationVehicleCount}</strong>
                            </td>
                            <td>
                              <strong
                                style={{
                                  color:
                                    quotationPendingVehicleCount > 0
                                      ? "#b77900"
                                      : "#0d8f87",
                                }}
                              >
                                {quotationPendingVehicleCount}
                              </strong>
                            </td>
                            <td>
                              {hasPendingTransportReplacement(order) ? (
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "6px",
                                    padding: "6px 10px",
                                    border: "1px solid #f0c56a",
                                    borderRadius: "999px",
                                    background: "#fff7e2",
                                    color: "#9a6200",
                                    fontSize: "10px",
                                    fontWeight: 900,
                                  }}
                                >
                                  ⚠ Replacement Pending
                                </span>
                              ) : quotationPendingVehicleCount > 0 ? (
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "6px",
                                    padding: "6px 10px",
                                    border: "1px solid #f0c56a",
                                    borderRadius: "999px",
                                    background: "#fff7e2",
                                    color: "#9a6200",
                                    fontSize: "10px",
                                    fontWeight: 900,
                                  }}
                                >
                                  ⚠ {quotationPendingVehicleCount} Pending
                                </span>
                              ) : (
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "6px",
                                    padding: "6px 10px",
                                    border: "1px solid #b9ddd8",
                                    borderRadius: "999px",
                                    background: "#eefaf8",
                                    color: "#08776f",
                                    fontSize: "10px",
                                    fontWeight: 900,
                                  }}
                                >
                                  ✓ Quotation Complete
                                </span>
                              )}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    {(quotationPendingVehicleCount > 0 ||
                      hasPendingTransportReplacement(order)) && (
                      <div
                        style={{
                          marginTop: "12px",
                          padding: "10px 12px",
                          border: "1px solid #f0c56a",
                          borderLeft: "4px solid #e5a62f",
                          borderRadius: "8px",
                          background: "#fff8e8",
                          color: "#8a5a00",
                          fontSize: "10px",
                          fontWeight: 700,
                          lineHeight: 1.5,
                        }}
                      >
                        {hasPendingTransportReplacement(order)
                          ? "⚠ Transport replacement approval pending"
                          : `⚠ ${quotationPendingVehicleCount} vehicle${
                              quotationPendingVehicleCount === 1 ? "" : "s"
                            } pending`}
                        quotation/finalization. Order Placed and Tracking can
                        still continue.
                      </div>
                    )}
                  </section>
                </div>
              )}
            </>
          )}
          {/* =================================================
              PO DOCUMENT
              DATA ENTRY FIELDS
          ================================================= */}
          {activeStepIndex === 2 && (
            <FinanceTable
              mode="po"
              order={workingOrder}
              locked={completedCurrentOrder}
              onSaved={(updated) => {
                setLocalOrder(updated);
                onOrderUpdated?.(updated);
              }}
            />
          )}
          {isProjectMovement(order) && activeStepIndex === 3 && (
            <div className="kam-step-page kam-step-page-project-allocation">
              <section className="kam-client-vehicle-section kam-project-allocation-page">
                <SectionHeading
                  title="Vehicle Allocation Request"
                  description="Enter the quantity and individual vehicle origin, destination and placement date, then submit all selected requirements together."
                />

                <div className="kam-project-allocation-table-wrap kam-project-allocation-entry-wrap">
                  <table className="kam-project-allocation-entry-table">
                    <thead>
                      <tr>
                        <th>Material Type</th>
                        <th>Vehicle Requirement</th>
                        <th>Configuration</th>
                        <th>Total Required</th>
                        <th>Already Requested</th>
                        <th>Remaining</th>
                        <th>Request Qty</th>
                        <th>Order Set Qty</th>
                        <th>Placement Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {safeArray(order?.vehicleRequirements).map(
                        (requirement) => {
                          const requirementId = requirement.requirementId;
                          const requests = safeArray(
                            order?.projectVehicleAllocationRequests,
                          ).filter(
                            (item) =>
                              item.requirementId === requirementId &&
                              [
                                "Pending Traffic",
                                "Pending Management",
                                "Approved",
                              ].includes(item.status),
                          );
                          const alreadyRequested = requests.reduce(
                            (sum, item) =>
                              sum + (Number(item.requestedQuantity) || 0),
                            0,
                          );
                          const remaining = Math.max(
                            0,
                            (Number(requirement.quantity) || 0) -
                              alreadyRequested,
                          );
                          const row =
                            projectAllocationRows[requirementId] || {};
                          const quantityValue = row.requestedQuantity ?? "";
                          return (
                            <React.Fragment key={requirementId}>
                              <tr
                                className={
                                  remaining < 1 ? "is-fully-requested" : ""
                                }
                              >
                                <td className="kam-project-material-cell">
                                  <strong>
                                    {requirement.materialType || "—"}
                                  </strong>
                                </td>
                                <td className="kam-project-vehicle-cell">
                                  <strong>
                                    {requirement.vehicleType || requirementId}
                                  </strong>
                                  <small>
                                    {requirement.classification ||
                                      requirement.materialType ||
                                      "Vehicle requirement"}
                                  </small>
                                </td>
                                <td>{requirement.configuration || "—"}</td>
                                <td>
                                  <strong>
                                    {requirement.quantity || 0} NOS
                                  </strong>
                                </td>
                                <td>{alreadyRequested} NOS</td>
                                <td>
                                  <span className="kam-project-remaining-pill">
                                    {remaining} NOS
                                  </span>
                                </td>
                                <td>
                                  <input
                                    aria-label={`Request quantity for ${requirement.vehicleType || requirementId}`}
                                    type="number"
                                    min="0"
                                    max={remaining}
                                    step="1"
                                    placeholder="Enter qty"
                                    value={quantityValue}
                                    disabled={
                                      remaining < 1 ||
                                      projectAllocationSaving ||
                                      !canKeyAccount("orders.edit")
                                    }
                                    onChange={(event) =>
                                      setProjectAllocationRows((previous) => ({
                                        ...previous,
                                        [requirementId]: {
                                          ...(previous[requirementId] || {}),
                                          requestedQuantity: event.target.value,
                                          ...(Number(event.target.value) > 0
                                            ? {}
                                            : { setQty: "" }),
                                          vehicles: safeArray(
                                            previous[requirementId]?.vehicles,
                                          ).slice(
                                            0,
                                            Math.max(
                                              0,
                                              Math.min(
                                                remaining,
                                                Math.floor(
                                                  Number(event.target.value),
                                                ) || 0,
                                              ),
                                            ),
                                          ),
                                        },
                                      }))
                                    }
                                  />
                                </td>
                                <td>
                                  <strong>
                                    {Number(requirement.setQty) > 0
                                      ? `${requirement.setQty} Sets`
                                      : "Individual"}
                                  </strong>
                                </td>
                                <td>
                                  {(() => {
                                    const count = Math.min(
                                      remaining,
                                      Math.max(
                                        0,
                                        Math.floor(Number(quantityValue)) || 0,
                                      ),
                                    );
                                    const completed = Array.from(
                                      { length: count },
                                      (_, i) => row.vehicles?.[i],
                                    ).filter(
                                      (v) =>
                                        v?.origin?.trim() &&
                                        v?.destination?.trim() &&
                                        v?.placementDate,
                                    ).length;
                                    return (
                                      <div className="kam-placement-action">
                                        <KeyAccountPermission permission="orders.edit">
                                          <button
                                            type="button"
                                            disabled={
                                              !count || projectAllocationSaving
                                            }
                                            onClick={() =>
                                              setPlacementPopup({
                                                requirementId,
                                                vehicleType:
                                                  requirement.vehicleType ||
                                                  requirementId,
                                                configuration:
                                                  requirement.configuration,
                                                materialType:
                                                  requirement.materialType,
                                                setQty: Number(
                                                  requirement.setQty || 0,
                                                ),
                                                bulk: {
                                                  origin: "",
                                                  destination: "",
                                                  placementDate: "",
                                                  setNumber: "",
                                                  totalKm: "",
                                                },
                                                selected: Array.from(
                                                  { length: count },
                                                  (_, i) => i,
                                                ),
                                                vehicles: Array.from(
                                                  { length: count },
                                                  (_, i) => ({
                                                    ...row.vehicles?.[i],
                                                  }),
                                                ),
                                              })
                                            }
                                          >
                                            {count > 0 && completed === count
                                              ? "Edit Details"
                                              : "Add Details"}
                                          </button>
                                        </KeyAccountPermission>
                                        {count > 0 && (
                                          <small
                                            className={
                                              completed === count
                                                ? "is-complete"
                                                : ""
                                            }
                                          >
                                            {completed}/{count} Completed
                                          </small>
                                        )}
                                      </div>
                                    );
                                  })()}
                                </td>
                              </tr>
                            </React.Fragment>
                          );
                        },
                      )}
                      {!safeArray(order?.vehicleRequirements).length && (
                        <tr>
                          <td
                            colSpan="9"
                            className="kam-project-allocation-empty"
                          >
                            No vehicle requirements found for this order.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="kam-project-allocation-submitbar">
                  <span>
                    Only rows with Request Qty above 0 will be submitted. All
                    selected rows are sent in one action. Set numbers are taken
                    from the original order.
                  </span>
                  <KeyAccountPermission permission="orders.edit">
                    <button
                      type="button"
                      onClick={submitProjectVehicleAllocationRequest}
                      disabled={
                        projectAllocationSaving ||
                        !safeArray(order?.vehicleRequirements).some(
                          (item) =>
                            Number(
                              (projectAllocationRows[item.requirementId] || {})
                                .requestedQuantity ?? 0,
                            ) > 0,
                        )
                      }
                    >
                      {projectAllocationSaving ? (
                        <ICButtonBusy label="Saving changes..." />
                      ) : (
                        "Submit All Vehicle Requests"
                      )}
                    </button>
                  </KeyAccountPermission>
                </div>
                {projectAllocationError && (
                  <div className="kam-form-error">{projectAllocationError}</div>
                )}
                {placementPopup &&
                  createPortal(
                    <div
                      className="kam-placement-overlay"
                      onClick={(event) => {
                        event.stopPropagation();
                        if (event.target === event.currentTarget)
                          setPlacementPopup(null);
                      }}
                    >
                      <div
                        className="kam-placement-dialog"
                        role="dialog"
                        aria-modal="true"
                        aria-label="Vehicle Placement Details"
                        onKeyDown={(event) => {
                          if (event.key === "Escape") {
                            event.stopPropagation();
                            setPlacementPopup(null);
                          }
                        }}
                      >
                        <header className="kam-placement-header">
                          <div>
                            <small>PROJECT MOVEMENT</small>
                            <h3>Vehicle Placement Details</h3>
                          </div>
                          <button
                            type="button"
                            aria-label="Close placement details"
                            onClick={() => setPlacementPopup(null)}
                          >
                            ×
                          </button>
                        </header>
                        <div className="kam-placement-body">
                          <div className="kam-placement-summary">
                            <div>
                              <small>Vehicle Requirement</small>
                              <strong>{placementPopup.vehicleType}</strong>
                            </div>
                            <div>
                              <small>Configuration</small>
                              <strong>
                                {placementPopup.configuration || "—"}
                              </strong>
                            </div>
                            <div>
                              <small>Request Quantity</small>
                              <strong>
                                {placementPopup.vehicles.length} NOS
                              </strong>
                            </div>
                            <div>
                              <small>Order Sets</small>
                              <strong className="kam-placement-set-count">
                                {Number(placementPopup.setQty) > 0
                                  ? `${placementPopup.setQty} ${Number(placementPopup.setQty) === 1 ? "Set" : "Sets"}`
                                  : "Individual"}
                              </strong>
                            </div>
                          </div>
                          <section className="kam-placement-bulk">
                            <p>
                              Enter common details once and apply to selected
                              vehicles.
                            </p>
                            <div className="kam-placement-bulk-grid">
                              {Number(placementPopup.setQty) > 0 && (
                                <label>
                                  Set
                                  <select
                                    value={placementPopup.bulk.setNumber || ""}
                                    onChange={(event) => {
                                      const setNumber = event.target.value;
                                      setPlacementPopup((previous) => ({
                                        ...previous,
                                        bulk: { ...previous.bulk, setNumber },
                                      }));
                                    }}
                                  >
                                    <option value="">Keep existing set</option>
                                    {Array.from(
                                      { length: Number(placementPopup.setQty) },
                                      (_, i) => (
                                        <option key={i + 1} value={i + 1}>
                                          Set {String(i + 1).padStart(2, "0")}
                                        </option>
                                      ),
                                    )}
                                  </select>
                                </label>
                              )}
                              {[
                                ["origin", "Origin"],
                                ["destination", "Destination"],
                                ["placementDate", "Placement Date"],
                                ["totalKm", "Total KM"],
                              ].map(([field, label]) => (
                                <label key={field}>
                                  {label}
                                  <input
                                    type={
                                      field === "placementDate"
                                        ? "date"
                                        : field === "totalKm"
                                          ? "number"
                                          : "text"
                                    }
                                    min={field === "totalKm" ? 0 : undefined}
                                    step={
                                      field === "totalKm" ? "any" : undefined
                                    }
                                    placeholder={
                                      field === "placementDate"
                                        ? undefined
                                        : `Enter ${label.toLowerCase()}`
                                    }
                                    value={placementPopup.bulk[field]}
                                    onChange={(event) => {
                                      const value = event.target.value;
                                      setPlacementPopup((previous) => ({
                                        ...previous,
                                        bulk: {
                                          ...previous.bulk,
                                          [field]: value,
                                        },
                                      }));
                                    }}
                                  />
                                </label>
                              ))}
                            </div>
                            <div className="kam-placement-bulk-actions">
                              <label>
                                <input
                                  type="checkbox"
                                  checked={
                                    placementPopup.selected.length ===
                                    placementPopup.vehicles.length
                                  }
                                  onChange={(event) => {
                                    const checked = event.target.checked;
                                    setPlacementPopup((previous) => ({
                                      ...previous,
                                      selected: checked
                                        ? previous.vehicles.map((_, i) => i)
                                        : [],
                                    }));
                                  }}
                                />{" "}
                                Select All Vehicles
                              </label>
                              <button
                                type="button"
                                disabled={
                                  !placementPopup.selected.length ||
                                  !(
                                    placementPopup.bulk.setNumber ||
                                    (placementPopup.bulk.totalKm !== "" &&
                                      Number.isFinite(
                                        Number(placementPopup.bulk.totalKm),
                                      ) &&
                                      Number(placementPopup.bulk.totalKm) >=
                                        0) ||
                                    (placementPopup.bulk.origin.trim() &&
                                      placementPopup.bulk.destination.trim() &&
                                      placementPopup.bulk.placementDate)
                                  )
                                }
                                onClick={() =>
                                  setPlacementPopup((previous) => ({
                                    ...previous,
                                    vehicles: previous.vehicles.map(
                                      (vehicle, i) =>
                                        previous.selected.includes(i)
                                          ? {
                                              ...vehicle,
                                              ...(previous.bulk.origin.trim() &&
                                              previous.bulk.destination.trim() &&
                                              previous.bulk.placementDate
                                                ? {
                                                    origin:
                                                      previous.bulk.origin.trim(),
                                                    destination:
                                                      previous.bulk.destination.trim(),
                                                    placementDate:
                                                      previous.bulk
                                                        .placementDate,
                                                  }
                                                : {}),
                                              ...(previous.bulk.setNumber
                                                ? {
                                                    setNumber: Number(
                                                      previous.bulk.setNumber,
                                                    ),
                                                  }
                                                : {}),
                                              ...(previous.bulk.totalKm !==
                                                "" &&
                                              Number.isFinite(
                                                Number(previous.bulk.totalKm),
                                              ) &&
                                              Number(previous.bulk.totalKm) >= 0
                                                ? {
                                                    totalKm:
                                                      previous.bulk.totalKm,
                                                  }
                                                : {}),
                                            }
                                          : vehicle,
                                    ),
                                  }))
                                }
                              >
                                Apply to Selected (
                                {placementPopup.selected.length})
                              </button>
                            </div>
                          </section>
                          <div className="kam-placement-table-wrap">
                            <table className="kam-placement-table">
                              <thead>
                                <tr>
                                  {[
                                    "Vehicle",
                                    "Set",
                                    "Material Type",
                                    "Origin *",
                                    "Destination *",
                                    "Placement Date *",
                                    "Total KM",
                                  ].map((label) => (
                                    <th key={label}>{label}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {placementPopup.vehicles.map(
                                  (vehicle, index) => (
                                    <tr key={index}>
                                      <td>
                                        <label className="kam-placement-select-row">
                                          <input
                                            type="checkbox"
                                            aria-label={`Select vehicle ${index + 1}`}
                                            checked={placementPopup.selected.includes(
                                              index,
                                            )}
                                            onChange={(event) => {
                                              const checked =
                                                event.target.checked;
                                              setPlacementPopup((previous) => ({
                                                ...previous,
                                                selected: checked
                                                  ? [
                                                      ...previous.selected,
                                                      index,
                                                    ]
                                                  : previous.selected.filter(
                                                      (i) => i !== index,
                                                    ),
                                              }));
                                            }}
                                          />
                                          Vehicle {index + 1}
                                        </label>
                                      </td>
                                      <td>
                                        <select
                                          aria-label={`Set for vehicle ${index + 1}`}
                                          value={vehicle.setNumber || ""}
                                          onChange={(event) => {
                                            const setNumber =
                                              Number(event.target.value) ||
                                              null;
                                            setPlacementPopup((previous) => ({
                                              ...previous,
                                              vehicles: previous.vehicles.map(
                                                (item, i) =>
                                                  i === index
                                                    ? { ...item, setNumber }
                                                    : item,
                                              ),
                                            }));
                                          }}
                                        >
                                          <option value="">
                                            {Number(placementPopup.setQty)
                                              ? "Select set"
                                              : "Individual"}
                                          </option>
                                          {Array.from(
                                            {
                                              length: Math.max(
                                                0,
                                                Number(placementPopup.setQty) ||
                                                  0,
                                              ),
                                            },
                                            (_, i) => (
                                              <option key={i + 1} value={i + 1}>
                                                Set{" "}
                                                {String(i + 1).padStart(2, "0")}
                                              </option>
                                            ),
                                          )}
                                        </select>
                                      </td>
                                      <td>
                                        {placementPopup.materialType || "—"}
                                      </td>
                                      {[
                                        "origin",
                                        "destination",
                                        "placementDate",
                                        "totalKm",
                                      ].map((field) => (
                                        <td key={field}>
                                          <input
                                            autoFocus={
                                              index === 0 && field === "origin"
                                            }
                                            aria-label={`${field} for vehicle ${index + 1}`}
                                            type={
                                              field === "placementDate"
                                                ? "date"
                                                : field === "totalKm"
                                                  ? "number"
                                                  : "text"
                                            }
                                            placeholder={
                                              field === "origin"
                                                ? "Enter origin"
                                                : field === "destination"
                                                  ? "Enter destination"
                                                  : undefined
                                            }
                                            min={
                                              field === "totalKm"
                                                ? 0
                                                : undefined
                                            }
                                            step={
                                              field === "totalKm"
                                                ? "any"
                                                : undefined
                                            }
                                            value={vehicle[field] ?? ""}
                                            onChange={(event) => {
                                              const value = event.target.value;
                                              setPlacementPopup((previous) => ({
                                                ...previous,
                                                vehicles: previous.vehicles.map(
                                                  (v, i) =>
                                                    i === index
                                                      ? { ...v, [field]: value }
                                                      : v,
                                                ),
                                              }));
                                            }}
                                          />
                                        </td>
                                      ))}
                                    </tr>
                                  ),
                                )}
                              </tbody>
                            </table>
                          </div>
                          <small className="kam-placement-progress">
                            {
                              placementPopup.vehicles.filter(
                                (v) =>
                                  v.origin?.trim() &&
                                  v.destination?.trim() &&
                                  v.placementDate &&
                                  (Number(placementPopup.setQty) <= 0 ||
                                    (Number.isInteger(v.setNumber) &&
                                      v.setNumber >= 1 &&
                                      v.setNumber <=
                                        Number(placementPopup.setQty))),
                              ).length
                            }{" "}
                            of {placementPopup.vehicles.length} vehicle details
                            completed
                          </small>
                        </div>
                        <footer className="kam-placement-footer">
                          <span>
                            Total: {placementPopup.vehicles.length} Vehicles
                          </span>
                          <div>
                            <button
                              type="button"
                              onClick={() => setPlacementPopup(null)}
                            >
                              Cancel
                            </button>
                            <KeyAccountPermission permission="orders.edit">
                              <button
                                type="button"
                                disabled={placementPopup.vehicles.some(
                                  (v) =>
                                    !v.origin?.trim() ||
                                    !v.destination?.trim() ||
                                    !v.placementDate ||
                                    (v.totalKm != null &&
                                      v.totalKm !== "" &&
                                      (!Number.isFinite(Number(v.totalKm)) ||
                                        Number(v.totalKm) < 0)) ||
                                    (Number(placementPopup.setQty) > 0 &&
                                      (!Number.isInteger(v.setNumber) ||
                                        v.setNumber < 1 ||
                                        v.setNumber >
                                          Number(placementPopup.setQty))),
                                )}
                                onClick={() => {
                                  const { requirementId, vehicles } =
                                    placementPopup;
                                  setProjectAllocationRows((previous) => ({
                                    ...previous,
                                    [requirementId]: {
                                      ...previous[requirementId],
                                      vehicles,
                                    },
                                  }));
                                  setPlacementPopup(null);
                                }}
                              >
                                Save Details
                              </button>
                            </KeyAccountPermission>
                          </div>
                        </footer>
                      </div>
                    </div>,
                    document.body,
                  )}
                <ProjectRequestStatus
                  key={order._id || order.tripId}
                  order={order}
                />
              </section>
            </div>
          )}
          {/* =================================================
              ORDER PLACED - FINAL VERIFICATION
          ================================================= */}
          {activeStepIndex === (isProjectMovement(order) ? 5 : 4) && (
            <div className="kam-step-page kam-step-page-place-order">
              <section className="kam-place-order-section">
                {(!isPoDocumentComplete(order) ||
                  getStatusClass(
                    lifecycle?.[
                      lifecycle.findIndex(
                        (step) => step.key === "vendor-finalization",
                      )
                    ]?.status,
                  ) === "pending") && (
                  <div className="kam-optional-commercial-warning">
                    <strong>⚠ Optional items pending</strong>
                    <span>
                      {!isPoDocumentComplete(order) && "PO Document"}
                      {!isPoDocumentComplete(order) &&
                        getStatusClass(
                          lifecycle?.[
                            lifecycle.findIndex(
                              (step) => step.key === "vendor-finalization",
                            )
                          ]?.status,
                        ) === "pending" &&
                        " • "}
                      {getStatusClass(
                        lifecycle?.[
                          lifecycle.findIndex(
                            (step) => step.key === "vendor-finalization",
                          )
                        ]?.status,
                      ) === "pending" && "Vendor Finalization"}
                    </span>
                    <small>
                      {isIntercartingMovement(order)
                        ? "You can place this Intercarting order. These items can be completed later."
                        : "You can place the order and start tracking. These items can be completed later."}
                    </small>
                  </div>
                )}
                <div className="kam-place-order-heading">
                  <div>
                    <span className="kam-place-order-kicker">
                      FINAL VERIFICATION
                    </span>
                    <h3>Order Important Details</h3>
                    <p>
                      {isIntercartingMovement(order)
                        ? "Verify the commercial and PO details before placing this Intercarting order."
                        : "Verify the commercial and PO details before releasing this order to the Tracking team."}
                    </p>
                  </div>
                  <span className="kam-place-order-ready">
                    {hasPendingTransportReplacement(order)
                      ? "Replacement Pending"
                      : "Ready to Place"}
                  </span>
                </div>
                <div className="kam-place-order-detail-grid">
                  <div className="kam-place-order-detail">
                    <span>Order ID</span>
                    <strong>{order.tripId || "—"}</strong>
                  </div>
                  <div className="kam-place-order-detail">
                    <span>Final Rate</span>
                    <strong>
                      {formatAmount(
                        order?.orderFinalization?.finalRate ?? order?.finalRate,
                      )}
                    </strong>
                  </div>
                  <div className="kam-place-order-detail">
                    <span>PO Number</span>
                    <strong>{order?.poDocument?.poNumber || "—"}</strong>
                  </div>
                  <div className="kam-place-order-detail">
                    <span>PO Validity</span>
                    <strong>
                      {formatDate(order?.poDocument?.poValidityPeriod)}
                    </strong>
                  </div>
                  <div className="kam-place-order-detail">
                    <span>Billing GSTIN</span>
                    <strong>{order?.poDocument?.billingGstin || "—"}</strong>
                  </div>
                  <div className="kam-place-order-detail">
                    <span>Commercial Terms</span>
                    <strong>
                      {order?.orderFinalization?.commercialTerms ||
                        order?.commercialTerms ||
                        "—"}
                    </strong>
                  </div>
                  <div className="kam-place-order-detail kam-place-order-detail-wide">
                    <span>Delivery Commitment</span>
                    <strong>
                      {order?.orderFinalization?.deliveryCommitments ||
                        order?.deliveryCommitments ||
                        "—"}
                    </strong>
                  </div>
                </div>
              </section>
              <section className="kam-place-order-section">
                <div className="kam-place-order-heading">
                  <div>
                    <span className="kam-place-order-kicker">
                      APPROVED TRANSPORT
                    </span>
                    <h3>Transport Details</h3>
                    <p>
                      Final transporter selection approved against each vehicle
                      requirement.
                    </p>
                  </div>
                  <span className="kam-place-order-transport-count">
                    {isProjectMovement(order)
                      ? getLifecycleProjectConfirmed(order)
                      : approvedConfirmations.length}{" "}
                    Confirmed
                  </span>
                </div>
                {isProjectMovement(order) ? (
                  <ProjectPlacedTransport order={order} />
                ) : approvedConfirmations.length > 0 ? (
                  <div className="kam-place-order-table-wrap">
                    <table className="kam-place-order-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Vehicle Type</th>
                          <th>Configuration</th>
                          <th>Qty</th>
                          <th>Transporter</th>
                          <th>Confirmed Amount</th>
                          <th>Confirmed By</th>
                        </tr>
                      </thead>
                      <tbody>
                        {approvedConfirmations.map((confirmation, index) => {
                          const requirement = getRequirement(
                            order,
                            confirmation.requirementId,
                          );
                          const quotation = getQuotation(
                            order,
                            confirmation.quotationId,
                          );
                          return (
                            <tr
                              key={
                                confirmation.confirmationId ||
                                confirmation.requirementId ||
                                index
                              }
                            >
                              <td>
                                <span className="kam-client-row-no">
                                  {index + 1}
                                </span>
                              </td>
                              <td>
                                <strong>
                                  {requirement?.vehicleType || "—"}
                                </strong>
                              </td>
                              <td>{requirement?.configuration || "—"}</td>
                              <td>
                                <strong>
                                  {formatNumber(
                                    quotation?.quantity ??
                                      quotation?.vehicleQuantity ??
                                      1,
                                  )}
                                </strong>
                              </td>
                              <td>
                                <strong>{quotation?.transporter || "—"}</strong>
                                <LifecycleAllocationName value={quotation?.allocatedBy || quotation?.quotedBy} />
                              </td>
                              <td>{formatAmount(quotation?.amount)}</td>
                              <td>{confirmation?.confirmedBy || "—"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="kam-lifecycle-empty">
                    No approved transporter details are available.
                  </div>
                )}
              </section>
              <div className="kam-place-order-note">
                <span className="kam-place-order-note-icon" aria-hidden="true">
                  ✓
                </span>
                <div>
                  <strong>Final verification</strong>
                  <p>
                    {isIntercartingMovement(order)
                      ? "After you click Place Order, this order will be available on the Intercarting Orders page."
                      : "After you click Place Order, this order will move to Tracking. The Tracking team can then allocate actual vehicles, drivers, and manage daily movement updates."}
                  </p>
                </div>
              </div>
              {placeOrderMessage && (
                <div className="kam-form-success">{placeOrderMessage}</div>
              )}
              {placeOrderError && (
                <div className="kam-form-error">{placeOrderError}</div>
              )}
            </div>
          )}
          {/* =================================================
              TRACKING - ALLOCATED + PENDING VEHICLES
          ================================================= */}
          {activeStepIndex === (isProjectMovement(order) ? 6 : 5) &&
            !isIntercartingMovement(order) && (
              <div className="kam-step-page kam-step-page-allocated-vehicles">
                {/* TRACKING ALLOCATION SUMMARY */}
                <section className="kam-client-vehicle-section">
                  <SectionHeading
                    title="Vehicle Allocation Status"
                    description="Allocated and allocation-pending vehicles for this trip."
                    count={approvedTrackingVehicleCount}
                  />
                  <div className="kam-client-vehicle-table-wrap">
                    <table className="kam-client-vehicle-table">
                      <thead>
                        <tr>
                          <th>Required Vehicles</th>
                          <th>Allocated Vehicles</th>
                          <th>Allocation Pending</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>
                            <strong>{approvedTrackingVehicleCount}</strong>
                          </td>
                          <td>
                            <strong style={{ color: "#08776f" }}>
                              {totalAllocatedVehicles}
                            </strong>
                          </td>
                          <td>
                            <strong
                              style={{
                                color:
                                  pendingVehicleCount > 0
                                    ? "#b77900"
                                    : "#08776f",
                              }}
                            >
                              {pendingVehicleCount}
                            </strong>
                          </td>
                          <td>
                            {pendingVehicleCount > 0 ? (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "6px",
                                  padding: "6px 10px",
                                  border: "1px solid #f0c56a",
                                  borderRadius: "999px",
                                  background: "#fff7e2",
                                  color: "#9a6200",
                                  fontSize: "10px",
                                  fontWeight: 900,
                                }}
                              >
                                ⚠ {pendingVehicleCount} Pending
                              </span>
                            ) : (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "6px",
                                  padding: "6px 10px",
                                  border: "1px solid #b9ddd8",
                                  borderRadius: "999px",
                                  background: "#eefaf8",
                                  color: "#08776f",
                                  fontSize: "10px",
                                  fontWeight: 900,
                                }}
                              >
                                ✓ Fully Allocated
                              </span>
                            )}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </section>
                {isProjectMovement(order) ? (
                  <ProjectTrackingBatches
                    order={order}
                    approvedRows={approvedTrackingRows}
                    allocations={validTrackingAllocations}
                  />
                ) : (
                  <>
                    {/* ALLOCATED VEHICLES */}
                    <section className="kam-client-vehicle-section">
                      <SectionHeading
                        title="Allocated Vehicles"
                        description="Actual vehicles allocated and managed by the Tracking team."
                        count={totalAllocatedVehicles}
                      />
                      {validTrackingAllocations.length > 0 ? (
                        <div className="kam-client-vehicle-table-wrap">
                          <table className="kam-client-vehicle-table">
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>Vehicle Number</th>
                                <th>Requirement</th>
                                <th>Transporter</th>
                                <th>Driver</th>
                                <th>Current Location</th>
                                <th>Day</th>
                                <th>Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {validTrackingAllocations.map(
                                (allocation, index) => {
                                  const requirement = getRequirement(
                                    order,
                                    allocation.requirementId,
                                  );
                                  const confirmation =
                                    safeArray(order.vehicleConfirmations).find(
                                      (item) =>
                                        item.confirmationId ===
                                        allocation.confirmationId,
                                    ) ||
                                    getApprovedConfirmation(
                                      order,
                                      allocation.requirementId,
                                    );
                                  const quotation = getQuotation(
                                    order,
                                    allocation.quotationId ||
                                      confirmation?.quotationId,
                                  );
                                  const latest = getLatestTracking(allocation);
                                  const unloadingCompleted =
                                    String(allocation?.unloading?.status || "")
                                      .trim()
                                      .toLowerCase() === "completed";
                                  const vehicleStatus = unloadingCompleted
                                    ? "Reached"
                                    : latest?.status ||
                                      allocation?.latestTracking?.status ||
                                      allocation?.status ||
                                      "Idle";
                                  return (
                                    <tr key={allocation.allocationId || index}>
                                      <td>
                                        <span className="kam-client-row-no">
                                          {index + 1}
                                        </span>
                                      </td>
                                      <td>
                                        <div className="kam-simple-vehicle-number">
                                          <strong>
                                            {allocation.vehicleNumber || "—"}
                                          </strong>
                                          {safeArray(
                                            allocation.replacementHistory,
                                          ).length > 0 &&
                                            (() => {
                                              const history = safeArray(
                                                allocation.replacementHistory,
                                              );
                                              const vehicleChain = [
                                                history[0]?.oldVehicleNumber,
                                                ...history.map(
                                                  (item) =>
                                                    item?.newVehicleNumber,
                                                ),
                                              ].filter(Boolean);
                                              const uniqueVehicleChain =
                                                vehicleChain.filter(
                                                  (
                                                    vehicleNumber,
                                                    index,
                                                    array,
                                                  ) =>
                                                    index === 0 ||
                                                    vehicleNumber !==
                                                      array[index - 1],
                                                );
                                              return (
                                                <div
                                                  className="kam-simple-replacement-chain"
                                                  title={uniqueVehicleChain.join(
                                                    " → ",
                                                  )}
                                                >
                                                  {uniqueVehicleChain.map(
                                                    (vehicleNumber, index) => (
                                                      <React.Fragment
                                                        key={`${allocation.allocationId || allocation._id}-replacement-${vehicleNumber}-${index}`}
                                                      >
                                                        <span
                                                          className={
                                                            index ===
                                                            uniqueVehicleChain.length -
                                                              1
                                                              ? "current"
                                                              : "previous"
                                                          }
                                                        >
                                                          {vehicleNumber}
                                                        </span>
                                                        {index <
                                                          uniqueVehicleChain.length -
                                                            1 && <b>→</b>}
                                                      </React.Fragment>
                                                    ),
                                                  )}
                                                </div>
                                              );
                                            })()}
                                        </div>
                                      </td>
                                      <td>
                                        {requirement?.vehicleType ||
                                          allocation.requirementId ||
                                          "—"}
                                      </td>
                                      <td>
                                        {quotation?.transporter ||
                                          confirmation?.selectedTransport ||
                                          confirmation?.transporter ||
                                          "—"}
                                      </td>
                                      <td>
                                        <strong>
                                          {allocation?.driver?.name ||
                                            allocation?.driverName ||
                                            "—"}
                                        </strong>
                                        {(allocation?.driver?.contactNumber ||
                                          allocation?.driverNumber) && (
                                          <small style={{ display: "block" }}>
                                            {allocation?.driver
                                              ?.contactNumber ||
                                              allocation?.driverNumber}
                                          </small>
                                        )}
                                      </td>
                                      <td>
                                        {latest?.currentLocation ||
                                          allocation?.todayLocation ||
                                          "—"}
                                      </td>
                                      <td>{latest?.day || "—"}</td>
                                      <td>
                                        <span
                                          className={`approval-status ${getStatusClass(
                                            vehicleStatus,
                                          )}`}
                                        >
                                          {vehicleStatus}
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                },
                              )}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="kam-lifecycle-empty">
                          No vehicles have been allocated by the Tracking team
                          yet.
                        </div>
                      )}
                    </section>
                    {/* ALLOCATION PENDING VEHICLES */}
                    <section className="kam-client-vehicle-section">
                      <SectionHeading
                        title="Allocation Pending Vehicles"
                        description="Vehicle quantity still waiting for actual vehicle allocation by the Tracking team."
                        count={pendingVehicleCount}
                      />
                      {pendingVehicleCount > 0 ? (
                        <div className="kam-client-vehicle-table-wrap">
                          <table className="kam-client-vehicle-table">
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>Requirement ID</th>
                                <th>Vehicle Requirement</th>
                                <th>Required</th>
                                <th>Allocated</th>
                                <th>Pending</th>
                                <th>Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {approvedTrackingRows
                                .map((approvedItem) => {
                                  const requirement = getRequirement(
                                    order,
                                    approvedItem.requirementId,
                                  );
                                  const requiredQty =
                                    approvedItem.approvedQuantity;
                                  const allocatedQty = Math.min(
                                    getAllocatedQuantityForRequirement(
                                      approvedItem.requirementId,
                                    ),
                                    requiredQty,
                                  );
                                  const pendingQty = Math.max(
                                    requiredQty - allocatedQty,
                                    0,
                                  );
                                  return {
                                    requirement,
                                    requiredQty,
                                    allocatedQty,
                                    pendingQty,
                                  };
                                })
                                .filter((item) => item.pendingQty > 0)
                                .map((item, index) => (
                                  <tr
                                    key={
                                      item.requirement?.requirementId || index
                                    }
                                  >
                                    <td>
                                      <span className="kam-client-row-no">
                                        {index + 1}
                                      </span>
                                    </td>
                                    <td>
                                      <strong>
                                        {item.requirement?.requirementId || "—"}
                                      </strong>
                                    </td>
                                    <td>
                                      <strong>
                                        {item.requirement?.vehicleType || "—"}
                                      </strong>
                                      {item.requirement?.configuration && (
                                        <small style={{ display: "block" }}>
                                          {item.requirement.configuration}
                                        </small>
                                      )}
                                    </td>
                                    <td>
                                      <strong>{item.requiredQty}</strong>
                                    </td>
                                    <td>
                                      <strong style={{ color: "#08776f" }}>
                                        {item.allocatedQty}
                                      </strong>
                                    </td>
                                    <td>
                                      <strong style={{ color: "#b77900" }}>
                                        {item.pendingQty}
                                      </strong>
                                    </td>
                                    <td>
                                      <span
                                        style={{
                                          display: "inline-flex",
                                          alignItems: "center",
                                          gap: "6px",
                                          padding: "6px 10px",
                                          border: "1px solid #f0c56a",
                                          borderRadius: "999px",
                                          background: "#fff7e2",
                                          color: "#9a6200",
                                          fontSize: "10px",
                                          fontWeight: 900,
                                        }}
                                      >
                                        ⚠ Allocation Pending
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="kam-lifecycle-empty">
                          ✓ All required vehicles have been allocated.
                        </div>
                      )}
                    </section>
                  </>
                )}
              </div>
            )}
          {/* INVOICE & PAYMENT */}
          {activeStepIndex === (isProjectMovement(order) ? 7 : 6) && (
            <FinanceTable
              mode="invoice"
              order={workingOrder}
              locked={completedCurrentOrder}
              onSaved={(updated) => {
                setLocalOrder(updated);
                onOrderUpdated?.(updated);
              }}
            />
          )}
          {/* =================================================
              TRIP COMPLETE - COMPACT OVERALL SUMMARY
              READ ONLY
          ================================================= */}
          {activeStepIndex === (isProjectMovement(order) ? 8 : 7) &&
            String(
              lifecycle.find((step) => step.key === "trip-complete")?.status ||
                "",
            )
              .trim()
              .toLowerCase() === "completed" && (
              <div className="kam-step-page kam-step-page-trip-complete">
                {/* ORDER SUMMARY */}
                <section className="kam-client-vehicle-section">
                  <SectionHeading
                    title="Trip Complete"
                    description="Compact final summary of the completed trip."
                    count={allocations.length}
                  />
                  <div className="kam-client-trip-grid">
                    <ReadOnlyField label="Order ID" value={order.tripId} />
                    <ReadOnlyField label="Customer" value={order.customer} />
                    {!isIntercartingEdit &&
                      String(order.materialType || "").trim() && (
                        <ReadOnlyField
                          label="Material Type"
                          value={order.materialType}
                        />
                      )}
                    {!isIntercartingEdit &&
                      (String(order.origin || "").trim() ||
                        String(order.destination || "").trim()) && (
                        <ReadOnlyField
                          label="Route"
                          value={`${order.origin || "—"} → ${order.destination || "—"}`}
                        />
                      )}
                    {!isCraneOrder &&
                      String(order.placementDate || "").trim() && (
                        <ReadOnlyField
                          label="Placement Date"
                          value={formatDate(order.placementDate)}
                        />
                      )}
                    <ReadOnlyField
                      label={isCraneOrder ? "Weight in Tons" : "Total Vehicles"}
                      value={
                        isCraneOrder
                          ? craneRequestWeight != null &&
                            craneRequestWeight !== ""
                            ? `${craneRequestWeight} TON`
                            : "—"
                          : Number(order?.totalVehicles) > 0
                            ? `${order.totalVehicles} NOS`
                            : totalRequiredVehicles > 0
                              ? `${totalRequiredVehicles} NOS`
                              : "—"
                      }
                    />
                  </div>
                </section>
                {/* COMMERCIAL & PO */}
                <section className="kam-client-vehicle-section">
                  <SectionHeading
                    title="Commercial & PO"
                    description="Final commercial and purchase order information."
                  />
                  <div className="kam-client-trip-grid">
                    <ReadOnlyField
                      label="Final Rate"
                      value={formatAmount(
                        order?.orderFinalization?.finalRate ?? order?.finalRate,
                      )}
                    />
                    <ReadOnlyField
                      label="Commercial Terms"
                      value={
                        order?.orderFinalization?.commercialTerms ??
                        order?.commercialTerms
                      }
                    />
                    <ReadOnlyField
                      label="PO Number"
                      value={order?.poDocument?.poNumber}
                    />
                    <ReadOnlyField
                      label="PO Validity"
                      value={formatDate(order?.poDocument?.poValidityPeriod)}
                    />
                    <ReadOnlyField
                      label="Billing GSTIN"
                      value={order?.poDocument?.billingGstin}
                    />
                    <ReadOnlyField
                      label="PO Status"
                      value={order?.poDocument?.status}
                    />
                  </div>
                </section>
                {/* VEHICLE SUMMARY */}
                <section className="kam-client-vehicle-section">
                  <SectionHeading
                    title="Vehicle Summary"
                    description="Final vehicle, transporter, driver and delivery status."
                    count={allocations.length}
                  />
                  {allocations.length > 0 ? (
                    <div className="kam-client-vehicle-table-wrap">
                      <table className="kam-client-vehicle-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Vehicle Number</th>
                            <th>Vehicle Type</th>
                            <th>Transporter</th>
                            <th>Driver</th>
                            <th>Final Location</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {allocations.map((allocation, index) => {
                            const requirement = getRequirement(
                              order,
                              allocation.requirementId,
                            );
                            const confirmation =
                              safeArray(order.vehicleConfirmations).find(
                                (item) =>
                                  item.confirmationId ===
                                  allocation.confirmationId,
                              ) ||
                              getApprovedConfirmation(
                                order,
                                allocation.requirementId,
                              );
                            const quotation = getQuotation(
                              order,
                              allocation.quotationId ||
                                confirmation?.quotationId,
                            );
                            const latest = getLatestTracking(allocation);
                            return (
                              <tr
                                key={
                                  allocation.allocationId ||
                                  allocation._id ||
                                  index
                                }
                              >
                                <td>
                                  <span className="kam-client-row-no">
                                    {index + 1}
                                  </span>
                                </td>
                                <td>
                                  <strong>
                                    {allocation.vehicleNumber || "—"}
                                  </strong>
                                </td>
                                <td>{requirement?.vehicleType || "—"}</td>
                                <td>{quotation?.transporter || "—"}</td>
                                <td>
                                  <strong>
                                    {allocation?.driver?.name || "—"}
                                  </strong>
                                </td>
                                <td>
                                  {latest?.currentLocation ||
                                    order.destination ||
                                    "—"}
                                </td>
                                <td>
                                  <span
                                    className={`approval-status ${getStatusClass(
                                      allocation?.unloading?.status ||
                                        latest?.status ||
                                        "Pending",
                                    )}`}
                                  >
                                    {allocation?.unloading?.status ||
                                      latest?.status ||
                                      "Pending"}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="kam-lifecycle-empty">
                      No allocated vehicle data is available.
                    </div>
                  )}
                </section>
                {/* FINAL COMPLETION */}
                <section className="kam-client-vehicle-section">
                  <SectionHeading
                    title="Completion"
                    description="Final trip completion status."
                  />
                  <div className="kam-client-trip-grid">
                    <ReadOnlyField
                      label="Trip Stage"
                      value={order?.stage || "Trip Complete"}
                    />
                    <ReadOnlyField
                      label="Trip Status"
                      value={order?.status || "Completed"}
                    />
                    <ReadOnlyField
                      label="Completed Vehicles"
                      value={`${
                        allocations.filter(
                          (item) =>
                            String(item?.unloading?.status || "")
                              .trim()
                              .toLowerCase() === "completed",
                        ).length
                      } / ${allocations.length}`}
                    />
                  </div>
                </section>
              </div>
            )}
          {/* Show only changes belonging to the currently selected lifecycle page. */}
          {(() => {
            const historyByStage = [
              ["enquiry", "requirement", "trip detail", "order detail"],
              ["finalization", "commercial", "approval"],
              ["po document", "purchase order", "po details"],
              ["vendor", "quotation", "transport"],
              ["order placed", "placement"],
              [
                "tracking",
                "allocation",
                "vehicle detail",
                "driver",
                "escort",
                "supervisor",
              ],
              ["invoice", "payment", "billing"],
              ["trip complete", "completion", "unloading"],
            ];
            const historyOrder = workingOrder || order;
            const stageHistory = safeArray(
              historyOrder?.lifecycleChangeHistory,
            ).filter((item) => {
              const section = String(item?.section || "")
                .trim()
                .toLowerCase();
              const field = String(item?.field || "")
                .trim()
                .toLowerCase();
              // The corrections endpoint stores many sections as "Order Lifecycle".
              // Route those records to their actual stage using the field path.
              if (section === "order lifecycle") {
                if (field.startsWith("orderfinalization.")) {
                  return activeStepIndex === 1;
                }
                if (field.startsWith("allocatedvehicles.")) {
                  return activeStepIndex === (isProjectMovement(order) ? 6 : 5);
                }
                return activeStepIndex === 0;
              }
              return (historyByStage[activeStepIndex] || []).some((term) =>
                section.includes(term),
              );
            });
            if (activeStepIndex === 1) {
              stageHistory.push(
                ...safeArray(historyOrder?.amountChangeHistory).map((item) => ({
                  section: "Amount Change",
                  field: item.fieldLabel || item.field,
                  oldValue: formatAmount(item.oldAmount),
                  newValue: formatAmount(item.newAmount),
                  updatedBy: item.changedBy,
                  updatedAt: item.changedAt,
                })),
              );
            }
            stageHistory.sort(
              (a, b) => new Date(a.updatedAt || 0) - new Date(b.updatedAt || 0),
            );
            return (
              <section className="kam-change-history">
                <div className="kam-change-history-header">
                  <h3>Change History</h3>
                  <span>{stageHistory.length} changes</span>
                </div>
                {stageHistory.length ? (
                  <div className="kam-history-table-wrap">
                    <table className="kam-history-table">
                      <thead>
                        <tr>
                          <th>Date & Time</th>
                          <th>Section</th>
                          <th>Field</th>
                          <th>Previous Value</th>
                          <th>New Value</th>
                          <th>Updated By</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...stageHistory].reverse().map((item, index) => (
                          <tr key={`${item.updatedAt}-${index}`}>
                            <td>{formatDateTime(item.updatedAt)}</td>
                            <td>{item.section}</td>
                            <td>{item.field}</td>
                            <td title={item.oldValue}>
                              {item.oldValue || "—"}
                            </td>
                            <td title={item.newValue}>
                              {item.newValue || "—"}
                            </td>
                            <td>{item.updatedBy}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="kam-history-empty">No changes recorded yet.</p>
                )}
              </section>
            );
          })()}
        </div>
        {/* =================================================
            FOOTER
        ================================================= */}
        <div className="kam-actions kam-workflow-footer">
          <div className="kam-readonly-field">
            Current Stage: <strong>{displayCurrentStage}</strong>
          </div>
          <div className="kam-footer-action-buttons">
            {completedDisplayedOrder && (
              <>
                <span className="kam-completed-readonly-label">
                  ✓ Trip Completed · Read Only
                </span>
                <button
                  type="button"
                  className="kam-footer-close-btn"
                  onClick={requestLifecycleClose}
                >
                  Close
                </button>
              </>
            )}
            {!completedDisplayedOrder && editOpen && (
              <>
                <button
                  type="button"
                  className="kam-footer-close-btn"
                  disabled={editSaving}
                  onClick={() => {
                    setEditOpen(false);
                    setEditError("");
                  }}
                >
                  Cancel
                </button>
                <KeyAccountPermission permission="lifecycle.edit">
                  <button
                    type="button"
                    className="kam-request-approval-btn"
                    disabled={editSaving || poSaving}
                    onClick={() => saveAllLifecycleEdits()}
                  >
                    {editSaving || poSaving ? (
                      <ICButtonBusy label="Saving changes..." />
                    ) : (
                      "Save Changes"
                    )}
                  </button>
                </KeyAccountPermission>
              </>
            )}
            {!completedDisplayedOrder && !editOpen && (
              <>
                {/* ENQUIRY */}
                {activeStepIndex === 0 && (
                  <button
                    type="button"
                    className={`kam-request-approval-btn ${
                      currentLifecycleIndex > 0
                        ? "kam-approval-approved-btn"
                        : ""
                    }`}
                    disabled={currentLifecycleIndex > 0}
                    onClick={() => {
                      if (currentLifecycleIndex === 0) {
                        setActiveStepIndex(1);
                        showToast(
                          "Order Finalization opened. Complete the details and request approval.",
                          "info",
                        );
                      }
                    }}
                  >
                    {currentLifecycleIndex > 0 ? (
                      <>
                        <span aria-hidden="true">✓</span>
                        <span>Order Finalization Started</span>
                      </>
                    ) : (
                      <>
                        <span>Order Finalization</span>
                        <span aria-hidden="true">→</span>
                      </>
                    )}
                  </button>
                )}
                {/* ORDER FINALIZATION */}
                {activeStepIndex === 1 && (
                  <>
                    {!finalizationLocked && (
                      <KeyAccountPermission
                        permission={["orders.edit", "orders.discussion"]}
                        any
                      >
                        <button
                          type="button"
                          className="kam-request-approval-btn"
                          disabled={finalizationSaving}
                          onClick={() => saveOrderFinalization(false)}
                        >
                          {finalizationSaving ? (
                            <ICButtonBusy label="Saving changes..." />
                          ) : (
                            "Save Changes"
                          )}
                        </button>
                      </KeyAccountPermission>
                    )}
                    {order?.orderApproval?.status === "Approved" ? (
                      <button
                        type="button"
                        className="kam-request-approval-btn kam-approval-approved-btn"
                        disabled
                      >
                        <span aria-hidden="true">✓</span>
                        <span>Approved</span>
                      </button>
                    ) : approvalRequested ||
                      (order?.orderApproval?.status === "Pending" &&
                        Boolean(order?.orderApproval?.requestedAt)) ? (
                      <button
                        type="button"
                        className="kam-request-approval-btn kam-approval-waiting-btn"
                        disabled
                      >
                        <span className="kam-waiting-dot" aria-hidden="true" />
                        <span>Waiting for Approval</span>
                      </button>
                    ) : (
                      <KeyAccountPermission permission="orders.confirmRate">
                        <button
                          type="button"
                          className="kam-request-approval-btn"
                          disabled={finalizationSaving}
                          onClick={() => saveOrderFinalization(true)}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              d="M22 2 11 13"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <path
                              d="m22 2-7 20-4-9-9-4 20-7Z"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span>
                            {orderApprovalRejected
                              ? "Request Approval Again"
                              : "Request for Approval"}
                          </span>
                        </button>
                      </KeyAccountPermission>
                    )}
                  </>
                )}
                {/* VENDOR FINALIZATION */}
                {activeStepIndex === (isProjectMovement(order) ? 4 : 3) && (
                  <>
                    {!vehicleApprovalCompleted ? (
                      <button
                        type="button"
                        className="kam-request-approval-btn kam-approval-waiting-btn"
                        disabled
                      >
                        <span className="kam-waiting-dot" aria-hidden="true" />
                        <span>Waiting for Vehicle Approval</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="kam-request-approval-btn kam-approval-approved-btn"
                        disabled
                      >
                        <span aria-hidden="true">✓</span>
                        <span>Approved</span>
                      </button>
                    )}
                  </>
                )}
                {/* PO DOCUMENT */}
                {isProjectMovement(order) && activeStepIndex === 2 && (
                  <button
                    type="button"
                    className="kam-request-approval-btn kam-po-save-btn"
                    onClick={() => setActiveStepIndex(3)}
                  >
                    <span>Continue Without PO</span>
                    <span aria-hidden="true">→</span>
                  </button>
                )}
                {/* ORDER PLACED */}
                {activeStepIndex === (isProjectMovement(order) ? 5 : 4) &&
                  (currentLifecycleIndex >=
                    (isProjectMovement(order) ? 6 : 5) ||
                  String(order?.stage || "")
                    .trim()
                    .toLowerCase() === "tracking" ||
                  String(order?.orderPlaced?.status || "")
                    .trim()
                    .toLowerCase() === "completed" ? (
                    <button
                      type="button"
                      className="kam-request-approval-btn kam-place-order-btn kam-approval-approved-btn"
                      disabled
                    >
                      <span aria-hidden="true">✓</span>
                      <span>Order Placed</span>
                    </button>
                  ) : (
                    <KeyAccountPermission permission="orders.edit">
                      <button
                        type="button"
                        className="kam-request-approval-btn kam-place-order-btn"
                        disabled={
                          placeOrderSaving ||
                          hasPendingTransportReplacement(order)
                        }
                        onClick={placeOrder}
                      >
                        <span aria-hidden="true">✓</span>
                        <span>
                          {placeOrderSaving
                            ? "Placing Order..."
                            : hasPendingTransportReplacement(order)
                              ? "Replacement Pending"
                              : "Place Order"}
                        </span>
                        {!placeOrderSaving && <span aria-hidden="true">→</span>}
                      </button>
                    </KeyAccountPermission>
                  ))}
                <button
                  type="button"
                  className="kam-footer-close-btn"
                  onClick={requestLifecycleClose}
                >
                  Close
                </button>
              </>
            )}
          </div>
        </div>
      </section>
      {showUnsavedClose && (
        <div
          className="kam-unsaved-confirm-overlay"
          role="presentation"
          onMouseDown={(event) => event.stopPropagation()}
        >
          <section
            className="kam-unsaved-confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="kam-unsaved-confirm-title"
            aria-describedby="kam-unsaved-confirm-description"
          >
            <div className="kam-unsaved-confirm-icon" aria-hidden="true">
              !
            </div>
            <h3 id="kam-unsaved-confirm-title">Unsaved Changes</h3>
            <p id="kam-unsaved-confirm-description">
              Your latest changes have not been saved. Do you want to close this
              order without saving them?
            </p>
            <div className="kam-unsaved-confirm-actions">
              <button
                type="button"
                className="kam-unsaved-confirm-stay"
                autoFocus
                onClick={() => setShowUnsavedClose(false)}
              >
                Continue Editing
              </button>
              <button
                type="button"
                className="kam-unsaved-confirm-discard"
                onClick={() => {
                  setShowUnsavedClose(false);
                  onClose();
                }}
              >
                Close Without Saving
              </button>
            </div>
          </section>
        </div>
      )}
      {/* PROFESSIONAL TOAST */}
      {toast && (
        <div
          className={`kam-toast kam-toast-${toast.type}`}
          role="status"
          aria-live="polite"
          key={toast.id}
        >
          <div className="kam-toast-icon" aria-hidden="true">
            {toast.type === "success"
              ? "✓"
              : toast.type === "error"
                ? "!"
                : toast.type === "warning"
                  ? "!"
                  : "i"}
          </div>
          <div className="kam-toast-content">
            <strong>
              {toast.type === "success"
                ? "Success"
                : toast.type === "error"
                  ? "Action Failed"
                  : toast.type === "warning"
                    ? "Required"
                    : "Information"}
            </strong>
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            className="kam-toast-close"
            onClick={() => setToast(null)}
            aria-label="Close notification"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
};
export default function LifecycleEntry() {
  const identity = useContext(EmployeeAccessContext);
  return (
    <LifecyclePage
      key={
        identity
          ? identity.id + JSON.stringify(identity.effectivePermissions)
          : "admin"
      }
    />
  );
}

function LifecyclePage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const back = () =>
    navigate("/trip-dashboard/key-account", {
      replace: true,
      state: { listState: state?.listState },
    });
  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    async function load() {
      try {
        const response = await lifecycleApiFetch(
          `${TRIP_API_URL}/${encodeURIComponent(orderId)}`,
          {
            headers: {
              Accept: "application/json",
            },
            signal: controller.signal,
          },
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok)
          throw new Error(payload.message || "Unable to load order.");
        const order = payload.data || payload.trip || payload.order || payload;
        if (!order?._id) throw new Error("Order not found.");
        if (!controller.signal.aborted) setResult({ id: orderId, order });
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({ id: orderId, error: error.message });
      }
    }
    load();
    return () => controller.abort();
  }, [orderId, retry]);
  if (result?.id !== orderId || !result?.order) {
    const error = result?.id === orderId ? result.error : null;
    return (
      <section className="kam-route-loader" aria-busy={!error}>
        <header className="kam-route-loader-header">
          <button type="button" onClick={back}>
            ← Back to My Data
          </button>
          <div>
            <small>ORDER LIFECYCLE</small>
            <strong>
              {error ? "Order unavailable" : "Loading order details"}
            </strong>
          </div>
        </header>
        {!error && (
          <div className="kam-route-loader-steps" aria-hidden="true">
            {Array.from({ length: 9 }, (_, i) => (
              <div key={i}>
                <i />
                <span />
              </div>
            ))}
          </div>
        )}
        <div className="kam-route-loader-body">
          {!error && (
            <div className="kam-route-loader-grid" aria-hidden="true">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i}>
                  <i />
                  <span />
                </div>
              ))}
            </div>
          )}
          <div
            className="kam-route-loader-message"
            role={error ? "alert" : "status"}
          >
            <div
              className={
                error ? "kam-route-loader-warning" : "kam-route-loader-spinner"
              }
              aria-hidden="true"
            >
              {error ? "!" : ""}
            </div>
            <strong>
              {error ? "Unable to load order" : "Loading latest order..."}
            </strong>
            <p>
              {error ||
                "Please wait while we retrieve the latest order information."}
            </p>
            {error && (
              <button type="button" onClick={() => setRetry((v) => v + 1)}>
                Retry
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }
  return (
    <Lifecyclemodal
      key={orderId}
      order={result.order}
      pageMode
      preloaded
      initialEdit={Boolean(state?.initialEdit)}
      initialStep={state?.initialStep}
      onClose={back}
      onOrderUpdated={(order) => setResult({ id: orderId, order })}
    />
  );
}

function FinanceTable({ mode, order, locked, onSaved }) {
  const [popup, setPopup] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const po = mode === "po",
    data = order?.invoicePayment || {};
  const rows = po
    ? [order?.poDocument, ...safeArray(order?.additionalPoDocuments)].filter(
        (x) => x?.poNumber,
      )
    : safeArray(data.invoices).length
      ? data.invoices
      : data.invoiceNumber
        ? [
            {
              ...data,
              _id: "legacy",
              payments: safeArray(data.payments).length
                ? data.payments
                : Number(data.receivedAmount) > 0 && data.paymentDate
                  ? [
                      {
                        amount: data.receivedAmount,
                        paymentDate: data.paymentDate,
                        remarks: data.paymentRemarks,
                      },
                    ]
                  : [],
            },
          ]
        : [];
  const money = (v) =>
    v == null
      ? "—"
      : Number(v).toLocaleString("en-IN", {
          style: "currency",
          currency: "INR",
        });
  const paid = (x) =>
    safeArray(x.payments).reduce(
      (n, p) => n + Math.round(Number(p.amount) * 100),
      0,
    ) / 100;
  const due = (x) =>
    Math.max(
      0,
      Math.round(Number(x.totalAmount || 0) * 100) - Math.round(paid(x) * 100),
    ) / 100;
  const sum = (key) =>
    rows.reduce((n, x) => n + Math.round(Number(x[key] || 0) * 100), 0) / 100;
  const totalPo =
    [order?.poDocument, ...safeArray(order?.additionalPoDocuments)]
      .filter((x) => x?.poNumber)
      .reduce((n, x) => n + Math.round(Number(x.netAmount || 0) * 100), 0) /
    100;
  const poStatus = (x) => {
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const day = (v) =>
      v && Number.isFinite(new Date(v).getTime())
        ? new Date(v).toISOString().slice(0, 10)
        : "";
    const expiry = day(x.poValidityPeriod),
      start = day(x.poDate);
    if (!expiry) return "Pending";
    if (expiry < today) return "Expired";
    if (start > today) return "Upcoming";
    return (Date.parse(expiry) - Date.parse(today)) / 86400000 <= 7
      ? "Expiring Soon"
      : "Active";
  };
  const statusBadge = (status) => (
    <span
      className={`finance-status status-${status.toLowerCase().replace(/ /g, "-")}`}
    >
      {status}
    </span>
  );
  const open = (kind, row) => {
    if (
      !canKeyAccount(
        kind === "history"
          ? "payments.view"
          : kind === "payment"
            ? "payments.add"
            : po
              ? "documents.upload"
              : "invoices.add",
      )
    )
      return;
    setError("");
    setPopup({
      kind,
      row,
      amount: "",
      gst: "0",
      number: "",
      date: "",
      expiry: "",
      gstin: order?.poDocument?.billingGstin || "",
      remarks: "",
      file: null,
    });
  };
  const change = (key, value) => setPopup((p) => ({ ...p, [key]: value }));
  const base = `${TRIP_API_URL}/${encodeURIComponent(order?._id || "")}`;
  const save = async (e) => {
    e.preventDefault();
    if (busy || locked) return;
    setBusy(true);
    setError("");
    try {
      let url, options;
      if (popup.kind === "payment") {
        url = base + "/invoice-payment/payments";
        options = {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            invoiceId: popup.row._id,
            amount: popup.amount,
            paymentDate: popup.date,
            remarks: popup.remarks,
          }),
        };
      } else {
        const f = new FormData();
        if (po) {
          url = base + "/po-document";
          Object.entries({
            append: "true",
            poNumber: popup.number,
            poDate: popup.date,
            poValidityPeriod: popup.expiry,
            billingGstin: popup.gstin,
            poAmount: popup.amount,
            gstPercentage: popup.gst,
          }).forEach(([k, v]) => f.append(k, v));
          f.append("document", popup.file);
        } else {
          url = base + "/invoice-payment";
          Object.entries({
            invoiceNumber: popup.number,
            invoiceDate: popup.date,
            amount: popup.amount,
            gstPercentage: popup.gst,
            remarks: popup.remarks,
          }).forEach(([k, v]) => f.append(k, v));
          if (popup.file) f.append("invoiceDocument", popup.file);
        }
        options = { method: "PUT", body: f };
      }
      const response = await lifecycleApiFetch(url, options),
        result = await response.json();
      if (!response.ok || !result.data?._id)
        throw new Error(result.message || "Unable to save record.");
      onSaved(result.data);
      setPopup(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const documentAction = async (row, download) => {
    const preview = download ? null : window.open("about:blank", "_blank");
    try {
      if (!download && !preview)
        throw new Error("Allow popups to view documents.");
      if (preview) preview.opener = null;
      const q = new URLSearchParams({
        disposition: download ? "attachment" : "inline",
      });
      if (po && row._id) q.set("poId", row._id);
      if (!po && row._id !== "legacy") q.set("invoiceId", row._id);
      const response = await lifecycleApiFetch(
        base +
          (po ? "/po-document/file" : "/invoice-payment/invoiceDocument/file") +
          "?" +
          q,
      );
      if (!response.ok) throw new Error("Document unavailable.");
      const url = URL.createObjectURL(await response.blob());
      if (download) {
        const a = document.createElement("a");
        a.href = url;
        a.download =
          (po ? row.fileName : row.invoiceDocument?.fileName) || "document";
        a.click();
      } else preview.location.replace(url);
      setTimeout(() => URL.revokeObjectURL(url), 300000);
    } catch (e) {
      preview?.close();
      setError(e.message);
    }
  };
  const input = (label, key, type = "text", extra = {}) => (
    <label>
      {label}
      <input
        required
        type={type}
        value={popup[key]}
        onChange={(e) => change(key, e.target.value)}
        {...extra}
      />
    </label>
  );
  return (
    <section className="kam-finance-table">
      <header>
        <h3>{po ? "PO Documents" : "Invoice & Payment"}</h3>
        <KeyAccountPermission
          permission={po ? "documents.upload" : "invoices.add"}
        >
          <button disabled={locked} onClick={() => open(po ? "po" : "invoice")}>
            + Add {po ? "PO" : "Invoice"}
          </button>
        </KeyAccountPermission>
      </header>
      {error && !popup && <p role="alert">{error}</p>}
      {!po && (
        <div className="kam-finance-summary">
          {[
            ["Total PO Amount", totalPo],
            ["Invoiced Amount", sum("totalAmount")],
            ["Received Amount", rows.reduce((n, x) => n + paid(x), 0)],
            ["Outstanding", rows.reduce((n, x) => n + due(x), 0)],
          ]
            .filter(
              ([label]) =>
                !["Received Amount", "Outstanding"].includes(label) ||
                canKeyAccount("payments.view"),
            )
            .map(([label, value], i) => (
              <div key={label} className={`finance-metric metric-${i}`}>
                <span>{label}</span>
                <strong>{money(value)}</strong>
              </div>
            ))}
        </div>
      )}
      <div className="kam-finance-scroll">
        <table>
          <thead>
            <tr>
              {(po
                ? [
                    "PO Number",
                    "Type",
                    "PO Date",
                    "Expiry Date",
                    "PO Value",
                    "GST",
                    "Net Amount",
                    "Status",
                    "Document",
                  ]
                : [
                    "Invoice Number",
                    "Date",
                    "Amount",
                    "GST",
                    "Net Amount",
                    "Received",
                    "Balance",
                    "Status",
                    "Document",
                    "Action",
                  ]
              ).map((x) => (
                <th
                  key={x}
                  hidden={
                    !po &&
                    (["Received", "Balance", "Status", "Action"].includes(x)
                      ? !canKeyAccount("payments.view")
                      : !canKeyAccount("invoices.view"))
                  }
                >
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((x, i) => (
              <tr key={x._id || i}>
                {po ? (
                  <>
                    <td>{x.poNumber}</td>
                    <td>{x.poType || "Original PO"}</td>
                    <td>{formatDate(x.poDate)}</td>
                    <td>{formatDate(x.poValidityPeriod)}</td>
                    <td>{money(x.poAmount)}</td>
                    <td hidden={!po && !canKeyAccount("invoices.view")}>
                      {x.poAmount == null ? "—" : `${x.gstPercentage}%`}
                    </td>
                    <td>{money(x.netAmount)}</td>
                    <td>{statusBadge(poStatus(x))}</td>
                  </>
                ) : (
                  <>
                    <td hidden={!po && !canKeyAccount("invoices.view")}>
                      {x.invoiceNumber}
                    </td>
                    <td hidden={!po && !canKeyAccount("invoices.view")}>
                      {formatDate(x.invoiceDate)}
                    </td>
                    <td hidden={!po && !canKeyAccount("invoices.view")}>
                      {money(x.invoiceAmount)}
                    </td>
                    <td hidden={!po && !canKeyAccount("invoices.view")}>
                      {x.gstPercentage}%
                    </td>
                    <td hidden={!po && !canKeyAccount("invoices.view")}>
                      {money(x.totalAmount)}
                    </td>
                    <td hidden={!po && !canKeyAccount("payments.view")}>
                      {money(paid(x))}
                    </td>
                    <td hidden={!po && !canKeyAccount("payments.view")}>
                      {money(due(x))}
                    </td>
                    <td hidden={!po && !canKeyAccount("payments.view")}>
                      {statusBadge(
                        due(x) <= 0 && Number(x.totalAmount) > 0
                          ? "Paid"
                          : paid(x) > 0
                            ? "Partial"
                            : "Pending",
                      )}
                    </td>
                  </>
                )}
                <td hidden={!po && !canKeyAccount("invoices.view")}>
                  {(po ? x.fileName : x.invoiceDocument?.fileName) ? (
                    <>
                      <KeyAccountPermission
                        permission={
                          po ? "documents.download" : "invoices.download"
                        }
                      >
                        <button onClick={() => documentAction(x, false)}>
                          View
                        </button>
                      </KeyAccountPermission>{" "}
                      <KeyAccountPermission
                        permission={
                          po ? "documents.download" : "invoices.download"
                        }
                      >
                        <button onClick={() => documentAction(x, true)}>
                          Download
                        </button>
                      </KeyAccountPermission>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                {!po && (
                  <td hidden={!po && !canKeyAccount("payments.view")}>
                    <KeyAccountPermission permission="payments.add">
                      <button
                        disabled={locked || due(x) <= 0}
                        onClick={() => open("payment", x)}
                      >
                        + Payment
                      </button>
                    </KeyAccountPermission>{" "}
                    <KeyAccountPermission permission="payments.view">
                      <button onClick={() => open("history", x)}>
                        History
                      </button>
                    </KeyAccountPermission>
                  </td>
                )}
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={po ? 9 : 10}>No records added.</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              {po ? (
                <>
                  <td colSpan={4}>Grand Total</td>
                  <td>{money(sum("poAmount"))}</td>
                  <td>—</td>
                  <td>{money(sum("netAmount"))}</td>
                  <td colSpan={2} />
                </>
              ) : (
                <>
                  <td colSpan={2}>Grand Total</td>
                  <td>{money(sum("invoiceAmount"))}</td>
                  <td>—</td>
                  <td>{money(sum("totalAmount"))}</td>
                  <td hidden={!po && !canKeyAccount("payments.view")}>
                    {money(rows.reduce((n, x) => n + paid(x), 0))}
                  </td>
                  <td hidden={!po && !canKeyAccount("payments.view")}>
                    {money(rows.reduce((n, x) => n + due(x), 0))}
                  </td>
                  <td colSpan={3} />
                </>
              )}
            </tr>
          </tfoot>
        </table>
      </div>
      {popup &&
        createPortal(
          <div className="kam-finance-overlay">
            <section
              className="kam-finance-dialog"
              role="dialog"
              aria-modal="true"
              aria-label={popup.kind}
            >
              <header>
                <h3>
                  {popup.kind === "history"
                    ? "Payment History"
                    : `Add ${popup.kind === "po" ? "PO" : popup.kind === "invoice" ? "Invoice" : "Payment"}`}
                </h3>
                <button disabled={busy} onClick={() => setPopup(null)}>
                  ×
                </button>
              </header>
              {popup.kind === "history" ? (
                <div className="kam-finance-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Amount</th>
                        <th>Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {safeArray(popup.row.payments).map((x, i) => (
                        <tr key={x._id || i}>
                          <td>{formatDate(x.paymentDate)}</td>
                          <td>{money(x.amount)}</td>
                          <td>{x.remarks || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <form onSubmit={save}>
                  <div className="kam-finance-fields">
                    {popup.kind !== "payment" &&
                      input(po ? "PO Number" : "Invoice Number", "number")}
                    {input(
                      popup.kind === "payment"
                        ? "Payment Date"
                        : po
                          ? "PO Date"
                          : "Invoice Date",
                      "date",
                      "date",
                    )}
                    {po &&
                      input("PO Expiry Date", "expiry", "date", {
                        min: popup.date,
                      })}
                    {po &&
                      input("Billing GSTIN", "gstin", "text", {
                        maxLength: 15,
                      })}
                    {input("Amount", "amount", "number", {
                      min: 0.01,
                      step: 0.01,
                      ...(popup.kind === "payment"
                        ? { max: due(popup.row) }
                        : {}),
                    })}
                    {popup.kind !== "payment" && (
                      <>
                        <label>
                          GST
                          <select
                            value={popup.gst}
                            onChange={(e) => change("gst", e.target.value)}
                          >
                            {[0, 5, 12, 18, 28].map((n) => (
                              <option key={n} value={n}>
                                {n}%
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          GST Amount
                          <input
                            readOnly
                            value={money(
                              Math.round(
                                (Math.round(Number(popup.amount) * 100) *
                                  Number(popup.gst)) /
                                  100,
                              ) / 100,
                            )}
                          />
                        </label>
                        <label>
                          Net Amount
                          <input
                            readOnly
                            value={money(
                              (Math.round(Number(popup.amount) * 100) +
                                Math.round(
                                  (Math.round(Number(popup.amount) * 100) *
                                    Number(popup.gst)) /
                                    100,
                                )) /
                                100,
                            )}
                          />
                        </label>
                        <KeyAccountPermission
                          permission={
                            po ? "documents.upload" : "invoices.upload"
                          }
                        >
                          <label>
                            Upload Document
                            <input
                              required={po}
                              type="file"
                              accept={
                                po
                                  ? ".pdf,.doc,.docx,.jpg,.jpeg,.png"
                                  : ".pdf,.jpg,.jpeg,.png"
                              }
                              onChange={(e) =>
                                change("file", e.target.files[0])
                              }
                            />
                          </label>
                        </KeyAccountPermission>
                      </>
                    )}
                    {!po && (
                      <label>
                        Remarks
                        <textarea
                          value={popup.remarks}
                          onChange={(e) => change("remarks", e.target.value)}
                        />
                      </label>
                    )}
                  </div>
                  {error && <p role="alert">{error}</p>}
                  <footer>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPopup(null)}
                    >
                      Cancel
                    </button>
                    <KeyAccountPermission
                      permission={
                        popup.kind === "payment"
                          ? "payments.add"
                          : po
                            ? "documents.upload"
                            : "invoices.add"
                      }
                    >
                      <button disabled={busy || locked} type="submit">
                        {busy ? "Saving..." : "Save"}
                      </button>
                    </KeyAccountPermission>
                  </footer>
                </form>
              )}
            </section>
          </div>,
          document.body,
        )}
    </section>
  );
}
