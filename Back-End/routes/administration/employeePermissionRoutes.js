"use strict";
const router = require("express").Router();
const tripAccess = require("../../middleware/tripAccess");
const controller = require("../../controllers/administration/employeePermissionController");
const {
  initializeEmployeePermissionStorage,
} = require("../../models/administration/EmployeePermission");

router.use((req, res, next) => {
  res.set("Cache-Control", "no-store, private");
  next();
});
router.use(tripAccess);
router.use((req, res, next) => {
  if (req.user?.role !== "admin")
    return res.status(403).json({
      success: false,
      message: "Verified administrator access required.",
    });
  next();
});
router.use(async (req, res, next) => {
  try {
    await initializeEmployeePermissionStorage();
    next();
  } catch (error) {
    console.error("Employee permission storage unavailable", {
      name: error.name,
    });
    res.status(503).json({
      success: false,
      message: "Employee permission storage is unavailable. No changes were saved.",
    });
  }
});

router.post("/copy/preview", controller.previewCopy);
router.post("/copy", controller.copy);
router.get("/", controller.list);
router.get("/:id/history", controller.history);
router.get("/:id", controller.get);
router.put("/:id", controller.save);
router.use((req, res) =>
  res.status(403).json({
    success: false,
    message: "This employee permission operation is not authorized.",
  }),
);

module.exports = router;
