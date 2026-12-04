const express = require("express");
const {
  getVehicles,
  getVehicleById,
  addVehicle,
  updateVehicle,
  deleteVehicle,
  bulkUpdateDailyLog,
  getIssueReport,
  closeIssue,
} = require("../controllers/vehicleController");
const router = express.Router();
router.get("/", getVehicles);
router.put("/daily-log/bulk", bulkUpdateDailyLog);
router.get("/issues", getIssueReport);
router.put("/issues/:id/close", closeIssue);
router.get("/:id", getVehicleById);
router.post("/", addVehicle);
router.put("/:id", updateVehicle);
router.delete("/:id", deleteVehicle);
module.exports = router;
