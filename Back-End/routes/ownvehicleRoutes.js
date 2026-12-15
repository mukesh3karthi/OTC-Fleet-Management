const express = require("express");
const employeeAuth = require("../controllers/administration/employeeAuthController");
const {
  getOwnVehicles,
  getOwnVehicleById,
  addOwnVehicle,
  updateOwnVehicle,
  saveVehicleDocuments,
  getOwnVehicleAssets,
  saveOwnVehicleAssets,
  deleteOwnVehicle,
  downloadVehicleDocument,
} = require("../controllers/ownvehicleController");
const {
  uploadVehicleDocuments,
  handleUploadErrors,
} = require("../middleware/ownvehicleUpload");

const router = express.Router();
const employeeCookie =
  process.env.NODE_ENV === "production"
    ? "__Secure-otc_employee"
    : "otc_employee";

router.use((req, res, next) => {
  const hasEmployeeSession = (req.headers.cookie || "")
    .split(";")
    .some((value) => value.trim().startsWith(employeeCookie + "="));
  if (!hasEmployeeSession) return next();

  res.set("Cache-Control", "no-store, private");
  return employeeAuth.security(req, res, () =>
    employeeAuth.auth(req, res, () => {
      const permissions = req.employeeAccess.effectivePermissions;
      const has = (permission) => permissions.includes(permission);
      const module = req.get("X-Employee-Module") || "ownVehicle.vehicleRegistration";
      if (!["ownVehicle.dashboard", "ownVehicle.vehicleRegistration", "ownVehicle.fleetAssets", "ownVehicle.reports", "vehicleDocuments", "vehicleDocuments.reports"].includes(module))
        return res.status(403).json({ success: false, message: "Invalid Own Vehicle module." });
      const moduleView = () => `${module}.view`;
      const deny = (permission) =>
        res.status(403).json({
          success: false,
          message: `${permission} permission required.`,
        });
      if (req.method === "GET" && req.path === "/download-test")
        return next();
      if (req.method === "GET" && /^\/download\/[^/]+\/?$/.test(req.path)) {
        if (!has("vehicleDocuments.download"))
          return deny("Vehicle Documents Download");
        return next();
      }
      if (req.method === "GET" && /^\/\d+\/assets\/?$/.test(req.path)) {
        if (!has("ownVehicle.fleetAssets.view")) return deny("Own Vehicle Assets View");
        return next();
      }
      if (req.method === "GET") {
        if (!has(moduleView())) return deny("Own Vehicle View");
        const originalJson = res.json.bind(res);
        res.json = (payload) => {
          const sanitize = (vehicle) => {
            if (!vehicle || typeof vehicle !== "object") return vehicle;
            const result = { ...vehicle };
            if (!has("vehicleDocuments.view")) delete result.documents;
            if (!has("ownVehicle.vehicleRegistration.view") && !has("ownVehicle.fleetAssets.view"))
              delete result.assets;
            return result;
          };
          if (Array.isArray(payload?.ownVehicles))
            payload = { ...payload, ownVehicles: payload.ownVehicles.map(sanitize) };
          if (payload?.ownVehicle)
            payload = { ...payload, ownVehicle: sanitize(payload.ownVehicle) };
          return originalJson(payload);
        };
        return next();
      }
      if (req.method === "POST") {
        if (!has("ownVehicle.vehicleRegistration.add")) return deny("Vehicle Registration Add");
        if (req.is("multipart/form-data") && !has("vehicleDocuments.upload"))
          return deny("Vehicle Documents Upload");
        return next();
      }
      if (req.method === "PUT" && /\/documents\/?$/.test(req.path)) {
        if (!has("vehicleDocuments.edit"))
          return deny("Vehicle Documents Edit");
        if (req.is("multipart/form-data") && !has("vehicleDocuments.upload"))
          return deny("Vehicle Documents Upload");
        return next();
      }
      if (req.method === "PUT") {
        if (!has(/\/assets\/?$/.test(req.path) ? "ownVehicle.fleetAssets.edit" : "ownVehicle.vehicleRegistration.edit")) return deny("Own Vehicle Edit");
        if (req.is("multipart/form-data") && !has("vehicleDocuments.upload"))
          return deny("Vehicle Documents Upload");
        return next();
      }
      if (req.method === "DELETE") {
        if (!has("ownVehicle.vehicleRegistration.delete")) return deny("Vehicle Registration Delete");
        return next();
      }
      return deny("Own Vehicle");
    }),
  );
});

router.get("/download-test", (req, res) =>
  res.status(200).json({
    success: true,
    message: "Own vehicle download route is working.",
  }),
);

// Keep download before the generic /:id route.
router.get("/download/:fileName", downloadVehicleDocument);
router.get("/", getOwnVehicles);
router.post("/", uploadVehicleDocuments, addOwnVehicle);
router.get("/:id/assets", getOwnVehicleAssets);
router.put("/:id/assets", saveOwnVehicleAssets);
router.put("/:id/documents", uploadVehicleDocuments, saveVehicleDocuments);
router.put("/:id", uploadVehicleDocuments, updateOwnVehicle);
router.delete("/:id", deleteOwnVehicle);
router.get("/:id", getOwnVehicleById);
router.use(handleUploadErrors);

module.exports = router;
