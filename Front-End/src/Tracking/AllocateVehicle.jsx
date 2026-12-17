import { trackingModuleFetch, getVerifiedEmployee } from "../administration/employeeSessionApi";
import { EmployeeAccessContext, canEmployeeAction } from "../administration/administrationAccess";

const isIntercartingOrder = (order) => {
  const movement =
    order?.movementType ||
    order?.movement ||
    order?.movementName ||
    order?.movementCategory ||
    order?.orderFinalization?.movementType ||
    order?.enquiryDetails?.movementType ||
    "";
  return (
    String(movement)
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, "") === "intercarting"
  );
};

const trackingApiFetch = (url, options = {}) => {
  const token = localStorage.getItem("token");
  if (!token?.trim() && !getVerifiedEmployee()) {
    return Promise.reject(
      new Error("Please sign in with your main administrator account."),
    );
  }
  const headers = new Headers(options.headers);
  if (token?.trim()) headers.set("Authorization", `Bearer ${token}`);
  return trackingModuleFetch(window.location.pathname, url, { ...options, headers });
};
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  ArrowLeft,
  Building2,
  CalendarDays,
  ChevronRight,
  ChevronDown,
  Clock3,
  Gauge,
  MapPin,
  MessageSquareText,
  Navigation,
  Package,
  PackageCheck,
  Plus,
  Route,
  Save,
  Truck,
  UserRound,
  RefreshCw,
} from "lucide-react";

import { useLocation, useNavigate } from "react-router-dom";

import "./allocatevehicle.css";

/* =========================================================
   API
========================================================= */

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  "http://localhost:5000"
).replace(/\/+$/, "");

const API_URL = `${API_BASE_URL}/api/triporders`;

/* =========================================================
   HELPERS
========================================================= */

const safeArray = (value) => (Array.isArray(value) ? value : []);

const safeText = (value, fallback = "") => {
  if (value === null || value === undefined) {
    return fallback;
  }

  return String(value);
};

