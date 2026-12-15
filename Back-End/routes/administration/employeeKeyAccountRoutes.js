"use strict";
const router = require("express").Router();
const TripOrder = require("../../models/Triporder");
const employeeAuth = require("../../controllers/administration/employeeAuthController");
const has = (req, key) => req.employeeAccess.effectivePermissions.includes(key);
router.use(employeeAuth.auth);
router.use((req, res, next) => {
  if (req.employeeCredential.mustChangePassword !== false)
    return res
      .status(403)
      .json({
        success: false,
        code: "PASSWORD_CHANGE_REQUIRED",
        message: "Change your temporary password before continuing.",
      });
  next();
});
// Main Dashboard and Order Management overview have independent View permissions.
router.get("/dashboard/orders", async (req, res, next) => {
  const scope = req.query.scope || "dashboard";
  if (!["dashboard", "orderManagement"].includes(scope))
    return res
      .status(400)
      .json({ success: false, message: "Unknown dashboard scope." });
  if (!has(req, scope === "orderManagement" ? "orderManagement.dashboard.view" : "dashboard.view"))
    return res
      .status(403)
      .json({
        success: false,
        message: "Dashboard View permission required for this overview.",
      });
  try {
    const orders = await TripOrder.find({})
      .select(
        "tripId createdBy createdByModel customer movementType materialType siteLocation origin destination totalVehicles status stage createdAt enquiryDate vehicleRequirements.quantity orderApproval.status orderPlaced.status projectVehicleAllocationRequests.status transportReplacementRequests.status allocatedVehicles.vehicleNumber allocatedVehicles.vehicleStatus allocatedVehicles.status allocatedVehicles.loading.status allocatedVehicles.unloading.status allocatedVehicles.unloading.pointOutDate allocatedVehicles.dailyTracking.status allocatedVehicles.dailyTracking.movementStatus allocatedVehicles.dailyTracking.vehicleStatus dailyTracking.status dailyTracking.movementStatus dailyTracking.vehicleStatus invoicePayment.invoiceNumber invoicePayment.invoiceDate invoicePayment.totalAmount invoicePayment.receivedAmount invoicePayment.payments.amount",
      )
      .populate("createdBy", "name username employeeName employeeCode")
      .sort({ createdAt: -1 })
      .lean();
    return res.json({
      success: true,
      data: orders.map((order) => {
        // Match the existing dashboard's paid-status calculation without exposing
        // invoice numbers, amounts, dates or payment history company-wide.
        const { invoicePayment: invoice = {}, ...overview } = order;
        const payments = Array.isArray(invoice.payments)
          ? invoice.payments
          : [];
        const received = payments.length
          ? payments.reduce(
              (sum, payment) =>
                sum + Math.round(Number(payment.amount || 0) * 100),
              0,
            )
          : Math.round(Number(invoice.receivedAmount || 0) * 100);
        return {
          ...overview,
          dashboardInvoiceFullyPaid: Boolean(
            String(invoice.invoiceNumber || "").trim() &&
            String(invoice.invoiceDate || "").trim() &&
            invoice.totalAmount != null &&
            Number.isFinite(Number(invoice.totalAmount)) &&
            Number(invoice.totalAmount) > 0 &&
            received >= Math.round(Number(invoice.totalAmount) * 100),
          ),
        };
      }),
    });
  } catch (error) {
    next(error);
  }
});
// Explicit Key Account allowlist. Ownership never confers departmental powers.
const routes = [
  ["POST", /^\/(?:crane)?\/?$/],
  ["GET", /^\/$/],
  ["GET", /^\/trip\/[^/]+\/?$/],
  ["GET", /^\/[a-f0-9]{24}\/?$/i],
  ["PUT", /^\/[a-f0-9]{24}\/?$/i],
  [
    "PUT",
    /^\/[a-f0-9]{24}\/(?:order-finalization|lifecycle-corrections|order-placed|po-document|invoice-payment)\/?$/i,
  ],
  [
    "POST",
    /^\/[a-f0-9]{24}\/(?:crane-documents|project-vehicle-allocation-requests|invoice-payment\/payments)\/?$/i,
  ],
  ["DELETE", /^\/[a-f0-9]{24}\/crane-documents\/[^/]+\/?$/i],
  [
    "GET",
    /^\/[a-f0-9]{24}\/(?:crane-document\/file|crane-documents\/[^/]+\/file|po-document\/file|invoice-payment\/(?:invoiceDocument|proFormaDocument)\/file)\/?$/i,
  ],
  [
    "GET",
    /^\/[a-f0-9]{24}\/allocated-vehicles\/[^/]+\/(?:lr|pod|ewayBill)\/file\/?$/i,
  ],
  [
    "GET",
    /^\/[a-f0-9]{24}\/allocated-vehicles\/[^/]+\/crane-trips\/[^/]+\/(?:pod|lr|ewayBill|invoice)\/file\/?$/i,
  ],
];
router.use(
  "/orders",
  async (req, res, next) => {
    if (
      !routes.some(
        ([method, path]) => req.method === method && path.test(req.path),
      )
    )
      return res
        .status(403)
        .json({
          success: false,
          message:
            "This action requires separate departmental authority or is unavailable to employees.",
        });
    if (!has(req, "orderManagement.orders.view"))
      return res
        .status(403)
        .json({
          success: false,
          message: "Order Management View permission required.",
        });
    const employee = req.employeeIdentity;
    req.user = {
      _id: employee._id,
      name: employee.employeeName,
      username: employee.employeeCode,
      role: "employee",
    };
    req.tripAccessFilter = {
      createdBy: employee._id,
      createdByModel: "Employee",
    };
    try {
      const parts = req.path.split("/").filter(Boolean);
      const creation =
        req.method === "POST" && (!parts.length || parts[0] === "crane");
      if (parts.length && !creation) {
        const key =
          parts[0] === "trip"
            ? { tripId: parts[1].trim().toUpperCase() }
            : { _id: parts[0] };
        req.employeeOwnedOrder = await TripOrder.findOne({
          ...req.tripAccessFilter,
          ...key,
        }).lean();
        if (!req.employeeOwnedOrder)
          return res
            .status(404)
            .json({ success: false, message: "Order not found." });
      }
      req.employeeAuthorizeAction = (name, request) => {
        const need = (...keys) =>
          keys.every((key) => has(req, "orderManagement." + key));
        const body = request.body || {},
          old = req.employeeOwnedOrder || {};
        let allowed = false;
        if (["createTrip", "createCraneTrip"].includes(name))
          allowed =
            need("orders.add") &&
            ((!request.file && !request.files) || need("documents.upload"));
        else if (name === "getAllTrips")
          allowed =
            request.query.purpose === "payment-export"
              ? need("orders.export", "payments.view")
              : true;
        else if (["getTripById", "getTripByTripId"].includes(name))
          allowed =
            request.query.purpose === "export"
              ? need("orders.export")
              : need("lifecycle.view");
        else if (name === "updateTrip") allowed = need("orders.edit");
        else if (name === "correctLifecycleDetails") {
          allowed = need("lifecycle.view", "lifecycle.edit");
          if (allowed && !need("orders.edit")) {
            const same = (key, left, right) =>
              key.endsWith("Date")
                ? String(left || "").slice(0, 10) ===
                  String(right || "").slice(0, 10)
                : String(left ?? "") === String(right ?? "");
            for (const key of [
              "customer",
              "contactPerson",
              "contactNumber",
              "email",
              "assignedKam",
              "origin",
              "destination",
              "materialType",
              "remark",
              "siteLocation",
              "period",
              "dieselScope",
              "enquiryDate",
              "placementDate",
              "distance",
              "weight",
              "totalVehicles",
            ])
              if (body[key] !== undefined && !same(key, body[key], old[key]))
                allowed = false;
            if (Array.isArray(body.vehicleRequirements))
              for (const row of body.vehicleRequirements) {
                const previous = old.vehicleRequirements?.find(
                  (item) => item.requirementId === row.requirementId,
                );
                if (
                  !previous ||
                  [
                    "vehicleType",
                    "configuration",
                    "classification",
                    "materialType",
                    "quantity",
                    "weight",
                  ].some(
                    (key) =>
                      row[key] !== undefined &&
                      !same(key, row[key], previous[key]),
                  )
                )
                  allowed = false;
              }
          }
        } else if (name === "saveOrderFinalization")
          allowed =
            need("orders.edit") ||
            need("orders.discussion") ||
            need("orders.confirmRate");
        else if (
          ["placeOrder", "createProjectVehicleAllocationRequest"].includes(name)
        )
          allowed = need("lifecycle.view", "orders.edit");
        else if (["savePoDocument", "addCraneDocuments"].includes(name))
          allowed = need("documents.view", "documents.upload");
        else if (name === "deleteCraneDocument")
          allowed = need("documents.view", "documents.delete");
        else if (name === "saveInvoicePayment") {
          const action =
            body.invoiceId ||
            (!body.invoiceNumber && old.invoicePayment?.invoiceNumber)
              ? "edit"
              : "add";
          allowed =
            need("invoices.view", "invoices." + action) &&
            (!request.files ||
              !Object.values(request.files).some((files) => files.length) ||
              need("invoices.upload"));
        } else if (name === "addInvoicePayment")
          allowed = need("payments.view", "payments.add");
        else if (name === "downloadInvoicePaymentDocument")
          allowed = need("invoices.view", "invoices.download");
        else if (name.startsWith("download"))
          allowed = need("documents.view", "documents.download");
        if (
          allowed &&
          ["saveOrderFinalization", "correctLifecycleDetails"].includes(name)
        ) {
          const incoming =
            name === "saveOrderFinalization" ? body : body.orderFinalization;
          if (incoming) {
            const previous = old.orderFinalization || {};
            for (const [key, permission] of [
              ["quotedRate", "orders.confirmRate"],
              ["finalRate", "orders.confirmRate"],
              ["clientConfirmationNotes", "orders.discussion"],
              ["commercialTerms", "orders.edit"],
              ["deliveryCommitments", "orders.edit"],
            ]) {
              if (
                name === "saveOrderFinalization" &&
                incoming[key] === undefined
              )
                incoming[key] = previous[key];
              if (
                incoming[key] !== undefined &&
                String(incoming[key] ?? "") !== String(previous[key] ?? "") &&
                !need(permission)
              )
                allowed = false;
            }
            if (body.requestApproval && !need("orders.confirmRate"))
              allowed = false;
          }
          if (
            Array.isArray(body.vehicleFinalAmounts) &&
            !need("orders.confirmRate")
          ) {
            const previous = new Map(
              (old.vehicleRequirements || []).map((row) => [
                row.requirementId,
                row.finalAmount,
              ]),
            );
            if (
              body.vehicleFinalAmounts.some(
                (row) =>
                  !previous.has(row.requirementId) ||
                  Number(row.amount) !==
                    Number(previous.get(row.requirementId)),
              )
            )
              allowed = false;
          }
        }
        if (!allowed)
          return "Your role does not permit this Key Account action.";
        if (name === "updateTrip" || name === "correctLifecycleDetails")
          body.assignedKam = employee.employeeName;
        for (const field of [
          "updatedBy",
          "uploadedBy",
          "placedBy",
          "requestedBy",
        ])
          body[field] = employee.employeeName;
        if (body.orderPlaced && typeof body.orderPlaced === "object")
          body.orderPlaced.placedBy = employee.employeeName;
        if (name === "createCraneTrip" && typeof body.data === "string") {
          try {
            body.data = JSON.stringify({
              ...JSON.parse(body.data),
              uploadedBy: employee.employeeName,
            });
          } catch {
            /* Original controller reports malformed data. */
          }
        }
        return null;
      };
      const originalJson = res.json.bind(res);
      res.json = (payload) => {
        const clean = (item) => {
          if (!item || typeof item !== "object") return item;
          const copy = JSON.parse(JSON.stringify(item));
          if (!has(req, "orderManagement.documents.view"))
            for (const key of [
              "poDocument",
              "additionalPoDocuments",
              "craneDocument",
              "craneDocuments",
            ])
              delete copy[key];
          if (
            !has(req, "orderManagement.invoices.view") &&
            !has(req, "orderManagement.payments.view")
          )
            delete copy.invoicePayment;
          else if (
            copy.invoicePayment &&
            !has(req, "orderManagement.payments.view")
          ) {
            for (const record of [
              copy.invoicePayment,
              ...(copy.invoicePayment.invoices || []),
            ])
              for (const key of [
                "payments",
                "totalReceived",
                "remainingBalance",
                "paymentStatus",
                "paymentDate",
                "receivedAmount",
              ])
                delete record[key];
          }
          if (!has(req, "orderManagement.invoices.view") && copy.invoicePayment)
            copy.invoicePayment = {
              payments: copy.invoicePayment.payments || [],
              totalReceived: copy.invoicePayment.totalReceived,
              remainingBalance: copy.invoicePayment.remainingBalance,
              invoices: (copy.invoicePayment.invoices || []).map((invoice) => ({
                _id: invoice._id,
                totalAmount: invoice.totalAmount,
                payments: invoice.payments || [],
                totalReceived: invoice.totalReceived,
                remainingBalance: invoice.remainingBalance,
              })),
            };
          // Upload/create responses may contain in-memory buffers even though queries
          // exclude them. Bytes are available only through permission-checked downloads.
          const stripBytes = (value) => {
            if (!value || typeof value !== "object") return;
            delete value.fileData;
            for (const child of Object.values(value)) stripBytes(child);
          };
          stripBytes(copy);
          return copy;
        };
        if (payload?.success && payload.data)
          payload = {
            ...payload,
            data: Array.isArray(payload.data)
              ? payload.data.map(clean)
              : clean(payload.data),
          };
        return originalJson(payload);
      };
      req.employeeOrderAccessVerified = true;
      next();
    } catch (error) {
      next(error);
    }
  },
  require("../triporderRoute"),
);
router.use((req, res) =>
  res
    .status(403)
    .json({ success: false, message: "Employee endpoint unavailable." }),
);
module.exports = router;
