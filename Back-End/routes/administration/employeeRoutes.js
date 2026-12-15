"use strict";
const router = require("express").Router();
const tripAccess = require("../../middleware/tripAccess");
const { initializeEmployeeStorage } = require("../../models/administration/Employee");
const controller = require("../../controllers/administration/employeeController");
router.use((req, res, next) => { res.set("Cache-Control", "no-store, private"); next(); });
router.use(tripAccess);
router.use(async (req, res, next) => {
  if (req.user?.role !== "admin") return res.status(403).json({ success: false, message: "Verified administrator access required." });
  try { await initializeEmployeeStorage(); next(); }
  catch { res.status(503).json({ success: false, message: "Employee storage is unavailable. No employee changes were saved." }); }
});
router.get("/", controller.list);
router.post("/credentials/generate", controller.generateCredentials);
router.post("/:id/reset-password", controller.resetPassword);
router.patch("/:id/account-status", controller.accountStatus);
router.get("/:id", controller.get);
router.use((req, res) => res.status(403).json({ success: false, message: "Employee profile maintenance is available only in Human Resources." }));
module.exports = router;
