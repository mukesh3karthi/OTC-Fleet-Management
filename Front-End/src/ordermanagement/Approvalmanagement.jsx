const getAdminAuthHeaders = () => {
  if (getVerifiedEmployee()) return {};
  const token =
    sessionStorage.getItem("approvalToken") || localStorage.getItem("token");
  if (!token)
    throw new Error("Please sign in with your administrator account.");
  return { Authorization: `Bearer ${token}` };
};
import React, { useCallback, useEffect, useMemo, useState } from "react";
import "./approvalmanagement.css";
import { employeeModuleFetch, getVerifiedEmployee } from "../administration/employeeSessionApi";
/* =========================================================
   API
========================================================= */
const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");
const TRIP_API_URL = `${API_BASE_URL}/api/triporders`;
const fetch = (url, options) =>
  employeeModuleFetch("managementApproval", url, options);
/* =========================================================
   HELPERS
========================================================= */
const isIntercartingOrder = (order) =>
  String(order?.movementType || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "") === "intercarting";

const isProjectMovementOrder = (order) =>
  String(order?.movementType || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "") === "projectmovement";

const isCraneOrder = (order) =>
  ["crane", "cranemovement"].includes(
    String(order?.movementType || "")
      .toLowerCase()
      .replace(/[\s_-]+/g, ""),
  );

// Read uploaded file metadata returned by the API; never invent a download URL.

const getCraneDocuments = (order) => {
  if (!order) return [];

  const files = [];
  const seen = new Set();

  // 1. Read the new multiple-document structure.
  const craneDocuments = Array.isArray(order.craneDocuments)
    ? order.craneDocuments
    : [];

  craneDocuments.forEach((document) => {
    if (!document?._id || !order._id) return;

    const url = `${TRIP_API_URL}/${order._id}/crane-documents/${document._id}/file?disposition=inline`;

    if (seen.has(url)) return;
    seen.add(url);

    files.push({
      _id: document._id,
      url,
      name:
        document.documentName ||
        document.fileName ||
        "Crane Supporting Document",
      mimeType: document.mimeType || "",
      fileSize: document.fileSize || 0,
      uploadedAt: document.uploadedAt || null,
    });
  });

  // 2. Maintain backward compatibility with old single-file orders.
  const legacyDocument = order.craneDocument;

  if (legacyDocument?.fileName && order._id) {
    const url = `${TRIP_API_URL}/${order._id}/crane-document/file?disposition=inline`;

    if (!seen.has(url)) {
      seen.add(url);

      files.push({
        url,
        name:
          legacyDocument.documentName ||
          legacyDocument.fileName,
        mimeType: legacyDocument.mimeType || "",
        fileSize: legacyDocument.fileSize || 0,
      });
    }
  }

  // 3. Keep compatibility with previously supported document URLs.
  const candidates = [
    order.supportingDocument,
    order.uploadedFile,
    order.uploadFile,
    order.tripUpload,
    order.attachment,
    order.file,
    order.document,
    order.documents,
    order.attachments,
    order.supportingDocuments,
  ];

  const visit = (entry) => {
    if (!entry) return;

    if (Array.isArray(entry)) {
      entry.forEach(visit);
      return;
    }

    const raw =
      typeof entry === "string"
        ? entry
        : entry.url ||
          entry.fileUrl ||
          entry.documentUrl ||
          entry.filePath ||
          entry.path;

    if (!raw && typeof entry === "object") {
      Object.values(entry)
        .filter(
          (value) => value && typeof value === "object"
        )
        .forEach(visit);
      return;
    }

    if (typeof raw !== "string" || !raw.trim()) return;

    try {
      const url = new URL(
        raw.trim().replace(/\\/g, "/"),
        `${API_BASE_URL}/`
      );

      if (
        !["http:", "https:"].includes(url.protocol) ||
        seen.has(url.href)
      ) {
        return;
      }

      seen.add(url.href);

      files.push({
        url: url.href,
        name:
          entry.originalName ||
          entry.originalname ||
          entry.fileName ||
          entry.filename ||
          decodeURIComponent(
            url.pathname.split("/").pop() ||
              "Supporting Document"
          ),
      });
    } catch {
      // Ignore invalid document URLs.
    }
  };

  candidates.forEach(visit);

  return files;
};


const CraneDocuments = ({ order }) => {
  const [busy, setBusy] = useState("");
  const [fileError, setFileError] = useState("");
  const documents = getCraneDocuments(order);
  const openDocument = async (file, download) => {
    // Open synchronously to avoid popup blocking after the authenticated fetch.
    const preview = download ? null : window.open("about:blank", "_blank");
    if (preview) preview.opener = null;
    setBusy(file.url);
    setFileError("");
    try {
      if (!download && !preview)
        throw new Error("Allow popups to view this document.");
      const sameApi = new URL(file.url).origin === new URL(API_BASE_URL).origin;
      const response = await fetch(file.url, {
        headers: sameApi ? getAdminAuthHeaders() : {},
      });
      if (!response.ok)
        throw new Error(
          "Unable to open the document. Please check the uploaded file.",
        );
      const blob = await response.blob();
      if ((blob.type || "").includes("text/html")) {
        throw new Error("The file URL returned a page instead of a document.");
      }
      const blobUrl = URL.createObjectURL(blob);
      if (download) {
        const link = document.createElement("a");
        link.href = blobUrl;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        preview.location.replace(blobUrl);
      }
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 300000);
    } catch (error) {
      if (preview) preview.close();
      setFileError(error.message || "Unable to open the document.");
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="approval-order-details-remark">
      {documents.length ? (
        documents.map((file) => (
          <div
            key={file.url}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 12,
              padding: "12px 0",
            }}
          >
            <strong style={{ overflowWrap: "anywhere", flex: "1 1 240px" }}>
              {file.name}
            </strong>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="approval-order-details-done"
                disabled={Boolean(busy)}
                onClick={() => openDocument(file, false)}
              >
                View
              </button>
              <button
                type="button"
                className="approval-order-details-approve"
                disabled={Boolean(busy)}
                onClick={() => openDocument(file, true)}
              >
                Download
              </button>
            </div>
          </div>
        ))
      ) : (
        <p>No uploaded document is available for this Crane order.</p>
      )}
      {busy && <p role="status">Opening document...</p>}
      {fileError && (
        <p role="alert" style={{ color: "#b42318" }}>
          {fileError}
        </p>
      )}
    </div>
  );
};

const getOrderRouteOrSite = (order) =>
  isIntercartingOrder(order)
    ? order?.siteLocation || "—"
    : `${order?.origin || "—"} → ${order?.destination || "—"}`;

const getApprovalQuantity = (order, quotation) =>
  quotation?.quantity === "Multiple" && isCraneOrder(order)
    ? Math.max(
        1,
        Number(
          (order.vehicleRequirements || []).find(
            (item) => item.requirementId === quotation.requirementId,
          )?.quantity,
        ) || 1,
      )
    : Math.max(1, Number(quotation?.quantity) || 1);
const getArrayFromResponse = (payload) => {
  if (Array.isArray(payload)) {
    return payload;
  }
  if (Array.isArray(payload?.data)) {
    return payload.data;
  }
  if (Array.isArray(payload?.orders)) {
    return payload.orders;
  }
  return [];
};
const getObjectFromResponse = (payload) => {
  if (payload?.data && typeof payload.data === "object") {
    return payload.data;
  }
  return payload;
};
const safeArray = (value) => (Array.isArray(value) ? value : []);