const numberValue = (value, fallback = 0) => {
  if (value === "" || value === null || value === undefined) {
    return fallback;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : fallback;
};

const nullableNumber = (value) => {
  if (value === "" || value === null || value === undefined) {
    return null;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
};

const formatDateForInput = (value) => {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const year = date.getFullYear();

  const month = String(date.getMonth() + 1).padStart(2, "0");

  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const getTodayInputDate = () => {
  const today = new Date();

  const year = today.getFullYear();

  const month = String(today.getMonth() + 1).padStart(2, "0");

  const day = String(today.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const getResponseData = (payload) => {
  if (!payload) {
    return null;
  }

  if (Object.prototype.hasOwnProperty.call(payload, "data")) {
    return payload.data;
  }

  return payload;
};

const getMongoId = (order) => safeText(order?._id).trim();

const getRequirement = (order, requirementId) =>
  safeArray(order?.vehicleRequirements).find(
    (requirement) => requirement.requirementId === requirementId,
  ) || null;

// Values created for a particular vehicle requirement. Never substitute the
// order-level route/material/date, because different vehicles can differ.
const getCreatedVehicleValue = (requirement, field) => {
  const aliases = {
    origin: ["origin", "from", "fromLocation", "loadingPoint"],
    destination: ["destination", "to", "toLocation", "unloadingPoint"],
    materialType: ["materialType", "material", "cargo"],
    placementDate: ["placementDate", "placement", "vehiclePlacementDate"],
  };
  const sources = [requirement, requirement?.vehicleDetails, requirement?.route];
  for (const source of sources) {
    for (const key of aliases[field] || [field]) {
      const value = source?.[key];
      if (value !== undefined && value !== null && value !== "") return value;
    }
  }
  return "";
};

const getConfirmation = (order, confirmationId) =>
  safeArray(order?.vehicleConfirmations).find(
    (confirmation) => confirmation.confirmationId === confirmationId,
  ) || null;

const getApprovedConfirmation = (order, requirementId) =>
  safeArray(order?.vehicleConfirmations).find(
    (confirmation) =>
      confirmation.requirementId === requirementId &&
      confirmation.status === "Approved",
  ) || null;

const getQuotation = (order, quotationId) =>
  safeArray(order?.trafficQuotations).find(
    (quotation) => quotation.quotationId === quotationId,
  ) || null;

const getConfirmedRequirementData = (order) =>
  safeArray(order?.vehicleConfirmations)
    .filter((confirmation) => confirmation.status === "Approved")
    .map((confirmation) => ({
      requirement: getRequirement(order, confirmation.requirementId),
      confirmation,
      quotation: getQuotation(order, confirmation.quotationId),
    }))
    .filter(
      (item) =>
        item.requirement &&
        item.quotation &&
        item.quotation.requirementId === item.requirement.requirementId,
    );

// Use the original Key Account request batches, not material-type guesses.
const getMatchingProjectRequest = (order, requirement, confirmation) => {
  const requests = safeArray(order?.projectVehicleAllocationRequests);
  const exact = requests.filter(r => r.confirmationId && String(r.confirmationId) === String(confirmation.confirmationId));
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  const matches = requests.filter(r => String(r.requirementId) === String(requirement.requirementId));
  return matches.length === 1 && !matches[0].confirmationId ? matches[0] : null;
};

const savedSetNumber = (...sources) => {
  for (const source of sources) {
    const n = Number(source?.setNumber);
    if (Number.isSafeInteger(n) && n > 0) return String(n);
    const match = String(source?.setId || "").match(/(?:^|:)SET[:\s_-]*0*(\d+)$/i);
    if (match && Number(match[1]) > 0) return String(Number(match[1]));
  }
  return "";
};

const groupConfirmedRequirements = (order, rows) => {
  const requests = safeArray(order?.projectVehicleAllocationRequests);
  if (!requests.length) return rows.map((row) => ({ ...row, batchHeading: null }));
  const batches = new Map();
  const byConfirmation = new Map();
  const byRequirement = new Map();
  requests.forEach((request) => {
    const id = request.batchId || request.requestBatchId;
    if (!id) return;
    const key = String(id);
    if (!batches.has(key)) batches.set(key, { key, date: request.requestedAt, rows: [] });
    const add = (map, value) => {
      if (!value) return;
      const keys = map.get(String(value)) || new Set();
      keys.add(key);
      map.set(String(value), keys);
    };
    add(byConfirmation, request.confirmationId);
    add(byRequirement, request.requirementId);
  });
  const ordered = [...batches.values()].sort((a, b) =>
    (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0));
  if (!ordered.length) return rows.map((row) => ({ ...row, batchHeading: null }));
  const unassigned = [];
  rows.forEach((row) => {
    const keys = byConfirmation.get(String(row.confirmation.confirmationId)) ||
      byRequirement.get(String(row.requirement.requirementId));
    if (keys?.size === 1) batches.get([...keys][0]).rows.push(row);
    else unassigned.push(row);
  });
  const result = ordered.flatMap((batch, index) => batch.rows.map((row, rowIndex) => ({
    ...row,
    batchKey: batch.key,
    batchHeading: rowIndex === 0 ? { label: `Batch ${String(index + 1).padStart(2, "0")}`, count: batch.rows.length } : null,
  })));
  return result.concat(unassigned.map((row, index) => ({ ...row,
    batchKey: "legacy-unassigned",
    batchHeading: index === 0 ? { label: "Unassigned / legacy requests", count: unassigned.length } : null,
  })));
};

const getLatestTracking = (allocation) => {
  const history = safeArray(allocation?.dailyTracking);

  if (!history.length) {
    return null;
  }

  return history[history.length - 1];
};

const formatDimensions = (dimensions = {}) => {
  const { length, height, width } = dimensions;

  if (length === null && height === null && width === null) {
    return "—";
  }

  if (length === undefined && height === undefined && width === undefined) {
    return "—";
  }

  return `${length ?? "—"} × ${height ?? "—"} × ${width ?? "—"}`;
};

const isTrackingEligibleOrder = (order) => {
  if (isIntercartingOrder(order)) return false;
  const stage = safeText(order?.stage, "").trim().toLowerCase();

  const status = safeText(order?.status, "").trim().toLowerCase();

  const orderPlacedStatus = safeText(order?.orderPlaced?.status, "")
    .trim()
    .toLowerCase();

  const lifecycle = safeArray(order?.lifecycle);
  const orderPlacedLifecycle = lifecycle.find((item) => {
    const key = safeText(item?.key || item?.title, "")
      .trim()
      .toLowerCase();

    return key === "order-placed" || key === "order placed";
  });

  const lifecycleOrderPlacedStatus = safeText(orderPlacedLifecycle?.status, "")
    .trim()
    .toLowerCase();

  return (
    ["completed", "complete", "placed", "approved"].includes(
      orderPlacedStatus,
    ) ||
    ["completed", "complete", "placed", "approved"].includes(
      lifecycleOrderPlacedStatus,
    ) ||
    [
      "order placed",
      "vehicle allocation",
      "tracking input",
      "tracking",
      "trip complete",
      "trip completed",
      "completed",
    ].includes(stage) ||
    status === "tracking"
  );
};

/* =========================================================
   EMPTY FORMS
========================================================= */

const createAllocationForm = (
  requirementId = "",
  confirmationId = "",
  quotationId = "",
) => ({
  requirementId,
  confirmationId,
  quotationId,

  vehicleNumber: "",
  allocatedBy: "",
  vehicleType: "",
  lsp: "",
  cargo: "",
  weight: "",
  length: "",
  height: "",
  width: "",
  lrNo: "",
  ewayNo: "",

  driverName: "",
  driverContactNumber: "",

  escortVehicleNumber: "",
  escortName: "",
  escortContactNumber: "",

  supervisorName: "",
  supervisorContactNumber: "",

  loadingStatus: "Pending",
  loadingPointInDate: "",
  loadingDate: "",
  loadingPointOutDate: "",
  loadingHaltingDays: "",
  loadingRemarks: "",

  unloadingStatus: "Pending",
  unloadingPointInDate: "",
  unloadingDate: "",
  unloadingPointOutDate: "",
  unloadingHaltingDays: "",
  unloadingRemarks: "",
});

const createTrackingForm = (allocation) => {
  const latest = getLatestTracking(allocation);

  return {
    date: getTodayInputDate(),

    day: latest?.day ? Number(latest.day) + 1 : 1,

    yesterdayKm: latest?.todayKm ?? 0,

    todayKm: latest?.todayKm ?? "",

    yesterdayLocation: latest?.currentLocation || "",

    currentLocation: "",

    latitude: "",
    longitude: "",
    speed: 0,

    status: "Idle",

    remarks: "",
    updatedBy: "",
  };
};

/* =========================================================
   MAIN COMPONENT
========================================================= */

const isCraneOrder = (order) => {
  const normalize = (value) =>
    String(value || "")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, "");
  const movement = normalize(
    order?.movementType ||
      order?.movement ||
      order?.movementName ||
      order?.movementCategory ||
      order?.orderFinalization?.movementType ||
      order?.enquiryDetails?.movementType,
  );
  if (["crane", "cranemovement"].includes(movement)) return true;
  if (movement) return false;
  return (
    Boolean(order?.craneDocument?.fileName) ||
    (order?.vehicleRequirements || []).some((item) =>
      ["crane", "cranemovement"].includes(normalize(item.vehicleType)),
    )
  );
};

const AllocateVehicle = () => {
  const navigate = useNavigate();

  const location = useLocation();
  const employee = useContext(EmployeeAccessContext);
  const canAdd = !employee || canEmployeeAction(employee, "tracking.vehicleAllocation", "add");
  const canEdit = !employee || canEmployeeAction(employee, "tracking.vehicleAllocation", "edit");

  const incomingTrip = location.state?.trip || null;

  const incomingMode = location.state?.mode || "";

  const [orders, setOrders] = useState([]);

  const [selectedOrderId, setSelectedOrderId] = useState(
    getMongoId(incomingTrip),
  );

  const [loading, setLoading] = useState(true);

  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");

  const [success, setSuccess] = useState("");

  /* =======================================================
     TOAST AUTO DISMISS
  ======================================================= */

  useEffect(() => {
    if (!error && !success) {
      return undefined;
    }

    const toastTimer = window.setTimeout(() => {
      setError("");
      setSuccess("");
    }, 3500);

    return () => {
      window.clearTimeout(toastTimer);
    };
  }, [error, success]);

  const [allocationForms, setAllocationForms] = useState({});

  const [trackingForms, setTrackingForms] = useState({});

  const [routeLocations, setRouteLocations] = useState([]);

  const [activeVehicleModal, setActiveVehicleModal] = useState(null);

  const [replacementForm, setReplacementForm] = useState(null);

  /* =======================================================
     FETCH ORDERS
  ======================================================= */

  const fetchOrders = useCallback(
    async (options = {}) => {
      try {
        if (!options.silent) setLoading(true);
        setError("");

        const response = await trackingApiFetch(API_URL);

        const payload = await response.json();

        if (!response.ok) {
          throw new Error(
            payload?.message || "Unable to load tracking orders.",
          );
        }

        const result = getResponseData(payload);

        const allOrders = Array.isArray(result) ? result : [];

        /*
         * TRACKING INPUT ELIGIBILITY:
         *
         * PO Document and Vendor Finalization are OPTIONAL.
         *
         * Once an order is placed/released to Tracking,
         * show it here even when PO, quotation, vendor
         * finalization, or vehicle allocation is pending.
         */
        const eligibleOrders = allOrders.filter(isTrackingEligibleOrder);

        setOrders(eligibleOrders);

        setSelectedOrderId((previous) => {
          if (
            previous &&
            eligibleOrders.some((order) => getMongoId(order) === previous)
          ) {
            return previous;
          }

          const incomingId = getMongoId(incomingTrip);

          if (
            incomingId &&
            eligibleOrders.some((order) => getMongoId(order) === incomingId)
          ) {
            return incomingId;
          }

          return getMongoId(eligibleOrders[0]) || "";
        });
      } catch (fetchError) {
        console.error(fetchError);

        if (!options.silent) setOrders([]);

        setError(fetchError.message || "Unable to load tracking orders.");
        if (options.silent) throw fetchError;
      } finally {
        if (!options.silent) setLoading(false);
      }
    },
    [incomingTrip],
  );

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  /* =======================================================
     SELECTED ORDER
  ======================================================= */

  const selectedOrder = useMemo(
    () => orders.find((order) => getMongoId(order) === selectedOrderId) || null,
    [orders, selectedOrderId],
  );

  useEffect(() => {
    if (!selectedOrder) {
      setRouteLocations([]);
      return;
    }

    setRouteLocations(
      safeArray(selectedOrder.routeLocations)
        .map((location) => safeText(location).trim())
        .filter(Boolean),
    );
  }, [selectedOrder]);

  const confirmedRequirements = useMemo(
    () => (selectedOrder ? getConfirmedRequirementData(selectedOrder) : []),
    [selectedOrder],
  );

  const batchOrderedRequirements = useMemo(
    () => isCraneOrder(selectedOrder)
      ? confirmedRequirements
      : groupConfirmedRequirements(selectedOrder, confirmedRequirements),
    [selectedOrder, confirmedRequirements],
  );

  const showSetColumn = !isCraneOrder(selectedOrder) && (
    String(selectedOrder?.movementType || selectedOrder?.movement || "").toLowerCase().replace(/[\s_-]+/g, "") === "projectmovement" ||
    safeArray(selectedOrder?.projectVehicleAllocationRequests).length > 0
  );
  const allocationBatchTables = useMemo(() => {
    const groups = new Map();
    batchOrderedRequirements.forEach((row, index) => {
      const key = row.batchKey || "all";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ ...row, originalIndex: index });
    });
    for (const rows of groups.values()) {
      rows.forEach(row => {
        const request = getMatchingProjectRequest(selectedOrder, row.requirement, row.confirmation);
        row.setNumber = savedSetNumber(request, row.confirmation);
        row.setMergeKey = row.setNumber ? JSON.stringify([request?.materialType || row.requirement.materialType || "", request?.setId || row.setNumber]) : "";
        row.setSpan = 1;
      });
      for (let i = 0; i < rows.length;) {
        let end = i + 1;
        while (rows[i].setMergeKey && end < rows.length && rows[end].setMergeKey === rows[i].setMergeKey) end++;
        rows[i].setSpan = end - i;
        for (let j = i + 1; j < end; j++) rows[j].setSpan = 0;
        i = end;
      }
    }
    return groups.size ? [...groups.entries()] : [["all", []]];
  }, [batchOrderedRequirements, selectedOrder]);
  const [collapsedBatches, setCollapsedBatches] = useState({});
  const toggleBatch = (key) => setCollapsedBatches(prev => ({ ...prev, [selectedOrderId]: { ...prev[selectedOrderId], [key]: !prev[selectedOrderId]?.[key] } }));

  const allocations = useMemo(
    () => safeArray(selectedOrder?.allocatedVehicles),
    [selectedOrder],
  );

  const [collapsedLiveBatches, setCollapsedLiveBatches] = useState({});
  const liveVehicleBatches = useMemo(() => {
    const groups = new Map();
    const labels = new Map(batchOrderedRequirements.filter(row => row.batchHeading).map(row => [row.batchKey, row.batchHeading.label]));
    const hasBatches = labels.size > 0;
    allocations.forEach((allocation, index) => {
      if (String(allocation?.vehicleStatus || "").toLowerCase() === "replaced") return;
      const exact = batchOrderedRequirements.filter(row => allocation.confirmationId && String(row.confirmation.confirmationId) === String(allocation.confirmationId));
      const matches = exact.length ? exact : batchOrderedRequirements.filter(row => allocation.requirementId && String(row.requirement.requirementId) === String(allocation.requirementId));
      const keys = new Set(matches.map(row => row.batchKey).filter(Boolean));
      const key = hasBatches ? (keys.size === 1 ? [...keys][0] : "legacy-unassigned") : "all-vehicles";
      if (!groups.has(key)) groups.set(key, { key, label: labels.get(key) || (hasBatches ? "Unassigned / legacy requests" : "Current Vehicles"), vehicles: [] });
      groups.get(key).vehicles.push({ allocation, index });
    });
    const order = [...labels.keys(), "legacy-unassigned", "all-vehicles"];
    return [...groups.values()].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  }, [allocations, batchOrderedRequirements]);

  /* =======================================================
     OPEN MOVEMENT FROM TRIP DETAILS
  ======================================================= */

  useEffect(() => {
    if (
      incomingMode !== "movement" ||
      !allocations.length ||
      activeVehicleModal
    ) {
      return;
    }

    const firstCurrent = allocations.find(
      (allocation) =>
        String(allocation?.vehicleStatus || "").toLowerCase() !== "replaced",
    );
    if (firstCurrent) setActiveVehicleModal(firstCurrent.allocationId);
  }, [incomingMode, allocations, activeVehicleModal]);

  /* =======================================================
     ALLOCATION COUNTS
  ======================================================= */

  const getApprovedQuantity = (requirement, quotation) => {
    const quantity = Number(quotation?.quantity);
    if (Number.isFinite(quantity) && quantity > 0) return quantity;
    return Math.max(0, Number(requirement?.quantity) || 0);
  };

  const getAllocatedCount = (requirementId, quotationId) =>
    allocations.filter(
      (allocation) =>
        String(allocation?.vehicleStatus || "").toLowerCase() !== "replaced" &&
        String(allocation?.requirementId || "") ===
          String(requirementId || "") &&
        (!quotationId ||
          String(allocation?.quotationId || "") === String(quotationId || "")),
    ).length;

  /* =======================================================
     ALLOCATION FORM
  ======================================================= */

  const openAllocationForm = (requirement, confirmation, quotation) => {
    const requirementId = requirement.requirementId;

    setAllocationForms((previous) => ({
      ...previous,

      [requirementId]: createAllocationForm(
        requirementId,
        confirmation.confirmationId,
        quotation.quotationId,
      ),
    }));
  };

  const closeAllocationForm = (requirementId) => {
    if (saving) return;
    setAllocationForms((previous) => {
      const next = {
        ...previous,
      };

      delete next[requirementId];

      return next;
    });
  };

  const handleAllocationChange = (requirementId, event) => {
    const { name, value } = event.target;

    setAllocationForms((previous) => ({
      ...previous,

      [requirementId]: {
        ...previous[requirementId],

        [name]: value,
      },
    }));
  };

  /* =======================================================
     CREATE ALLOCATION
  ======================================================= */

  const handleAllocateVehicle = async (
    requirement,
    confirmation,
    quotation,
  ) => {
    if (!canAdd) return;
    if (!selectedOrder) {
      return;
    }

    const requirementId = requirement.requirementId;

    const form = allocationForms[requirementId];

    if (
      !form ||
      form.quotationId !== quotation.quotationId ||
      form.confirmationId !== confirmation.confirmationId
    ) {
      return;
    }

    const vehicleNumber = safeText(form.vehicleNumber).trim().toUpperCase();
    const allocatedBy = safeText(form.allocatedBy).trim();

    if (!vehicleNumber) {
      setError("Vehicle number is required.");

      return;
    }

    if (!allocatedBy) {
      setError("Enter the person responsible for vehicle allocation.");
      return;
    }

    const approvedQuantity = getApprovedQuantity(requirement, quotation);

    const allocatedCount = getAllocatedCount(
      requirementId,
      quotation?.quotationId,
    );

    if (!isCraneOrder(selectedOrder) && approvedQuantity <= 0) {
      setError(
        `No approved vehicle quantity is available for ${requirement.vehicleType || requirementId}.`,
      );

      return;
    }

    if (!isCraneOrder(selectedOrder) && allocatedCount >= approvedQuantity) {
      setError(
        `Required quantity for ${requirement.vehicleType || requirementId} is already fully allocated.`,
      );

      return;
    }

    if (
      form.weight !== "" &&
      (!Number.isFinite(Number(form.weight)) || Number(form.weight) < 0)
    ) {
      setError("Enter a valid weight in tons (zero or greater).");
      return;
    }

    for (const field of ["length", "height", "width"]) {
      if (
        form[field] !== "" &&
        (!Number.isFinite(Number(form[field])) || Number(form[field]) < 0)
      ) {
        setError("Enter valid dimensions in feet (zero or greater).");
        return;
      }
    }
    const payload = {
      requirementId: requirement.requirementId,

      confirmationId: confirmation.confirmationId,

      quotationId: quotation.quotationId,

      vehicleNumber,
      allocatedBy,
      vehicleType: safeText(form.vehicleType).trim(),
      lsp: safeText(form.lsp).trim(),
      cargo: safeText(form.cargo).trim(),
      weight: form.weight === "" ? null : Number(form.weight),
      dimensions: Object.fromEntries(
        ["length", "height", "width"].map((field) => [
          field,
          form[field] === "" ? null : Number(form[field]),
        ]),
      ),
      lr: { number: safeText(form.lrNo).trim() },
      ewayBill: { number: safeText(form.ewayNo).trim() },

      driver: {
        name: safeText(form.driverName).trim(),

        contactNumber: safeText(form.driverContactNumber).trim(),
      },

      escort: {
        vehicleNumber: safeText(form.escortVehicleNumber).trim().toUpperCase(),

        name: safeText(form.escortName).trim(),

        contactNumber: safeText(form.escortContactNumber).trim(),
      },

      supervisor: {
        name: safeText(form.supervisorName).trim(),

        contactNumber: safeText(form.supervisorContactNumber).trim(),
      },
    };

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const response = await trackingApiFetch(
        `${API_URL}/${getMongoId(selectedOrder)}/allocated-vehicles`,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify(payload),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.message || "Unable to allocate vehicle.");
      }

      closeAllocationForm(requirementId);

      setSuccess(`${vehicleNumber} allocated successfully.`);

      await fetchOrders();
    } catch (allocationError) {
      console.error(allocationError);

      setError(allocationError.message || "Unable to allocate vehicle.");
    } finally {
      setSaving(false);
    }
  };

  /* =======================================================
     TRACKING VEHICLE REPLACEMENT
  ======================================================= */

  const openReplacementForm = (allocation) => {
    if (String(allocation?.vehicleStatus || "").toLowerCase() === "replaced") {
      setError("This vehicle was replaced. Its saved records are read-only.");
      return;
    }
    setReplacementForm({
      allocationId: allocation.allocationId,
      oldVehicleNumber: allocation.vehicleNumber || "",
      newVehicleNumber: "",
      driverName: allocation.driver?.name || "",
      driverContactNumber: allocation.driver?.contactNumber || "",
      reason: "",
      remarks: "",
      replacedBy: "",
    });
  };

  const closeReplacementForm = () => {
    if (!saving) {
      setReplacementForm(null);
    }
  };

  const handleReplacementChange = (field, value) => {
    setReplacementForm((previous) =>
      previous
        ? {
            ...previous,
            [field]: value,
          }
        : previous,
    );
  };

  const handleTrackingReplacement = async () => {
    if (!canEdit) return;
    if (!selectedOrder || !replacementForm?.allocationId) {
      return;
    }

    const newVehicleNumber = safeText(replacementForm.newVehicleNumber)
      .trim()
      .toUpperCase();

    if (!newVehicleNumber) {
      setError("New vehicle number is required.");
      return;
    }

    if (!safeText(replacementForm.reason).trim()) {
      setError("Replacement reason is required.");
      return;
    }

    if (!safeText(replacementForm.replacedBy).trim()) {
      setError("Enter the name of the person replacing this vehicle.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const response = await trackingApiFetch(
        `${API_URL}/${getMongoId(
          selectedOrder,
        )}/allocated-vehicles/${replacementForm.allocationId}/tracking-replacement`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            newVehicleNumber,
            driver: {
              name: safeText(replacementForm.driverName).trim(),
              contactNumber: safeText(
                replacementForm.driverContactNumber,
              ).trim(),
            },
            reason: safeText(replacementForm.reason).trim(),
            remarks: safeText(replacementForm.remarks).trim(),
            replacedBy: safeText(replacementForm.replacedBy).trim(),
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.message || "Unable to replace vehicle.");
      }

      setReplacementForm(null);
      setActiveVehicleModal(null);

      setSuccess(`${newVehicleNumber} is now the current vehicle.`);

      await fetchOrders();
    } catch (replacementError) {
      console.error(replacementError);

      setError(replacementError.message || "Unable to replace vehicle.");
    } finally {
      setSaving(false);
    }
  };

  /* =======================================================
     EDIT ALLOCATED VEHICLE
  ======================================================= */

  const handleAllocatedVehicleChange = (
    allocationId,
    section,
    field,
    value,
  ) => {
    setOrders((previousOrders) =>
      previousOrders.map((order) => {
        if (getMongoId(order) !== selectedOrderId) {
          return order;
        }

        return {
          ...order,

          allocatedVehicles: safeArray(order.allocatedVehicles).map(
            (allocation) => {
              if (allocation.allocationId !== allocationId) {
                return allocation;
              }

              if (section === "root") {
                return {
                  ...allocation,
                  [field]: value,
                };
              }

              return {
                ...allocation,

                [section]: {
                  ...(allocation[section] || {}),

                  [field]: value,
                },
              };
            },
          ),
        };
      }),
    );
  };

  /* =======================================================
     SAVE ALLOCATED VEHICLE DETAILS
  ======================================================= */

  const handleUpdateAllocation = async (allocation) => {
    if (!canEdit) return;
    if (String(allocation?.vehicleStatus || "").toLowerCase() === "replaced") {
      setError("This vehicle was replaced. Its saved records are read-only.");
      return;
    }
    if (!selectedOrder || !allocation?.allocationId) {
      return;
    }

    const lastUpdatedBy = safeText(allocation.lastUpdatedBy).trim();
    if (!lastUpdatedBy) {
      setError("Enter the name of the person updating this vehicle.");
      return;
    }

    const payload = {
      vehicleNumber: safeText(allocation.vehicleNumber).trim().toUpperCase(),
      lastUpdatedBy,
      driver: {
        name: safeText(allocation?.driver?.name).trim(),

        contactNumber: safeText(allocation?.driver?.contactNumber).trim(),
      },

      escort: {
        vehicleNumber: safeText(allocation?.escort?.vehicleNumber)
          .trim()
          .toUpperCase(),

        name: safeText(allocation?.escort?.name).trim(),

        contactNumber: safeText(allocation?.escort?.contactNumber).trim(),
      },

      supervisor: {
        name: safeText(allocation?.supervisor?.name).trim(),

        contactNumber: safeText(allocation?.supervisor?.contactNumber).trim(),
      },

      loading: {
        status: allocation?.loading?.status || "Pending",

        pointInDate: allocation?.loading?.pointInDate || null,

        loadingDate: allocation?.loading?.loadingDate || null,

        pointOutDate: allocation?.loading?.pointOutDate || null,

        haltingDays: numberValue(allocation?.loading?.haltingDays, 0),

        remarks: safeText(allocation?.loading?.remarks).trim(),
      },

      unloading: {
        status: allocation?.unloading?.status || "Pending",

        pointInDate: allocation?.unloading?.pointInDate || null,

        unloadingDate: allocation?.unloading?.unloadingDate || null,

        pointOutDate: allocation?.unloading?.pointOutDate || null,

        haltingDays: numberValue(allocation?.unloading?.haltingDays, 0),

        remarks: safeText(allocation?.unloading?.remarks).trim(),
      },
    };

    if (!payload.vehicleNumber) {
      setError("Vehicle number is required.");

      return;
    }

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const response = await trackingApiFetch(
        `${API_URL}/${getMongoId(
          selectedOrder,
        )}/allocated-vehicles/${allocation.allocationId}`,
        {
          method: "PUT",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify(payload),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.message || "Unable to update vehicle.");
      }

      setSuccess(`${payload.vehicleNumber} updated successfully.`);

      await fetchOrders();

      /* Close Manage Vehicle popup after successful save */
      setActiveVehicleModal(null);
    } catch (updateError) {
      console.error(updateError);

      setError(updateError.message || "Unable to update vehicle.");
    } finally {
      setSaving(false);
    }
  };

  /* =======================================================
     TRACKING FORM
  ======================================================= */

  const openTrackingForm = (allocation) => {
    if (String(allocation?.vehicleStatus || "").toLowerCase() === "replaced") {
      setError("This vehicle was replaced. Its saved records are read-only.");
      return;
    }
    setTrackingForms((previous) => ({
      ...previous,

      [allocation.allocationId]: createTrackingForm(allocation),
    }));
  };

  const closeTrackingForm = (allocationId) => {
    setTrackingForms((previous) => {
      const next = {
        ...previous,
      };

      delete next[allocationId];

      return next;
    });
  };

  const handleTrackingChange = (allocationId, event) => {
    const { name, value } = event.target;

    setTrackingForms((previous) => ({
      ...previous,

      [allocationId]: {
        ...previous[allocationId],

        [name]: value,
      },
    }));
  };

  /* =======================================================
     ADD DAILY TRACKING
  ======================================================= */

  const handleAddTracking = async (allocation) => {
    if (!canEdit) return;
    if (String(allocation?.vehicleStatus || "").toLowerCase() === "replaced") {
      setError("This vehicle was replaced. Its saved records are read-only.");
      return;
    }
    if (!selectedOrder || !allocation?.allocationId) {
      return;
    }

    const form = trackingForms[allocation.allocationId];

    if (!form) {
      return;
    }

    if (!safeText(form.currentLocation).trim()) {
      setError("Current location is required.");

      return;
    }

    const yesterdayKm = numberValue(form.yesterdayKm, 0);

    const todayKm = numberValue(form.todayKm, yesterdayKm);

    const payload = {
      date: form.date || getTodayInputDate(),

      day: numberValue(form.day, 1),

      yesterdayKm,

      todayKm,

      runningKm: Math.max(todayKm - yesterdayKm, 0),

      yesterdayLocation: safeText(form.yesterdayLocation).trim(),

      currentLocation: safeText(form.currentLocation).trim(),

      latitude: nullableNumber(form.latitude),

      longitude: nullableNumber(form.longitude),

      speed: numberValue(form.speed, 0),

      status: form.status || "Idle",

      remarks: safeText(form.remarks).trim(),

      updatedBy: safeText(form.updatedBy).trim(),
    };

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const response = await trackingApiFetch(
        `${API_URL}/${getMongoId(
          selectedOrder,
        )}/allocated-vehicles/${allocation.allocationId}/tracking`,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify(payload),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.message || "Unable to add movement update.");
      }

      closeTrackingForm(allocation.allocationId);

      setSuccess(`Movement updated for ${allocation.vehicleNumber}.`);

      await fetchOrders();
    } catch (trackingError) {
      console.error(trackingError);

      setError(trackingError.message || "Unable to add movement update.");
    } finally {
      setSaving(false);
    }
  };

  /* =======================================================
     ROUTE LOCATIONS
  ======================================================= */

  const handleAddRouteLocation = () => {
    setRouteLocations((previous) => [...previous, ""]);
  };

  const handleRouteLocationChange = (index, value) => {
    setRouteLocations((previous) =>
      previous.map((location, locationIndex) =>
        locationIndex === index ? value : location,
      ),
    );
  };

  const handleRemoveRouteLocation = (index) => {
    setRouteLocations((previous) =>
      previous.filter((_, locationIndex) => locationIndex !== index),
    );
  };

  const handleSaveRoute = async () => {
    if (!canEdit) return;
    if (!selectedOrder) {
      setError("Select an order first.");
      return;
    }

    const orderId = getMongoId(selectedOrder);

    if (!orderId) {
      setError("Order database ID not found.");
      return;
    }

    const cleanedRouteLocations = routeLocations
      .map((location) => safeText(location).trim())
      .filter(Boolean);

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const response = await trackingApiFetch(
        `${API_URL}/${orderId}/route-locations`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            routeLocations: cleanedRouteLocations,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.message || "Unable to save route.");
      }

      const updatedOrder = getResponseData(result);

      if (updatedOrder) {
        setOrders((previous) =>
          previous.map((order) =>
            getMongoId(order) === orderId ? updatedOrder : order,
          ),
        );

        setRouteLocations(
          safeArray(updatedOrder.routeLocations)
            .map((location) => safeText(location).trim())
            .filter(Boolean),
        );
      }

      setSuccess("Route saved successfully.");
    } catch (routeError) {
      console.error("Save Route Error:", routeError);

      setError(routeError.message || "Unable to save route.");
    } finally {
      setSaving(false);
    }
  };

  /* =======================================================
     RENDER LOADING
  ======================================================= */

  if (loading) {
    return (
      <main className="tracking-input-page">
        <section className="tracking-form-card">
          <div className="tracking-form-card-body">
            Loading approved tracking orders...
          </div>
        </section>
      </main>
    );
  }

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <main className="tracking-input-page">
      {/* =================================================
          HEADER
      ================================================= */}

      <header className="tracking-input-page-header">
        <div>
          <span className="tracking-input-eyebrow">FLEET OPERATIONS</span>

          <h1>Tracking Input</h1>
        </div>

        <button
          type="button"
          className="tracking-input-back"
          disabled={saving}
          onClick={() => navigate("/trip-details")}
        >
          <ArrowLeft size={16} />

          <span>Back to Trip Details</span>
        </button>
      </header>

      {/* =================================================
          MESSAGES
      ================================================= */}

      {(error || success) && (
        <div
          className={`tracking-toast ${
            error ? "tracking-toast-error" : "tracking-toast-success"
          }`}
          role="status"
          aria-live="polite"
        >
          <span className="tracking-toast-icon">{error ? "!" : "✓"}</span>

          <div className="tracking-toast-content">
            <strong>{error ? "Unable to save" : "Success"}</strong>

            <span>{error || success}</span>
          </div>

          <button
            type="button"
            className="tracking-toast-close"
            aria-label="Close notification"
            onClick={() => {
              setError("");
              setSuccess("");
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* =================================================
          NO ORDERS
      ================================================= */}

      {orders.length === 0 ? (
        <section className="tracking-form-card">
          <CardHeader
            icon={<Truck size={18} />}
            iconClass="indigo"
            title="No Confirmed Orders"
            subtitle="Orders will appear here after Key Account verifies the final details and clicks Place Order."
          />

          <div className="tracking-form-card-body">
            There are currently no placed orders ready for Tracking Input.
          </div>
        </section>
      ) : (
        <>
          {selectedOrder && (
            <>
              {/* =========================================
                  TRIP INFORMATION
              ========================================= */}

              <section className="tracking-form-card tracking-trip-information-card">
                <div className="tracking-form-card-body">
                  <div className="tracking-form-grid tracking-order-snapshot-grid">
                    <FormField
                      label="Trip ID"
                      icon={<Navigation size={15} />}
                      readOnly
                      value={selectedOrder.tripId}
                    />

                    <FormField
                      label="Customer"
                      icon={<UserRound size={15} />}
                      readOnly
                      value={selectedOrder.customer}
                    />

                    <FormField
                      label="Contact Person"
                      icon={<UserRound size={15} />}
                      readOnly
                      value={selectedOrder.contactPerson}
                    />

                    <FormField
                      label="Contact Number"
                      icon={<UserRound size={15} />}
                      readOnly
                      value={selectedOrder.contactNumber}
                    />

                    <FormField
                      label="Assigned KAM"
                      icon={<UserRound size={15} />}
                      readOnly
                      value={selectedOrder.assignedKam}
                    />
                  </div>

                </div>
              </section>

              {/* =========================================
                  REQUIRED VEHICLE DETAILS
              ========================================= */}

              <section className="tracking-form-card tracking-required-vehicle-card">
                <CardHeader
                  icon={<Building2 size={18} />}
                  iconClass="indigo"
                  title={isCraneOrder(selectedOrder) ? "Crane Allocation Plan" : "Vehicle Allocation Plan"}
                  subtitle="Review each approved requirement and allocate actual vehicles."
                />

                <div className="tracking-form-card-body tracking-required-vehicle-body">
                  <div className="tracking-allocation-batch-stack">
                  {allocationBatchTables.map(([tableKey, tableRows]) => (
                  <div className="tracking-required-vehicle-table-wrap" key={tableKey}>
                    <table className="tracking-required-vehicle-table">
                      {!tableRows.some(row => row.batchHeading) && (
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>
                            {isCraneOrder(selectedOrder)
                              ? "Crane / Material Type"
                              : "Vehicle Type"}
                          </th>
                          {!isCraneOrder(selectedOrder) && (
                            <>
                              <th>Configuration</th>
                            </>
                          )}
                          <th>Origin</th>
                          <th>Destination</th>
                          {!isCraneOrder(selectedOrder) && <th>Material Type</th>}
                          {showSetColumn && <th>Set</th>}
                          <th>Placement Date</th>
                          {isCraneOrder(selectedOrder) ? (
                            <>
                              <th>Weight</th>
                              <th>Vehicle Count</th>
                            </>
                          ) : (
                            <>
                              <th>Weight</th>
                              <th>L × H × W</th>
                            </>
                          )}
                          <th>Confirmed Transporter</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      )}

                      <tbody>
                        {tableRows.map(
                          ({ requirement, confirmation, quotation, batchHeading, batchKey, setNumber, setSpan, originalIndex: index }) => {
                            const hasOpenForm = tableRows.some(row => allocationForms[row.requirement.requirementId]?.quotationId === row.quotation.quotationId);
                            const effectiveSetSpan = hasOpenForm ? 1 : setSpan;
                            const requirementId = requirement.requirementId;

                            const approvedQuantity = getApprovedQuantity(
                              requirement,
                              quotation,
                            );

                            const allocatedCount = getAllocatedCount(
                              requirementId,
                              quotation?.quotationId,
                            );
                            const allocatedVehicleNumbers = allocations
                              .filter(
                                (allocation) =>
                                  String(allocation?.vehicleStatus || "").toLowerCase() !== "replaced" &&
                                  String(allocation?.requirementId || "") === String(requirementId || "") &&
                                  (!quotation?.quotationId ||
                                    String(allocation?.quotationId || "") === String(quotation.quotationId)),
                              )
                              .map((allocation) => safeText(allocation?.vehicleNumber).trim())
                              .filter(Boolean);

                            const displayAllocatedCount = isCraneOrder(
                              selectedOrder,
                            )
                              ? allocatedCount
                              : Math.min(allocatedCount, approvedQuantity);

                            const fullyAllocated =
                              !isCraneOrder(selectedOrder) &&
                              approvedQuantity > 0 &&
                              allocatedCount >= approvedQuantity;

                            const allocationForm =
                              allocationForms[requirementId]?.quotationId ===
                              quotation.quotationId
                                ? allocationForms[requirementId]
                                : null;
                            const request = getMatchingProjectRequest(selectedOrder, requirement, confirmation);
                            const createdValue = (field) =>
                              getCreatedVehicleValue(request, field) ||
                              (field === "placementDate" ? request?.customerRequiredDate : "") ||
                              getCreatedVehicleValue(requirement, field) ||
                              (isCraneOrder(selectedOrder) ? selectedOrder[field] : "");
                            const collapsed = Boolean(batchKey && collapsedBatches[selectedOrderId]?.[batchKey]);
                            const heading = batchHeading && (
                              <tr className="tracking-allocation-batch-row">
                                <td colSpan={showSetColumn ? 12 : 11}>
                                  <button type="button" className="tracking-allocation-batch-heading" aria-expanded={!collapsed} disabled={saving} onClick={() => toggleBatch(batchKey)}>
                                    <strong>{collapsed ? <ChevronRight size={16}/> : <ChevronDown size={16}/>} {batchHeading.label}</strong>
                                    <span>{batchHeading.count} approved requirement{batchHeading.count === 1 ? "" : "s"}</span>
                                  </button>
                                </td>
                              </tr>
                            );
                            if (collapsed) return <React.Fragment key={confirmation.confirmationId}>{heading}</React.Fragment>;
                            return (
                              <React.Fragment key={confirmation.confirmationId}>
                                {heading}
                                {batchHeading && !collapsed && (
<tr className="tracking-batch-column-head">
                          <th>#</th>
                          <th>
                            {isCraneOrder(selectedOrder)
                              ? "Crane / Material Type"
                              : "Vehicle Type"}
                          </th>
                          {!isCraneOrder(selectedOrder) && (
                            <>
                              <th>Configuration</th>
                            </>
                          )}
                          <th>Origin</th>
                          <th>Destination</th>
                          {!isCraneOrder(selectedOrder) && <th>Material Type</th>}
                          {showSetColumn && <th>Set</th>}
                          <th>Placement Date</th>
                          {isCraneOrder(selectedOrder) ? (
                            <>
                              <th>Weight</th>
                              <th>Vehicle Count</th>
                            </>
                          ) : (
                            <>
                              <th>Weight</th>
                              <th>L × H × W</th>
                            </>
                          )}
                          <th>Confirmed Transporter</th>
                          <th>Action</th>
                        </tr>
                                )}
                                <tr>
                                  <td>
                                    <span className="tracking-required-row-number">
                                      {index + 1}
                                    </span>
                                  </td>

                                  <td>
                                    <strong className="tracking-required-primary">
                                      {isCraneOrder(selectedOrder)
                                        ? selectedOrder.materialType || "—"
                                        : requirement.vehicleType || "—"}
                                    </strong>
                                  </td>

                                  {!isCraneOrder(selectedOrder) && (
                                    <>
                                      <td>
                                        {requirement.configuration || "—"}
                                      </td>
                                    </>
                                  )}
                                  <td>{createdValue("origin") || "—"}</td>
                                  <td>{createdValue("destination") || "—"}</td>
                                  {!isCraneOrder(selectedOrder) && (
                                    <td>{createdValue("materialType") || "—"}</td>
                                  )}
                                  {showSetColumn && effectiveSetSpan > 0 && (
                                    <td className="tracking-required-set-cell" rowSpan={effectiveSetSpan} style={{ textAlign: "center", verticalAlign: "middle", background: "#e4f2ed", color: "#08796f", fontWeight: 600 }}>
                                      {setNumber ? `Set ${setNumber.padStart(2, "0")}` : "—"}
                                    </td>
                                  )}
                                  <td>{formatDateForInput(createdValue("placementDate")) || "—"}</td>
                                  {isCraneOrder(selectedOrder) ? (
                                    <>
                                      <td>
                                        {(Number(selectedOrder.weight) > 0
                                          ? selectedOrder.weight
                                          : requirement.weight) ?? "—"}
                                        {(Number(selectedOrder.weight) > 0 || requirement.weight != null) && " TON"}
                                      </td>
                                      <td>{allocatedVehicleNumbers.length}</td>
                                    </>
                                  ) : (
                                    <>
                                      <td>
                                        {requirement.weight !== null &&
                                        requirement.weight !== undefined
                                          ? `${requirement.weight} TON`
                                          : "—"}
                                      </td>

                                      <td>
                                        {formatDimensions(
                                          requirement.dimensions,
                                        )}
                                      </td>
                                    </>
                                  )}
                                  <td>
                                    <div className="tracking-required-transporter">
                                      <Building2 size={14} />
                                      <span>
                                        {quotation.transporter || "—"}
                                      </span>
                                    </div>
                                  </td>

                                  <td>
                                    {!fullyAllocated ? (
                                      <button
                                        type="button"
                                        className="tracking-required-allocate-btn"
                                        disabled={saving}
                                        onClick={() =>
                                          allocationForm
                                            ? closeAllocationForm(requirementId)
                                            : openAllocationForm(
                                                requirement,
                                                confirmation,
                                                quotation,
                                              )
                                        }
                                      >
                                        <Plus size={14} />
                                        <span>
                                          {allocationForm
                                            ? "Cancel"
                                            : "Allocate"}
                                        </span>
                                      </button>
                                    ) : (
                                      <span className="tracking-required-complete-badge">
                                        Allocated
                                      </span>
                                    )}
                                  </td>
                                </tr>

                                {allocationForm && (
                                  <tr className="tracking-required-form-row">
                                    <td
                                      colSpan={
                                        isCraneOrder(selectedOrder) ? 8 : showSetColumn ? 12 : 11
                                      }
                                      className="tracking-allocation-modal-cell"
                                    >
                                      <div
                                        className="tracking-allocation-modal-overlay"
                                        role="dialog"
                                        aria-modal="true"
                                        aria-label="Allocate actual vehicle"
                                        onMouseDown={(event) => {
                                          if (
                                            event.target === event.currentTarget
                                          ) {
                                            closeAllocationForm(requirementId);
                                          }
                                        }}
                                      >
                                        <div
                                          className={`tracking-allocation-modal${isCraneOrder(selectedOrder) ? " crane-compact-modal" : ""}`}
                                        >
                                          <div className="tracking-allocation-modal-head">
                                            <div className="tracking-allocation-modal-title">
                                              <span className="tracking-vehicle-number-icon">
                                                <Plus size={16} />
                                              </span>
                                              <div>
                                                <span className="tracking-allocation-modal-kicker">
                                                  VEHICLE ALLOCATION
                                                </span>
                                                <h3>Allocate Actual Vehicle</h3>
                                                <p>
                                                  {requirement.vehicleType ||
                                                    "Vehicle"}{" "}
                                                  •{" "}
                                                  {quotation.transporter ||
                                                    "Confirmed transporter"}
                                                </p>
                                              </div>
                                            </div>

                                            <button
                                              type="button"
                                              className="tracking-vehicle-modal-close"
                                              aria-label="Close allocation popup"
                                              onClick={() =>
                                                closeAllocationForm(
                                                  requirementId,
                                                )
                                              }
                                            >
                                              ×
                                            </button>
                                          </div>

                                          <div className="tracking-allocation-modal-body">
                                            {isCraneOrder(selectedOrder) ? (
                                              <CraneBulkAllocation
                                                onBusyChange={setSaving}
                                                existingNumbers={allocations
                                                  .filter(
                                                    (item) =>
                                                      String(
                                                        item.vehicleStatus ||
                                                          "",
                                                      )
                                                        .trim()
                                                        .toLowerCase() !==
                                                      "replaced",
                                                  )
                                                  .map(
                                                    (item) =>
                                                      item.vehicleNumber,
                                                  )}
                                                onCancel={() =>
                                                  closeAllocationForm(
                                                    requirementId,
                                                  )
                                                }
                                                onFinished={async (count) => {
                                                  setSuccess(
                                                    `${count} vehicles allocated successfully.`,
                                                  );
                                                  await fetchOrders({
                                                    silent: true,
                                                  });
                                                }}
                                                onSaveRow={async (row) => {
                                                  if (!canAdd) return;
                                                  const text = (value) =>
                                                    String(value || "").trim();
                                                  const response =
                                                    await trackingApiFetch(
                                                      `${API_URL}/${getMongoId(selectedOrder)}/allocated-vehicles`,
                                                      {
                                                        method: "POST",
                                                        headers: {
                                                          "Content-Type":
                                                            "application/json",
                                                        },
                                                        body: JSON.stringify({
                                                          requirementId,
                                                          confirmationId:
                                                            confirmation.confirmationId,
                                                          quotationId:
                                                            quotation.quotationId,
                                                          vehicleNumber:
                                                            row.vehicleNumber,
                                                          allocatedBy: text(row.allocatedBy),
                                                          vehicleType: text(
                                                            row.vehicleType,
                                                          ),
                                                          lsp: text(row.lsp),
                                                          capacity:
                                                            row.capacity === ""
                                                              ? null
                                                              : Number(row.capacity),
                                                          dimensions: {
                                                            length: row.length === "" ? null : Number(row.length),
                                                            height: row.height === "" ? null : Number(row.height),
                                                            width: row.width === "" ? null : Number(row.width),
                                                          },
                                                          driver: {
                                                            name: text(
                                                              row.driverName,
                                                            ),
                                                            contactNumber: text(
                                                              row.driverContactNumber,
                                                            ),
                                                          },
                                                          escort: {
                                                            vehicleNumber: text(
                                                              row.escortVehicleNumber,
                                                            ).toUpperCase(),
                                                            name: text(
                                                              row.escortName,
                                                            ),
                                                            contactNumber: text(
                                                              row.escortContactNumber,
                                                            ),
                                                          },
                                                          supervisor: {
                                                            name: text(
                                                              row.supervisorName,
                                                            ),
                                                            contactNumber: text(
                                                              row.supervisorContactNumber,
                                                            ),
                                                          },
                                                        }),
                                                      },
                                                    );
                                                  const result =
                                                    await response.json();
                                                  if (!response.ok)
                                                    throw new Error(
                                                      result?.message ||
                                                        "Unable to allocate vehicle.",
                                                    );
                                                }}
                                              />
                                            ) : (
                                              <article className="tracking-vehicle-entry-card tracking-vehicle-expanded-card tracking-required-allocation-form">
                                                {isCraneOrder(
                                                  selectedOrder,
                                                ) && (
                                                  <section className="allocation-details-v2">
                                                    <div className="allocation-details-heading">
                                                      <strong>
                                                        Vehicle &amp; Cargo
                                                      </strong>
                                                      <span>
                                                        Vehicle information and
                                                        transport documents
                                                      </span>
                                                    </div>
                                                    <div className="allocation-details-inputs">
                                                      {[
                                                        [
                                                          "Vehicle Type",
                                                          "vehicleType",
                                                          "e.g. Trailer",
                                                        ],
                                                        [
                                                          "LSP",
                                                          "lsp",
                                                          "Logistics provider",
                                                        ],
                                                        [
                                                          "Cargo",
                                                          "cargo",
                                                          "Cargo description",
                                                        ],
                                                        [
                                                          "Weight (Tons)",
                                                          "weight",
                                                          "0.00",
                                                        ],
                                                        [
                                                          "LR No",
                                                          "lrNo",
                                                          "LR number",
                                                        ],
                                                        [
                                                          "E-Way No",
                                                          "ewayNo",
                                                          "E-Way bill number",
                                                        ],
                                                      ].map(
                                                        ([
                                                          label,
                                                          name,
                                                          placeholder,
                                                        ]) => (
                                                          <FormField
                                                            key={name}
                                                            label={label}
                                                            name={name}
                                                            type={
                                                              name === "weight"
                                                                ? "number"
                                                                : "text"
                                                            }
                                                            min={
                                                              name === "weight"
                                                                ? "0"
                                                                : undefined
                                                            }
                                                            step={
                                                              name === "weight"
                                                                ? "0.01"
                                                                : undefined
                                                            }
                                                            value={
                                                              allocationForm[
                                                                name
                                                              ] ?? ""
                                                            }
                                                            onChange={(event) =>
                                                              handleAllocationChange(
                                                                requirementId,
                                                                event,
                                                              )
                                                            }
                                                            placeholder={
                                                              placeholder
                                                            }
                                                          />
                                                        ),
                                                      )}
                                                      <fieldset className="allocation-dimensions-v2">
                                                        <legend>
                                                          Dimensions{" "}
                                                          <span>(Feet)</span>
                                                        </legend>
                                                        <div>
                                                          {[
                                                            [
                                                              "Length",
                                                              "length",
                                                            ],
                                                            [
                                                              "Height",
                                                              "height",
                                                            ],
                                                            ["Width", "width"],
                                                          ].map(
                                                            ([label, name]) => (
                                                              <FormField
                                                                key={name}
                                                                label={label}
                                                                name={name}
                                                                type="number"
                                                                min="0"
                                                                step="0.01"
                                                                value={
                                                                  allocationForm[
                                                                    name
                                                                  ] ?? ""
                                                                }
                                                                placeholder="0.00"
                                                                onChange={(
                                                                  event,
                                                                ) =>
                                                                  handleAllocationChange(
                                                                    requirementId,
                                                                    event,
                                                                  )
                                                                }
                                                              />
                                                            ),
                                                          )}
                                                        </div>
                                                      </fieldset>
                                                    </div>
                                                  </section>
                                                )}

                                                <div className="tracking-vehicle-entry-grid tracking-driver-data-grid">
                                                  <FormField
                                                    label="Vehicle Number"
                                                    required
                                                    icon={<Truck size={15} />}
                                                    name="vehicleNumber"
                                                    value={
                                                      allocationForm.vehicleNumber
                                                    }
                                                    onChange={(event) =>
                                                      handleAllocationChange(
                                                        requirementId,
                                                        event,
                                                      )
                                                    }
                                                    placeholder="KA01AB1234"
                                                  />

                                                  <FormField
                                                    label="Allocated By"
                                                    required
                                                    icon={<UserRound size={15} />}
                                                    name="allocatedBy"
                                                    value={allocationForm.allocatedBy || ""}
                                                    onChange={(event) =>
                                                      handleAllocationChange(requirementId, event)
                                                    }
                                                    placeholder="Person responsible for allocation"
                                                  />

                                                  <FormField
                                                    label="Driver Name"
                                                    icon={
                                                      <UserRound size={15} />
                                                    }
                                                    name="driverName"
                                                    value={
                                                      allocationForm.driverName
                                                    }
                                                    onChange={(event) =>
                                                      handleAllocationChange(
                                                        requirementId,
                                                        event,
                                                      )
                                                    }
                                                    placeholder="Driver name"
                                                  />

                                                  

                                                  <FormField
                                                    label="Driver Contact Number"
                                                    icon={
                                                      <UserRound size={15} />
                                                    }
                                                    name="driverContactNumber"
                                                    value={
                                                      allocationForm.driverContactNumber
                                                    }
                                                    onChange={(event) =>
                                                      handleAllocationChange(
                                                        requirementId,
                                                        event,
                                                      )
                                                    }
                                                    placeholder="Contact number"
                                                  />
                                                </div>

                                                <div className="tracking-trip-support-grid">
                                                  <SupportCard
                                                    title="Escort Details"
                                                    subtitle="Vehicle-specific escort information"
                                                    icon={<Truck size={15} />}
                                                    className="escort"
                                                  >
                                                    <FormField
                                                      label="Escort Vehicle Number"
                                                      icon={<Truck size={15} />}
                                                      name="escortVehicleNumber"
                                                      value={
                                                        allocationForm.escortVehicleNumber
                                                      }
                                                      onChange={(event) =>
                                                        handleAllocationChange(
                                                          requirementId,
                                                          event,
                                                        )
                                                      }
                                                      placeholder="Escort vehicle"
                                                    />

                                                    <FormField
                                                      label="Escort Name"
                                                      icon={
                                                        <UserRound size={15} />
                                                      }
                                                      name="escortName"
                                                      value={
                                                        allocationForm.escortName
                                                      }
                                                      onChange={(event) =>
                                                        handleAllocationChange(
                                                          requirementId,
                                                          event,
                                                        )
                                                      }
                                                      placeholder="Escort name"
                                                    />

                                                    <FormField
                                                      label="Escort Contact Number"
                                                      icon={
                                                        <UserRound size={15} />
                                                      }
                                                      name="escortContactNumber"
                                                      value={
                                                        allocationForm.escortContactNumber
                                                      }
                                                      onChange={(event) =>
                                                        handleAllocationChange(
                                                          requirementId,
                                                          event,
                                                        )
                                                      }
                                                      placeholder="Contact number"
                                                    />
                                                  </SupportCard>

                                                  <SupportCard
                                                    title="Supervisor Details"
                                                    subtitle="Vehicle-specific supervisor information"
                                                    icon={
                                                      <UserRound size={15} />
                                                    }
                                                    className="supervisor"
                                                  >
                                                    <FormField
                                                      label="Supervisor Name"
                                                      icon={
                                                        <UserRound size={15} />
                                                      }
                                                      name="supervisorName"
                                                      value={
                                                        allocationForm.supervisorName
                                                      }
                                                      onChange={(event) =>
                                                        handleAllocationChange(
                                                          requirementId,
                                                          event,
                                                        )
                                                      }
                                                      placeholder="Supervisor name"
                                                    />

                                                    <FormField
                                                      label="Supervisor Contact"
                                                      icon={
                                                        <UserRound size={15} />
                                                      }
                                                      name="supervisorContactNumber"
                                                      value={
                                                        allocationForm.supervisorContactNumber
                                                      }
                                                      onChange={(event) =>
                                                        handleAllocationChange(
                                                          requirementId,
                                                          event,
                                                        )
                                                      }
                                                      placeholder="Contact number"
                                                    />
                                                  </SupportCard>
                                                </div>

                                                <div className="tracking-form-footer">
                                                  <div />

                                                  <div className="tracking-form-footer-actions">
                                                    <button
                                                      type="button"
                                                      className="tracking-form-cancel"
                                                      disabled={saving}
                                                      onClick={() =>
                                                        closeAllocationForm(
                                                          requirementId,
                                                        )
                                                      }
                                                    >
                                                      Cancel
                                                    </button>

                                                    <button
                                                      type="button"
                                                      className="tracking-form-save"
                                                      disabled={saving || !canAdd}
                                                      onClick={() =>
                                                        handleAllocateVehicle(
                                                          requirement,
                                                          confirmation,
                                                          quotation,
                                                        )
                                                      }
                                                    >
                                                      <Save size={15} />

                                                      <span>
                                                        {saving
                                                          ? "Saving..."
                                                          : "Allocate Vehicle"}
                                                      </span>
                                                    </button>
                                                  </div>
                                                </div>
                                              </article>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          },
                        )}
                      </tbody>
                    </table>
                  </div>
                  ))}
                  </div>
                </div>
              </section>

              {/* =========================================
                  ALLOCATED VEHICLES
              ========================================= */}

              <section className="tracking-form-card tracking-live-operations-card">
                <CardHeader
                  icon={<Truck size={18} />}
                  iconClass="indigo"
                  title="Live Vehicle Operations"
                  subtitle="Manage driver, escort, supervisor, loading, unloading and daily movement."
                >
                  <span className="tracking-trip-id-badge">
                    {
                      allocations.filter(
                        (allocation) =>
                          String(
                            allocation?.vehicleStatus || "",
                          ).toLowerCase() !== "replaced",
                      ).length
                    }{" "}
                    Current vehicles
                  </span>
                </CardHeader>

                <div className="tracking-form-card-body">
                  <VehicleAllocationHistory
                    order={selectedOrder}
                    showAmounts={false}
                  />
                  {allocations.filter(
                    (allocation) =>
                      String(allocation?.vehicleStatus || "").toLowerCase() !==
                      "replaced",
                  ).length === 0 ? (
                    <div className="tracking-route-location-empty">
                      No current vehicle is allocated. Use Allocate above to add
                      a vehicle.
                    </div>
                  ) : (
                    <div className="tracking-vehicle-list">
                      {liveVehicleBatches.map(batch => {
                        const modalOpen = batch.vehicles.some(({ allocation }) => allocation.allocationId === activeVehicleModal);
                        const collapsed = !modalOpen && Boolean(collapsedLiveBatches[selectedOrderId]?.[batch.key]);
                        return (
                          <div className="tracking-live-batch" key={batch.key}>
                            <button type="button" className="tracking-live-batch-heading" aria-expanded={!collapsed}
                              disabled={modalOpen}
                              onClick={() => setCollapsedLiveBatches(prev => ({ ...prev, [selectedOrderId]: { ...prev[selectedOrderId], [batch.key]: !prev[selectedOrderId]?.[batch.key] } }))}>
                              <strong>{collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />} {batch.label}</strong>
                              <span>{batch.vehicles.length} current vehicle{batch.vehicles.length === 1 ? "" : "s"}</span>
                            </button>
                            <div className="tracking-live-batch-body" hidden={collapsed}>
                              {batch.vehicles.map(({ allocation, index }) => {
                          const requirement = getRequirement(
                            selectedOrder,
                            allocation.requirementId,
                          );

                          const confirmation =
                            getConfirmation(
                              selectedOrder,
                              allocation.confirmationId,
                            ) ||
                            getApprovedConfirmation(
                              selectedOrder,
                              allocation.requirementId,
                            );

                          const quotation = getQuotation(
                            selectedOrder,
                            allocation.quotationId || confirmation?.quotationId,
                          );

                          const latest = getLatestTracking(allocation);

                          const trackingForm =
                            trackingForms[allocation.allocationId];

                          return (
                            <article
                              key={allocation.allocationId}
                              className="tracking-vehicle-entry-card tracking-vehicle-expanded-card"
                            >
                              {allocation.vehicleStatus === "Replaced" && (
                                <p>
                                  Replaced vehicle — saved records are
                                  read-only.
                                </p>
                              )}
                              <div className="tracking-vehicle-entry-header">
                                <div className="tracking-vehicle-entry-title">
                                  <span className="tracking-vehicle-number-icon">
                                    <Truck size={15} />
                                  </span>

                                  <div>
                                    <strong>
                                      {allocation.vehicleNumber ||
                                        `Vehicle ${index + 1}`}
                                    </strong>

                                    <small>
                                      {requirement?.vehicleType ||
                                        allocation.requirementId}
                                    </small>
                                  </div>
                                </div>

                                <div className="tracking-live-vehicle-summary">
                                  <div>
                                    <span>Driver</span>
                                    <strong>
                                      {allocation.driver?.name || "—"}
                                    </strong>
                                  </div>
                                  <div>
                                    <span>Loading</span>
                                    <strong>
                                      {allocation.loading?.status || "Pending"}
                                    </strong>
                                  </div>
                                  <div>
                                    <span>Unloading</span>
                                    <strong>
                                      {allocation.unloading?.status ||
                                        "Pending"}
                                    </strong>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  className="tracking-replace-vehicle-button tracking-live-replace-button"
                                  disabled={saving}
                                  onClick={() =>
                                    openReplacementForm(allocation)
                                  }
                                >
                                  <RefreshCw size={13} />
                                  Replace Vehicle
                                </button>
                              </div>

                              {safeArray(allocation.replacementHistory).length >
                                0 && (
                                <div className="tracking-live-replacement-history">
                                  <div className="tracking-live-replacement-history-title">
                                    <div>
                                      <RefreshCw size={12} />
                                      <strong>Replacement History</strong>
                                    </div>
                                    <span>
                                      {allocation.replacementCount ||
                                        allocation.replacementHistory.length}
                                    </span>
                                  </div>

                                  <div className="tracking-live-replacement-history-list">
                                    {safeArray(allocation.replacementHistory)
                                      .slice()
                                      .reverse()
                                      .map((item, historyIndex) => (
                                        <div
                                          className="tracking-live-replacement-history-row"
                                          key={
                                            item?.replacementId ||
                                            `${allocation.allocationId}-history-${historyIndex}`
                                          }
                                        >
                                          <div className="tracking-live-history-vehicle">
                                            <span>Previous</span>
                                            <strong>
                                              {item?.oldVehicleNumber || "—"}
                                            </strong>
                                          </div>

                                          <ChevronRight
                                            className="tracking-live-history-arrow"
                                            size={13}
                                          />

                                          <div className="tracking-live-history-vehicle current">
                                            <span>Replaced With</span>
                                            <strong>
                                              {item?.newVehicleNumber || "—"}
                                            </strong>
                                          </div>

                                          <div className="tracking-live-history-detail">
                                            <span>Source</span>
                                            <strong>
                                              {item?.replacementSource ||
                                                item?.source ||
                                                "—"}
                                            </strong>
                                          </div>

                                          <div className="tracking-live-history-detail">
                                            <span>Reason</span>
                                            <strong>
                                              {item?.reason || "—"}
                                            </strong>
                                          </div>

                                          <div className="tracking-live-history-detail">
                                            <span>Replaced By</span>
                                            <strong>
                                              {item?.replacedBy || "—"}
                                            </strong>
                                          </div>

                                          <div className="tracking-live-history-detail">
                                            <span>Date</span>
                                            <strong>
                                              {item?.replacedAt
                                                ? new Date(
                                                    item.replacedAt,
                                                  ).toLocaleDateString(
                                                    "en-GB",
                                                    {
                                                      day: "2-digit",
                                                      month: "short",
                                                      year: "numeric",
                                                    },
                                                  )
                                                : "—"}
                                            </strong>
                                          </div>
                                        </div>
                                      ))}
                                  </div>
                                </div>
                              )}

                              {activeVehicleModal ===
                                allocation.allocationId && (
                                <div
                                  className="tracking-vehicle-modal-overlay"
                                  role="dialog"
                                  aria-modal="true"
                                  aria-label={`Manage ${allocation.vehicleNumber || "vehicle"}`}
                                  onMouseDown={(event) => {
                                    if (event.target === event.currentTarget) {
                                      setActiveVehicleModal(null);
                                    }
                                  }}
                                >
                                  <div className="tracking-vehicle-modal">
                                    <div className="tracking-vehicle-modal-head">
                                      <div className="tracking-vehicle-modal-title">
                                        <span className="tracking-vehicle-number-icon">
                                          <Truck size={16} />
                                        </span>
                                        <div>
                                          <span className="tracking-vehicle-modal-kicker">
                                            VEHICLE OPERATIONS
                                          </span>
                                          <h3>
                                            {allocation.vehicleNumber ||
                                              `Vehicle ${index + 1}`}
                                          </h3>
                                          <p>
                                            Driver, escort, supervisor, loading,
                                            unloading and movement.
                                          </p>
                                        </div>
                                      </div>

                                      <div className="tracking-vehicle-modal-actions">
                                        <button
                                          type="button"
                                          className="tracking-replace-vehicle-button"
                                          disabled={saving}
                                          onClick={() =>
                                            openReplacementForm(allocation)
                                          }
                                        >
                                          Replace Vehicle
                                        </button>

                                        <button
                                          type="button"
                                          className="tracking-vehicle-modal-close"
                                          aria-label="Close vehicle details"
                                          onClick={() =>
                                            setActiveVehicleModal(null)
                                          }
                                        >
                                          ×
                                        </button>
                                      </div>
                                    </div>

                                    <div className="tracking-vehicle-modal-body">
                                      {safeArray(allocation.replacementHistory)
                                        .length > 0 && (
                                        <div className="tracking-replacement-history">
                                          <div className="tracking-replacement-history-head">
                                            <strong>
                                              Vehicle Replacement History
                                            </strong>
                                            <span>
                                              {allocation.replacementCount ||
                                                allocation.replacementHistory
                                                  .length}{" "}
                                              Replacement(s)
                                            </span>
                                          </div>

                                          {safeArray(
                                            allocation.replacementHistory,
                                          )
                                            .slice()
                                            .reverse()
                                            .map((item) => (
                                              <div
                                                className="tracking-replacement-history-row"
                                                key={item.replacementId}
                                              >
                                                <div>
                                                  <span>Previous</span>
                                                  <strong>
                                                    {item.oldVehicleNumber ||
                                                      "—"}
                                                  </strong>
                                                </div>
                                                <span className="tracking-replacement-arrow">
                                                  →
                                                </span>
                                                <div>
                                                  <span>New</span>
                                                  <strong>
                                                    {item.newVehicleNumber ||
                                                      "—"}
                                                  </strong>
                                                </div>
                                                <div>
                                                  <span>Source</span>
                                                  <strong>
                                                    {item.replacementSource ||
                                                      "—"}
                                                  </strong>
                                                </div>
                                                <div>
                                                  <span>Reason</span>
                                                  <strong>
                                                    {item.reason || "—"}
                                                  </strong>
                                                </div>
                                              </div>
                                            ))}
                                        </div>
                                      )}

                                      {/* CONFIRMED DETAILS */}

                                      <VehicleSectionTitle
                                        icon={<Building2 size={15} />}
                                        title="Confirmed Requirement"
                                        type="tracking"
                                      />

                                      <div className="tracking-requirement-summary">
                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Vehicle Type
                                          </span>
                                          <div className="tracking-summary-value">
                                            <Truck size={15} />
                                            <strong>
                                              {requirement?.vehicleType || "—"}
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Configuration
                                          </span>
                                          <div className="tracking-summary-value">
                                            <Truck size={15} />
                                            <strong>
                                              {requirement?.configuration ||
                                                "—"}
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Confirmed Transporter
                                          </span>
                                          <div className="tracking-summary-value">
                                            <Building2 size={15} />
                                            <strong>
                                              {quotation?.transporter || "—"}
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Latest Status
                                          </span>
                                          <div className="tracking-summary-value">
                                            <Navigation size={15} />
                                            <strong>
                                              {latest?.status || "Idle"}
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Latest Location
                                          </span>
                                          <div className="tracking-summary-value">
                                            <MapPin size={15} />
                                            <strong>
                                              {latest?.currentLocation || "—"}
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Current Day
                                          </span>
                                          <div className="tracking-summary-value">
                                            <CalendarDays size={15} />
                                            <strong>
                                              {latest?.day
                                                ? `Day ${latest.day}`
                                                : "No movement update"}
                                            </strong>
                                          </div>
                                        </div>
                                      </div>

                                      {/* MOVEMENT DETAILS */}

                                      <VehicleSectionTitle
                                        icon={<Navigation size={15} />}
                                        title="Movement Details"
                                        type="tracking"
                                      />

                                      <div className="tracking-requirement-summary">
                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Movement Date
                                          </span>
                                          <div className="tracking-summary-value">
                                            <CalendarDays size={15} />
                                            <strong>
                                              {latest?.date
                                                ? formatDateForInput(
                                                    latest.date,
                                                  )
                                                : "—"}
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Movement Day
                                          </span>
                                          <div className="tracking-summary-value">
                                            <Clock3 size={15} />
                                            <strong>
                                              {latest?.day
                                                ? `Day ${latest.day}`
                                                : "—"}
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Yesterday Location
                                          </span>
                                          <div className="tracking-summary-value">
                                            <MapPin size={15} />
                                            <strong>
                                              {latest?.yesterdayLocation || "—"}
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Current Location
                                          </span>
                                          <div className="tracking-summary-value">
                                            <MapPin size={15} />
                                            <strong>
                                              {latest?.currentLocation || "—"}
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Yesterday KM
                                          </span>
                                          <div className="tracking-summary-value">
                                            <Gauge size={15} />
                                            <strong>
                                              {latest?.yesterdayKm ?? 0} KM
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Today KM
                                          </span>
                                          <div className="tracking-summary-value">
                                            <Gauge size={15} />
                                            <strong>
                                              {latest?.todayKm ?? 0} KM
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Running KM
                                          </span>
                                          <div className="tracking-summary-value">
                                            <Route size={15} />
                                            <strong>
                                              {latest?.runningKm ?? 0} KM
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Speed
                                          </span>
                                          <div className="tracking-summary-value">
                                            <Gauge size={15} />
                                            <strong>
                                              {latest?.speed ?? 0} KM/H
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Movement Status
                                          </span>
                                          <div className="tracking-summary-value">
                                            <Navigation size={15} />
                                            <strong>
                                              {latest?.status || "Idle"}
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Updated By
                                          </span>
                                          <div className="tracking-summary-value">
                                            <UserRound size={15} />
                                            <strong>
                                              {latest?.updatedBy || "—"}
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Latitude
                                          </span>
                                          <div className="tracking-summary-value">
                                            <MapPin size={15} />
                                            <strong>
                                              {latest?.latitude ?? "—"}
                                            </strong>
                                          </div>
                                        </div>

                                        <span
                                          className="tracking-summary-divider"
                                          aria-hidden="true"
                                        />

                                        <div className="tracking-summary-item">
                                          <span className="tracking-summary-label">
                                            Longitude
                                          </span>
                                          <div className="tracking-summary-value">
                                            <MapPin size={15} />
                                            <strong>
                                              {latest?.longitude ?? "—"}
                                            </strong>
                                          </div>
                                        </div>
                                      </div>

                                      {latest?.remarks && (
                                        <div className="tracking-route-note">
                                          <MessageSquareText size={15} />
                                          <div>
                                            <span>Latest Movement Remarks</span>
                                            <strong>{latest.remarks}</strong>
                                          </div>
                                        </div>
                                      )}

                                      {/* DRIVER / ESCORT / SUPERVISOR - SINGLE ROW */}
                                      <div className="tracking-personnel-row">
                                        <SupportCard
                                          title="Driver Details"
                                          subtitle="Vehicle and driver information"
                                          icon={<UserRound size={15} />}
                                          className="driver"
                                        >
                                          <AllocatedField
                                            label="Vehicle Number"
                                            icon={<Truck size={15} />}
                                            value={allocation.vehicleNumber}
                                            onChange={(value) =>
                                              handleAllocatedVehicleChange(
                                                allocation.allocationId,
                                                "root",
                                                "vehicleNumber",
                                                value,
                                              )
                                            }
                                          />

                                          <AllocatedField
                                            label="Driver Name"
                                            icon={<UserRound size={15} />}
                                            value={allocation?.driver?.name}
                                            onChange={(value) =>
                                              handleAllocatedVehicleChange(
                                                allocation.allocationId,
                                                "driver",
                                                "name",
                                                value,
                                              )
                                            }
                                          />

                                          <AllocatedField
                                            label="Driver Contact Number"
                                            icon={<UserRound size={15} />}
                                            value={
                                              allocation?.driver?.contactNumber
                                            }
                                            onChange={(value) =>
                                              handleAllocatedVehicleChange(
                                                allocation.allocationId,
                                                "driver",
                                                "contactNumber",
                                                value,
                                              )
                                            }
                                          />
                                        </SupportCard>

                                        <SupportCard
                                          title="Escort Details"
                                          subtitle="Vehicle-specific escort information"
                                          icon={<Truck size={15} />}
                                          className="escort"
                                        >
                                          <AllocatedField
                                            label="Escort Vehicle Number"
                                            icon={<Truck size={15} />}
                                            value={
                                              allocation?.escort?.vehicleNumber
                                            }
                                            onChange={(value) =>
                                              handleAllocatedVehicleChange(
                                                allocation.allocationId,
                                                "escort",
                                                "vehicleNumber",
                                                value,
                                              )
                                            }
                                          />

                                          <AllocatedField
                                            label="Escort Name"
                                            icon={<UserRound size={15} />}
                                            value={allocation?.escort?.name}
                                            onChange={(value) =>
                                              handleAllocatedVehicleChange(
                                                allocation.allocationId,
                                                "escort",
                                                "name",
                                                value,
                                              )
                                            }
                                          />

                                          <AllocatedField
                                            label="Escort Contact"
                                            icon={<UserRound size={15} />}
                                            value={
                                              allocation?.escort?.contactNumber
                                            }
                                            onChange={(value) =>
                                              handleAllocatedVehicleChange(
                                                allocation.allocationId,
                                                "escort",
                                                "contactNumber",
                                                value,
                                              )
                                            }
                                          />
                                        </SupportCard>

                                        <SupportCard
                                          title="Supervisor Details"
                                          subtitle="Vehicle-specific supervisor information"
                                          icon={<UserRound size={15} />}
                                          className="supervisor"
                                        >
                                          <AllocatedField
                                            label="Supervisor Name"
                                            icon={<UserRound size={15} />}
                                            value={allocation?.supervisor?.name}
                                            onChange={(value) =>
                                              handleAllocatedVehicleChange(
                                                allocation.allocationId,
                                                "supervisor",
                                                "name",
                                                value,
                                              )
                                            }
                                          />

                                          <AllocatedField
                                            label="Supervisor Contact"
                                            icon={<UserRound size={15} />}
                                            value={
                                              allocation?.supervisor
                                                ?.contactNumber
                                            }
                                            onChange={(value) =>
                                              handleAllocatedVehicleChange(
                                                allocation.allocationId,
                                                "supervisor",
                                                "contactNumber",
                                                value,
                                              )
                                            }
                                          />
                                        </SupportCard>
                                      </div>

                                      {/* LOADING + UNLOADING - SIDE BY SIDE */}
                                      <div className="tracking-operation-row">
                                        <section className="tracking-operation-card loading">
                                          <div className="tracking-operation-card-header">
                                            <div className="tracking-operation-card-icon">
                                              <Truck size={17} />
                                            </div>
                                            <div>
                                              <strong>Loading Details</strong>
                                              <span>
                                                Loading point and dispatch
                                                information
                                              </span>
                                            </div>
                                          </div>

                                          <div className="tracking-operation-card-grid">
                                            <AllocatedSelect
                                              label="Loading Status"
                                              icon={<Truck size={15} />}
                                              value={
                                                allocation?.loading?.status ||
                                                "Pending"
                                              }
                                              options={[
                                                "Pending",
                                                "At Loading Point",
                                                "Loading",
                                                "Loaded",
                                                "Departed",
                                              ]}
                                              onChange={(value) =>
                                                handleAllocatedVehicleChange(
                                                  allocation.allocationId,
                                                  "loading",
                                                  "status",
                                                  value,
                                                )
                                              }
                                            />

                                            <AllocatedField
                                              label="Point In Date"
                                              type="date"
                                              icon={<CalendarDays size={15} />}
                                              value={formatDateForInput(
                                                allocation?.loading
                                                  ?.pointInDate,
                                              )}
                                              onChange={(value) =>
                                                handleAllocatedVehicleChange(
                                                  allocation.allocationId,
                                                  "loading",
                                                  "pointInDate",
                                                  value,
                                                )
                                              }
                                            />

                                            <AllocatedField
                                              label="Loading Date"
                                              type="date"
                                              icon={<CalendarDays size={15} />}
                                              value={formatDateForInput(
                                                allocation?.loading
                                                  ?.loadingDate,
                                              )}
                                              onChange={(value) =>
                                                handleAllocatedVehicleChange(
                                                  allocation.allocationId,
                                                  "loading",
                                                  "loadingDate",
                                                  value,
                                                )
                                              }
                                            />

                                            <AllocatedField
                                              label="Point Out Date"
                                              type="date"
                                              icon={<CalendarDays size={15} />}
                                              value={formatDateForInput(
                                                allocation?.loading
                                                  ?.pointOutDate,
                                              )}
                                              onChange={(value) =>
                                                handleAllocatedVehicleChange(
                                                  allocation.allocationId,
                                                  "loading",
                                                  "pointOutDate",
                                                  value,
                                                )
                                              }
                                            />

                                            <AllocatedField
                                              label="Halting Days"
                                              type="number"
                                              min="0"
                                              icon={<Clock3 size={15} />}
                                              value={
                                                allocation?.loading
                                                  ?.haltingDays ?? ""
                                              }
                                              onChange={(value) =>
                                                handleAllocatedVehicleChange(
                                                  allocation.allocationId,
                                                  "loading",
                                                  "haltingDays",
                                                  value,
                                                )
                                              }
                                            />

                                            <AllocatedField
                                              label="Loading Remarks"
                                              icon={
                                                <MessageSquareText size={15} />
                                              }
                                              value={
                                                allocation?.loading?.remarks
                                              }
                                              onChange={(value) =>
                                                handleAllocatedVehicleChange(
                                                  allocation.allocationId,
                                                  "loading",
                                                  "remarks",
                                                  value,
                                                )
                                              }
                                            />
                                          </div>
                                        </section>

                                        <section className="tracking-operation-card unloading">
                                          <div className="tracking-operation-card-header">
                                            <div className="tracking-operation-card-icon">
                                              <PackageCheck size={17} />
                                            </div>
                                            <div>
                                              <strong>Unloading Details</strong>
                                              <span>
                                                Delivery point and unloading
                                                information
                                              </span>
                                            </div>
                                          </div>

                                          <div className="tracking-operation-card-grid">
                                            <AllocatedSelect
                                              label="Unloading Status"
                                              icon={<PackageCheck size={15} />}
                                              value={
                                                allocation?.unloading?.status ||
                                                "Pending"
                                              }
                                              options={[
                                                "Pending",
                                                "At Unloading Point",
                                                "Unloading",
                                                "Unloaded",
                                                "Completed",
                                              ]}
                                              onChange={(value) =>
                                                handleAllocatedVehicleChange(
                                                  allocation.allocationId,
                                                  "unloading",
                                                  "status",
                                                  value,
                                                )
                                              }
                                            />

                                            <AllocatedField
                                              label="Point In Date"
                                              type="date"
                                              icon={<CalendarDays size={15} />}
                                              value={formatDateForInput(
                                                allocation?.unloading
                                                  ?.pointInDate,
                                              )}
                                              onChange={(value) =>
                                                handleAllocatedVehicleChange(
                                                  allocation.allocationId,
                                                  "unloading",
                                                  "pointInDate",
                                                  value,
                                                )
                                              }
                                            />

                                            <AllocatedField
                                              label="Unloading Date"
                                              type="date"
                                              icon={<CalendarDays size={15} />}
                                              value={formatDateForInput(
                                                allocation?.unloading
                                                  ?.unloadingDate,
                                              )}
                                              onChange={(value) =>
                                                handleAllocatedVehicleChange(
                                                  allocation.allocationId,
                                                  "unloading",
                                                  "unloadingDate",
                                                  value,
                                                )
                                              }
                                            />

                                            <AllocatedField
                                              label="Point Out Date"
                                              type="date"
                                              icon={<CalendarDays size={15} />}
                                              value={formatDateForInput(
                                                allocation?.unloading
                                                  ?.pointOutDate,
                                              )}
                                              onChange={(value) =>
                                                handleAllocatedVehicleChange(
                                                  allocation.allocationId,
                                                  "unloading",
                                                  "pointOutDate",
                                                  value,
                                                )
                                              }
                                            />

                                            <AllocatedField
                                              label="Halting Days"
                                              type="number"
                                              min="0"
                                              icon={<Clock3 size={15} />}
                                              value={
                                                allocation?.unloading
                                                  ?.haltingDays ?? ""
                                              }
                                              onChange={(value) =>
                                                handleAllocatedVehicleChange(
                                                  allocation.allocationId,
                                                  "unloading",
                                                  "haltingDays",
                                                  value,
                                                )
                                              }
                                            />

                                            <AllocatedField
                                              label="Unloading Remarks"
                                              icon={
                                                <MessageSquareText size={15} />
                                              }
                                              value={
                                                allocation?.unloading?.remarks
                                              }
                                              onChange={(value) =>
                                                handleAllocatedVehicleChange(
                                                  allocation.allocationId,
                                                  "unloading",
                                                  "remarks",
                                                  value,
                                                )
                                              }
                                            />
                                          </div>
                                        </section>
                                      </div>

                                      <div className="tracking-update-person-field">
                                        <AllocatedField
                                          label="Last Updated By *"
                                          icon={<UserRound size={15} />}
                                          value={allocation.lastUpdatedBy || ""}
                                          onChange={(value) =>
                                            handleAllocatedVehicleChange(
                                              allocation.allocationId,
                                              "root",
                                              "lastUpdatedBy",
                                              value,
                                            )
                                          }
                                        />
                                      </div>

                                      <div className="tracking-form-footer tracking-vehicle-modal-footer">
                                        <div className="tracking-vehicle-modal-footer-note">
                                          Changes are saved for this vehicle
                                          only.
                                        </div>

                                        <button
                                          type="button"
                                          className="tracking-form-save"
                                          disabled={saving || !canEdit}
                                          onClick={() =>
                                            handleUpdateAllocation(allocation)
                                          }
                                        >
                                          <Save size={15} />

                                          <span>
                                            {saving
                                              ? "Saving..."
                                              : "Save Vehicle Details"}
                                          </span>
                                        </button>
                                      </div>

                                      {/* DAILY TRACKING */}

                                      {trackingForm && (
                                        <div
                                          className="tracking-movement-modal-overlay"
                                          role="dialog"
                                          aria-modal="true"
                                          aria-label={`Add movement for ${allocation.vehicleNumber || "vehicle"}`}
                                          onMouseDown={(event) => {
                                            if (
                                              event.target ===
                                              event.currentTarget
                                            ) {
                                              closeTrackingForm(
                                                allocation.allocationId,
                                              );
                                            }
                                          }}
                                        >
                                          <div className="tracking-movement-modal">
                                            <div className="tracking-movement-modal-head">
                                              <div>
                                                <span className="tracking-movement-modal-kicker">
                                                  DAILY TRACKING
                                                </span>
                                                <h3>Add Movement</h3>
                                                <p>
                                                  {allocation.vehicleNumber ||
                                                    "Vehicle"}{" "}
                                                  · Update today’s movement
                                                  information.
                                                </p>
                                              </div>
                                              <button
                                                type="button"
                                                className="tracking-movement-modal-close"
                                                disabled={saving}
                                                onClick={() =>
                                                  closeTrackingForm(
                                                    allocation.allocationId,
                                                  )
                                                }
                                                aria-label="Close movement modal"
                                              >
                                                ×
                                              </button>
                                            </div>
                                            <div className="tracking-movement-modal-body">
                                              <VehicleSectionTitle
                                                icon={<Navigation size={15} />}
                                                title="Daily Movement"
                                                type="tracking"
                                              />

                                              <div className="tracking-vehicle-entry-grid tracking-driver-data-grid tracking-movement-grid">
                                                <FormField
                                                  label="Date"
                                                  type="date"
                                                  icon={
                                                    <CalendarDays size={15} />
                                                  }
                                                  name="date"
                                                  value={trackingForm.date}
                                                  onChange={(event) =>
                                                    handleTrackingChange(
                                                      allocation.allocationId,
                                                      event,
                                                    )
                                                  }
                                                />

                                                <FormField
                                                  label="Day"
                                                  type="number"
                                                  min="1"
                                                  icon={
                                                    <CalendarDays size={15} />
                                                  }
                                                  name="day"
                                                  value={trackingForm.day}
                                                  onChange={(event) =>
                                                    handleTrackingChange(
                                                      allocation.allocationId,
                                                      event,
                                                    )
                                                  }
                                                />

                                                <FormField
                                                  label="Yesterday KM"
                                                  type="number"
                                                  min="0"
                                                  icon={<Gauge size={15} />}
                                                  name="yesterdayKm"
                                                  value={
                                                    trackingForm.yesterdayKm
                                                  }
                                                  onChange={(event) =>
                                                    handleTrackingChange(
                                                      allocation.allocationId,
                                                      event,
                                                    )
                                                  }
                                                />

                                                <FormField
                                                  label="Today KM"
                                                  type="number"
                                                  min="0"
                                                  icon={<Gauge size={15} />}
                                                  name="todayKm"
                                                  value={trackingForm.todayKm}
                                                  onChange={(event) =>
                                                    handleTrackingChange(
                                                      allocation.allocationId,
                                                      event,
                                                    )
                                                  }
                                                />

                                                <FormField
                                                  label="Running KM"
                                                  readOnly
                                                  icon={<Gauge size={15} />}
                                                  value={Math.max(
                                                    numberValue(
                                                      trackingForm.todayKm,
                                                      0,
                                                    ) -
                                                      numberValue(
                                                        trackingForm.yesterdayKm,
                                                        0,
                                                      ),
                                                    0,
                                                  )}
                                                />

                                                <FormField
                                                  label="Yesterday Location"
                                                  icon={<MapPin size={15} />}
                                                  name="yesterdayLocation"
                                                  value={
                                                    trackingForm.yesterdayLocation
                                                  }
                                                  onChange={(event) =>
                                                    handleTrackingChange(
                                                      allocation.allocationId,
                                                      event,
                                                    )
                                                  }
                                                />

                                                <FormField
                                                  label="Current Location"
                                                  required
                                                  icon={<MapPin size={15} />}
                                                  name="currentLocation"
                                                  value={
                                                    trackingForm.currentLocation
                                                  }
                                                  onChange={(event) =>
                                                    handleTrackingChange(
                                                      allocation.allocationId,
                                                      event,
                                                    )
                                                  }
                                                />

                                                <NormalSelect
                                                  label="Movement Status"
                                                  icon={
                                                    <Navigation size={15} />
                                                  }
                                                  name="status"
                                                  value={trackingForm.status}
                                                  onChange={(event) =>
                                                    handleTrackingChange(
                                                      allocation.allocationId,
                                                      event,
                                                    )
                                                  }
                                                  options={[
                                                    "Moving",
                                                    "Idle",
                                                    "Stopped",
                                                    "Breakdown",
                                                    "Reached",
                                                  ]}
                                                />

                                                <FormField
                                                  label="Updated By"
                                                  icon={<UserRound size={15} />}
                                                  name="updatedBy"
                                                  value={trackingForm.updatedBy}
                                                  onChange={(event) =>
                                                    handleTrackingChange(
                                                      allocation.allocationId,
                                                      event,
                                                    )
                                                  }
                                                />

                                                <FormField
                                                  label="Remarks"
                                                  icon={
                                                    <MessageSquareText
                                                      size={15}
                                                    />
                                                  }
                                                  name="remarks"
                                                  value={trackingForm.remarks}
                                                  onChange={(event) =>
                                                    handleTrackingChange(
                                                      allocation.allocationId,
                                                      event,
                                                    )
                                                  }
                                                />
                                              </div>

                                              <div className="tracking-form-footer">
                                                <div />

                                                <div className="tracking-form-footer-actions">
                                                  <button
                                                    type="button"
                                                    className="tracking-form-cancel"
                                                    disabled={saving}
                                                    onClick={() =>
                                                      closeTrackingForm(
                                                        allocation.allocationId,
                                                      )
                                                    }
                                                  >
                                                    Cancel
                                                  </button>

                                                  <button
                                                    type="button"
                                                    className="tracking-form-save"
                                                    disabled={saving || !canEdit}
                                                    onClick={() =>
                                                      handleAddTracking(
                                                        allocation,
                                                      )
                                                    }
                                                  >
                                                    <Save size={15} />

                                                    <span>
                                                      {saving
                                                        ? "Saving..."
                                                        : "Save Movement"}
                                                    </span>
                                                  </button>
                                                </div>
                                              </div>
                                            </div>
                                          </div>
                                        </div>
                                      )}

                                      {/* HISTORY */}

                                      {safeArray(allocation.dailyTracking)
                                        .length > 0 && (
                                        <>
                                          <VehicleSectionTitle
                                            icon={<Clock3 size={15} />}
                                            title="Movement History"
                                            type="tracking"
                                          />

                                          <div className="tracking-route-location-list">
                                            {safeArray(allocation.dailyTracking)
                                              .slice()
                                              .reverse()
                                              .map(
                                                (tracking, trackingIndex) => (
                                                  <div
                                                    key={
                                                      tracking.trackingId ||
                                                      trackingIndex
                                                    }
                                                    className="tracking-route-location-row"
                                                  >
                                                    <span className="tracking-route-location-number">
                                                      {tracking.day ||
                                                        trackingIndex + 1}
                                                    </span>

                                                    <div className="tracking-route-location-input">
                                                      <MapPin size={14} />

                                                      <span>
                                                        {tracking.currentLocation ||
                                                          "—"}{" "}
                                                        •{" "}
                                                        {tracking.runningKm ??
                                                          0}{" "}
                                                        KM •{" "}
                                                        {tracking.status ||
                                                          "Idle"}
                                                      </span>
                                                    </div>
                                                  </div>
                                                ),
                                              )}
                                          </div>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </article>
                          );
                        })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            </>
          )}
        </>
      )}
      <TrackingReplacementModal
        form={replacementForm}
        saving={saving}
        onChange={handleReplacementChange}
        onClose={closeReplacementForm}
        onSave={handleTrackingReplacement}
      />
    </main>
  );
};

/* =========================================================
   CARD HEADER
========================================================= */

const CardHeader = ({ icon, iconClass, title, subtitle, children }) => (
  <div className="tracking-form-card-header">
    <div className={`tracking-form-card-icon ${iconClass}`}>{icon}</div>

    <div>
      <h2>{title}</h2>

      <p>{subtitle}</p>
    </div>

    {children}
  </div>
);

/* =========================================================
   SUPPORT CARD
========================================================= */

const SupportCard = ({ title, subtitle, icon, className, children }) => (
  <div className={`tracking-trip-support-card ${className}`}>
    <div className="tracking-trip-support-heading">
      {icon}

      <div>
        <strong>{title}</strong>

        <span>{subtitle}</span>
      </div>
    </div>

    <div className="tracking-support-fields">{children}</div>
  </div>
);

/* =========================================================
   NORMAL FIELD
========================================================= */

const FormField = ({
  label,
  icon,
  type = "text",
  name,
  value,
  onChange,
  placeholder,
  min,
  step,
  readOnly = false,
  required = false,
}) => (
  <div className="tracking-form-field">
    <label>
      {label}

      {required && <span>*</span>}
    </label>

    <div
      className={`tracking-form-control ${
        readOnly ? "tracking-readonly-control" : ""
      }`}
    >
      {icon}

      <input
        type={type}
        name={name}
        value={value ?? ""}
        onChange={onChange}
        placeholder={placeholder}
        min={min}
        step={step}
        readOnly={readOnly}
        required={required}
      />
    </div>
  </div>
);

/* =========================================================
   NORMAL SELECT
========================================================= */

const NormalSelect = ({ label, icon, name, value, onChange, options = [] }) => (
  <div className="tracking-form-field">
    <label>{label}</label>

    <div className="tracking-form-control">
      {icon}

      <select name={name} value={value || options[0] || ""} onChange={onChange}>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  </div>
);

/* =========================================================
   ALLOCATED VEHICLE FIELD
========================================================= */

const AllocatedField = ({
  label,
  icon,
  type = "text",
  value,
  onChange,
  min,
}) => (
  <div className="tracking-form-field">
    <label>{label}</label>

    <div className="tracking-form-control">
      {icon}

      <input
        type={type}
        min={min}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  </div>
);

/* =========================================================
   ALLOCATED VEHICLE SELECT
========================================================= */

const AllocatedSelect = ({ label, icon, value, options = [], onChange }) => (
  <div className="tracking-form-field">
    <label>{label}</label>

    <div className="tracking-form-control">
      {icon}

      <select
        value={value || options[0] || ""}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  </div>
);

/* =========================================================
   VEHICLE SECTION TITLE
========================================================= */

const TrackingReplacementModal = ({
  form,
  saving,
  onChange,
  onClose,
  onSave,
}) => {
  if (!form) {
    return null;
  }

  return (
    <div
      className="tracking-replacement-modal-overlay"
      role="dialog"
      aria-modal="true"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="tracking-replacement-modal">
        <div className="tracking-replacement-modal-head">
          <div>
            <span>TRACKING VEHICLE REPLACEMENT</span>
            <h3>Replace Current Vehicle</h3>
            <p>{form.oldVehicleNumber} → New Vehicle</p>
          </div>

          <button type="button" disabled={saving} onClick={onClose}>
            ×
          </button>
        </div>

        <div className="tracking-replacement-modal-body">
          <label>
            <span>Current Vehicle</span>
            <input value={form.oldVehicleNumber} readOnly />
          </label>

          <label>
            <span>New Vehicle Number *</span>
            <input
              value={form.newVehicleNumber}
              onChange={(event) =>
                onChange("newVehicleNumber", event.target.value)
              }
              placeholder="Enter new vehicle number"
            />
          </label>

          <label>
            <span>Driver Name</span>
            <input
              value={form.driverName}
              onChange={(event) => onChange("driverName", event.target.value)}
              placeholder="Driver name"
            />
          </label>

          <label>
            <span>Driver Contact</span>
            <input
              value={form.driverContactNumber}
              onChange={(event) =>
                onChange("driverContactNumber", event.target.value)
              }
              placeholder="Contact number"
            />
          </label>

          <label>
            <span>Reason *</span>
            <input
              value={form.reason}
              onChange={(event) => onChange("reason", event.target.value)}
              placeholder="Breakdown / unavailable / other"
            />
          </label>

          <label>
            <span>Replaced By *</span>
            <input
              value={form.replacedBy}
              onChange={(event) => onChange("replacedBy", event.target.value)}
              placeholder="Name of person replacing the vehicle"
            />
          </label>

          <label className="tracking-replacement-full">
            <span>Remarks</span>
            <textarea
              value={form.remarks}
              onChange={(event) => onChange("remarks", event.target.value)}
              placeholder="Optional remarks"
            />
          </label>
        </div>

        <div className="tracking-replacement-modal-footer">
          <button
            type="button"
            className="tracking-form-cancel"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </button>

          <button
            type="button"
            className="tracking-form-save"
            disabled={saving}
            onClick={onSave}
          >
            {saving ? "Replacing..." : "Replace Vehicle"}
          </button>
        </div>
      </div>
    </div>
  );
};

const VehicleSectionTitle = ({ icon, title, type }) => (
  <div className={`tracking-vehicle-subsection-title ${type}`}>
    <span>{icon}</span>

    <strong>{title}</strong>
  </div>
);

export default AllocateVehicle;

/* Vehicle allocation history — component and scoped styles kept in this file. */
const VehicleAllocationHistory = (() => {
  const list = (value) => (Array.isArray(value) ? value : []);
  const text = (value) => (value == null || value === "" ? "—" : String(value));
  const lower = (value) => String(value || "").toLowerCase();
  const isPrevious = (vehicle) => lower(vehicle?.vehicleStatus) === "replaced";
  const money = (value) =>
    value == null || value === "" || !Number.isFinite(Number(value))
      ? "—"
      : `₹${Number(value).toLocaleString("en-IN")}`;
  const timestamp = (value) => {
    if (!value) return "Date not recorded";
    const d = new Date(value);
    return Number.isNaN(d.getTime())
      ? "Date not recorded"
      : d.toLocaleString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
  };
  const stateClass = (status) =>
    ["approved", "pending", "rejected"].includes(lower(status))
      ? lower(status)
      : "neutral";
  function Pair({ label, children }) {
    return (
      <div className="vah-pair">
        <span>{label}</span>
        <strong>{children || "—"}</strong>
      </div>
    );
  }

  return function VehicleAllocationHistory({ order, showAmounts = true }) {
    const [tab, setTab] = useState("current");
    const [collapsedTransportBatches, setCollapsedTransportBatches] = useState({});
    const vehicles = list(order?.allocatedVehicles);
    const previous = vehicles.filter(isPrevious);
    const quotes = list(order?.trafficQuotations);
    const requests = list(order?.transportReplacementRequests);
    const current = list(order?.vehicleConfirmations)
      .filter((confirmation) => lower(confirmation.status) === "approved")
      .map((confirmation) => ({
        confirmation,
        quote: quotes.find((q) => q.quotationId === confirmation.quotationId),
        assigned: vehicles.filter(
          (v) =>
            !isPrevious(v) &&
            v.confirmationId === confirmation.confirmationId &&
            v.quotationId === confirmation.quotationId,
        ),
      }))
      .filter((row) => row.quote);
    const batchRows = groupConfirmedRequirements(order, getConfirmedRequirementData(order));
    const labels = new Map(batchRows.filter(row => row.batchHeading).map(row => [row.batchKey, row.batchHeading.label]));
    const groups = new Map();
    current.forEach(row => {
      const matches = batchRows.filter(item => item.confirmation.confirmationId === row.confirmation.confirmationId);
      const keys = new Set(matches.map(item => item.batchKey).filter(Boolean));
      const key = labels.size ? (keys.size === 1 ? [...keys][0] : "legacy-unassigned") : "all";
      if (!groups.has(key)) groups.set(key, { key, label: labels.get(key) || (labels.size ? "Unassigned / legacy requests" : "Current transport"), rows: [] });
      groups.get(key).rows.push(row);
    });
    const batchOrder = [...labels.keys(), "legacy-unassigned", "all"];
    const transportGroups = [...groups.values()].sort((a,b) => batchOrder.indexOf(a.key) - batchOrder.indexOf(b.key));
    const byId = (id) =>
      id ? vehicles.find((v) => v.allocationId === id) : null;
    const quoteFor = (vehicle) =>
      quotes.find((q) => q.quotationId === vehicle.quotationId);
    if (!current.length && !previous.length) return null;
    return (
      <section
        className={`vah${isCraneOrder(order) ? " vah-crane" : ""}`}
        aria-label="Vehicle change history"
      >
        <div className="vah-head">
          <div><h3>Transport &amp; vehicles</h3><p>Current transport details and previous history.</p></div>
          <span className="vah-total">{previous.length} previous vehicle{previous.length === 1 ? "" : "s"}</span>
        </div>
        <div className="vah-tabs" role="group" aria-label="History view">
          <button
            type="button"
            aria-pressed={tab === "current"}
            onClick={() => setTab("current")}
          >
            Current transport <span>{current.length}</span>
          </button>
          <button
            type="button"
            aria-pressed={tab === "history"}
            onClick={() => setTab("history")}
          >
            History <span>{previous.length}</span>
          </button>
        </div>
        <div
          className={`vah-content ${tab === "current" ? "vah-current-grid" : ""}`}
          key={`${order?._id || order?.tripId || ""}-${tab}`}
        >
          {tab === "current" && !isCraneOrder(order) && (
            current.length ? transportGroups.map(batch => {
              const key = JSON.stringify([order?._id || order?.tripId, batch.key]);
              const collapsed = Boolean(collapsedTransportBatches[key]);
              return <section className="tracking-live-batch vah-transport-batch" key={key}>
                <button type="button" className="tracking-live-batch-heading" aria-expanded={!collapsed} onClick={() => setCollapsedTransportBatches(prev => ({ ...prev, [key]: !prev[key] }))}>
                  <strong>{collapsed ? <ChevronRight size={16}/> : <ChevronDown size={16}/>} {batch.label}</strong><span>{batch.rows.length} approved requirements</span>
                </button>
                {!collapsed && <div className="vah-transport-table-wrap"><table className="vah-transport-table">
                  <thead><tr><th>#</th><th>Transporter</th><th>Approved quantity</th><th>Assigned</th><th>Awaiting allocation</th><th>Vehicle number</th>{showAmounts && <th>Amount / vehicle</th>}</tr></thead>
                  <tbody>{batch.rows.map(({ confirmation, quote, assigned }, index) => {
                    const unlimited = lower(quote.quantity) === "multiple";
                    const quantity = Number(quote.quantity);
                    const pending = !unlimited && Number.isFinite(quantity) ? Math.max(0, quantity - assigned.length) : null;
                    const request = requests.find(r => lower(r.status) === "pending" && r.currentConfirmationId === confirmation.confirmationId);
                    return <tr key={confirmation.confirmationId}><td>{index + 1}</td><td><strong>{text(quote.transporter)}</strong>{request && <p className="vah-note vah-pending-note">Transporter change awaiting approval.</p>}</td><td>{unlimited ? "Multiple" : text(quote.quantity)}</td><td>{assigned.length}</td><td>{pending === null ? "As needed" : pending}</td><td>{assigned.length ? assigned.map(vehicle => <span className="vah-vehicle-chip" key={vehicle.allocationId}>{text(vehicle.vehicleNumber)}</span>) : <span className="vah-awaiting">Not assigned</span>}</td>{showAmounts && <td>{money(quote.amount)}</td>}</tr>;
                  })}</tbody>
                </table></div>}
              </section>;
            }) : <p className="vah-empty">No current approved transporter.</p>
          )}
          {tab === "current" && isCraneOrder(order) &&
            (current.length ? (
              current.map(({ confirmation, quote, assigned }) => {
                const unlimited =
                  String(quote.quantity).toLowerCase() === "multiple";
                const quantity = Number(quote.quantity);
                const pending =
                  !unlimited && Number.isFinite(quantity)
                    ? Math.max(0, quantity - assigned.length)
                    : null;
                const request = requests.find(
                  (r) =>
                    lower(r.status) === "pending" &&
                    r.currentConfirmationId === confirmation.confirmationId,
                );
                return (
                  <article
                    className="vah-current"
                    key={confirmation.confirmationId}
                  >
                    {isCraneOrder(order) ? (
                      <>
                        <div className="vah-crane-summary">
                          <div className="vah-crane-title">
                            <span className="vah-crane-icon" aria-hidden="true">
                              <Truck size={17} />
                            </span>
                            <strong>
                              {!quote.transporter ||
                              lower(quote.transporter) === "multiple"
                                ? "Crane vehicles"
                                : text(quote.transporter)}
                            </strong>
                          </div>
                          <div className="vah-crane-count">
                            <strong>{assigned.length}</strong>
                            <span>allocated</span>
                          </div>
                        </div>
                        <div
                          className="vah-crane-vehicles"
                          aria-label="Allocated vehicle numbers"
                        >
                          {assigned.length ? (
                            assigned.map((vehicle) => (
                              <span
                                className="vah-crane-number"
                                key={vehicle.allocationId}
                              >
                                {text(vehicle.vehicleNumber)}
                              </span>
                            ))
                          ) : (
                            <span className="vah-crane-empty">
                              No vehicles allocated yet.
                            </span>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="vah-current-head">
                          <strong>{text(quote.transporter)}</strong>
                        </div>
                        <div className="vah-current-body">
                          <Pair label="Approved quantity">
                            {unlimited ? "Multiple" : text(quote.quantity)}
                          </Pair>
                          <Pair label="Assigned">
                            {String(assigned.length)}
                          </Pair>
                          <Pair label="Awaiting allocation">
                            {pending === null ? "As needed" : String(pending)}
                          </Pair>
                          <div className="vah-pair vah-card-vehicles">
                            <span>Vehicle number</span>
                            <div className="vah-current-vehicles">
                              {assigned.length ? (
                                assigned.map((vehicle) => (
                                  <span
                                    className="vah-vehicle-chip"
                                    key={vehicle.allocationId}
                                  >
                                    {text(vehicle.vehicleNumber)}
                                  </span>
                                ))
                              ) : (
                                <strong className="vah-awaiting">
                                  Not assigned
                                </strong>
                              )}
                            </div>
                          </div>
                          {showAmounts && (
                            <Pair label="Amount / vehicle">
                              {money(quote.amount)}
                            </Pair>
                          )}
                        </div>
                      </>
                    )}
                    {request && (
                      <p className="vah-note vah-pending-note">
                        Transporter change awaiting approval.
                      </p>
                    )}
                  </article>
                );
              })
            ) : (
              <p className="vah-empty">No current approved transporter.</p>
            ))}
          {tab === "history" && (
            <h4 className="vah-section-title">
              Previous vehicle records · {previous.length}
            </h4>
          )}
          {tab === "history" &&
            (previous.length ? (
              previous.map((vehicle, index) => {
                const quote = quoteFor(vehicle);
                const next = byId(vehicle.replacedByAllocationId);
                const request = requests.find(
                  (r) => r.requestId === vehicle.transportReplacementRequestId,
                );
                const tracking = list(vehicle.dailyTracking);
                return (
                  <details
                    className="vah-entry"
                    key={vehicle.allocationId || index}
                  >
                    <summary>
                      <div className="vah-record-body">
                        <Pair label="Previous vehicle">
                          <span className="vah-old-number">
                            {text(vehicle.vehicleNumber)}
                          </span>
                        </Pair>
                        <Pair label="Replaced with">
                          {next?.vehicleNumber ||
                            (request?.status === "Approved"
                              ? "Awaiting allocation"
                              : "Not linked")}
                        </Pair>
                        <Pair label="Transporter">{quote?.transporter}</Pair>
                        <Pair label="Reason">
                          {vehicle.replacementReason || request?.reason}
                        </Pair>
                        <Pair label="Replaced by">
                          {vehicle.replacedBy || vehicle.transportReplacedBy}
                        </Pair>
                        <Pair label="Date">
                          {timestamp(
                            vehicle.replacedAt || vehicle.transportReplacedAt,
                          )}
                        </Pair>
                        <span className="vah-expand">
                          Details <span>⌄</span>
                        </span>
                      </div>
                    </summary>
                    <div className="vah-details">
                      <div className="vah-grid">
                        <Pair label="Driver">{vehicle.driver?.name}</Pair>
                        <Pair label="Driver phone">
                          {vehicle.driver?.contactNumber}
                        </Pair>
                        <Pair label="Allocated on">
                          {timestamp(vehicle.allocatedAt)}
                        </Pair>
                        <Pair label="Allocated by">
                          {vehicle.allocatedByManual || "Not recorded"}
                        </Pair>
                        <Pair label="Last updated by">
                          {vehicle.lastUpdatedBy || "Not recorded"}
                        </Pair>
                        <Pair label="Loading / unloading">
                          {vehicle.loading?.status || "Pending"} /{" "}
                          {vehicle.unloading?.status || "Pending"}
                        </Pair>
                        <Pair label="LR">
                          {vehicle.lr?.number || vehicle.lr?.fileName}
                        </Pair>
                        <Pair label="E-way bill">
                          {vehicle.ewayBill?.number ||
                            vehicle.ewayBill?.fileName}
                        </Pair>
                        <Pair label="POD">{vehicle.pod?.fileName}</Pair>
                      </div>
                      <details className="vah-tracking" open>
                        <summary>
                          Movement history{" "}
                          <span>{tracking.length} update(s)</span>
                        </summary>
                        {tracking.length ? (
                          tracking.map((entry, i) => (
                            <div
                              className="vah-movement"
                              key={entry.trackingId || i}
                            >
                              <strong>
                                {text(entry.currentLocation || entry.location)}
                              </strong>
                              <span>
                                {timestamp(
                                  entry.date ||
                                    entry.trackingDate ||
                                    entry.createdAt,
                                )}{" "}
                                · {text(entry.status)}
                              </span>
                              {entry.remarks && <p>{entry.remarks}</p>}
                            </div>
                          ))
                        ) : (
                          <p className="vah-empty">
                            No movement updates saved for this vehicle.
                          </p>
                        )}
                      </details>
                      <p className="vah-note">
                        Saved record · Open this vehicle in Tripdetails to view
                        or download its documents.
                      </p>
                    </div>
                  </details>
                );
              })
            ) : (
              <p className="vah-empty">No previous vehicles.</p>
            ))}
        </div>
      </section>
    );
  };
})();

/* Crane movement only: compact independent vehicle rows. */
const newCraneRow = () => ({
  id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`,
  vehicleNumber: "",
  vehicleType: "",
  driverName: "",
  driverContactNumber: "",
  lsp: "",
  capacity: "",
  length: "",
  height: "",
  width: "",
  escortVehicleNumber: "",
  escortName: "",
  escortContactNumber: "",
  supervisorName: "",
  supervisorContactNumber: "",
  state: "draft",
  error: "",
});
const craneSupportFields = [
  ["Escort vehicle", "escortVehicleNumber"],
  ["Escort name", "escortName"],
  ["Escort contact", "escortContactNumber"],
  ["Supervisor", "supervisorName"],
  ["Supervisor contact", "supervisorContactNumber"],
];
const craneMeasurementFields = ["capacity", "length", "height", "width"];
const normalizeCraneNumber = (value) =>
  String(value || "")
    .trim()
    .toUpperCase();

function CraneBulkAllocation({
  onSaveRow,
  onFinished,
  onCancel,
  onBusyChange,
  existingNumbers = [],
}) {
  const [rows, setRows] = useState(() => [newCraneRow()]);
  const [busy, setBusy] = useState(false);
  const [allocatedBy, setAllocatedBy] = useState("");
  const [expanded, setExpanded] = useState({});
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const patch = (id, changes) =>
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...changes } : row)),
    );
  const add = (count) =>
    setRows((current) => [
      ...current,
      ...Array.from({ length: count }, newCraneRow),
    ]);
  const input = (row, name, label, required = false) => (
    <input
      aria-label={`${label} for vehicle row ${rows.indexOf(row) + 1}`}
      required={required}
      type={craneMeasurementFields.includes(name) ? "number" : "text"}
      min={craneMeasurementFields.includes(name) ? "0" : undefined}
      step={craneMeasurementFields.includes(name) ? "any" : undefined}
      inputMode={/Contact/.test(name) ? "tel" : undefined}
      placeholder={label}
      value={row[name]}
      disabled={busy || row.state === "saved"}
      onChange={(event) =>
        patch(row.id, { [name]: event.target.value, error: "", state: "draft" })
      }
    />
  );
  const save = async () => {
    if (lock.current) return;
    if (!allocatedBy.trim()) {
      setMessage("Allocated By person name is required.");
      return;
    }
    const pending = rows.filter((row) => row.state !== "saved");
    if (!pending.length) {
      setMessage("All rows are already saved. Add another row to continue.");
      return;
    }
    const counts = new Map();
    rows.forEach((row) => {
      const key = normalizeCraneNumber(row.vehicleNumber);
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    const existing = new Set(existingNumbers.map(normalizeCraneNumber));
    let invalid = false;
    const validated = rows.map((row) => {
      if (row.state === "saved") return row;
      const key = normalizeCraneNumber(row.vehicleNumber);
      let error = "";
      if (!key) error = "Enter a vehicle number or remove this row.";
      else if (!safeText(row.vehicleType).trim()) error = "Enter a vehicle type.";
      else if (!safeText(row.lsp).trim()) error = "Enter an LSP.";
      else if (counts.get(key) > 1) error = "Duplicate vehicle number in this list.";
      else if (existing.has(key)) error = "This vehicle is already allocated.";
      if (!error && craneMeasurementFields.some((field) =>
        row[field] !== "" && (!Number.isFinite(Number(row[field])) || Number(row[field]) < 0)
      )) error = "Capacity and dimensions must be valid non-negative numbers.";
      invalid ||= Boolean(error);
      return { ...row, error, state: error ? "error" : "draft" };
    });
    setRows(validated);
    if (invalid) {
      setMessage("Correct the highlighted rows before saving.");
      return;
    }
    lock.current = true;
    setBusy(true);
    onBusyChange(true);
    setMessage("");
    let saved = 0;
    try {
      for (const row of validated.filter((item) => item.state !== "saved")) {
        patch(row.id, { state: "saving" });
        try {
          await onSaveRow({
            ...row,
            allocatedBy: allocatedBy.trim(),
            vehicleNumber: normalizeCraneNumber(row.vehicleNumber),
          });
          patch(row.id, { state: "saved", error: "" });
          saved += 1;
        } catch (error) {
          patch(row.id, {
            state: "error",
            error:
              error.message ||
              "Unable to save. Check allocation before retrying.",
          });
          // Stop on the first failure; later rows remain available for correction/retry.
          break;
        }
      }
      setMessage(
        `${saved} vehicle${saved === 1 ? "" : "s"} saved in this attempt. Saved rows are locked; remaining rows can be retried.`,
      );
      if (saved) await onFinished(saved);
    } catch (error) {
      setMessage(
        `Vehicles saved, but refreshing failed: ${error.message}. Refresh the allocation list before retrying.`,
      );
    } finally {
      lock.current = false;
      setBusy(false);
      onBusyChange(false);
    }
  };
  return (
    <section className="crane-bulk">
      <div className="crane-bulk-toolbar">
        <div>
          <strong>Vehicle entries</strong>
          <p>
            Vehicle and driver information above; LSP, capacity and dimensions below.
          </p>
        </div>
        <div className="crane-bulk-add">
          {[1, 5, 10].map((count) => (
            <button
              key={count}
              type="button"
              disabled={busy}
              onClick={() => add(count)}
            >
              + Add {count === 1 ? "row" : count}
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 14, padding: "12px 16px", marginBottom: 12, background: "#f3f8f8", border: "1px solid #dce7e9", borderRadius: 8 }}>
        <label htmlFor="crane-bulk-allocated-by" style={{ fontSize: 13, fontWeight: 600, color: "#123e4b" }}>
          Allocated By *
        </label>
        <input
          id="crane-bulk-allocated-by"
          type="text"
          placeholder="Enter allocated person name"
          value={allocatedBy}
          disabled={busy}
          onChange={(event) => setAllocatedBy(event.target.value)}
          required
          style={{ width: 280, maxWidth: "100%", padding: "10px 12px", border: "1px solid #cddde0", borderRadius: 7, font: "inherit", background: "#fff" }}
        />
      </div>
      <div className="crane-bulk-scroll">
        <div className="crane-bulk-table">
          <div className="crane-bulk-columns" aria-hidden="true">
            <span>#</span>
            <span>Vehicle number *</span>
            <span>Vehicle type *</span>
            <span>Driver name</span>
            <span>Driver contact</span>
          <span>LSP *</span>
          <span>Capacity</span>
          <span>Dimensions (L × H × W)</span>
            <span>Details / status</span>
            <span />
          </div>
          {rows.map((row, index) => (
            <div
              key={row.id}
              className={`crane-bulk-record ${row.error ? "has-error" : ""}`}
            >
              <div className="crane-bulk-line">
                <span className="crane-bulk-index">{index + 1}</span>
                {input(row, "vehicleNumber", "Vehicle number", true)}
                {input(row, "vehicleType", "e.g. Trailer", true)}
                {input(row, "driverName", "Driver name")}
                {input(row, "driverContactNumber", "Driver contact")}
                <label className="crane-bulk-inline-field">
                  <span>LSP *</span>{input(row, "lsp", "LSP", true)}
                </label>
                <label className="crane-bulk-inline-field">
                  <span>Capacity (tons)</span>{input(row, "capacity", "Capacity")}
                </label>
                <fieldset className="crane-bulk-size crane-bulk-inline-size">
                  <legend>Dimensions (L × H × W)</legend>
                  <div className="crane-bulk-size-inputs">
                    {input(row, "length", "L")}
                    <span aria-hidden="true">×</span>
                    {input(row, "height", "H")}
                    <span aria-hidden="true">×</span>
                    {input(row, "width", "W")}
                    <span className="crane-bulk-size-unit" aria-hidden="true">FT</span>
                  </div>
                </fieldset>
                <div className="crane-bulk-row-actions">
                  <button
                    type="button"
                    aria-expanded={Boolean(expanded[row.id])}
                    aria-controls={`crane-details-${row.id}`}
                    onClick={() =>
                      setExpanded((current) => ({
                        ...current,
                        [row.id]: !current[row.id],
                      }))
                    }
                  >
                    {expanded[row.id] ? "Less ▴" : "More ▾"}
                  </button>
                  <span
                    className={`crane-bulk-status ${row.state}`}
                    aria-live="polite"
                  >
                    {row.state === "saved"
                      ? "✓ Saved"
                      : row.state === "saving"
                        ? "Saving…"
                        : row.error
                          ? "Check row"
                          : "Not saved"}
                  </span>
                </div>
                <button
                  type="button"
                  className="crane-bulk-remove"
                  aria-label={`Remove vehicle row ${index + 1}`}
                  disabled={busy || row.state === "saved"}
                  onClick={() =>
                    setRows((current) =>
                      current.filter((item) => item.id !== row.id),
                    )
                  }
                >
                  ×
                </button>
              </div>
              {expanded[row.id] && (
                <div
                  className="crane-bulk-expanded"
                  id={`crane-details-${row.id}`}
                >
                  <div className="crane-bulk-details-heading">Escort &amp; supervisor contacts — <strong>{row.vehicleNumber || `Vehicle ${index + 1}`}</strong></div>
                  <div className="crane-bulk-extra">
                    {craneSupportFields.map(([label, name]) => (
                      <label key={name}>
                        <span>{label}</span>
                        {input(row, name, label)}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {row.error && (
                <p role="alert" className="crane-bulk-error">
                  {row.error}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="crane-bulk-footer">
        <div aria-live="polite">
          <strong>
            {rows.length} rows ·{" "}
            {rows.filter((row) => row.state === "saved").length} saved
          </strong>
          {message && <p>{message}</p>}
        </div>
        <div>
          <button type="button" disabled={busy} onClick={onCancel}>
            Close
          </button>
          <button
            className="crane-bulk-primary"
            type="button"
            disabled={busy || !rows.some((row) => row.state !== "saved")}
            onClick={save}
          >
            {busy ? "Saving vehicles…" : "Save Vehicles"}
          </button>
        </div>
      </div>
    </section>
  );
}

