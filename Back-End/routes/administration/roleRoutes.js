"use strict";
const router = require("express").Router();
const tripAccess = require("../../middleware/tripAccess");
const controller = require("../../controllers/administration/roleController");
router.use((req, res, next) => { res.set("Cache-Control", "no-store, private"); next(); });
router.use(tripAccess);
router.use((req, res, next) => {
  if (req.user?.role !== "admin") return res.status(403).json({ success: false, message: "Verified administrator access required." });
  next();
});
router.get("/", controller.list);
router.get("/employees", controller.employees);
router.post("/records", controller.create);
router.put("/:id", controller.update);
router.put("/:id/permissions", controller.permissions);
router.post("/:id/duplicate", controller.duplicate);
router.post("/assignments", controller.assign);
// Preserve every stored role and assignment; deactivation replaces destructive deletion.
router.delete("/:id", (req, res) => res.status(409).json({ success: false, message: "Roles cannot be deleted. Use Inactive status to preserve roles and employee assignments." }));
module.exports = router;