const nameList = (values) => [...new Set(
  values.map(value => String(value ?? "").trim()).filter(Boolean)
)].join(", ");
const NameLine = ({ label, values }) => {
  const names = nameList(values);
  return names ? <small style={{display: "block", marginTop: 2, fontSize: 11, lineHeight: 1.25, whiteSpace: "normal", overflowWrap: "anywhere"}}>{label}: <strong>{names}</strong></small> : null;
};
const transportNames = (order) => {
  const quotations = order?.trafficQuotations || [];
  const confirmations = order?.vehicleConfirmations || [];
  const requests = order?.projectVehicleAllocationRequests || [];
  const projectQuotes = requests.flatMap(request => {
    const vendors = request.vendorQuotations || [];
    return vendors.length ? vendors : request.vendorName ? [request] : [];
  });
  return {
    allocated: [...quotations, ...projectQuotes].map(quote => quote.allocatedBy || quote.quotedBy),
    vehicleAllocated: (order?.allocatedVehicles || []).filter(row => row.allocatedSource === "Traffic").map(row => row.allocatedBy),
    approved: [
      ...confirmations.filter(row => row.status === "Approved").map(row => row.confirmedBy),
      ...requests.filter(row => row.status === "Approved").map(row => row.managementConfirmedBy),
    ],
    rejected: [
      ...confirmations.filter(row => row.status === "Rejected").map(row => row.confirmedBy),
      ...requests.filter(row => row.status !== "Approved" && row.rejectionReason).map(row => row.managementConfirmedBy),
    ],
  };
};
const TransportNameLines = ({ order }) => {
  const names = transportNames(order);
  const items = [
    ["Allocated by", names.allocated],
    ["Vehicle allocated by", names.vehicleAllocated],
    ["Approved by", names.approved],
    ["Rejected by", names.rejected],
  ].map(([label, values]) => [label, nameList(values)]).filter(([, value]) => value);
  if (!items.length) return null;
  return (
    <div aria-label="Recorded employee names" style={{
      display: "flex", flexWrap: "wrap", alignItems: "center",
      gap: "4px 16px", padding: "7px 10px", margin: "0 0 8px",
      border: "1px solid #d7e7e8", borderRadius: 7, background: "#f5faf9",
      color: "#234858", fontSize: 11, lineHeight: 1.4, boxSizing: "border-box",
      minWidth: 0, maxWidth: "100%", flexShrink: 0,
    }}>
      {items.map(([label, value]) => (
        <span key={label} style={{ minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere" }}>
          {label}: <span style={{ fontWeight: 700, color: "#153b4b" }}>{value}</span>
        </span>
      ))}
    </div>
  );
};

const normalizeStatus = (value) => String(value || "Pending").trim();
const getStatusClass = (status) => {
  const normalized = normalizeStatus(status).toLowerCase();
  if (normalized === "approved") {
    return "approved";
  }
  if (normalized === "rejected") {
    return "rejected";
  }
  return "pending";
};
const formatDate = (value) => {
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};
const formatDateTime = (value) => {
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};
const formatAmount = (value) => {
  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    return "—";
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
};
const formatDimension = (dimensions) => {
  const length = dimensions?.length;
  const height = dimensions?.height;
  const width = dimensions?.width;
  const hasDimension =
    (length !== null && length !== undefined && length !== "") ||
    (height !== null && height !== undefined && height !== "") ||
    (width !== null && width !== undefined && width !== "");
  if (!hasDimension) {
    return "—";
  }
  return `${length ?? "-"} × ${height ?? "-"} × ${width ?? "-"}`;
};
const getRequirement = (order, requirementId) =>
  safeArray(order?.vehicleRequirements).find(
    (requirement) => requirement.requirementId === requirementId,
  );
const getQuotationsForRequirement = (order, requirementId) =>
  safeArray(order?.trafficQuotations).filter(
    (quotation) => quotation.requirementId === requirementId,
  );
const getConfirmationsForRequirement = (order, requirementId) =>
  safeArray(order?.vehicleConfirmations).filter(
    (confirmation) => confirmation.requirementId === requirementId,
  );
const getTransportReplacementRequests = (order) =>
  safeArray(order?.transportReplacementRequests);
const getPendingTransportReplacementForRequirement = (order, requirementId) =>
  getTransportReplacementRequests(order).find(
    (request) =>
      String(request?.requirementId || "") === String(requirementId || "") &&
      String(request?.status || "")
        .trim()
        .toLowerCase() === "pending",
  );
const hasPendingTransportReplacement = (order) =>
  getTransportReplacementRequests(order).some(
    (request) =>
      String(request?.status || "")
        .trim()
        .toLowerCase() === "pending",
  );
const getBulkQuotationCandidates = (order, requirementId) => {
  const locked = new Set(
    getConfirmationsForRequirement(order, requirementId)
      .filter((item) =>
        ["Approved", "Replaced", "Rejected"].includes(item.status),
      )
      .map((item) => item.quotationId),
  );
  return getQuotationsForRequirement(order, requirementId).filter(
    (item) => !locked.has(item.quotationId),
  );
};
const getApprovedConfirmation = (order, requirementId) =>
  getConfirmationsForRequirement(order, requirementId).find(
    (confirmation) => confirmation.status === "Approved",
  );
const getLatestConfirmation = (order, requirementId) => {
  const confirmations = getConfirmationsForRequirement(order, requirementId);
  if (confirmations.length === 0) {
    return null;
  }
  return (
    confirmations.find((confirmation) => confirmation.status === "Approved") ||
    confirmations[confirmations.length - 1]
  );
};
const getQuotationById = (order, quotationId) =>
  safeArray(order?.trafficQuotations).find(
    (quotation) => quotation.quotationId === quotationId,
  );
const getApprovedConfirmationsForRequirement = (order, requirementId) =>
  getConfirmationsForRequirement(order, requirementId).filter(
    (confirmation) => confirmation.status === "Approved",
  );
const getApprovedQuantityForRequirement = (order, requirementId) =>
  getApprovedConfirmationsForRequirement(order, requirementId).reduce(
    (total, confirmation) => {
      const quotation = getQuotationById(order, confirmation.quotationId);
      return total + getApprovalQuantity(order, quotation);
    },
    0,
  );
const getRequirementQuotationStatus = (order, requirementId) => {
  const pendingReplacement = getPendingTransportReplacementForRequirement(
    order,
    requirementId,
  );
  if (pendingReplacement) {
    return "Replacement Pending";
  }
  const requirement = getRequirement(order, requirementId);
  const requiredQuantity = Math.max(1, Number(requirement?.quantity) || 1);
  const approvedQuantity = getApprovedQuantityForRequirement(
    order,
    requirementId,
  );
  if (approvedQuantity >= requiredQuantity) {
    return "Approved";
  }
  const confirmations = getConfirmationsForRequirement(order, requirementId);
  const quotations = getQuotationsForRequirement(order, requirementId);
  if (quotations.length === 0) {
    return "Waiting for Traffic";
  }
  if (
    approvedQuantity === 0 &&
    confirmations.length > 0 &&
    confirmations.every((confirmation) => confirmation.status === "Rejected")
  ) {
    return "Rejected";
  }
  return "Pending";
};
const getQuotationStatusClass = (status) => {
  if (status === "Approved") {
    return "approved";
  }
  if (status === "Rejected") {
    return "rejected";
  }
  return "pending";
};
const getOrderApprovalStatus = (order) =>
  normalizeStatus(order?.orderApproval?.status);
const getTotalRequiredVehicles = (order) =>
  safeArray(order?.vehicleRequirements).reduce(
    (total, requirement) =>
      total + Math.max(Number(requirement?.quantity) || 0, 0),
    0,
  );
const getApprovedRequirementCount = (order) =>
  safeArray(order?.vehicleRequirements).filter((requirement) => {
    const requiredQuantity = Math.max(1, Number(requirement?.quantity) || 1);
    const approvedQuantity = getApprovedQuantityForRequirement(
      order,
      requirement.requirementId,
    );
    return approvedQuantity >= requiredQuantity;
  }).length;
const getProjectQuotationBatches = (order) => {
  const groups = new Map();
  safeArray(order?.projectVehicleAllocationRequests).forEach((request, index) => {
    const batchId = request.batchId || request.requestBatchId;
    const requestedAt = request.requestedAt || "";
    // Never group by placement date. Legacy records without a batch ID
    // remain independent because their original submission cannot be proven.
    const key = batchId ? `batch:${batchId}` : `legacy:${request.requestId || index}`;
    if (!groups.has(key)) groups.set(key, { key, batchId, requestedAt, requests: [] });
    const group = groups.get(key);
    if (requestedAt && (!group.requestedAt || new Date(requestedAt) < new Date(group.requestedAt))) group.requestedAt = requestedAt;
    group.requests.push(request);
  });
  [...groups.values()].filter(g => g.batchId).sort((a,b) => (Date.parse(a.requestedAt)||0)-(Date.parse(b.requestedAt)||0)).forEach((g,i) => { g.batchNumber = i + 1; });
  const pending = (g) => g.requests.some(r => r.status === "Pending Management");
  return [...groups.values()].sort((a, b) =>
    Number(pending(b)) - Number(pending(a)) ||
    (Date.parse(b.requestedAt) || 0) - (Date.parse(a.requestedAt) || 0));
};

const getProjectQuotationSummary = (order) => {
  const requests = safeArray(order?.projectVehicleAllocationRequests).filter(
    (request) => ["Pending Management", "Approved", "Rejected"].includes(request.status),
  );
  const confirmed = requests.filter((request) => request.status === "Approved").length;
  const pending = requests.some((request) => request.status === "Pending Management");
  const status = pending ? (confirmed ? "In Progress" : "Pending")
    : requests.length && confirmed === requests.length ? "Approved"
    : confirmed ? "In Progress" : requests.length ? "Rejected" : "Pending";
  return { confirmed, total: requests.length, status };
};
/* =========================================================
   COMPONENT
========================================================= */
const Approvalmanagement = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  /* =========================================================
     COMPACT APPROVAL TOAST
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
  const [searchTerm, setSearchTerm] = useState("");
  // Separate filters for each approval tab
  const [orderMovementFilter, setOrderMovementFilter] = useState("All");
  const [orderStatusFilter, setOrderStatusFilter] = useState("All");
  const [quotationMovementFilter, setQuotationMovementFilter] = useState("All");
  const [quotationStatusFilter, setQuotationStatusFilter] = useState("All");
  const [enquiryExpandedId, setEnquiryExpandedId] = useState("");
  const [enquiryAmounts, setEnquiryAmounts] = useState({});
  const [enquirySavingId, setEnquirySavingId] = useState("");
  const [enquiryEditingId, setEnquiryEditingId] = useState("");
  const [enquiryMovementFilter, setEnquiryMovementFilter] = useState("All");
  const [enquiryStatusFilter, setEnquiryStatusFilter] = useState("All");
  const [activeView, setActiveView] = useState("enquiry");
  const [selectedTransportReplacement, setSelectedTransportReplacement] =
    useState(null);
  const [replacementDetailFilter, setReplacementDetailFilter] = useState("All");
  const openTransportReplacementDetails = (order, requests) => {
    if (!order) return;
    const replacementRequests = Array.isArray(requests)
      ? requests
      : requests
        ? [requests]
        : [];
    if (!replacementRequests.length) return;
    setReplacementDetailFilter(
      replacementRequests.some((item) => item.status === "Pending")
        ? "Pending"
        : "All",
    );
    setError("");
    setSelectedTransportReplacement({
      order,
      requests: replacementRequests,
    });
  };
  const closeTransportReplacementDetails = () => {
    if (replacementUpdatingKey) return;
    setSelectedTransportReplacement(null);
  };
  const [expandedOrderId, setExpandedOrderId] = useState(null);
  const [orderDetailsModal, setOrderDetailsModal] = useState(null);
  const openOrderDetailsModal = (order) => {
    if (!order) return;
    setOrderDetailsModal(order);
  };
  const closeOrderDetailsModal = () => {
    setOrderDetailsModal(null);
  };
  const [orderRemarks, setOrderRemarks] = useState({});
  const [orderRejectionReasons, setOrderRejectionReasons] = useState({});
  const [quotationSelections, setQuotationSelections] = useState({});
  const [quotationRemarks, setQuotationRemarks] = useState({});
  const [quotationRejectionReasons, setQuotationRejectionReasons] = useState(
    {},
  );
  const [orderUpdatingId, setOrderUpdatingId] = useState("");
  const [orderActionModal, setOrderActionModal] = useState(null);
  const [orderActionRemark, setOrderActionRemark] = useState("");
  const openOrderActionModal = (order, action) => {
    if (!order?._id || orderUpdatingId) return;
    setOrderActionRemark(
      orderRemarks[order._id] ?? order.orderApproval?.remarks ?? "",
    );
    setOrderActionModal({ order, action });
  };
  const closeOrderActionModal = () => {
    if (orderUpdatingId) return;
    setOrderActionModal(null);
    setOrderActionRemark("");
  };
  const [quotationUpdatingKey, setQuotationUpdatingKey] = useState("");
  const [projectAllocationUpdatingKey, setProjectAllocationUpdatingKey] = useState("");
  const [openProjectBatches, setOpenProjectBatches] = useState({});
  const [projectVendorSelections, setProjectVendorSelections] = useState({});
  const [replacementUpdatingKey, setReplacementUpdatingKey] = useState("");
  const [replacementRemarks, setReplacementRemarks] = useState({});
  const [quotationActionModal, setQuotationActionModal] = useState(null);
  const [quotationActionRemark, setQuotationActionRemark] = useState("");
  const [bulkQuotationAction, setBulkQuotationAction] = useState(null);
  const [bulkQuotationBusy, setBulkQuotationBusy] = useState(false);
  const getSelectedOrderQuotations = (order) => safeArray(order?.vehicleRequirements)
    .map((requirement) => {
      const rowKey = getRowKey(order._id, requirement.requirementId);
      const raw = quotationSelections[rowKey];
      const ids = Array.isArray(raw) ? raw : raw ? [raw] : [];
      const quotations = getQuotationsForRequirement(order, requirement.requirementId)
        .filter((item) => ids.includes(item.quotationId));
      const quantity = quotations.reduce((sum, item) => sum + getApprovalQuantity(order, item), 0);
      const required = Math.max(1, Number(requirement.quantity) || 1);
      const pending = Math.max(0, required - getApprovedQuantityForRequirement(order, requirement.requirementId));
      return { requirement, rowKey, quotations, quantity, pending };
    })
    .filter((item) => item.quotations.length);

  const openBulkQuotationAction = (order, action) => {
    if (quotationUpdatingKey || bulkQuotationBusy) return;
    const entries = getSelectedOrderQuotations(order);
    if (!entries.length) {
      showToast("Select at least one transporter quotation.", "warning");
      return;
    }
    if (action === "Approved" && entries.some((item) => item.quantity > item.pending || item.quantity <= 0)) {
      showToast("Selected quotation quantities exceed the pending vehicle requirement.", "warning");
      return;
    }
    setQuotationActionRemark("");
    setBulkQuotationAction({ order, action, entries });
  };

  const submitBulkQuotationAction = async () => {
    if (!bulkQuotationAction || bulkQuotationBusy) return;
    const { order, action, entries } = bulkQuotationAction;
    const remarks = quotationActionRemark.trim();
    if (action === "Rejected" && !remarks) {
      showToast("Enter a rejection reason.", "warning");
      return;
    }
    setBulkQuotationBusy(true);
    let completed = 0;
    try {
      for (const entry of entries) {
        const ids = entry.quotations.map((item) => item.quotationId);
        const response = await fetch(`${TRIP_API_URL}/${order._id}/confirm-quotation`, {
          method: "PUT",
          headers: { ...getAdminAuthHeaders(), "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            requirementId: entry.requirement.requirementId,
            quotationId: ids[0], quotationIds: ids, selectedQuantity: entry.quantity,
            status: action, confirmedBy: getVerifiedEmployee()?.employeeName || "Approval Management", remarks,
            rejectionReason: action === "Rejected" ? remarks : "",
          }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload?.message || `Unable to update vehicle ${completed + 1}.`);
        completed += 1;
        const updatedOrder = payload?.data || payload?.trip || payload?.order || payload;
        if (updatedOrder?._id) {
          setOrders((previous) => previous.map((item) => item._id === updatedOrder._id ? updatedOrder : item));
        }
      }
      setBulkQuotationAction(null);
      setQuotationActionRemark("");
      setExpandedOrderId(null);
      showToast(`${completed} vehicle requirement(s) ${action.toLowerCase()} successfully.`, "success");
    } catch (error) {
      showToast(`${completed} of ${entries.length} completed. ${error.message || "Please retry the remaining quotations."}`, "error");
      setBulkQuotationAction(null);
    } finally {
      if (completed > 0) {
        setQuotationSelections((previous) => {
          const next = { ...previous };
          entries.slice(0, completed).forEach(({ rowKey }) => {
            delete next[rowKey];
            delete next[`${rowKey}__quantities`];
          });
          return next;
        });
      }
      try { await fetchApprovals(true); } catch (_) { /* Keep the modal open if refresh fails. */ }
      setBulkQuotationBusy(false);
    }
  };
  const openQuotationActionModal = (order, requirement, action) => {
    if (quotationUpdatingKey) return;
    const rowKey = getRowKey(order._id, requirement.requirementId);
    const rawSelection = quotationSelections[rowKey];
    const selectedQuotationIds = Array.isArray(rawSelection)
      ? rawSelection
      : rawSelection
        ? [rawSelection]
        : [];
    if (!selectedQuotationIds.length) {
      const message =
        action === "Approved"
          ? "Select transporter quotation(s) before approving."
          : "Select the quotation(s) you want to reject.";
      setError(message);
      showToast(message, "warning");
      return;
    }
    const selectedQuotations = getQuotationsForRequirement(
      order,
      requirement.requirementId,
    ).filter((quotation) =>
      selectedQuotationIds.includes(quotation.quotationId),
    );
    if (!selectedQuotations.length) {
      const message = "Selected quotation was not found.";
      setError(message);
      showToast(message, "error");
      return;
    }
    setError("");
    setQuotationActionRemark("");
    setQuotationActionModal({
      order,
      requirement,
      action,
      rowKey,
      quotation: selectedQuotations[0],
      quotations: selectedQuotations,
    });
  };
  const closeQuotationActionModal = () => {
    if (quotationUpdatingKey) return;
    setQuotationActionModal(null);
    setQuotationActionRemark("");
  };
  /* =======================================================
     FETCH
  ======================================================= */
  const fetchApprovals = useCallback(async (silent = false) => {
    try {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError("");
      const response = await fetch(TRIP_API_URL, {
        method: "GET",
        headers: {
          ...getAdminAuthHeaders(),
          Accept: "application/json",
        },
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.message || "Unable to load approval orders.");
      }
      const nextOrders = getArrayFromResponse(payload);
      setOrders(nextOrders);
    } catch (fetchError) {
      console.error("Approval fetch error:", fetchError);
      setError(fetchError.message || "Unable to load approval orders.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    fetchApprovals();
  }, [fetchApprovals]);
  /* =======================================================
     SEARCH
  ======================================================= */
  const filteredOrders = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) {
      return orders;
    }
    return orders.filter((order) => {
      const requirementText = safeArray(order.vehicleRequirements)
        .map((requirement) =>
          [
            requirement.vehicleType,
            requirement.configuration,
            requirement.classification,
            requirement.requirementId,
          ]
            .filter(Boolean)
            .join(" "),
        )
        .join(" ");
      const quotationText = safeArray(order.trafficQuotations)
        .map((quotation) =>
          [quotation.transporter, quotation.quotedBy, quotation.quotationId]
            .filter(Boolean)
            .join(" "),
        )
        .join(" ");
      return [
        order.tripId,
        order.customer,
        order.contactPerson,
        order.contactNumber,
        order.email,
        order.assignedKam,
        order.siteLocation,
        order.origin,
        order.destination,
        order.materialType,
        requirementText,
        quotationText,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }, [orders, searchTerm]);
  /* =======================================================
     ORDER APPROVAL DATA
  ======================================================= */
  const orderApprovalRows = useMemo(
    () =>
      filteredOrders.filter((order) => {
        if (
          !isCraneOrder(order) &&
          safeArray(order.vehicleRequirements).length === 0
        ) {
          return false;
        }
        // Only show orders that Key Account has explicitly sent
        // through Request for Approval. Draft/new orders have no requestedAt.
        if (!order?.orderApproval?.requestedAt) {
          return false;
        }
        const movement = String(order.movementType || "")
          .trim()
          .toLowerCase();
        const status = getOrderApprovalStatus(order).toLowerCase();
        const movementMatches =
          orderMovementFilter === "All" ||
          movement === orderMovementFilter.toLowerCase();
        const statusMatches =
          orderStatusFilter === "All" ||
          status === orderStatusFilter.toLowerCase();
        return movementMatches && statusMatches;
      }),
    [filteredOrders, orderMovementFilter, orderStatusFilter],
  );
  /* =======================================================
     QUOTATION APPROVAL DATA
  ======================================================= */
  const quotationApprovalOrders = useMemo(
    () =>
      filteredOrders.filter((order) => {
        if (
          getOrderApprovalStatus(order) !== "Approved" ||
          (isProjectMovementOrder(order)
            ? !safeArray(order.projectVehicleAllocationRequests).some((request) => ["Pending Management", "Approved", "Rejected"].includes(request.status))
            : safeArray(order.trafficQuotations).length === 0)
        ) {
          return false;
        }
        const movement = String(order.movementType || "")
          .trim()
          .toLowerCase();
        const requirements = safeArray(order.vehicleRequirements);
        const confirmedCount = getApprovedRequirementCount(order);
        const replacementPending = hasPendingTransportReplacement(order);
        const quotationStatus = isProjectMovementOrder(order)
          ? getProjectQuotationSummary(order).status
          : replacementPending
          ? "Replacement Pending"
          : requirements.length > 0 && confirmedCount === requirements.length
            ? "Approved"
            : confirmedCount > 0
              ? "In Progress"
              : "Pending";
        const movementMatches =
          quotationMovementFilter === "All" ||
          movement === quotationMovementFilter.toLowerCase();
        const statusMatches =
          quotationStatusFilter === "All" ||
          quotationStatus.toLowerCase() === quotationStatusFilter.toLowerCase();
        return movementMatches && statusMatches;
      }),
    [filteredOrders, quotationMovementFilter, quotationStatusFilter],
  );
  /* =======================================================
     TRANSPORT REPLACEMENT APPROVAL DATA
  ======================================================= */
  const transportReplacementRows = useMemo(
    () =>
      filteredOrders.flatMap((order) =>
        getTransportReplacementRequests(order).map((request) => ({
          order,
          request,
        })),
      ),
    [filteredOrders],
  );
  const pendingTransportReplacementCount = useMemo(
    () =>
      transportReplacementRows.filter(
        ({ request }) => request.status === "Pending",
      ).length,
    [transportReplacementRows],
  );
  /* =======================================================
     COUNTS
  ======================================================= */
  const summary = useMemo(() => {
    const pendingOrders = orders.filter(
      (order) =>
        Boolean(order?.orderApproval?.requestedAt) &&
        safeArray(order.vehicleRequirements).length > 0 &&
        getOrderApprovalStatus(order) === "Pending",
    ).length;
    const approvedOrders = orders.filter(
      (order) => getOrderApprovalStatus(order) === "Approved",
    ).length;
    const rejectedOrders = orders.filter(
      (order) => getOrderApprovalStatus(order) === "Rejected",
    ).length;
    let pendingQuotations = 0;
    let approvedQuotations = 0;
    orders.forEach((order) => {
      if (isProjectMovementOrder(order)) {
        const requests = safeArray(order.projectVehicleAllocationRequests);
        pendingQuotations += requests.filter((request) => request.status === "Pending Management").length;
        approvedQuotations += requests.filter((request) => request.status === "Approved").length;
        return;
      }
      safeArray(order.vehicleRequirements).forEach((requirement) => {
        const quotations = getQuotationsForRequirement(
          order,
          requirement.requirementId,
        );
        if (quotations.length === 0) {
          return;
        }
        const status = getRequirementQuotationStatus(
          order,
          requirement.requirementId,
        );
        if (status === "Approved") {
          approvedQuotations += 1;
        } else if (status === "Pending" || status === "Replacement Pending") {
          pendingQuotations += 1;
        }
      });
    });
    return {
      pendingOrders,
      approvedOrders,
      rejectedOrders,
      pendingQuotations,
      approvedQuotations,
    };
  }, [orders]);
  /* =======================================================
     ORDER APPROVAL
  ======================================================= */
  const updateOrderApproval = async (order, status, modalRemark = null) => {
    if (!order?._id || orderUpdatingId) {
      return;
    }
    const approvedBy = getVerifiedEmployee()?.employeeName || "Approval Management";
    const remarks = (
      modalRemark !== null ? modalRemark : orderRemarks[order._id] || ""
    ).trim();
    const rejectionReason =
      status === "Rejected"
        ? remarks
        : (orderRejectionReasons[order._id] || "").trim();
    if (status === "Rejected" && !rejectionReason) {
      const message = "Enter a rejection reason before rejecting the order.";
      setError(message);
      showToast(message, "warning");
      return;
    }
    try {
      setOrderUpdatingId(order._id);
      setError("");
      setSuccessMessage("");
      const response = await fetch(
        `${TRIP_API_URL}/${order._id}/order-approval`,
        {
          method: "PUT",
          headers: {
            ...getAdminAuthHeaders(),
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            status,
            approvedBy,
            remarks,
            rejectionReason: status === "Rejected" ? rejectionReason : "",
          }),
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          payload?.message || `Unable to ${status.toLowerCase()} order.`,
        );
      }
      const updatedOrder = getObjectFromResponse(payload);
      if (updatedOrder?._id) {
        setOrders((previous) =>
          previous.map((currentOrder) =>
            currentOrder._id === updatedOrder._id ? updatedOrder : currentOrder,
          ),
        );
        // Keep the currently opened Order Approval Details modal
        // synchronized with the latest approval response.
        setOrderDetailsModal((currentModalOrder) =>
          currentModalOrder?._id === updatedOrder._id
            ? updatedOrder
            : currentModalOrder,
        );
      } else {
        await fetchApprovals(true);
        // If the API does not return the updated order object,
        // refresh and close the stale modal so it cannot keep
        // displaying the old Pending state.
        setOrderDetailsModal(null);
      }
      const successText =
        status === "Approved"
          ? `${order.tripId} approved and released to Traffic.`
          : `${order.tripId} rejected.`;
      setSuccessMessage(successText);
      showToast(successText, status === "Approved" ? "success" : "error");
      setOrderActionModal(null);
      setOrderActionRemark("");
      setOrderRemarks((previous) => {
        const next = {
          ...previous,
        };
        delete next[order._id];
        return next;
      });
      setOrderRejectionReasons((previous) => {
        const next = {
          ...previous,
        };
        delete next[order._id];
        return next;
      });
    } catch (approvalError) {
      console.error("Order approval error:", approvalError);
      const message =
        approvalError.message || "Unable to update order approval.";
      setError(message);
      showToast(message, "error");
    } finally {
      setOrderUpdatingId("");
    }
  };
  /* =======================================================
     QUOTATION SELECTION
  ======================================================= */
  const getRowKey = (orderId, requirementId) => `${orderId}::${requirementId}`;
  const handleSelectAllQuotations = (order, requirement, clear = false) => {
    if (quotationUpdatingKey) return;
    const rowKey = getRowKey(order._id, requirement.requirementId);
    const candidates = getBulkQuotationCandidates(
      order,
      requirement.requirementId,
    );
    const available = Math.max(
      0,
      Number(requirement.quantity || 1) -
        getApprovedQuantityForRequirement(order, requirement.requirementId),
    );
    const quantity = candidates.reduce(
      (total, item) => total + getApprovalQuantity(order, item),
      0,
    );
    if (!clear && quantity > available) {
      showToast(
        `Select up to ${available} pending NOS. The available quotations exceed the requirement.`,
        "warning",
      );
      return;
    }
    setQuotationSelections((previous) => ({
      ...previous,
      [rowKey]: clear ? [] : candidates.map((item) => item.quotationId),
      [`${rowKey}__quantities`]: clear
        ? {}
        : Object.fromEntries(
            candidates.map((item) => [
              item.quotationId,
              getApprovalQuantity(order, item),
            ]),
          ),
    }));
    setError("");
  };
  const handleQuotationSelection = (
    rowKey,
    quotationId,
    quotationQuantity = 1,
    availableQuantity = 1,
  ) => {
    setQuotationSelections((previous) => {
      const current = Array.isArray(previous[rowKey])
        ? previous[rowKey]
        : previous[rowKey]
          ? [previous[rowKey]]
          : [];
      const alreadySelected = current.includes(quotationId);
      if (alreadySelected) {
        return {
          ...previous,
          [rowKey]: current.filter((id) => id !== quotationId),
        };
      }
      const currentSelectedQuantity = current.reduce((total, id) => {
        const quantityMap = previous[`${rowKey}__quantities`] || {};
        return total + Math.max(1, Number(quantityMap[id]) || 1);
      }, 0);
      const nextQuantity =
        currentSelectedQuantity + Math.max(1, Number(quotationQuantity) || 1);
      if (nextQuantity > availableQuantity) {
        const remaining = Math.max(
          0,
          availableQuantity - currentSelectedQuantity,
        );
        const message =
          remaining > 0
            ? `Only ${remaining} NOS remaining for this vehicle requirement.`
            : "Available pending vehicle quantity is already fully selected.";
        setError(message);
        showToast(message, "warning");
        return previous;
      }
      return {
        ...previous,
        [rowKey]: [...current, quotationId],
        [`${rowKey}__quantities`]: {
          ...(previous[`${rowKey}__quantities`] || {}),
          [quotationId]: Math.max(1, Number(quotationQuantity) || 1),
        },
      };
    });
  };
  /* =======================================================
     QUOTATION CONFIRMATION
  ======================================================= */
  const getProjectSelectedVendorId = (order, request) => {
    if (request.status !== "Pending Management") return request.selectedVendorQuotationId || "";
    return projectVendorSelections[`${order._id}:${request.requestId}`] || "";
  };
  const updateProjectAllocationDecision = async (order, status) => {
    if (!order?._id || projectAllocationUpdatingKey) return;
    const pending = safeArray(order.projectVehicleAllocationRequests)
      .filter((request) => request.status === "Pending Management" &&
        safeArray(request.vendorQuotations).some(vendor => vendor.quotationId && vendor.quotationId === getProjectSelectedVendorId(order, request)));
    if (!pending.length) { showToast("Select at least one vendor.", "warning"); return; }
    const decisions = pending.map(request => ({ request, selectedVendor: getProjectSelectedVendorId(order, request) }));
    const rejectionReason = status === "Rejected"
      ? window.prompt(`Enter rejection reason for ${pending.length} selected requests:`) : "";
    if (status === "Rejected" && !String(rejectionReason || "").trim()) return;
    let completed = 0;
    setProjectAllocationUpdatingKey(`${order._id}:bulk`);
    try {
      for (const { request, selectedVendor } of decisions) {
        const response = await fetch(
          `${TRIP_API_URL}/${order._id}/project-vehicle-allocation-requests/${encodeURIComponent(request.requestId)}/decision`,
          {
            method: "PUT",
            headers: { ...getAdminAuthHeaders(), "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ status, confirmedBy: getVerifiedEmployee()?.employeeName || "Approval Management", remarks: "",
              rejectionReason: String(rejectionReason || "").trim(),
              ...(status === "Approved" && selectedVendor ? { selectedVendorQuotationId: selectedVendor } : {}),
            }),
          },
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || "Unable to update Project Movement allocation.");
        completed += 1;
        const updated = payload?.data || payload?.trip || payload?.order || payload;
        if (updated?._id) {
          setOrders((previous) => previous.map((item) => item._id === updated._id ? updated : item));
          setOrderDetailsModal((previous) => previous?._id === updated._id ? updated : previous);
        } else await fetchApprovals(true);
        setProjectVendorSelections((previous) => {
          const next = { ...previous };
          delete next[`${order._id}:${request.requestId}`];
          return next;
        });
      }
      showToast(`${completed} vehicle request(s) ${status.toLowerCase()}.`, status === "Approved" ? "success" : "warning");
    } catch (error) {
      const message = `${completed} of ${pending.length} requests completed. ${error.message || "Unable to update remaining requests."}`;
      setError(message);
      showToast(message, "error");
    } finally {
      setProjectAllocationUpdatingKey("");
    }
  };
  const updateQuotationApproval = async (
    order,
    requirement,
    status,
    modalRemark = "",
  ) => {
    if (!order?._id || !requirement?.requirementId) {
      return;
    }
    const rowKey = getRowKey(order._id, requirement.requirementId);
    if (quotationUpdatingKey) {
      return;
    }
    const quotations = getQuotationsForRequirement(
      order,
      requirement.requirementId,
    );
    const rawSelection = quotationSelections[rowKey];
    const selectedQuotationIds = Array.isArray(rawSelection)
      ? rawSelection
      : rawSelection
        ? [rawSelection]
        : [];
    if (!selectedQuotationIds.length) {
      const message =
        status === "Approved"
          ? "Select transporter quotation(s) before confirming."
          : "Select the quotation you want to reject.";
      setError(message);
      showToast(message, "warning");
      return;
    }
    const selectedQuotations = quotations.filter((quotation) =>
      selectedQuotationIds.includes(quotation.quotationId),
    );
    if (!selectedQuotations.length) {
      const message = "Selected quotation was not found.";
      setError(message);
      showToast(message, "error");
      return;
    }
    const requiredQuantity = Math.max(1, Number(requirement.quantity) || 1);
    const selectedQuantity = selectedQuotations.reduce(
      (total, quotation) => total + getApprovalQuantity(order, quotation),
      0,
    );
    const alreadyApprovedQuantity = getApprovedQuantityForRequirement(
      order,
      requirement.requirementId,
    );
    const pendingQuantity = Math.max(
      0,
      requiredQuantity - alreadyApprovedQuantity,
    );
    if (
      status === "Approved" &&
      (selectedQuantity <= 0 || selectedQuantity > pendingQuantity)
    ) {
      const message =
        pendingQuantity <= 0
          ? "This vehicle requirement is already fully approved."
          : `You can approve up to ${pendingQuantity} pending NOS. Selected ${selectedQuantity} NOS.`;
      setError(message);
      showToast(message, "warning");
      return;
    }
    const remarks = String(modalRemark || "").trim();
    const rejectionReason = status === "Rejected" ? remarks : "";
    if (status === "Rejected" && !rejectionReason) {
      const message =
        "Enter a rejection reason before rejecting the quotation.";
      setError(message);
      showToast(message, "warning");
      return;
    }
    try {
      setQuotationUpdatingKey(rowKey);
      setError("");
      setSuccessMessage("");
      const response = await fetch(
        `${TRIP_API_URL}/${order._id}/confirm-quotation`,
        {
          method: "PUT",
          headers: {
            ...getAdminAuthHeaders(),
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            requirementId: requirement.requirementId,
            // Backward compatible single id + new multi-id payload.
            quotationId: selectedQuotationIds[0],
            quotationIds: selectedQuotationIds,
            selectedQuantity,
            status,
            confirmedBy: getVerifiedEmployee()?.employeeName || "Approval Management",
            remarks,
            rejectionReason: status === "Rejected" ? rejectionReason : "",
          }),
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          payload?.message ||
            `Unable to ${status.toLowerCase()} transporter quotation.`,
        );
      }
      const updatedOrder =
        payload?.data || payload?.trip || payload?.order || payload;
      if (updatedOrder?._id) {
        setOrders((previous) =>
          previous.map((currentOrder) =>
            currentOrder._id === updatedOrder._id ? updatedOrder : currentOrder,
          ),
        );
      } else {
        await fetchApprovals(true);
      }
      const transporterNames = selectedQuotations
        .map((quotation) => quotation.transporter)
        .filter(Boolean)
        .join(", ");
      const successText =
        status === "Approved"
          ? `${transporterNames} confirmed for ${selectedQuantity} NOS of ${requirement.vehicleType || requirement.requirementId}.`
          : `${transporterNames} quotation rejected.`;
      setSuccessMessage(successText);
      showToast(successText, status === "Approved" ? "success" : "error");
      setQuotationActionModal(null);
      setQuotationActionRemark("");
      setQuotationSelections((previous) => {
        const next = {
          ...previous,
        };
        delete next[rowKey];
        delete next[`${rowKey}__quantities`];
        return next;
      });
    } catch (error) {
      const message = error.message || "Unable to update quotation approval.";
      setError(message);
      showToast(message, "error");
    } finally {
      setQuotationUpdatingKey("");
    }
  };
  /* =======================================================
     EXPAND
  ======================================================= */
  const toggleOrder = (orderId) => {
    setExpandedOrderId((previous) => (previous === orderId ? null : orderId));
  };
  /* =======================================================
     RENDER ORDER REQUIREMENTS
  ======================================================= */
  const renderRequirements = (order) => {
    const requirements = safeArray(order.vehicleRequirements);
    if (!requirements.length) {
      return (
        <div className="approval-vehicle-empty">
          No vehicle requirements available.
        </div>
      );
    }
    const isProjectMovement = isProjectMovementOrder(order);
    const isIntercarting = isIntercartingOrder(order);
    const vehicleGridType = isIntercarting ? "intercarting" : isProjectMovement ? "project" : "line";
    const getVehicleDimension = (vehicle) => {
      const dimensions = vehicle?.dimensions || {};
      const length =
        vehicle?.length ?? dimensions?.length ?? dimensions?.l ?? "";
      const height =
        vehicle?.height ?? dimensions?.height ?? dimensions?.h ?? "";
      const width = vehicle?.width ?? dimensions?.width ?? dimensions?.w ?? "";
      if (
        (length === "" || length === null || length === undefined) &&
        (height === "" || height === null || height === undefined) &&
        (width === "" || width === null || width === undefined)
      ) {
        return "—";
      }
      return `${length || "—"} × ${height || "—"} × ${width || "—"}`;
    };
    return (
      <div className={`approval-vehicle-readonly-list approval-vehicle-grid-${vehicleGridType}`}>
        <div
          className="approval-vehicle-readonly-header"
        >
          <div>No.</div>
          <div>Vehicle Type</div>
          <div>Configuration Model</div>
          {!isIntercarting && <div>Material</div>}
          <div>Weight</div>
          {isProjectMovement ? (
            <div>Classification</div>
          ) : (
            <>
              {!isIntercarting && <div>Route</div>}
              {!isIntercarting && <div>Placement Date</div>}
            </>
          )}
          <div>Dimensions (L × H × W)</div>
          <div>Quoted Amount</div>
          <div>Customer Final Amount</div>
          <div>Rate difference</div>
        </div>
        {requirements.map((vehicle, index) => {
          const requirementId =
            vehicle?.vehicleSubId ||
            vehicle?.requirementId ||
            vehicle?._id ||
            "";
          const vehicleType = vehicle?.vehicleType || vehicle?.type || "—";
          const configuration =
            vehicle?.configurationModel ||
            vehicle?.configuration ||
            vehicle?.model ||
            "—";
          const material = vehicle?.material || vehicle?.materialType || "—";
          const vehicleOrigin = String(vehicle?.origin || order?.origin || "").trim();
          const vehicleDestination = String(vehicle?.destination || order?.destination || "").trim();
          const route = vehicleOrigin && vehicleDestination
            ? `${vehicleOrigin} → ${vehicleDestination}`
            : vehicle?.route || vehicleOrigin || vehicleDestination || "—";
          const placementDate = vehicle?.placementDate || "";
          const classification =
            vehicle?.classification || vehicle?.movementClassification || "—";
          const amount = enquiryAmountFor(order, vehicle, index);
          const weight = vehicle?.weight ?? "—";
          const customerFinalAmount = vehicle?.finalAmount ?? safeArray(order?.orderFinalization?.vehicleFinalAmounts).find((item) => String(item?.requirementId) === String(vehicle?.requirementId))?.amount;
          return (
            <div
              className="approval-vehicle-readonly-row"
              key={
                vehicle?._id ||
                vehicle?.vehicleSubId ||
                `${order?._id}-vehicle-${index}`
              }
            >
              <div className="approval-vehicle-row-number">
                {String(index + 1).padStart(2, "0")}
              </div>
              <div className="approval-vehicle-readonly-field approval-vehicle-type-field">
                <span>Vehicle Type</span>
                <strong>{vehicleType}</strong>
                {requirementId ? <small>Req: {requirementId}</small> : null}
              </div>
              <div className="approval-vehicle-readonly-field">
                <span>Configuration Model</span>
                <strong>{configuration}</strong>
              </div>
              {!isIntercarting && (
                <div className="approval-vehicle-readonly-field">
                  <span>Material</span>
                  <strong>{material}</strong>
                </div>
              )}
              <div className="approval-vehicle-readonly-field approval-vehicle-center-field">
                <span>Weight</span>
                <strong>
                  {weight}
                  {weight !== "—" ? <small> TON</small> : null}
                </strong>
              </div>
              {isProjectMovement ? (
                <div className="approval-vehicle-readonly-field">
                  <span>Classification</span>
                  <strong>{classification}</strong>
                </div>
              ) : (
                <>
                  {!isIntercarting && (
                    <div className="approval-vehicle-readonly-field">
                      <span>Route</span>
                      <strong className="approval-vehicle-route-value">{route}</strong>
                    </div>
                  )}
                  {!isIntercarting && (
                    <div className="approval-vehicle-readonly-field">
                      <span>Placement Date</span>
                      <strong>{placementDate ? formatDate(placementDate) : "—"}</strong>
                    </div>
                  )}
                </>
              )}
              <div className="approval-vehicle-readonly-field approval-vehicle-dimension-field">
                <span>Dimensions (L × H × W)</span>
                <strong>{getVehicleDimension(vehicle)}</strong>
              </div>
              <div className="approval-vehicle-readonly-field approval-vehicle-center-field">
                <span>Quoted Amount</span>
                <strong>{amount !== "" && amount != null ? formatAmount(amount) : "—"}</strong>
              </div>
              <div className="approval-vehicle-readonly-field approval-vehicle-center-field approval-vehicle-final-amount-field">
                <span>Customer Final Amount</span>
                <strong>{customerFinalAmount !== "" && customerFinalAmount != null ? formatAmount(customerFinalAmount) : "—"}</strong>
              </div>
              <div className="approval-vehicle-readonly-field approval-vehicle-center-field approval-vehicle-difference-field">
                <span>Rate difference</span>
                {(() => {
                  const quoted = Number(String(amount ?? "").replace(/[^0-9.-]/g, ""));
                  const finalValue = Number(String(customerFinalAmount ?? "").replace(/[^0-9.-]/g, ""));
                  if (amount === "" || amount == null || customerFinalAmount === "" || customerFinalAmount == null || !Number.isFinite(quoted) || !Number.isFinite(finalValue)) return null;
                  const difference = finalValue - quoted;
                  return (
                    <small className={`approval-vehicle-amount-difference ${difference < 0 ? "is-danger" : difference > 0 ? "is-higher" : "is-equal"}`}>
                      {difference === 0 ? "No rate difference" : `${difference > 0 ? "+" : "-"}${formatAmount(Math.abs(difference))} ${difference > 0 ? "Profit" : "Loss"}`}
                    </small>
                  );
                })()}
              </div>
            </div>
          );
        })}
      </div>
    );
  };
  /* =======================================================
     TRANSPORT REPLACEMENT APPROVAL
  ======================================================= */
  const updateTransportReplacement = async (order, request, status) => {
    if (!order?._id || !request?.requestId || replacementUpdatingKey) {
      return;
    }
    const key = `${order._id}::${request.requestId}`;
    const reviewRemarks = String(replacementRemarks[key] || "").trim();
    if (status === "Rejected" && !reviewRemarks) {
      const message =
        "Enter a rejection reason before rejecting the transport replacement.";
      setError(message);
      showToast(message, "warning");
      return;
    }
    try {
      setReplacementUpdatingKey(key);
      setError("");
      setSuccessMessage("");
      const response = await fetch(
        `${TRIP_API_URL}/${order._id}/transport-replacement-requests/${request.requestId}/review`,
        {
          method: "PUT",
          headers: {
            ...getAdminAuthHeaders(),
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            status,
            reviewedBy: getVerifiedEmployee()?.employeeName || "Approval Management",
            reviewRemarks,
          }),
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          payload?.message || "Unable to review transport replacement.",
        );
      }
      const updatedOrder = getObjectFromResponse(payload);
      if (updatedOrder?._id) {
        setOrders((previous) =>
          previous.map((currentOrder) =>
            currentOrder._id === updatedOrder._id ? updatedOrder : currentOrder,
          ),
        );
      } else {
        await fetchApprovals(true);
      }
      const successText =
        status === "Approved"
          ? `${order.tripId} transport replacement approved.`
          : `${order.tripId} transport replacement rejected.`;
      setSuccessMessage(successText);
      setSelectedTransportReplacement(null);
      showToast(successText, status === "Approved" ? "success" : "error");
      setReplacementRemarks((previous) => {
        const next = { ...previous };
        delete next[key];
        return next;
      });
    } catch (reviewError) {
      console.error("Transport replacement approval error:", reviewError);
      const message =
        reviewError.message || "Unable to review transport replacement.";
      setError(message);
      showToast(message, "error");
    } finally {
      setReplacementUpdatingKey("");
    }
  };
  // Read state is saved locally so previously viewed changes do not alert again.
  const [readAmountChangeKeys, setReadAmountChangeKeys] = useState(() => {
    try {
      const saved = window.localStorage.getItem("approval-read-amount-changes");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  // Keep the full history separate from the search-filtered list so the badge
  // always shows the total unread changes, not just the current search results.
  const allAmountChanges = useMemo(
    () =>
      safeArray(orders)
        .flatMap((order) =>
          safeArray(order.amountChangeHistory).map((entry, index) => {
            const stableChangeId =
              entry._id ||
              [
                entry.changedAt || "no-date",
                entry.field || entry.fieldLabel || "amount",
                entry.oldAmount ?? "no-old-value",
                entry.newAmount ?? "no-new-value",
                index,
              ].join("-");
            return {
              ...entry,
              orderId: order.tripId,
              customer: order.customer,
              rowKey: `${order._id || order.tripId}-${stableChangeId}`,
            };
          }),
        )
        .sort(
          (a, b) => new Date(b.changedAt || 0) - new Date(a.changedAt || 0),
        ),
    [orders],
  );
  const amountChanges = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return allAmountChanges;
    return allAmountChanges.filter((entry) =>
      [
        entry.orderId,
        entry.customer,
        entry.fieldLabel,
        entry.field,
        entry.changedBy,
      ].some((value) =>
        String(value || "")
          .toLowerCase()
          .includes(query),
      ),
    );
  }, [allAmountChanges, searchTerm]);
  const unreadAmountChangesCount = allAmountChanges.filter(
    (entry) => !readAmountChangeKeys.includes(entry.rowKey),
  ).length;
  // Mark one specific amount-change record as viewed. Opening the tab does not
  // clear the alert, so the approver can still identify every changed order.
  const markAmountChangeRead = useCallback((rowKey) => {
    setReadAmountChangeKeys((currentKeys) => {
      const updatedKeys = [...new Set([...currentKeys, rowKey])];
      try {
        window.localStorage.setItem(
          "approval-read-amount-changes",
          JSON.stringify(updatedKeys),
        );
      } catch (storageError) {
        console.warn(
          "Could not persist amount-change read status.",
          storageError,
        );
      }
      return updatedKeys;
    });
  }, []);
  const openAmountChanges = () => {
    // Do not mark all records read here. Each row has its own Viewed action.
    setActiveView("amount");
  };
  const renderAmountChanges = () => (
    <section className="approval-amount-history">
      <div className="approval-amount-header">
        <div>
          <h2>Amount Change History</h2>
          <p>
            Changes to quoted and final rates · Information only · No approval
            action required
          </p>
        </div>
        <strong>
          {amountChanges.length}{" "}
          {amountChanges.length === 1 ? "Change" : "Changes"}
        </strong>
      </div>
      {amountChanges.length ? (
        <div className="approval-amount-scroll">
          <table className="approval-amount-table">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Customer</th>
                <th>Amount Type</th>
                <th>Previous Amount</th>
                <th>New Amount</th>
                <th>Updated By</th>
                <th>Date &amp; Time</th>
                <th>Change Status</th>
              </tr>
            </thead>
            <tbody>
              {amountChanges.map((entry) => {
                const isUnread = !readAmountChangeKeys.includes(entry.rowKey);
                return (
                  <tr
                    key={entry.rowKey}
                    className={
                      isUnread
                        ? "approval-amount-row-unread"
                        : "approval-amount-row-read"
                    }
                  >
                    <td>
                      <span className="approval-amount-order-id">
                        {entry.orderId || "—"}
                      </span>
                      {isUnread && (
                        <span className="approval-amount-new-tag">CHANGED</span>
                      )}
                    </td>
                    <td>{entry.customer || "—"}</td>
                    <td>{entry.fieldLabel || entry.field || "Amount"}</td>
                    <td>{formatAmount(entry.oldAmount)}</td>
                    <td>
                      <strong>{formatAmount(entry.newAmount)}</strong>
                    </td>
                    <td>{entry.changedBy || "Unknown"}</td>
                    <td>{formatDateTime(entry.changedAt)}</td>
                    <td>
                      {isUnread ? (
                        <button
                          type="button"
                          className="approval-amount-mark-viewed"
                          onClick={() => markAmountChangeRead(entry.rowKey)}
                          aria-label={`Mark amount change for order ${entry.orderId || "unknown"} as viewed`}
                        >
                          Mark viewed
                        </button>
                      ) : (
                        <span className="approval-amount-viewed-tag">
                          <span aria-hidden="true">✓</span> Viewed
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
        <div className="approval-amount-empty">
          No amount changes recorded yet.
        </div>
      )}
    </section>
  );
  const renderTransportReplacementApproval = () => {
    const groupedOrders = transportReplacementRows.reduce(
      (groups, { order, request }) => {
        const orderKey = String(order?._id || order?.tripId || "");
        if (!groups[orderKey]) {
          groups[orderKey] = {
            order,
            requests: [],
          };
        }
        groups[orderKey].requests.push(request);
        return groups;
      },
      {},
    );
    const rows = Object.values(groupedOrders)
      .map(({ order, requests }) => {
        const sortedRequests = requests.slice().sort((a, b) => {
          if (a.status === "Pending" && b.status !== "Pending") return -1;
          if (b.status === "Pending" && a.status !== "Pending") return 1;
          return new Date(b.requestedAt || 0) - new Date(a.requestedAt || 0);
        });
        const pendingCount = sortedRequests.filter(
          (request) => request.status === "Pending",
        ).length;
        const approvedCount = sortedRequests.filter(
          (request) => request.status === "Approved",
        ).length;
        const rejectedCount = sortedRequests.filter(
          (request) => request.status === "Rejected",
        ).length;
        const totalQuantity = sortedRequests.reduce(
          (total, request) =>
            total + Math.max(1, Number(request.quantity) || 1),
          0,
        );
        const latestRequestedAt = sortedRequests.reduce((latest, request) => {
          const time = new Date(request.requestedAt || 0).getTime();
          return time > latest ? time : latest;
        }, 0);
        return {
          order,
          requests: sortedRequests,
          pendingCount,
          approvedCount,
          rejectedCount,
          totalQuantity,
          latestRequestedAt,
        };
      })
      .sort((a, b) => {
        if (a.pendingCount > 0 && b.pendingCount === 0) return -1;
        if (b.pendingCount > 0 && a.pendingCount === 0) return 1;
        return b.latestRequestedAt - a.latestRequestedAt;
      });
    return (
      <div className="approval-table-card approval-replacement-table-card">
        <div className="approval-table-head">
          <div>
            <h3>Transport Replacement Approval</h3>
            <p>
              Each order is shown once. Click the row to see all replacement
              vehicles.
            </p>
          </div>
          <span className="approval-table-count">
            {pendingTransportReplacementCount} Pending
          </span>
        </div>
        {rows.length === 0 ? (
          <div className="approval-empty">
            No transport replacement requests.
          </div>
        ) : (
          <div className="approval-replacement-table-wrap">
            <table className="approval-replacement-table approval-replacement-order-table">
              <thead>
                <tr>
                  <th>S.No</th>
                  <th>Order ID</th>
                  <th>Customer</th>
                  <th>Movement Type</th>
                  <th>Replacement Vehicles</th>
                  <th>Total Qty</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(
                  (
                    {
                      order,
                      requests,
                      pendingCount,
                      approvedCount,
                      rejectedCount,
                      totalQuantity,
                    },
                    index,
                  ) => (
                    <tr
                      key={order._id || order.tripId}
                      className={`approval-replacement-click-row ${
                        pendingCount > 0 ? "is-pending" : ""
                      }`}
                      tabIndex="0"
                      role="button"
                      onClick={() =>
                        openTransportReplacementDetails(order, requests)
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openTransportReplacementDetails(order, requests);
                        }
                      }}
                    >
                      <td>
                        <span className="approval-replacement-serial">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                      </td>
                      <td>
                        <strong className="approval-replacement-order-id">
                          {order.tripId || "—"}
                        </strong>
                      </td>
                      <td>
                        <div className="approval-replacement-order">
                          <strong>{order.customer || "—"}</strong>
                        </div>
                      </td>
                      <td>
                        <span className="approval-replacement-movement">
                          {order.movementType || "—"}
                        </span>
                      </td>
                      <td>
                        <strong>
                          {requests.length} Vehicle
                          {requests.length === 1 ? "" : "s"}
                        </strong>
                      </td>
                      <td>
                        <strong className="approval-replacement-qty">
                          {totalQuantity} NOS
                        </strong>
                      </td>
                      <td>
                        <div className="approval-replacement-order-statuses">
                          {pendingCount > 0 && (
                            <span className="approval-status pending">
                              {pendingCount} Pending
                            </span>
                          )}
                          {approvedCount > 0 && (
                            <span className="approval-status approved">
                              {approvedCount} Approved
                            </span>
                          )}
                          {rejectedCount > 0 && (
                            <span className="approval-status rejected">
                              {rejectedCount} Rejected
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  /* ENQUIRY: All Key Account orders, including drafts not yet sent for approval. */
  const enquiryOrders = useMemo(() => filteredOrders.filter((order) => {
    const movement = String(order.movementType || "").toLowerCase();
    const status = order.enquiryApproval?.status || "Pending";
    const movementMatch = enquiryMovementFilter === "All" ||
      movement.includes(enquiryMovementFilter.toLowerCase());
    return movementMatch &&
      (enquiryStatusFilter === "All" || status === enquiryStatusFilter);
  }), [filteredOrders, enquiryMovementFilter, enquiryStatusFilter]);

  const enquiryAmountFor = (order, requirement, index) => {
    const requirementId = String(requirement.requirementId || index);
    const key = `${order._id}:${requirementId}`;
    return enquiryAmounts[key] ??
      String(requirement.approvalAmount ?? order.enquiryApproval?.amounts?.[requirementId] ?? "");
  };

  const saveEnquiryAmounts = async (order) => {
    if (!order?._id || enquirySavingId) return;
    if (getOrderApprovalStatus(order) === "Approved") {
      showToast("This order is MD-approved. Enquiry amounts are locked.", "warning");
      setEnquiryEditingId("");
      return;
    }
    const requirements = safeArray(order.vehicleRequirements);
    if (!requirements.length) {
      showToast("This order has no vehicle requirements.", "warning");
      return;
    }
    const amounts = requirements.map((requirement, index) => ({
      requirementId: String(requirement.requirementId || index),
      amount: Number(enquiryAmountFor(order, requirement, index)),
    }));
    if (amounts.some((item) => !Number.isFinite(item.amount) || item.amount <= 0)) {
      showToast("Enter a valid amount greater than zero for every vehicle.", "warning");
      return;
    }
    try {
      setEnquirySavingId(order._id);
      setError("");
      const response = await fetch(`${TRIP_API_URL}/${order._id}/enquiry-amounts`, {
        method: "PUT",
        headers: {
          ...getAdminAuthHeaders(),
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ amounts }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.message || "Unable to save enquiry amounts.");
      }
      await fetchApprovals(true);
      setEnquiryAmounts((previous) => {
        const next = { ...previous };
        requirements.forEach((r, i) => delete next[`${order._id}:${String(r.requirementId || i)}`]);
        return next;
      });
      setEnquiryEditingId("");
      setEnquiryExpandedId("");
      showToast("Amounts saved and sent to Key Account.", "success");
    } catch (saveError) {
      setError(saveError.message || "Unable to send enquiry amounts.");
      showToast(saveError.message || "Unable to send enquiry amounts.", "error");
    } finally {
      setEnquirySavingId("");
    }
  };

  const renderEnquiry = () => (
    <section className="approval-table-card ae-enquiry">
      <div className="approval-table-head">
        <div>
          <h3>Enquiry</h3>
          <p>Review orders created by Key Account and enter each vehicle's approval amount.</p>
        </div>
        <div className="approval-section-head-actions">
          <div className="approval-section-filters">
            <label className="approval-filter-field">
              <select value={enquiryMovementFilter} onChange={(e) => setEnquiryMovementFilter(e.target.value)}>
                <option value="All">All Movement</option>
                <option value="Line Movement">Line Movement</option>
                <option value="Line Movement">Line Movement</option>
                <option value="Project Movement">Project Movement</option>
                <option value="Crane">Crane</option>
                <option value="Intercarting">Intercarting</option>
              </select>
            </label>
            <label className="approval-filter-field">
              <select value={enquiryStatusFilter} onChange={(e) => setEnquiryStatusFilter(e.target.value)}>
                <option value="All">All Status</option>
                <option value="Pending">Pending</option>
                <option value="Sent">Sent</option>
              </select>
            </label>
            <button type="button" className="approval-filter-clear" onClick={() => {
              setEnquiryMovementFilter("All"); setEnquiryStatusFilter("All");
            }}>Clear</button>
          </div>
          <span className="approval-table-count">{enquiryOrders.length} Orders</span>
        </div>
      </div>
      {enquiryOrders.length === 0 ? (
        <div className="approval-empty">No Key Account enquiries found.</div>
      ) : (
        <div className="ae-table-wrap">
          <table className="ae-enquiry-table">
            <thead><tr>
              <th>Order ID</th><th>Client Name</th><th>Movement Type</th>
              <th>Total Vehicles</th><th>Enquiry Date</th><th>Total Amount</th>
              <th>Status</th><th>Action</th>
            </tr></thead><tbody>
          {enquiryOrders.map((order) => {
            const expanded = enquiryExpandedId === order._id;
            const sentForEdit = order.enquiryApproval?.status === "Sent";
            const mdApproved = getOrderApprovalStatus(order) === "Approved";
            const editable = !mdApproved && (!sentForEdit || enquiryEditingId === order._id);
            const requirements = safeArray(order.vehicleRequirements);
            const values = requirements.map((r, i) => Number(enquiryAmountFor(order, r, i)) || 0);
            const total = values.reduce((sum, amount) => sum + amount, 0);
            const allValid = requirements.length > 0 && requirements.every((r, i) => {
              const raw = enquiryAmountFor(order, r, i);
              return String(raw).trim() !== "" && Number.isFinite(Number(raw)) && Number(raw) > 0;
            });
            const sent = order.enquiryApproval?.status === "Sent";
            const normalizedMovement = String(order.movementType || "")
              .trim()
              .toLowerCase();
            const isLineEnquiry = ["line movement"].includes(normalizedMovement);
            const isIntercartingEnquiry = isIntercartingOrder(order);
            const isProjectMovementEnquiry = isProjectMovementOrder(order);
            const craneWeight =
              order.weight ??
              requirements.find((requirement) => Number(requirement.weight) > 0)?.weight;
            return (
              <tr
                key={order._id}
                className="ae-clickable-enquiry-row"
                tabIndex={0}
                aria-label={`View enquiry ${order.tripId || ""}`}
                onClick={(event) => {
                  if (event.target.closest("button, input, select, textarea, .ae-modal-overlay")) return;
                  setEnquiryExpandedId(order._id);
                }}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setEnquiryExpandedId(order._id);
                  }
                }}
              >
                <td className="ae-id">{order.tripId || "—"}</td>
                <td className="ae-client">{order.customer || "—"}</td>
                <td><span className="ae-movement-badge">{order.movementType || "—"}</span></td>
                <td>{order.totalVehicles ?? requirements.reduce((sum, r) => sum + (Number(r.quantity) || 0), 0)} Nos</td>
                <td>{formatDate(order.enquiryDate)}</td>
                <td className="ae-total-amount">{formatAmount(total)}</td>
                <td><span className={`ae-status-badge ${sent ? "sent" : "pending"}`}>{sent ? "Sent" : "Pending"}</span></td>
                <td className="ae-action-cell">
                  <button type="button" className="ae-view-btn"
                    onClick={() => setEnquiryExpandedId(order._id)}
                    aria-expanded={expanded}>View Enquiry</button>
                {expanded && (
                  <div className="ae-modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !enquirySavingId) setEnquiryExpandedId(""); }}>
                  <div className={`ae-detail ${isLineEnquiry || isIntercartingEnquiry || isProjectMovementEnquiry ? "ae-line-modal" : isCraneOrder(order) ? "ae-crane-modal" : ""} ${isIntercartingEnquiry ? "ae-intercarting-modal" : ""}`} role="dialog" aria-modal="true" aria-label={`Enquiry details ${order.tripId || ""}`} onMouseDown={(event) => event.stopPropagation()}>
                    <div className="ae-modal-top">
                      <div className="ae-modal-brand">
                        <small>APPROVAL MANAGEMENT · ENQUIRY</small>
                        <strong>{order.customer || "Enquiry Details"}</strong>
                      </div>
                      <div className="ae-modal-header-right">
                        <div className="ae-modal-trip-info">
                          <span>{order.movementType || "—"}</span>
                          <strong>{order.tripId || "—"}</strong>
                        </div>
                        <button type="button" onClick={() => setEnquiryExpandedId("")} aria-label="Close enquiry popup">×</button>
                      </div>
                    </div>
                    <div className="ae-modal-body">
                    <header className="ae-section-title">
                      <div><h4>
                        {isCraneOrder(order)
                          ? "Crane"
                          : normalizedMovement === "line movement"
                            ? "Line"
                            : isProjectMovementEnquiry
                              ? "Project"
                              : "Line Movement"} Trip Information
                      </h4>
                      <p>Customer and enquiry details • Read-only</p></div>
                      <span>TRIP ID <strong>{order.tripId || "—"}</strong></span>
                    </header>
                    <div className={`ae-info-grid ${isLineEnquiry || isIntercartingEnquiry || isProjectMovementEnquiry || isCraneOrder(order) ? "ae-line-info-grid" : ""}`}>
                      {[
                        ["CUSTOMER", order.customer],
                        ["CONTACT PERSON", order.contactPerson],
                        ["CONTACT NUMBER", order.contactNumber],
                        ["EMAIL", order.email],
                        ["ENQUIRY DATE", formatDate(order.enquiryDate)],
                        ["ASSIGNED KAM", order.assignedKam],
                        ["TOTAL VEHICLES", `${order.totalVehicles ?? requirements.reduce((sum,r)=>sum+(Number(r.quantity)||0),0)} NOS`],
                        ["MOVEMENT", order.movementType],
                      ].map(([label, value]) => (
                        <label key={label} className="ae-field">
                          <span>{label}</span><div className="ae-readonly">{value || "—"}</div>
                        </label>
                      ))}
                    </div>
                    {isCraneOrder(order) ? (
                      <section className="ae-crane-request-details">
                        <header className="ae-section-title">
                          <div>
                            <h4>Crane Movement Details</h4>
                            <p>Request information from the trip creation form. Vehicle allocation is managed by Tracking.</p>
                          </div>
                        </header>
                        <div className="ae-crane-request-grid" style={{ gridTemplateColumns: "repeat(5, minmax(0, 1fr))" }}>
                          {[
                            ["MATERIAL / CRANE TYPE", order.materialType],
                            ["WEIGHT", craneWeight != null ? `${craneWeight} TON` : "—"],
                            ["ORIGIN", order.origin],
                            ["DESTINATION", order.destination],
                            ["DISTANCE", order.distance != null ? `${order.distance} KM` : "—"],
                          ].map(([label, value]) => (
                            <label key={label} className="ae-field">
                              <span>{label}</span>
                              <div className="ae-readonly">{value || "—"}</div>
                            </label>
                          ))}
                        </div>
                        {requirements.length > 0 && (
                          <div className="ae-crane-approval-amounts">
                            <header className="ae-section-title ae-vehicle-heading">
                              <div>
                                <h4>Vehicle &amp; Dimensions</h4>
                                <p>Crane requirements · Quoted Amount can be edited.</p>
                              </div>
                              <span>{requirements.length} Requirements</span>
                            </header>
                            <div className="ae-line-table-wrap">
                              <table className="ae-line-table ae-vehicle-table-crane">
                                <thead>
                                  <tr>
                                    {["#", "CRANE REQUIREMENT", "QUANTITY", "WEIGHT", "QUOTED AMOUNT (₹)"].map((heading) => (
                                      <th key={heading}>{heading}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {requirements.map((requirement, index) => {
                                    const key = `${order._id}:${String(requirement.requirementId || index)}`;
                                    return (
                                      <tr key={key}>
                                        <td><span className="ae-line-number">{index + 1}</span></td>
                                        <td>{requirement.classification || "Crane Movement"}</td>
                                        <td>{requirement.quantity ?? order.totalVehicles ?? 1} Nos</td>
                                        <td>{requirement.weight ?? order.weight ?? 0} TON</td>
                                        <td>
                                          <input
                                            aria-label={`Crane quoted amount ${index + 1} in rupees`}
                                            type="number"
                                            min="0.01"
                                            step="0.01"
                                            disabled={!editable}
                                            value={enquiryAmountFor(order, requirement, index)}
                                            placeholder="Enter amount"
                                            onChange={(event) => setEnquiryAmounts((previous) => ({
                                              ...previous,
                                              [key]: event.target.value,
                                            }))}
                                          />
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                        <div className="ae-crane-document-section">
                          <h5>Supporting Document</h5>
                          <CraneDocuments order={order} />
                        </div>
                      </section>
                    ) : (
                      <>
                    <header className="ae-section-title ae-vehicle-heading">
                      <div><h4>Vehicle & Dimensions</h4>
                      <p>{isProjectMovementEnquiry ? "Project vehicle details from New Order Creation • Only Quoted Amount can be edited." : isLineEnquiry || isIntercartingEnquiry ? "Vehicle requirements • One row per vehicle; only Amount can be edited." : "Two compact rows per vehicle. Only Amount can be edited."}</p></div>
                      <span>{requirements.length} Requirements</span>
                    </header>
                    {isLineEnquiry || isIntercartingEnquiry || isProjectMovementEnquiry ? (
                      <div className="ae-line-table-wrap">
                        <table className={`ae-line-table ae-vehicle-table-${isProjectMovementEnquiry ? "project" : isIntercartingEnquiry ? "intercarting" : "line"}`}>
                          <thead><tr>
                            {(isProjectMovementEnquiry
                              ? ["#", "VEHICLE TYPE", "CONFIGURATION MODEL", "CLASSIFICATION", "MATERIAL TYPE", "NOS", "WEIGHT", "DIMENSIONS (L × H × W)", "QUOTED AMOUNT (₹)"]
                              : isIntercartingEnquiry
                                ? ["#", "VEHICLE TYPE", "CONFIGURATION", "CLASSIFICATION", "WEIGHT", "DIMENSIONS", "QUOTED AMOUNT (₹)"]
                                : ["#", "VEHICLE TYPE", "CONFIGURATION", "MATERIAL", "WEIGHT", "ROUTE", "PLACEMENT", "L × H × W", "QUOTED AMOUNT (₹)"]
                            ).map((heading) => (
                              <th key={heading}>{heading}</th>
                            ))}
                          </tr></thead>
                          <tbody>
                            {requirements.map((requirement, index) => {
                              const requirementId = String(requirement.requirementId || index);
                              const key = `${order._id}:${requirementId}`;
                              return (
                                <tr key={requirementId}>
                                  <td><span className="ae-line-number">{index + 1}</span></td>
                                  <td>{requirement.vehicleType || "—"}</td>
                                  <td>{requirement.configuration || "—"}</td>
                                  {isProjectMovementEnquiry ? (
                                    <>
                                      <td>{requirement.classification || "—"}</td>
                                      <td>{requirement.materialType || "—"}</td>
                                      <td>{requirement.quantity ?? 1} NOS</td>
                                      <td>{requirement.weight ?? 0} TON</td>
                                      <td>{formatDimension(requirement.dimensions)} FT</td>
                                    </>
                                  ) : isIntercartingEnquiry ? (
                                    <>
                                      <td>{requirement.classification || "—"}</td>
                                      <td>{requirement.weight ?? 0} TON</td>
                                      <td>{formatDimension(requirement.dimensions)} FT</td>
                                    </>
                                  ) : (
                                    <>
                                      <td>{requirement.materialType || order.materialType || "—"}</td>
                                      <td>{requirement.weight ?? 0} TON</td>
                                      <td>{(() => {
                                        const origin = String(requirement.origin || order.origin || "").trim();
                                        const destination = String(requirement.destination || order.destination || "").trim();
                                        return origin && destination ? `${origin} → ${destination}` : requirement.route || origin || destination || "—";
                                      })()}</td>
                                      <td>{formatDate(requirement.placementDate || order.placementDate)}</td>
                                      <td>{formatDimension(requirement.dimensions)} FT</td>
                                    </>
                                  )}
                                  <td><input aria-label={`Vehicle ${index + 1} amount in rupees`} type="number" min="0.01" step="0.01"
                                    disabled={!editable} value={enquiryAmountFor(order, requirement, index)}
                                    placeholder="Amount"
                                    onChange={(event) => setEnquiryAmounts((previous) => ({
                                      ...previous, [key]: event.target.value,
                                    }))}/></td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <>
                    {requirements.map((requirement, index) => {
                      const requirementId = String(requirement.requirementId || index);
                      const key = `${order._id}:${requirementId}`;
                      return (
                        <div className="ae-vehicle" key={requirementId}>
                          <div className="ae-vehicle-header">Vehicle {index + 1}</div>
                          <div className="ae-vehicle-grid">
                            {[
                              ["VEHICLE TYPE", requirement.vehicleType],
                              ["CONFIGURATION MODEL", requirement.configuration],
                              ["MATERIAL TYPE", requirement.materialType || order.materialType],
                              ["WEIGHT", `${requirement.weight ?? 0} TON`],
                              ["ROUTE", (() => {
                                const origin = String(requirement.origin || order.origin || "").trim();
                                const destination = String(requirement.destination || order.destination || "").trim();
                                return origin && destination ? `${origin} → ${destination}` : requirement.route || origin || destination || "—";
                              })()],
                              ["PLACEMENT DATE", formatDate(requirement.placementDate || order.placementDate)],
                              ["DIMENSIONS (L × H × W)", `${formatDimension(requirement.dimensions)} FT`],
                            ].map(([label, value]) => (
                              <label key={label} className="ae-field">
                                <span>{label}</span>
                                <div className="ae-readonly" title={String(value || "—")}>{value || "—"}</div>
                              </label>
                            ))}
                            <label className="ae-field ae-amount">
                              <span>QUOTED AMOUNT (₹)</span>
                              <input type="number" min="0.01" step="0.01" disabled={!editable}
                                value={enquiryAmountFor(order, requirement, index)}
                                placeholder="Enter amount"
                                onChange={(event) => setEnquiryAmounts((previous) => ({
                                  ...previous, [key]: event.target.value,
                                }))}
                              />
                            </label>
                          </div>
                        </div>
                      );
                    })}
                      </>
                    )}
                      </>
                    )}
                    <label className="ae-field ae-remarks">
                      <span>REMARKS</span>
                      <div className="ae-readonly">{order.remark || order.remarks || "—"}</div>
                    </label>
                    <footer className="ae-footer">
                      <div><small>Total Approval Amount</small>
                        <strong>{formatAmount(total)}</strong>
                        <small>{sent ? (
                          <>Amount given by: <span style={{ fontWeight: 700, overflowWrap: "anywhere" }}>{order.enquiryApproval?.updatedBy || "Not recorded"}</span></>
                        ) : "Auto-calculated from all vehicle amounts"}</small>
                      </div>
                      {mdApproved ? (
                        <span className="ae-amount-locked" role="status">
                          ✓ MD Approved — Amount Locked
                        </span>
                      ) : sent && !editable ? (
                        <button type="button" onClick={() => setEnquiryEditingId(order._id)}>Edit Amount</button>
                      ) : (
                        <div className="ae-footer-actions">
                          {sent && <button type="button" className="ae-cancel" onClick={() => {
                            setEnquiryAmounts((previous) => {
                              const next = { ...previous };
                              requirements.forEach((r, i) => delete next[`${order._id}:${String(r.requirementId || i)}`]);
                              return next;
                            });
                            setEnquiryEditingId("");
                          }}>Cancel</button>}
                          <button type="button" disabled={!allValid || Boolean(enquirySavingId)}
                            onClick={() => saveEnquiryAmounts(order)}>
                            {enquirySavingId === order._id ? "Saving..." : sent ? "Update & Send" : "Save & Send to Key Account"}
                          </button>
                        </div>
                      )}
                    </footer>
                    </div>
                  </div>
                  </div>
                )}
                </td>
              </tr>
            );
          })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  const renderOrderApproval = () => (
    <div className="approval-table-card">
      <div className="approval-table-head">
        <div>
          <h3>Order Approval</h3>
          <p>Review Key Account orders before releasing them to Traffic.</p>
        </div>
        <div className="approval-section-head-actions">
          <div className="approval-section-filters">
            <label className="approval-filter-field">
              <select
                value={orderMovementFilter}
                onChange={(event) => setOrderMovementFilter(event.target.value)}
              >
                <option value="All">All Movement</option>
                <option value="Line Movement">Line Movement</option>
                <option value="Crane">Crane</option>
                <option value="Intercarting">Intercarting</option>
                <option value="Project Movement">Project Movement</option>
              </select>
            </label>
            <label className="approval-filter-field">
              <select
                value={orderStatusFilter}
                onChange={(event) => setOrderStatusFilter(event.target.value)}
              >
                <option value="All">All Status</option>
                <option value="Pending">Pending</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
              </select>
            </label>
            <button
              type="button"
              className="approval-filter-clear"
              onClick={() => {
                setOrderMovementFilter("All");
                setOrderStatusFilter("All");
              }}
            >
              Clear
            </button>
          </div>
          <span className="approval-table-count">
            {orderApprovalRows.length} Orders
          </span>
        </div>
      </div>
      {orderApprovalRows.length === 0 ? (
        <div className="approval-empty">No orders found.</div>
      ) : (
        <div className="approval-table-wrap">
          <table className="approval-table approval-md-table">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Client Name</th>
                <th>Movement Type</th>
                <th>Assigned KAM</th>
                <th>Agreed Rate</th>
                <th>Commercial Terms &amp; SLAs</th>
                <th>MD Status</th>
                <th>MD Action</th>
              </tr>
            </thead>
            <tbody>
              {orderApprovalRows.map((order) => {
                const status = getOrderApprovalStatus(order);
                const updating = orderUpdatingId === order._id;
                const finalization =
                  order.orderFinalization || order.finalization || {};
                const agreedRate =
                  finalization.finalRate ??
                  finalization.agreedRate ??
                  order.finalRate ??
                  order.agreedRate ??
                  null;
                const commercialTerms =
                  finalization.commercialTerms ||
                  finalization.paymentTerms ||
                  order.commercialTerms ||
                  order.paymentTerms ||
                  "—";
                const deliverySla =
                  finalization.deliveryCommitments ||
                  finalization.deliverySla ||
                  finalization.transitSla ||
                  order.deliveryCommitments ||
                  order.transitSla ||
                  "";
                return (
                  <React.Fragment key={order._id || order.tripId}>
                    <tr
                      className="approval-md-main-row approval-md-clickable-row"
                      onClick={() => openOrderDetailsModal(order)}
                      title="Click to view complete order details"
                    >
                      <td>
                        <span className="approval-md-trip">
                          {order.tripId || "—"}
                        </span>
                      </td>
                      <td>
                        <strong className="approval-md-client">
                          {order.customer || "—"}
                        </strong>
                      </td>
                      <td>
                        <span
                          className={`approval-md-movement movement-${String(
                            order.movementType || "other",
                          )
                            .trim()
                            .toLowerCase()
                            .replace(/\s+/g, "-")}`}
                        >
                          {order.movementType || "—"}
                        </span>
                      </td>
                      <td>
                        <span className="approval-md-kam">
                          {order.assignedKam || "—"}
                        </span>
                      </td>
                      <td>
                        <strong className="approval-md-rate">
                          {agreedRate !== null &&
                          agreedRate !== undefined &&
                          agreedRate !== ""
                            ? formatAmount(agreedRate)
                            : "—"}
                        </strong>
                      </td>
                      <td>
                        <div className="approval-md-terms">
                          <div>
                            <strong>Terms:</strong> {commercialTerms}
                          </div>
                          {deliverySla && (
                            <div className="approval-md-sla">
                              <strong>SLA:</strong> {deliverySla}
                            </div>
                          )}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`approval-md-status ${getStatusClass(
                            status,
                          )}`}
                        >
                          {status === "Approved" && "✓ "}
                          {status === "Rejected" && "× "}
                          {status.toUpperCase()}
                        </span>
                      </td>
                      <td onClick={(event) => event.stopPropagation()}>
                        <div className="approval-md-actions approval-md-icon-actions">
                          <button
                            type="button"
                            className="approval-md-action-icon approval-md-approve-icon"
                            title="Approve order"
                            aria-label="Approve order"
                            disabled={updating || status !== "Pending"}
                            onClick={() =>
                              openOrderActionModal(order, "Approved")
                            }
                          >
                            <span aria-hidden="true">✓</span>
                          </button>
                          <button
                            type="button"
                            className="approval-md-action-icon approval-md-reject-icon"
                            title="Reject order"
                            aria-label="Reject order"
                            disabled={updating || status !== "Pending"}
                            onClick={() =>
                              openOrderActionModal(order, "Rejected")
                            }
                          >
                            <span aria-hidden="true">×</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
  const renderProjectAllocation = (order) => {
    const numericAmount = value => value == null || String(value).trim() === "" ? null : Number.isFinite(Number(value)) ? Number(value) : null;
    const confirmedAmount = numericAmount(order.orderFinalization?.finalRate ?? order.finalRate);
    const totalVehicles = Number(order.totalVehicles) > 0 ? Number(order.totalVehicles) : safeArray(order.vehicleRequirements).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
    const averageRate = confirmedAmount !== null && confirmedAmount >= 0 && totalVehicles > 0 ? confirmedAmount / totalVehicles : null;
    const formatMargin = value => value === null ? "—" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);
    const requests = safeArray(order.projectVehicleAllocationRequests);
    const selected = requests.filter(r => r.status === "Pending Management").map(r => safeArray(r.vendorQuotations).find(v => v.quotationId && v.quotationId === getProjectSelectedVendorId(order, r))).filter(Boolean);
    const count = status => requests.filter(r => r.status === status).length;
    const selectable = requests.filter(r => r.status === "Pending Management").map(r => {
      const vendors = safeArray(r.vendorQuotations).filter(v => v.quotationId);
      const chosen = vendors.find(v => v.quotationId === getProjectSelectedVendorId(order, r));
      return { key: `${order._id}:${r.requestId}`, vendor: chosen || (vendors.length === 1 ? vendors[0] : null) };
    }).filter(item => item.vendor);
    const allSelected = selectable.length > 0 && selectable.every(item => projectVendorSelections[item.key] === item.vendor.quotationId);
    const toggleAll = () => {
      if (projectAllocationUpdatingKey) return;
      setProjectVendorSelections(previous => {
        const next = { ...previous };
        selectable.forEach(({ key, vendor }) => {
          if (allSelected) delete next[key];
          else next[key] = vendor.quotationId;
        });
        return next;
      });
    };
    return (
      <section className="approval-project-batch-section">
        <div className="approval-project-batch-scroll">
          <div className="approval-project-compact-summary">
            <strong title="Project Movement · Select one vendor per vehicle to approve or reject.">Vehicle Allocation &amp; Vendor Comparison</strong>
            <div className="approval-project-batch-stats"><span>Requested: <b>{requests.length}</b></span><span>Pending Traffic: <b>{count("Pending Traffic")}</b></span><span>Pending Management: <b>{count("Pending Management")}</b></span><span>Approved: <b>{count("Approved")}</b></span></div>
          </div>
          {!requests.length && <p>No Project Movement allocation requests have been submitted.</p>}
          {getProjectQuotationBatches(order).map(batch => {
            const pending = batch.requests.filter(r => r.status === "Pending Management").length;
            const traffic = batch.requests.filter(r => r.status === "Pending Traffic").length;
            const approved = batch.requests.filter(r => r.status === "Approved").length;
            const key = `${order._id}:${batch.key}`;
            const expanded = openProjectBatches[key] ?? pending > 0;
            return <div className="approval-project-batch-card" key={key}>
              <button type="button" className="approval-project-batch-toggle" aria-expanded={expanded} onClick={() => setOpenProjectBatches(prev => ({...prev, [key]: !expanded}))}>
                <span aria-hidden="true">{expanded ? "⌄" : "›"}</span><span className="approval-project-batch-name"><strong>{batch.batchId ? `Batch ${String(batch.batchNumber).padStart(2, "0")}` : "Individual request (legacy)"}</strong><small>Requested on: {formatDate(batch.requestedAt)}</small></span>
                <span>{batch.requests.length} vehicles</span><span>{traffic} pending traffic</span><span className={pending ? "is-pending" : ""}>{pending} pending approval</span><span>{approved} approved</span>
              </button>
              {expanded && <div className="approval-project-table-wrap"><table className="approval-project-table"><thead><tr>{["S.No", "Vehicle Type", "Qty", "Material", "Placement Date", "Vendor", "Allocated By", "Customer Final Amount (₹)", "Amount (₹)", "Margin Amount (₹)", "Select", "Status"].map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>
              {batch.requests.map((request, requestIndex) => {
                          const requirement = safeArray(order.vehicleRequirements).find(
                            (item) => item.requirementId === request.requirementId,
                          );
                          const rawMaterial = requirement?.materialType || requirement?.material || request.materialType || request.material || order.materialType || order.material || "—";
                          const material = Array.isArray(rawMaterial) ? rawMaterial.join(", ") : typeof rawMaterial === "object" ? rawMaterial.name || rawMaterial.label || "—" : rawMaterial;
                          const rowKey = `${order._id}:${request.requestId}`;
                          const vendorQuotations = safeArray(request.vendorQuotations);
                          const pendingRequest = request.status === "Pending Management";
                          const selectedVendorQuotationId = getProjectSelectedVendorId(order, request);

                          const quotes = vendorQuotations.length ? vendorQuotations : [request];
                          return quotes.map((vendor, index) => {
                            const isSelected = Boolean(vendor.quotationId) && selectedVendorQuotationId === vendor.quotationId;
                            const vendorStatus = normalizeStatus(vendor.status || "Pending");
                            const quoteAmount = numericAmount(vendor.vendorAmount);
                            const quantity = Number(request.requestedQuantity);
                            const customerAmount = averageRate !== null && quantity > 0 ? averageRate * quantity : null;
                            const margin = vendorQuotations.length && customerAmount !== null && quoteAmount !== null && quoteAmount >= 0 ? customerAmount - quoteAmount : null;
                            return <tr key={`${request.requestId}-${vendor.quotationId || index}`} className={index === 0 ? "approval-project-quote-first" : "approval-project-quote-next"}>
                              {index === 0 && <>
                              <td rowSpan={quotes.length}>{requestIndex + 1}</td>
                              <td rowSpan={quotes.length}><strong>{requirement?.vehicleType || request.requirementId}</strong></td>
                              <td rowSpan={quotes.length}>{request.requestedQuantity} NOS</td>
                              <td rowSpan={quotes.length}>{material}</td>
                              <td rowSpan={quotes.length}>{formatDate(request.customerRequiredDate)}</td>
                              </>}
                              <td className={isSelected ? "approval-project-quote-selected" : ""}><strong>{vendor.vendorName || "—"}</strong><small>{vendor.remarks || vendor.trafficRemarks || ""}</small></td>
                              <td className={isSelected ? "approval-project-quote-selected" : ""}>{vendor.allocatedBy || vendor.quotedBy || (vendor.vendorName ? "Not recorded" : "—")}</td>
                              <td className={isSelected ? "approval-project-quote-selected" : ""}><strong className="approval-project-customer-amount">{formatMargin(customerAmount)}</strong></td>
                              <td className={isSelected ? "approval-project-quote-selected" : ""}><strong>{vendor.vendorAmount == null ? "—" : formatAmount(vendor.vendorAmount)}</strong>{vendorQuotations.length > 0 && <small>{vendorStatus}</small>}</td>
                              <td className={isSelected ? "approval-project-quote-selected" : ""}><strong className={`approval-project-margin ${margin > 0 ? "is-positive" : margin < 0 ? "is-negative" : ""}`}>{formatMargin(margin)}</strong></td>
                              <td className={isSelected ? "approval-project-quote-selected" : ""}><span>{pendingRequest && vendor.quotationId ? <input type="checkbox" aria-label={`Select ${vendor.vendorName || "vendor"}`} name={`project-vendor-${rowKey}`} value={vendor.quotationId || ""} checked={isSelected} onChange={() => setProjectVendorSelections((previous) => ({ ...previous, [rowKey]: previous[rowKey] === vendor.quotationId ? "" : vendor.quotationId }))} disabled={Boolean(projectAllocationUpdatingKey) || !vendor.quotationId} /> : isSelected ? <span className="approval-project-selected-check" role="img" aria-label="Selected vendor" title="Selected vendor">✓</span> : "—"}</span></td>
                              {index === 0 && <>
                              <td rowSpan={quotes.length}><span className={`approval-project-allocation-status ${getStatusClass(request.status)}`}>{request.status || "Pending"}</span>
                              {request.status === "Approved" && <NameLine label="Approved by" values={[request.managementConfirmedBy]} />}
                              {request.status !== "Approved" && request.rejectionReason && <NameLine label="Rejected by" values={[request.managementConfirmedBy]} />}
                              {request.rejectionReason && <p className="approval-project-allocation-rejection">Rejection: {request.rejectionReason}</p>}
                              {request.managementRemarks && <p className="approval-project-allocation-rejection">Management remarks: {request.managementRemarks}</p>}
                              </td>
                              </>}
                            </tr>;
                          });
              })}</tbody></table></div>}
            </div>;
          })}
        </div>
        {count("Pending Management") > 0 && <div className="approval-project-allocation-actions approval-project-batch-footer">
          <div className="approval-project-batch-total"><strong>{selected.length} vehicles selected</strong><span>{formatAmount(selected.reduce((sum,v) => sum + (Number(v.vendorAmount) || 0), 0))}</span></div>
          <label className="approval-project-select-all" title="Select single-vendor requests and retain manually chosen vendors. Choose manually when multiple vendors are available.">
            <input type="checkbox" checked={allSelected} ref={node => { if (node) node.indeterminate = selected.length > 0 && !allSelected; }} onChange={toggleAll} disabled={!selectable.length || Boolean(projectAllocationUpdatingKey)} />
            <span>Select All</span>
          </label>
          <button type="button" className="approval-project-allocation-reject" disabled={!selected.length || Boolean(projectAllocationUpdatingKey)} onClick={() => updateProjectAllocationDecision(order, "Rejected")}>Reject Selected</button>
          <button type="button" className="approval-project-allocation-approve" disabled={!selected.length || Boolean(projectAllocationUpdatingKey)} onClick={() => updateProjectAllocationDecision(order, "Approved")}>{projectAllocationUpdatingKey ? "Updating..." : "Approve Selected"}</button>
        </div>}
      </section>
    );
  };
  const renderQuotationApproval = () => (
    <div className="approval-table-card approval-quotation-table-card">
      <div className="approval-table-head">
        <div>
          <h3>Transporter Quotation Approval</h3>
          <p>
            Click an order row to review vehicle requirements and transporter
            quotations.
          </p>
        </div>
        <div className="approval-section-head-actions">
          <div className="approval-section-filters">
            <label className="approval-filter-field">
              <select
                value={quotationMovementFilter}
                onChange={(event) =>
                  setQuotationMovementFilter(event.target.value)
                }
              >
                <option value="All">All Movement</option>
                <option value="Line Movement">Line Movement</option>
                <option value="Crane">Crane</option>
                <option value="Intercarting">Intercarting</option>
                <option value="Project Movement">Project Movement</option>
              </select>
            </label>
            <label className="approval-filter-field">
              <select
                value={quotationStatusFilter}
                onChange={(event) =>
                  setQuotationStatusFilter(event.target.value)
                }
              >
                <option value="All">All Status</option>
                <option value="Pending">Pending</option>
                <option value="In Progress">In Progress</option>
                <option value="Replacement Pending">Replacement Pending</option>
                <option value="Approved">Approved</option>
              </select>
            </label>
            <button
              type="button"
              className="approval-filter-clear"
              onClick={() => {
                setQuotationMovementFilter("All");
                setQuotationStatusFilter("All");
              }}
            >
              Clear
            </button>
          </div>
          <span className="approval-table-count">
            {quotationApprovalOrders.length} Orders
          </span>
        </div>
      </div>
      {quotationApprovalOrders.length === 0 ? (
        <div className="approval-empty">
          No transporter quotations are waiting for review.
        </div>
      ) : (
        <div className="approval-table-wrap approval-quotation-main-wrap">
          <table className="approval-table approval-quotation-main-table">
            <thead>
              <tr>
                <th>S.No</th>
                <th>Order ID</th>
                <th>Customer</th>
                <th>Movement</th>
                <th>Requested Qty</th>
                <th>Approved Qty</th>
                <th>Pending Qty</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {quotationApprovalOrders.map((order, orderIndex) => {
                const isExpanded = expandedOrderId === order._id;
                const requirements = safeArray(order.vehicleRequirements);
                const confirmedCount = getApprovedRequirementCount(order);
                const totalRequirements = requirements.length;
                const projectSummary = isProjectMovementOrder(order)
                  ? getProjectQuotationSummary(order) : null;
                const requestedQty = projectSummary?.total ?? getTotalRequiredVehicles(order);
                const approvedQty = projectSummary?.confirmed ?? requirements.reduce(
                  (sum, requirement) => sum + Math.min(
                    Math.max(0, Number(requirement.quantity) || 0),
                    getApprovedQuantityForRequirement(order, requirement.requirementId),
                  ), 0,
                );
                const pendingQty = Math.max(0, requestedQty - approvedQty);
                // A pending transporter replacement must override the
                // previously approved quotation status.
                const replacementPending =
                  hasPendingTransportReplacement(order);
                const orderQuotationStatus = isProjectMovementOrder(order)
          ? getProjectQuotationSummary(order).status
                  : replacementPending
                  ? "Replacement Pending"
                  : totalRequirements > 0 &&
                      confirmedCount === totalRequirements
                    ? "Approved"
                    : confirmedCount > 0
                      ? "In Progress"
                      : "Pending";
                return (
                  <React.Fragment key={order._id || order.tripId}>
                    <tr
                      className={`approval-quotation-order-row ${
                        isExpanded ? "expanded" : ""
                      }`}
                      onClick={() => toggleOrder(order._id)}
                    >
                      <td>
                        <span className="approval-quotation-sno">
                          {String(orderIndex + 1).padStart(2, "0")}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="approval-quotation-order-toggle"
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleOrder(order._id);
                          }}
                        >
                          <span
                            className={`approval-quotation-chevron ${
                              isExpanded ? "open" : ""
                            }`}
                          >
                            ›
                          </span>
                          <strong>{order.tripId || "—"}</strong>
                        </button>
                      </td>
                      <td>
                        <strong className="approval-quotation-customer">
                          {order.customer || "—"}
                        </strong>
                      </td>
                      <td>
                        <span
                          className={`approval-quotation-movement movement-${String(
                            order.movementType || "other",
                          )
                            .trim()
                            .toLowerCase()
                            .replace(/\s+/g, "-")}`}
                        >
                          {order.movementType || "—"}
                        </span>
                      </td>
                      <td>
                        <span className="approval-quotation-requirement-count">
                          {requestedQty} NOS
                        </span>
                      </td>
                      <td>
                        <strong className="approval-quotation-confirmed-count" style={{ color: "#087f65" }}>
                          {approvedQty}
                        </strong>
                      </td>
                      <td>
                        <strong className="approval-quotation-confirmed-count" style={{ color: pendingQty > 0 ? "#a16207" : "#64748b" }}>
                          {pendingQty}
                        </strong>
                      </td>
                      <td>
                        <span
                          className={`approval-status ${
                            orderQuotationStatus === "Approved"
                              ? "approved"
                              : isProjectMovementOrder(order) && orderQuotationStatus === "Rejected"
                                ? "rejected" : "pending"
                          }`}
                        >
                          {orderQuotationStatus}
                        </span>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="approval-quotation-expand-row">
                        <td colSpan="8">
                          <div
                            className={`approval-quotation-expand-panel${isProjectMovementOrder(order) ? " approval-project-quotation-panel" : ""}`}
                            role="dialog"
                            aria-modal="true"
                            aria-label={`Transporter quotation details for ${order.tripId || "order"}`}
                          >
                            <div className="approval-quotation-modal-head approval-quotation-modal-head-single">
                              <div className="approval-quotation-modal-title approval-quotation-modal-title-single">
                                <span>TRANSPORT QUOTATION</span>
                                <h3>Quotation Approval</h3>
                              </div>
                              <div className="approval-quotation-head-details">
                                <div className="approval-quotation-head-item">
                                  <span>ORDER ID</span>
                                  <strong>{order.tripId || "—"}</strong>
                                </div>
                                <div className="approval-quotation-head-item">
                                  <span>CUSTOMER</span>
                                  <strong>{order.customer || "—"}</strong>
                                </div>
                                <div className="approval-quotation-head-item">
                                  <span>{isCraneOrder(order) ? "WEIGHT" : "VEHICLES"}</span>
                                  <strong>
                                    {isCraneOrder(order)
                                      ? (() => {
                                          const weight = order.weight ?? requirements.find((item) => Number(item.weight) > 0)?.weight;
                                          return weight != null && weight !== "" ? `${weight} TON` : "—";
                                        })()
                                      : `${getTotalRequiredVehicles(order)} NOS`}
                                  </strong>
                                </div>
                              </div>
                              <button
                                type="button"
                                className="approval-quotation-modal-close"
                                onClick={() => setExpandedOrderId(null)}
                                aria-label="Close quotation details"
                              >
                                ×
                              </button>
                            </div>
                            <div className={`approval-quotation-modal-body${isProjectMovementOrder(order) ? " approval-project-batch-modal-body" : ""}`} >
                              <TransportNameLines order={order} />
                              {isProjectMovementOrder(order) ? renderProjectAllocation(order) : <>
                              <div className="approval-quotation-vehicle-list">
                                {requirements.map((requirement, index) => {
                                  const quotations =
                                    getQuotationsForRequirement(
                                      order,
                                      requirement.requirementId,
                                    );
                                  if (!quotations.length) return null;
                                  const rowKey = getRowKey(
                                    order._id,
                                    requirement.requirementId,
                                  );
                                  const status = getRequirementQuotationStatus(
                                    order,
                                    requirement.requirementId,
                                  );
                                  const approvedConfirmation =
                                    getApprovedConfirmation(
                                      order,
                                      requirement.requirementId,
                                    );
                                  const latestConfirmation =
                                    getLatestConfirmation(
                                      order,
                                      requirement.requirementId,
                                    );
                                  const approvedQuotation = approvedConfirmation
                                    ? getQuotationById(
                                        order,
                                        approvedConfirmation.quotationId,
                                      )
                                    : null;
                                  const updating =
                                    quotationUpdatingKey === rowKey;
                                  const rawSelectedQuotationIds =
                                    quotationSelections[rowKey];
                                  const selectedQuotationIds = Array.isArray(
                                    rawSelectedQuotationIds,
                                  )
                                    ? rawSelectedQuotationIds
                                    : rawSelectedQuotationIds
                                      ? [rawSelectedQuotationIds]
                                      : [];
                                  const selectedQuotations = quotations.filter(
                                    (quotation) =>
                                      selectedQuotationIds.includes(
                                        quotation.quotationId,
                                      ),
                                  );
                                  const requiredQuantity = Math.max(
                                    1,
                                    Number(requirement.quantity) || 1,
                                  );
                                  const approvedConfirmations =
                                    getApprovedConfirmationsForRequirement(
                                      order,
                                      requirement.requirementId,
                                    );
                                  const approvedQuotationIds =
                                    approvedConfirmations.map(
                                      (confirmation) =>
                                        confirmation.quotationId,
                                    );
                                  const approvedQuantity =
                                    getApprovedQuantityForRequirement(
                                      order,
                                      requirement.requirementId,
                                    );
                                  const pendingQuantity = Math.max(
                                    0,
                                    requiredQuantity - approvedQuantity,
                                  );
                                  const retiredQuotationIds =
                                    getConfirmationsForRequirement(
                                      order,
                                      requirement.requirementId,
                                    )
                                      .filter(
                                        (item) => item.status === "Replaced",
                                      )
                                      .map((item) => item.quotationId);
                                  const vehicleFinalAmount = requirement.finalAmount ??
                                    safeArray(order?.orderFinalization?.vehicleFinalAmounts)
                                      .find((item) => String(item?.requirementId) === String(requirement?.requirementId))?.amount ??
                                    (isCraneOrder(order) ? order?.orderFinalization?.finalRate : undefined);
                                  const finalRateValue = vehicleFinalAmount === "" || vehicleFinalAmount == null
                                    ? null : Number(String(vehicleFinalAmount).replace(/[^0-9.-]/g, ""));
                                  const vehicleRoute = [requirement.origin || order.origin, requirement.destination || order.destination]
                                    .filter(Boolean).join(" → ") || requirement.route || getOrderRouteOrSite(order);
                                  const placementValue = requirement.placementDate || order.placementDate;
                                  const materialValue = requirement.materialType || requirement.material || order.materialType || order.material || "—";
                                  const vehicleWeight =
                                    isCraneOrder(order) && Number(order.weight) > 0
                                      ? order.weight
                                      : requirement.weight;
                                  return (
                                    <section
                                      className={`approval-qv-card ${
                                        status === "Approved"
                                          ? "is-approved"
                                          : ""
                                      }`}
                                      key={requirement.requirementId || index}
                                    >
                                      <div className="approval-qv-header">
                                        <div className="approval-qv-number">
                                          {String(index + 1).padStart(2, "0")}
                                        </div>
                                        <div className="approval-qv-content">
                                          <div className={`approval-qv-data-row${isCraneOrder(order) ? " is-crane" : ""}`} style={isCraneOrder(order) ? { gridTemplateColumns: "1fr 1.5fr .8fr 2fr" } : undefined}>
                                            <div className="approval-qv-metric">
                                              <span>VEHICLE TYPE</span>
                                              <strong>{requirement.vehicleType || "Vehicle"}</strong>
                                            </div>
                                            <div className="approval-qv-metric">
                                              <span>CONFIGURATION</span>
                                              <strong>{requirement.configuration || "—"}</strong>
                                            </div>
                                            <div className="approval-qv-metric">
                                              <span>WEIGHT</span>
                                              <strong>{vehicleWeight ?? "—"}{vehicleWeight !== null && vehicleWeight !== undefined && vehicleWeight !== "" ? " Ton" : ""}</strong>
                                            </div>
                                            {!isCraneOrder(order) && (
                                              <div className="approval-qv-metric">
                                                <span>DIMENSIONS</span>
                                                <strong>{formatDimension(requirement.dimensions)}</strong>
                                              </div>
                                            )}
                                            <div className="approval-qv-metric approval-qv-metric-route" title={vehicleRoute}>
                                              <span>ROUTE</span>
                                              <strong>{vehicleRoute}</strong>
                                            </div>
                                            {!isCraneOrder(order) && (
                                              <div className="approval-qv-metric">
                                                <span>PLACEMENT</span>
                                                <strong>{placementValue ? formatDate(placementValue) : "—"}</strong>
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                        <span
                                          className={`approval-status ${getQuotationStatusClass(
                                            status,
                                          )}`}
                                        >
                                          {status}
                                        </span>
                                      </div>
                                      <div className="approval-qv-table-wrap">
                                        <table className="approval-qv-table">
                                          <thead>
                                            <tr>
                                              <th>Pick</th>
                                              <th>Transporter</th>
                                              <th>Material</th>
                                              <th>Customer Final Rate</th>
                                              <th>Traffic Quoted Rate</th>
                                              <th>Rate Margin</th>
                                              <th>Allocated By</th>
                                              <th>Quoted At</th>
                                              <th>Status</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {quotations.map((quotation) => {
                                              const selected =
                                                selectedQuotationIds.includes(
                                                  quotation.quotationId,
                                                );
                                              const confirmed =
                                                approvedQuotationIds.includes(
                                                  quotation.quotationId,
                                                );
                                              return (
                                                <tr
                                                  key={quotation.quotationId}
                                                  className={`${
                                                    selected ? "selected" : ""
                                                  } ${confirmed ? "confirmed" : ""}`}
                                                  onClick={() => {
                                                    if (
                                                      !confirmed &&
                                                      !retiredQuotationIds.includes(
                                                        quotation.quotationId,
                                                      ) &&
                                                      !updating &&
                                                      pendingQuantity > 0
                                                    ) {
                                                      handleQuotationSelection(
                                                        rowKey,
                                                        quotation.quotationId,
                                                        getApprovalQuantity(
                                                          order,
                                                          quotation,
                                                        ),
                                                        pendingQuantity,
                                                      );
                                                    }
                                                  }}
                                                >
                                                  <td>
                                                    <label
                                                      className="approval-qv-radio"
                                                      onClick={(event) =>
                                                        event.stopPropagation()
                                                      }
                                                    >
                                                      <input
                                                        type="checkbox"
                                                        name={`quotation-${rowKey}-${quotation.quotationId}`}
                                                        value={
                                                          quotation.quotationId
                                                        }
                                                        checked={
                                                          confirmed || selected
                                                        }
                                                        disabled={
                                                          updating ||
                                                          retiredQuotationIds.includes(
                                                            quotation.quotationId,
                                                          ) ||
                                                          confirmed ||
                                                          pendingQuantity <= 0
                                                        }
                                                        onChange={() =>
                                                          handleQuotationSelection(
                                                            rowKey,
                                                            quotation.quotationId,
                                                            getApprovalQuantity(
                                                              order,
                                                              quotation,
                                                            ),
                                                            pendingQuantity,
                                                          )
                                                        }
                                                      />
                                                      <span />
                                                    </label>
                                                  </td>
                                                  <td>
                                                    <div className="approval-qv-transporter">
                                                      <strong>
                                                        {quotation.transporter ||
                                                          "—"}
                                                      </strong>
                                                      <small>
                                                        {quotation.quotationId ||
                                                          "—"}
                                                      </small>
                                                    </div>
                                                  </td>
                                                  <td>{materialValue}</td>
                                                  <td>{Number.isFinite(finalRateValue) && finalRateValue !== null ? <strong className="approval-qv-amount">{formatAmount(finalRateValue)}</strong> : "—"}</td>
                                                  <td>
                                                    <strong className="approval-qv-amount">
                                                      {formatAmount(
                                                        quotation.amount,
                                                      )}
                                                    </strong>
                                                  </td>
                                                  <td>{(() => {
                                                    const quoted = Number(String(quotation.amount ?? "").replace(/[^0-9.-]/g, ""));
                                                    if (quotation.amount === "" || quotation.amount == null || !Number.isFinite(quoted) || finalRateValue === null || !Number.isFinite(finalRateValue)) return "—";
                                                    const difference = finalRateValue - quoted;
                                                    return <span className={`approval-qv-rate-diff ${difference < 0 ? "higher" : difference > 0 ? "lower" : "equal"}`}>
                                                      {difference > 0 ? `+${formatAmount(difference)} profit` : difference < 0 ? `-${formatAmount(Math.abs(difference))} loss` : "No margin"}
                                                    </span>;
                                                  })()}</td>
                                                  <td>
                                                    <span className="approval-qv-allocator">
                                                      {quotation.allocatedBy || quotation.quotedBy ||
                                                        "—"}
                                                    </span>
                                                  </td>
                                                  <td>
                                                    <span className="approval-qv-date">
                                                      {formatDateTime(
                                                        quotation.quotedAt,
                                                      )}
                                                    </span>
                                                  </td>
                                                  <td>
                                                    <span
                                                      className={`approval-qv-row-status ${
                                                        confirmed
                                                          ? "approved"
                                                          : selected
                                                            ? "selected"
                                                            : "pending"
                                                      }`}
                                                    >
                                                      {confirmed
                                                        ? "Confirmed"
                                                        : selected
                                                          ? "Selected"
                                                          : "Pending"}
                                                    </span>
                                                    {getConfirmationsForRequirement(order, requirement.requirementId)
                                                      .filter(item => item.quotationId === quotation.quotationId && ["Approved", "Rejected"].includes(item.status))
                                                      .map(item => <NameLine key={item.confirmationId || item.status} label={item.status === "Rejected" ? "Rejected by" : "Confirmed by"} values={[item.confirmedBy]} />)}
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                      {approvedQuantity > 0 && (
                                        <div className="approval-qv-confirmed-bar">
                                          <div className="approval-qv-confirmed-icon">
                                            ✓
                                          </div>
                                          <div>
                                            <span>Approved Transporter(s)</span>
                                            <strong>
                                              {approvedConfirmations
                                                .map(
                                                  (confirmation) =>
                                                    getQuotationById(
                                                      order,
                                                      confirmation.quotationId,
                                                    )?.transporter,
                                                )
                                                .filter(Boolean)
                                                .join(", ") || "—"}
                                            </strong>
                                          </div>
                                          <div>
                                            <span>Quantity</span>
                                            <strong>
                                              {approvedQuantity} /{" "}
                                              {requiredQuantity} NOS
                                            </strong>
                                          </div>
                                          <div>
                                            <span>Amount</span>
                                            <strong>
                                              {formatAmount(
                                                approvedQuotation?.amount,
                                              )}
                                            </strong>
                                          </div>
                                          <div>
                                            <span>Allocated By</span>
                                            <strong>
                                              {approvedQuotation?.allocatedBy || approvedQuotation?.quotedBy ||
                                                "—"}
                                            </strong>
                                          </div>
                                          <div>
                                            <span>Confirmed At</span>
                                            <strong>
                                              {formatDateTime(
                                                approvedConfirmation.confirmedAt,
                                              )}
                                            </strong>
                                            <NameLine label="Confirmed by" values={approvedConfirmations.map(item => item.confirmedBy)} />
                                          </div>
                                        </div>
                                      )}
                                      {!approvedConfirmation &&
                                        latestConfirmation?.status ===
                                          "Rejected" && (
                                          <div className="approval-qv-last-rejection">
                                            <strong>
                                              Last quotation rejected
                                            </strong>
                                            <NameLine label="Rejected by" values={[latestConfirmation.confirmedBy]} />
                                            <span>
                                              {latestConfirmation.rejectionReason ||
                                                latestConfirmation.remarks ||
                                                "No rejection remarks"}
                                            </span>
                                          </div>
                                        )}
                                    </section>
                                  );
                                })}
                              </div>
                              <div className="approval-qv-common-footer">
                                <div className="approval-qv-common-selected">
                                  <span>SELECTED TRANSPORT</span>
                                  <strong>
                                    {getSelectedOrderQuotations(order).length
                                      ? getSelectedOrderQuotations(order)
                                          .flatMap(({ quotations }) => quotations.map((item) => item.transporter || "—"))
                                          .join(", ")
                                      : "No transporter selected"}
                                  </strong>
                                </div>
                                <div className="approval-qv-actions">
                                  <button type="button" className="approval-qv-reject-btn"
                                    disabled={Boolean(quotationUpdatingKey) || bulkQuotationBusy || !getSelectedOrderQuotations(order).length}
                                    onClick={() => openBulkQuotationAction(order, "Rejected")}>Reject Selected</button>
                                  <button type="button" className="approval-qv-approve-btn"
                                    disabled={Boolean(quotationUpdatingKey) || bulkQuotationBusy || !getSelectedOrderQuotations(order).length}
                                    onClick={() => openBulkQuotationAction(order, "Approved")}>Approve Selected</button>
                                </div>
                              </div>
                              </>}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
  /* =======================================================
     UI
  ======================================================= */
  return (
    <div id="approval-management-root" className="approval-management-page">
      {toast && (
        <div
          className={`approval-toast approval-toast-${toast.type}`}
          role="status"
          aria-live="polite"
          key={toast.id}
        >
          <span className="approval-toast-icon" aria-hidden="true">
            {toast.type === "success"
              ? "✓"
              : toast.type === "error"
                ? "×"
                : "!"}
          </span>
          <div className="approval-toast-content">
            <strong>
              {toast.type === "success"
                ? "Approved"
                : toast.type === "error"
                  ? "Failed"
                  : "Required"}
            </strong>
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            className="approval-toast-close"
            onClick={() => setToast(null)}
            aria-label="Close notification"
          >
            ×
          </button>
        </div>
      )}
      {/* ===================================================
          HEADER
      =================================================== */}
      <div className="approval-page-header">
        <div>
          <h2>Approval Management</h2>
          <p>
            Review customer orders and transporter quotations before operational
            tracking.
          </p>
        </div>
        <button
          type="button"
          className="approval-refresh-btn"
          onClick={() => fetchApprovals(true)}
          disabled={refreshing}
        >
          {refreshing ? "Refreshing..." : "Refresh"}
        </button>
      </div>
      {/* ===================================================
          MESSAGES
      =================================================== */}
      {error && (
        <div className="approval-alert approval-alert-error">
          <span>!</span>
          <p>{error}</p>
          <button type="button" onClick={() => setError("")}>
            ×
          </button>
        </div>
      )}
      {/* ===================================================
          SUMMARY
      =================================================== */}
      <div className="approval-summary-grid">
        <div className="approval-summary-card approval-summary-pending">
          <div className="approval-summary-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 3h9l4 4v14H6z" />
              <path d="M15 3v5h5" />
              <path d="M9 12h6M9 16h4" />
            </svg>
          </div>
          <div className="approval-summary-content">
            <span>Pending Orders</span>
            <small>Awaiting first approval</small>
          </div>
          <strong>{summary.pendingOrders}</strong>
          <div className="approval-summary-wave" aria-hidden="true">
            <svg viewBox="0 0 400 55" preserveAspectRatio="none">
              <path
                d="M0 31C62 8 111 52 176 33C241 14 280 5 334 22C361 30 382 31 400 25V55H0Z"
                fill="currentColor"
              />
            </svg>
          </div>
        </div>
        <div className="approval-summary-card approval-summary-approved">
          <div className="approval-summary-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12.5l4 4L19 7" />
            </svg>
          </div>
          <div className="approval-summary-content">
            <span>Approved Orders</span>
            <small>Released to Traffic</small>
          </div>
          <strong>{summary.approvedOrders}</strong>
          <div className="approval-summary-wave" aria-hidden="true">
            <svg viewBox="0 0 400 55" preserveAspectRatio="none">
              <path
                d="M0 31C62 8 111 52 176 33C241 14 280 5 334 22C361 30 382 31 400 25V55H0Z"
                fill="currentColor"
              />
            </svg>
          </div>
        </div>
        <div className="approval-summary-card approval-summary-quotation">
          <div className="approval-summary-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 5h16v11H8l-4 4z" />
              <path d="M8 9h8M8 12h5" />
            </svg>
          </div>
          <div className="approval-summary-content">
            <span>Pending Quotations</span>
            <small>Awaiting transporter selection</small>
          </div>
          <strong>{summary.pendingQuotations}</strong>
          <div className="approval-summary-wave" aria-hidden="true">
            <svg viewBox="0 0 400 55" preserveAspectRatio="none">
              <path
                d="M0 31C62 8 111 52 176 33C241 14 280 5 334 22C361 30 382 31 400 25V55H0Z"
                fill="currentColor"
              />
            </svg>
          </div>
        </div>
        <div className="approval-summary-card approval-summary-vehicle">
          <div className="approval-summary-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 7h11v10H3zM14 10h4l3 3v4h-7z" />
              <circle cx="7" cy="18" r="2" />
              <circle cx="18" cy="18" r="2" />
            </svg>
          </div>
          <div className="approval-summary-content">
            <span>Confirmed Vehicles</span>
            <small>Released to Tracking Input</small>
          </div>
          <strong>{summary.approvedQuotations}</strong>
          <div className="approval-summary-wave" aria-hidden="true">
            <svg viewBox="0 0 400 55" preserveAspectRatio="none">
              <path
                d="M0 31C62 8 111 52 176 33C241 14 280 5 334 22C361 30 382 31 400 25V55H0Z"
                fill="currentColor"
              />
            </svg>
          </div>
        </div>
      </div>
      {/* ===================================================
          TOOLBAR
      =================================================== */}
      <div className="approval-toolbar">
        <div className="approval-tabs">
          <button type="button" className={activeView === "enquiry" ? "active" : ""}
            onClick={() => setActiveView("enquiry")}>Enquiry</button>
          <button
            type="button"
            className={activeView === "order" ? "active" : ""}
            onClick={() => setActiveView("order")}
          >
            Order Approval
            {summary.pendingOrders > 0 && <span>{summary.pendingOrders}</span>}
          </button>
          <button
            type="button"
            className={activeView === "quotation" ? "active" : ""}
            onClick={() => setActiveView("quotation")}
          >
            Transport Approval
            {summary.pendingQuotations > 0 && (
              <span>{summary.pendingQuotations}</span>
            )}
          </button>
          <button
            type="button"
            className={activeView === "replacement" ? "active" : ""}
            onClick={() => setActiveView("replacement")}
          >
            Replacement Approval
            {pendingTransportReplacementCount > 0 && (
              <span>{pendingTransportReplacementCount}</span>
            )}
          </button>
          <button
            type="button"
            className={activeView === "amount" ? "active" : ""}
            onClick={openAmountChanges}
            aria-label={
              unreadAmountChangesCount > 0
                ? `Amount Changes, ${unreadAmountChangesCount} unread`
                : "Amount Changes"
            }
          >
            Hire Amount Changes
            {unreadAmountChangesCount > 0 && (
              <span className="approval-amount-unread-badge">
                {unreadAmountChangesCount > 99
                  ? "99+"
                  : unreadAmountChangesCount}
              </span>
            )}
          </button>
        </div>
        <div className="approval-search">
          <span>⌕</span>
          <input
            type="text"
            value={searchTerm}
            placeholder="Search trip, customer, route or transporter..."
            onChange={(event) => setSearchTerm(event.target.value)}
          />
          {searchTerm && (
            <button type="button" onClick={() => setSearchTerm("")}>
              ×
            </button>
          )}
        </div>
      </div>
      {/* ===================================================
          CONTENT
      =================================================== */}
      {loading ? (
        <div className="approval-loading">
          <div className="approval-loading-spinner" />
          <strong>Loading approval data...</strong>
        </div>
      ) : activeView === "enquiry" ? (
        renderEnquiry()
      ) : activeView === "order" ? (
        renderOrderApproval()
      ) : activeView === "quotation" ? (
        renderQuotationApproval()
      ) : activeView === "amount" ? (
        renderAmountChanges()
      ) : (
        renderTransportReplacementApproval()
      )}
      {selectedTransportReplacement &&
        (() => {
          const { order, requests } = selectedTransportReplacement;
          const pendingCount = requests.filter(
            (request) => request.status === "Pending",
          ).length;
          const overallStatus =
            pendingCount > 0
              ? "Pending"
              : requests.every((request) => request.status === "Approved")
                ? "Approved"
                : requests.some((request) => request.status === "Rejected")
                  ? "Reviewed"
                  : "Completed";
          const visibleRequests = requests.filter(
            (item) =>
              replacementDetailFilter === "All" ||
              item.status === replacementDetailFilter,
          );
          return (
            <div
              className="ar-overlay"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget)
                  closeTransportReplacementDetails();
              }}
            >
              <section
                className="ar-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="ar-title"
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.stopPropagation();
                    closeTransportReplacementDetails();
                  }
                }}
              >
                <header className="ar-head">
                  <div>
                    <small>TRANSPORT CHANGES</small>
                    <h3 id="ar-title">
                      {order.tripId || "—"}
                      <span>{order.customer || "—"}</span>
                    </h3>
                    <p>{getOrderRouteOrSite(order)}</p>
                  </div>
                  <button
                    type="button"
                    autoFocus
                    disabled={Boolean(replacementUpdatingKey)}
                    onClick={closeTransportReplacementDetails}
                    aria-label="Close transport changes"
                  >
                    ×
                  </button>
                </header>
                <div className="ar-toolbar">
                  <div
                    className="ar-filters"
                    role="group"
                    aria-label="Filter transport requests"
                  >
                    {["All", "Pending", "Approved", "Rejected"].map(
                      (filter) => (
                        <button
                          type="button"
                          key={filter}
                          className={
                            replacementDetailFilter === filter ? "active" : ""
                          }
                          aria-pressed={replacementDetailFilter === filter}
                          onClick={() => setReplacementDetailFilter(filter)}
                        >
                          {filter}
                          <b>
                            {filter === "All"
                              ? requests.length
                              : requests.filter(
                                  (item) => item.status === filter,
                                ).length}
                          </b>
                        </button>
                      ),
                    )}
                  </div>
                  <small>
                    {pendingCount
                      ? `${pendingCount} request${pendingCount === 1 ? "" : "s"} awaiting review`
                      : "All requests reviewed"}
                  </small>
                </div>
                <div className="ar-body">
                  {error && (
                    <p className="ar-error" role="alert">
                      {error}
                    </p>
                  )}
                  <div className="ar-columns" aria-hidden="true">
                    <span>Vehicle type</span>
                    <span>Transporter · Old → New</span>
                    <span>Amount · Old → New</span>
                    <span>Status</span>
                    <span />
                  </div>
                  {visibleRequests.map((request, index) => {
                    const key = `${order._id}::${request.requestId}`;
                    const updating = replacementUpdatingKey === key;
                    const isPending = request.status === "Pending";
                    const oldAmount = Number(request.currentAmount) || 0;
                    const newAmount = Number(request.proposedAmount) || 0;
                    const delta = newAmount - oldAmount;
                    const type =
                      (order.vehicleRequirements || []).find(
                        (item) => item.requirementId === request.requirementId,
                      )?.vehicleType || "Vehicle";
                    return (
                      <details
                        className="ar-request"
                        key={request.requestId}
                        open={isPending}
                      >
                        <summary>
                          <div className="ar-vehicle">
                            <strong>{type}</strong>
                            <small>
                              {request.quantity || 1} vehicle
                              {Number(request.quantity) === 1 ? "" : "s"} ·{" "}
                              {formatDateTime(request.requestedAt)}
                            </small>
                          </div>
                          <div className="ar-change">
                            <span>{request.currentTransporter || "—"}</span>
                            <i>→</i>
                            <strong>
                              {request.proposedTransporter || "—"}
                            </strong>
                          </div>
                          <div className="ar-money">
                            <span>{formatAmount(oldAmount)}</span>
                            <i>→</i>
                            <strong>{formatAmount(newAmount)}</strong>
                          </div>
                          <span
                            className={`ar-status ${String(request.status || "Pending").toLowerCase()}`}
                          >
                            {request.status || "Pending"}
                          </span>
                          <span className="ar-expand">⌄</span>
                        </summary>
                        <div className="ar-details">
                          <dl>
                            <div className="ar-wide">
                              <dt>Reason for change</dt>
                              <dd>{request.reason || "—"}</dd>
                            </div>
                            <div>
                              <dt>Requested by</dt>
                              <dd>{request.requestedBy || "Not recorded"}</dd>
                            </div>
                            <div>
                              <dt>Amount difference</dt>
                              <dd
                                className={
                                  delta > 0 ? "ar-increase" : "ar-decrease"
                                }
                              >
                                {delta === 0
                                  ? "No change"
                                  : `${delta > 0 ? "+" : "−"}${formatAmount(Math.abs(delta))}`}
                              </dd>
                            </div>
                            <div>
                              <dt>Vehicle</dt>
                              <dd>
                                {request.selectedVehicleNumbers?.length
                                  ? request.selectedVehicleNumbers.join(", ")
                                  : "Not assigned yet"}
                              </dd>
                            </div>
                            <div>
                              <dt>Movement</dt>
                              <dd>{order.movementType || "—"}</dd>
                            </div>
                            {(Number(request.currentQuantity) > 1 ||
                              Number(request.quantity) > 1 ||
                              isCraneOrder(order)) && (
                              <>
                                <div>
                                  <dt>Original approved quantity</dt>
                                  <dd>
                                    {request.currentQuantity ?? "Multiple"}
                                  </dd>
                                </div>
                                <div>
                                  <dt>Remaining with original transport</dt>
                                  <dd>
                                    {request.remainingQuantity ??
                                      (isCraneOrder(order) ? "Multiple" : "—")}
                                  </dd>
                                </div>
                              </>
                            )}
                            {request.remarks && (
                              <div className="ar-wide">
                                <dt>Traffic remarks</dt>
                                <dd>{request.remarks}</dd>
                              </div>
                            )}
                            {!isPending && (
                              <>
                                <div>
                                  <dt>{request.status === "Rejected" ? "Rejected by" : request.status === "Approved" ? "Approved by" : "Reviewed by"}</dt>
                                  <dd>{request.reviewedBy || "Not recorded"}</dd>
                                </div>
                                <div>
                                  <dt>Reviewed on</dt>
                                  <dd>{formatDateTime(request.reviewedAt)}</dd>
                                </div>
                                {request.reviewRemarks && (
                                  <div className="ar-wide">
                                    <dt>Management remarks</dt>
                                    <dd>{request.reviewRemarks}</dd>
                                  </div>
                                )}
                              </>
                            )}
                          </dl>
                          {isPending && (
                            <div className="ar-review">
                              <label>
                                <span>
                                  Review remarks{" "}
                                  <small>Required to reject</small>
                                </span>
                                <textarea
                                  rows={2}
                                  value={replacementRemarks[key] || ""}
                                  onChange={(event) =>
                                    setReplacementRemarks((previous) => ({
                                      ...previous,
                                      [key]: event.target.value,
                                    }))
                                  }
                                  placeholder="Add a note or explain the rejection"
                                  disabled={Boolean(replacementUpdatingKey)}
                                />
                              </label>
                              <div>
                                <button
                                  type="button"
                                  className="ar-reject"
                                  disabled={Boolean(replacementUpdatingKey)}
                                  onClick={() =>
                                    updateTransportReplacement(
                                      order,
                                      request,
                                      "Rejected",
                                    )
                                  }
                                >
                                  Reject
                                </button>
                                <button
                                  type="button"
                                  className="ar-approve"
                                  disabled={Boolean(replacementUpdatingKey)}
                                  onClick={() =>
                                    updateTransportReplacement(
                                      order,
                                      request,
                                      "Approved",
                                    )
                                  }
                                >
                                  {updating ? "Updating..." : "Approve change"}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </details>
                    );
                  })}
                  {!visibleRequests.length && (
                    <p className="ar-empty">
                      No {replacementDetailFilter.toLowerCase()} requests.
                    </p>
                  )}
                </div>
                <footer className="ar-footer">
                  <span>Open a row for full details.</span>
                  <button
                    type="button"
                    disabled={Boolean(replacementUpdatingKey)}
                    onClick={closeTransportReplacementDetails}
                  >
                    Close
                  </button>
                </footer>
              </section>
            </div>
          );
        })()}
      {orderDetailsModal &&
        (() => {
          const order = orderDetailsModal;
          const status = getOrderApprovalStatus(order);
          const movementKey = String(order.movementType || "")
            .trim()
            .toLowerCase()
            .replace(/[\s_-]+/g, "");
          const isLineOrder = ["linemovement"].includes(movementKey);
          const isIntercarting = isIntercartingOrder(order);
          const showRateSummary = isLineOrder || isIntercarting || isCraneOrder(order);
          const finalization =
            order.orderFinalization || order.finalization || {};
          const agreedRate =
            finalization.finalRate ??
            finalization.agreedRate ??
            order.finalRate ??
            order.agreedRate ??
            null;
          const quotedRate =
            order.enquiryApproval?.totalAmount ??
            finalization.quotedRate ??
            order.quotedRate ??
            null;
          const quotedRateNumber =
            quotedRate === "" || quotedRate == null
              ? null
              : Number(quotedRate);
          const finalRateNumber =
            agreedRate === "" || agreedRate == null ? null : Number(agreedRate);
          const rateMargin =
            Number.isFinite(quotedRateNumber) && Number.isFinite(finalRateNumber)
              ? finalRateNumber - quotedRateNumber
              : null;
          const commercialTerms =
            finalization.commercialTerms ||
            finalization.paymentTerms ||
            order.commercialTerms ||
            order.paymentTerms ||
            "—";
          const deliverySla =
            finalization.deliveryCommitments ||
            finalization.deliverySla ||
            finalization.transitSla ||
            order.deliveryCommitments ||
            order.transitSla ||
            "—";
          return (
            <div
              className="approval-order-details-overlay"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  closeOrderDetailsModal();
                }
              }}
            >
              <div
                className="approval-order-details-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="approval-order-details-title"
                onMouseDown={(event) => event.stopPropagation()}
              >
                <div className="approval-order-details-head">
                  <div>
                    <span className="approval-order-details-eyebrow">
                      ORDER APPROVAL DETAILS
                    </span>
                    <h3 id="approval-order-details-title">
                      {order.tripId || "Order Details"}
                    </h3>
                    <p>
                      {order.customer || "—"} · {order.movementType || "—"}
                    </p>
                  </div>
                  <div className="approval-order-details-head-right">
                    <span
                      className={`approval-md-status ${getStatusClass(status)}`}
                    >
                      {status === "Approved" && "✓ "}
                      {status === "Rejected" && "× "}
                      {status.toUpperCase()}
                    </span>
                    <button
                      type="button"
                      className="approval-order-details-close"
                      onClick={closeOrderDetailsModal}
                      aria-label="Close order details"
                    >
                      ×
                    </button>
                  </div>
                </div>
                <div className="approval-order-details-body">
                  <section className="approval-order-details-section">
                    <div className="approval-order-details-section-head">
                      <div>
                        <span>ORDER SNAPSHOT</span>
                        <h4>Order Information</h4>
                      </div>
                    </div>
                    <div className={`approval-order-details-grid ${isIntercarting ? "approval-order-details-grid-intercarting" : ""} ${isLineOrder || isCraneOrder(order) ? "approval-order-details-grid-six" : ""}`}>
                      <div>
                        <span>Client Name</span>
                        <strong>{order.customer || "—"}</strong>
                      </div>
                      <div>
                        <span>Movement Type</span>
                        <strong>{order.movementType || "—"}</strong>
                      </div>
                      {isIntercartingOrder(order) && (
                        <div>
                          <span>Site Location</span>
                          <strong>{order.siteLocation || "—"}</strong>
                        </div>
                      )}
                      <div>
                        <span>
                          {isCraneOrder(order)
                            ? "Weight in Tons"
                            : "Total Vehicles"}
                        </span>
                        <strong>
                          {isCraneOrder(order)
                            ? `${order.weight ?? "—"} TON`
                            : `${getTotalRequiredVehicles(order)} NOS`}
                        </strong>
                      </div>
                      <div>
                        <span>Enquiry Date</span>
                        <strong>{formatDate(order.enquiryDate)}</strong>
                      </div>
                      <div>
                        <span>Assigned KAM</span>
                        <strong>{order.assignedKam || "—"}</strong>
                      </div>
                      {!showRateSummary && (
                        <div>
                          <span>Agreed Rate</span>
                          <strong>
                            {agreedRate !== null &&
                            agreedRate !== undefined &&
                            agreedRate !== ""
                              ? formatAmount(agreedRate)
                              : "—"}
                          </strong>
                        </div>
                      )}
                      <div>
                        <span>MD Status</span>
                        <strong>{status}</strong>
                      </div>
                    </div>
                  </section>
                  <section className="approval-order-details-section">
                    <div className="approval-order-details-section-head">
                      <div>
                        <span>COMMERCIAL</span>
                        <h4>Terms &amp; Service Commitments</h4>
                      </div>
                    </div>
                    {showRateSummary && (
                      <div className="approval-order-details-rate-summary">
                        <div>
                          <span>QUOTED RATE</span>
                          <strong>{quotedRate == null || quotedRate === "" ? "—" : formatAmount(quotedRate)}</strong>
                        </div>
                        <div>
                          <span>CUSTOMER FINAL AMOUNT</span>
                          <strong>{agreedRate == null || agreedRate === "" ? "—" : formatAmount(agreedRate)}</strong>
                        </div>
                        <div className={rateMargin > 0 ? "is-profitable" : rateMargin < 0 ? "is-danger" : rateMargin === 0 ? "is-neutral" : ""}>
                          <span>Rate difference</span>
                          <strong>{rateMargin == null ? "—" : `${rateMargin > 0 ? "+" : ""}${formatAmount(rateMargin)}`}</strong>
                        </div>
                      </div>
                    )}
                    <div className="approval-order-details-sla-grid">
                      <div>
                        <span>Commercial Terms &amp; Payment SLAs</span>
                        <strong>{commercialTerms}</strong>
                      </div>
                      <div>
                        <span>Delivery Commitments &amp; Transit SLAs</span>
                        <strong>{deliverySla}</strong>
                      </div>
                    </div>
                  </section>
                  <section className="approval-order-details-section">
                    <div className="approval-order-details-section-head">
                      <div>
                        <span>
                          {isCraneOrder(order)
                            ? "SUPPORTING DOCUMENTS"
                            : "VEHICLE REQUIREMENTS"}
                        </span>
                        <h4>
                          {isCraneOrder(order)
                            ? "Uploaded Documents"
                            : "Vehicle Details"}
                        </h4>
                      </div>
                    </div>
                    {isCraneOrder(order) ? (
                      <CraneDocuments
                        key={order._id || order.tripId}
                        order={order}
                      />
                    ) : (
                      renderRequirements(order)
                    )}
                  </section>
                  {isProjectMovementOrder(order) && renderProjectAllocation(order)}
                  {order.remark && (
                    <section className="approval-order-details-section">
                      <div className="approval-order-details-section-head">
                        <div>
                          <span>REMARKS</span>
                          <h4>Order Remarks</h4>
                        </div>
                      </div>
                      <div className="approval-order-details-remark">
                        {order.remark}
                      </div>
                    </section>
                  )}
                  {status !== "Pending" && (
                    <section className="approval-order-details-section">
                      <div className="approval-order-details-section-head">
                        <div>
                          <span>DECISION</span>
                          <h4>Approval Summary</h4>
                        </div>
                      </div>
                      <div className="approval-order-details-decision">
                        <span
                          className={`approval-status ${getStatusClass(status)}`}
                        >
                          {status}
                        </span>
                        <div>
                          <span>{status === "Rejected" ? "Rejected By" : status === "Approved" ? "Approved By" : "Decision By"}</span>
                          <strong style={{ overflowWrap: "anywhere" }}>
                            {order.orderApproval?.approvedBy || "Not recorded"}
                          </strong>
                        </div>
                        <div>
                          <span>Decision Date</span>
                          <strong>
                            {formatDateTime(order.orderApproval?.approvedAt)}
                          </strong>
                        </div>
                        {(order.orderApproval?.remarks ||
                          order.orderApproval?.rejectionReason) && (
                          <div className="approval-order-details-decision-remark">
                            <span>Decision Remarks</span>
                            <strong>
                              {order.orderApproval?.rejectionReason ||
                                order.orderApproval?.remarks}
                            </strong>
                          </div>
                        )}
                      </div>
                    </section>
                  )}
                </div>
                <div className="approval-order-details-footer">
                  <button
                    type="button"
                    className="approval-order-details-done"
                    onClick={closeOrderDetailsModal}
                  >
                    Close
                  </button>
                  <div className="approval-order-details-decision-actions">
                    {status === "Pending" && (
                      <>
                        <button
                          type="button"
                          className="approval-order-details-reject"
                          onClick={() =>
                            openOrderActionModal(order, "Rejected")
                          }
                          disabled={orderUpdatingId === order._id}
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          className="approval-order-details-approve"
                          onClick={() =>
                            openOrderActionModal(order, "Approved")
                          }
                          disabled={orderUpdatingId === order._id}
                        >
                          Approve
                        </button>
                      </>
                    )}
                    {status === "Approved" && (
                      <button
                        type="button"
                        className="approval-order-details-approve"
                        disabled
                      >
                        ✓ Approved
                      </button>
                    )}
                    {status === "Rejected" && (
                      <button
                        type="button"
                        className="approval-order-details-reject"
                        disabled
                      >
                        × Rejected
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      {bulkQuotationAction && (
        <div className="approval-qaction-overlay" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !bulkQuotationBusy) setBulkQuotationAction(null);
        }}>
          <div className={`approval-qaction-modal ${bulkQuotationAction.action === "Approved" ? "is-approve" : "is-reject"}`}
            role="dialog" aria-modal="true" aria-labelledby="approval-bulk-title"
            onMouseDown={(event) => event.stopPropagation()}>
            <div className="approval-qaction-head">
              <div className="approval-qaction-heading">
                <div className="approval-qaction-icon">{bulkQuotationAction.action === "Approved" ? "✓" : "×"}</div>
                <div><span>QUOTATION DECISION</span>
                  <h3 id="approval-bulk-title">{bulkQuotationAction.action === "Approved" ? "Approve Selected Vehicles" : "Reject Selected Quotations"}</h3>
                </div>
              </div>
              <button type="button" className="approval-qaction-close" disabled={bulkQuotationBusy}
                onClick={() => setBulkQuotationAction(null)} aria-label="Close confirmation">×</button>
            </div>
            <div className="approval-qaction-summary">
              <div><span>Order ID</span><strong>{bulkQuotationAction.order.tripId || "—"}</strong></div>
              <div><span>Vehicle Requirements</span><strong>{bulkQuotationAction.entries.length}</strong></div>
              <div><span>Selected Quotations</span><strong>{bulkQuotationAction.entries.reduce((sum, item) => sum + item.quotations.length, 0)}</strong></div>
              <div><span>Total Quoted Amount</span><strong>{formatAmount(bulkQuotationAction.entries.reduce((sum, entry) => sum + entry.quotations.reduce((total, item) => total + (Number(item.amount) || 0), 0), 0))}</strong></div>
            </div>
            <div className="approval-qv-bulk-list">
              {bulkQuotationAction.entries.map(({ requirement, quotations }) => (
                <div key={requirement.requirementId}>
                  <strong>{requirement.vehicleType || "Vehicle"}</strong>
                  <span>{quotations.map((item) => item.transporter || "—").join(", ")}</span>
                </div>
              ))}
            </div>
            <label className="approval-qaction-label">
              {bulkQuotationAction.action === "Approved" ? "Approval Remarks" : "Rejection Reason (required)"}
            </label>
            <textarea className="approval-qaction-textarea" rows="3"
              value={quotationActionRemark} onChange={(event) => setQuotationActionRemark(event.target.value)}
              disabled={bulkQuotationBusy} placeholder="Enter remarks..." />
            <div className="approval-qaction-footer">
              <button type="button" className="approval-qaction-cancel" disabled={bulkQuotationBusy}
                onClick={() => setBulkQuotationAction(null)}>Cancel</button>
              <button type="button" className={`approval-qaction-confirm ${bulkQuotationAction.action === "Approved" ? "approve" : "reject"}`}
                disabled={bulkQuotationBusy || (bulkQuotationAction.action === "Rejected" && !quotationActionRemark.trim())}
                onClick={submitBulkQuotationAction}>
                {bulkQuotationBusy ? "Processing..." : bulkQuotationAction.action === "Approved" ? "Confirm Approval" : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </div>
      )}
      {quotationActionModal && (
        <div
          className="approval-qaction-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeQuotationActionModal();
            }
          }}
        >
          <div
            className={`approval-qaction-modal ${
              quotationActionModal.action === "Approved"
                ? "is-approve"
                : "is-reject"
            }`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="approval-qaction-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="approval-qaction-head">
              <div className="approval-qaction-heading">
                <div className="approval-qaction-icon">
                  {quotationActionModal.action === "Approved" ? "✓" : "×"}
                </div>
                <div>
                  <span>QUOTATION DECISION</span>
                  <h3 id="approval-qaction-title">
                    {quotationActionModal.action === "Approved"
                      ? "Approve Selected"
                      : "Reject Quotation"}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                className="approval-qaction-close"
                onClick={closeQuotationActionModal}
                disabled={Boolean(quotationUpdatingKey)}
                aria-label="Close quotation confirmation"
              >
                ×
              </button>
            </div>
            <div className="approval-qaction-summary">
              <div>
                <span>Vehicle Type</span>
                <strong>
                  {quotationActionModal.requirement?.vehicleType || "—"}
                </strong>
              </div>
              <div>
                <span>Selected Rows</span>
                <strong>{quotationActionModal.quotations.length}</strong>
              </div>
              <div>
                <span>Selected Vehicle Quantity</span>
                <strong>
                  {quotationActionModal.quotations.reduce(
                    (sum, item) =>
                      sum +
                      getApprovalQuantity(quotationActionModal.order, item),
                    0,
                  )}{" "}
                  NOS
                </strong>
              </div>
              <div>
                <span>Total Selected Amount</span>
                <strong>
                  {formatAmount(
                    quotationActionModal.quotations.reduce(
                      (sum, item) => sum + (Number(item.amount) || 0),
                      0,
                    ),
                  )}
                </strong>
              </div>
            </div>
            <div
              style={{
                maxHeight: 220,
                overflowY: "auto",
                margin: "0 0 16px",
                border: "1px solid #d9e6ec",
                borderRadius: 10,
              }}
            >
              <table
                style={{
                  width: "100%",
                  textAlign: "left",
                  fontSize: 12,
                  borderCollapse: "collapse",
                }}
              >
                <thead>
                  <tr>
                    <th style={{ padding: 10 }}>Transporter</th>
                    <th>Quantity</th>
                    <th>Amount</th>
                    <th>Allocated By</th>
                  </tr>
                </thead>
                <tbody>
                  {quotationActionModal.quotations.map((item) => (
                    <tr key={item.quotationId}>
                      <td style={{ padding: 10 }}>{item.transporter}</td>
                      <td>
                        {isCraneOrder(quotationActionModal.order)
                          ? "Multiple"
                          : getApprovalQuantity(
                              quotationActionModal.order,
                              item,
                            )}
                      </td>
                      <td>{formatAmount(item.amount)}</td>
                      <td>{item.allocatedBy || item.quotedBy || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <label className="approval-qaction-label">
              {quotationActionModal.action === "Approved"
                ? "Approval Remarks"
                : "Rejection Remarks"}
              {quotationActionModal.action === "Rejected" && <span> *</span>}
            </label>
            <textarea
              className="approval-qaction-textarea"
              rows="4"
              autoFocus
              placeholder={
                quotationActionModal.action === "Approved"
                  ? "Enter approval remarks..."
                  : "Enter reason for rejecting this quotation..."
              }
              value={quotationActionRemark}
              onChange={(event) => setQuotationActionRemark(event.target.value)}
              disabled={Boolean(quotationUpdatingKey)}
            />
            {quotationActionModal.action === "Rejected" && (
              <p className="approval-qaction-required-note">
                Rejection remarks are required before confirming rejection.
              </p>
            )}
            <div className="approval-qaction-footer">
              <button
                type="button"
                className="approval-qaction-cancel"
                onClick={closeQuotationActionModal}
                disabled={Boolean(quotationUpdatingKey)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={`approval-qaction-confirm ${
                  quotationActionModal.action === "Approved"
                    ? "approve"
                    : "reject"
                }`}
                disabled={
                  Boolean(quotationUpdatingKey) ||
                  (quotationActionModal.action === "Rejected" &&
                    !quotationActionRemark.trim())
                }
                onClick={() =>
                  updateQuotationApproval(
                    quotationActionModal.order,
                    quotationActionModal.requirement,
                    quotationActionModal.action,
                    quotationActionRemark,
                  )
                }
              >
                {quotationUpdatingKey
                  ? "Processing..."
                  : quotationActionModal.action === "Approved"
                    ? "Confirm Approval"
                    : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </div>
      )}
      {orderActionModal && (
        <div
          className="approval-action-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeOrderActionModal();
            }
          }}
        >
          <div
            className={`approval-action-modal ${
              orderActionModal.action === "Approved"
                ? "is-approve"
                : "is-reject"
            }`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="approval-action-modal-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="approval-action-modal-icon" aria-hidden="true">
              {orderActionModal.action === "Approved" ? "✓" : "×"}
            </div>
            <div className="approval-action-modal-copy">
              <h3 id="approval-action-modal-title">
                {orderActionModal.action === "Approved"
                  ? "Approve Order"
                  : "Reject Order"}
              </h3>
              <p>
                {orderActionModal.action === "Approved"
                  ? `Add remarks and confirm approval for ${
                      orderActionModal.order?.tripId || "this order"
                    }.`
                  : `Add remarks and confirm rejection for ${
                      orderActionModal.order?.tripId || "this order"
                    }.`}
              </p>
            </div>
            <label className="approval-action-modal-label">
              Remarks
              {orderActionModal.action === "Rejected" && <span> *</span>}
            </label>
            <textarea
              className="approval-action-modal-textarea"
              rows="4"
              autoFocus
              placeholder={
                orderActionModal.action === "Approved"
                  ? "Enter approval remarks..."
                  : "Enter rejection remarks..."
              }
              value={orderActionRemark}
              onChange={(event) => setOrderActionRemark(event.target.value)}
              disabled={Boolean(orderUpdatingId)}
            />
            <div className="approval-action-modal-footer">
              <button
                type="button"
                className="approval-action-modal-cancel"
                onClick={closeOrderActionModal}
                disabled={Boolean(orderUpdatingId)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={`approval-action-modal-confirm ${
                  orderActionModal.action === "Approved" ? "approve" : "reject"
                }`}
                disabled={
                  Boolean(orderUpdatingId) ||
                  (orderActionModal.action === "Rejected" &&
                    !orderActionRemark.trim())
                }
                onClick={() =>
                  updateOrderApproval(
                    orderActionModal.order,
                    orderActionModal.action,
                    orderActionRemark,
                  )
                }
              >
                {orderUpdatingId
                  ? "Processing..."
                  : orderActionModal.action === "Approved"
                    ? "Approve"
                    : "Reject"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
export default Approvalmanagement;
