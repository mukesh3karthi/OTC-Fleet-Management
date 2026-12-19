const jwt = require("jsonwebtoken");
const employeeAuth = require("../controllers/administration/employeeAuthController");
const { readCredential, credentialMatchesSession } = require("../controllers/adminCredentials");

const employeeCookie =
  process.env.NODE_ENV === "production"
    ? "__Secure-otc_employee"
    : "otc_employee";

function employeePermission(req) {
  const module = req.get("X-Employee-Module");
  const path = req.path;
  const method = req.method;
  const permissions = req.employeeAccess.effectivePermissions;
  const allowed = (key) => permissions.includes(key);
  const requireAction = (key) =>
    allowed(`${module}.${key}`)
      ? null
      : `${module} ${key} permission required.`;
  const documentFile = /\/(?:file|download)(?:\/|$)/i.test(path);

  if (module === "intercarting.orders") {
    if (method === "GET" && path === "/" && allowed("intercarting.orders.view"))
      return null;
    return "Intercarting Orders View permission required.";
  }
  if (
    !["trafficManagement", "managementApproval", "tracking"].includes(module) &&
    !module?.startsWith("tracking.")
  )
    return "A valid employee module is required.";
  if (method === "GET") {
    if (
      module !== "tracking" &&
      !module?.startsWith("tracking.") &&
      documentFile &&
      !allowed("orderManagement.documents.download")
    )
      return "Order document download permission required.";
    if (
      (module === "tracking" || module?.startsWith("tracking.")) &&
      documentFile
    )
      return requireAction("download");
    // Dashboard viewers may read individual movement orders, not modify them.
    if (
      allowed("tracking.dashboard.view") &&
      ["tracking.vehicleDetails", "tracking.projectMovement", "tracking.lineMovement",
       "tracking.craneMovement", "tracking.intercartingMovement"].includes(module) &&
      /^\/(?:[a-f\d]{24}|trip\/[^/]+)\/?$/i.test(path)
    ) return null;
    return requireAction("view");
  }
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(method))
    return "This employee operation is not permitted.";

  if (module === "trafficManagement") {
    if (
      method === "POST" &&
      /^\/[^/]+\/(?:quotations|project-vehicle-allocation-requests|transport-replacement-requests|traffic-allocated-vehicles)\/?$/.test(
        path,
      )
    )
      return requireAction("add");
    if (
      method === "PUT" &&
      /^\/[^/]+\/(?:project-vehicle-allocation-requests\/[^/]+\/quotation|allocated-vehicles\/[^/]+\/traffic-replacement)\/?$/.test(
        path,
      )
    )
      return requireAction("edit");
    return "This employee operation is not available in Traffic Management.";
  }

  if (module === "managementApproval") {
    if (method === "PUT" && /^\/[^/]+\/enquiry-amounts\/?$/.test(path))
      return requireAction("approve");
    if (
      method !== "PUT" ||
      !/^\/[^/]+\/(?:order-approval|confirm-quotation|project-vehicle-allocation-requests\/[^/]+\/decision|transport-replacement-requests\/[^/]+\/review)\/?$/.test(
        path,
      )
    )
      return "This employee operation is not available in Management Approval.";
    const decision = String(
      req.body?.status || req.body?.decision || req.body?.action || "",
    ).toLowerCase();
    const action = /reject|declin/.test(decision) ? "reject" : "approve";
    return requireAction(action);
  }

  if (module === "tracking" || module?.startsWith("tracking.")) {
    if (module !== "tracking") {
      const documentOperation =
        /\/(?:lr|pod|ewayBill|crane-documents)(?:\/|$)/.test(path);
      if (documentOperation && module !== "tracking.documents")
        return "Tracking Documents permission required.";
      if (
        !documentOperation &&
        ![
          "tracking.updates",
          "tracking.vehicleAllocation",
          "tracking.tripDetails",
          "tracking.projectMovement",
          "tracking.lineMovement",
          "tracking.craneMovement",
          "tracking.intercartingMovement",
          "tracking.vehicleDetails",
        ].includes(module)
      )
        return "This Tracking module cannot modify movements.";
      if (
        method === "POST" &&
        /\/allocated-vehicles\/?$/.test(path) &&
        module !== "tracking.vehicleAllocation"
      )
        return "Vehicle Allocation Add permission required.";
      if (
        /\/crane-trips(?:\/|$)/.test(path) &&
        !documentOperation &&
        module !== "tracking.craneMovement"
      )
        return "Crane Movement permission required.";
    }
    if (
      method === "POST" &&
      /\/(?:allocated-vehicles|tracking|crane-trips)(?:\/|$)/.test(path) &&
      !/\/crane-documents(?:\/|$)/.test(path)
    )
      return requireAction("add");
    if (method === "POST" && /\/crane-documents\/?$/.test(path))
      return requireAction("upload");
    if (method === "PUT" && /\/crane-trips\/[^/]+\/?$/.test(path))
      return requireAction("edit");
    if (
      method === "PUT" &&
      /\/(?:lr|pod|ewayBill|crane-trips\/[^/]+\/(?:pod|[^/]+))\/?$/.test(path)
    )
      return requireAction("upload");
    if (
      method === "PUT" &&
      /^\/[^/]+\/(?:allocated-vehicles\/[^/]+(?:\/tracking-replacement)?|route-locations)\/?$/.test(
        path,
      )
    )
      return requireAction("edit");
    if (method === "DELETE" && /\/crane-documents\/[^/]+\/?$/.test(path))
      return requireAction("delete");
    return "This employee operation is not available in Tracking.";
  }

  return "This employee operation is not permitted.";
}

function sanitizeEmployeeTripData(value, module, permissions) {
  if (value == null || typeof value !== "object") return value;
  if (Buffer.isBuffer(value)) return undefined;
  if (value instanceof Date) return value.toJSON();
  if (value._bsontype === "ObjectId" && typeof value.toHexString === "function") return value.toHexString();
  const source = typeof value.toJSON === "function" ? value.toJSON() : value;
  if (Array.isArray(source))
    return source.map((item) =>
      sanitizeEmployeeTripData(item, module, permissions),
    );
  const result = {};
  for (const [key, child] of Object.entries(source)) {
    if (
      key === "fileData" ||
      key === "buffer" ||
      key === "passwordHash" ||
      (key === "poDocument" &&
        !permissions.includes("orderManagement.documents.view")) ||
      (key === "invoicePayment" &&
        !permissions.includes("orderManagement.invoices.view") &&
        !permissions.includes("orderManagement.payments.view")) ||
      (key === "invoices" &&
        !permissions.includes("orderManagement.invoices.view")) ||
      (key === "payments" &&
        !permissions.includes("orderManagement.payments.view")) ||
      ((key === "craneDocuments" || key === "craneDocument") &&
        !permissions.includes("orderManagement.documents.view") &&
        !permissions.includes("tracking.documents.view"))
    )
      continue;
    if (
      (module === "tracking" || module?.startsWith("tracking.")) &&
      [
        "quotedRate",
        "finalRate",
        "vehicleFinalAmounts",
        "enquiryAmounts",
        "quotations",
        "customerQuotedRate",
        "approvedRate",
        "totalAmount",
      ].includes(key)
    )
      continue;
    const sanitized = sanitizeEmployeeTripData(child, module, permissions);
    if (sanitized !== undefined) result[key] = sanitized;
  }
  return result;
}

function sanitizeIntercartingOrders(payload) {
  const sanitize = (order) => {
    if (!order || typeof order !== "object") return order;
    const result = {};
    for (const key of [
      "_id",
      "tripId",
      "movementType",
      "customer",
      "contactPerson",
      "siteLocation",
      "totalVehicles",
      "placementDate",
      "stage",
      "status",
      "assignedKam",
    ])
      if (Object.prototype.hasOwnProperty.call(order, key))
        result[key] = order[key];
    if (Array.isArray(order.vehicleRequirements))
      result.vehicleRequirements = order.vehicleRequirements.map((row) => ({
        quantity: row?.quantity,
      }));
    if (order.orderApproval)
      result.orderApproval = { status: order.orderApproval.status };
    if (order.orderPlaced)
      result.orderPlaced = { status: order.orderPlaced.status };
    return result;
  };
  if (Array.isArray(payload?.data))
    return { ...payload, data: payload.data.map(sanitize) };
  if (Array.isArray(payload)) return payload.map(sanitize);
  return payload;
}

module.exports = async function tripAccess(req, res, next) {
  // The employee Key Account adapter has already authorized ownership and action.
  if (req.employeeIdentity && req.employeeOrderAccessVerified === true)
    return next();

  const hasEmployeeSession = (req.headers.cookie || "")
    .split(";")
    .some((value) => value.trim().startsWith(employeeCookie + "="));
  if (hasEmployeeSession) {
    res.set("Cache-Control", "no-store, private");
    return employeeAuth.security(req, res, () =>
      employeeAuth.auth(req, res, () => {
        const denial = employeePermission(req);
        if (denial)
          return res.status(403).json({ success: false, message: denial });
        req.tripAccessFilter =
          req.get("X-Employee-Module") === "intercarting.orders"
            ? { movementType: /^inter[\s_-]*carting$/i }
            : {};
        req.employeeAuthorizeAction = () => null;
        const originalJson = res.json.bind(res);
        res.json = (payload) =>
          originalJson(
            req.get("X-Employee-Module") === "intercarting.orders"
              ? sanitizeIntercartingOrders(payload)
              : sanitizeEmployeeTripData(
                  payload,
                  req.get("X-Employee-Module"),
                  req.employeeAccess.effectivePermissions,
                ),
          );
        return next();
      }),
    );
  }

  const secret = process.env.JWT_SECRET;

  // Check JWT configuration
  if (!secret) {
    return res.status(500).json({
      success: false,
      message: "Authentication is not configured.",
    });
  }

  // Read Bearer token
  const authorization = req.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    return res.status(401).json({
      success: false,
      message: "Please login to continue.",
    });
  }

  let payload;

  // Verify JWT token
  try {
    payload = jwt.verify(match[1], secret, {
      algorithms: ["HS256"],
    });

    if (
      !payload ||
      typeof payload !== "object" ||
      !Number.isFinite(payload.exp)
    ) {
      throw new Error("Invalid token");
    }
  } catch {
    return res.status(401).json({
      success: false,
      message: "Session expired or invalid. Please login again.",
    });
  }

  try {
    // =====================================================
    // 1. KEY ACCOUNT ACCESS
    // =====================================================

    // =====================================================
    // 2. ADMINISTRATOR ACCESS
    // =====================================================

    // Main admin identity and credential version come from the database.
    const isAdmin =
      payload.role === "admin" &&
      !payload.aud &&
      !payload.iss &&
      credentialMatchesSession(payload, await readCredential(payload.username));

    if (isAdmin) {
      req.user = {
        username: payload.username,
        role: "admin",
      };

      // Administrator can view all orders
      req.tripAccessFilter = {};

      return next();
    }

    // =====================================================
    // 3. UNAUTHORIZED ACCESS
    // =====================================================

    return res.status(403).json({
      success: false,
      message: "This login cannot access trip orders.",
    });
  } catch (error) {
    console.error("Trip access error:", error);
    return next(error);
  }
};
