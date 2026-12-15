"use strict";

const router = require("express").Router();
const Vehicle = require("../../models/Intercarting");
const employeeAuth = require("../../controllers/administration/employeeAuthController");

router.get("/vehicles", employeeAuth.auth, async (req, res, next) => {
  if (!req.employeeAccess.effectivePermissions.includes("intercarting.dashboard.view"))
    return res.status(403).json({
      success: false,
      message: "Intercarting Dashboard View permission required.",
    });

  try {
    const vehicles = await Vehicle.find()
      .select(
        "id vehicleNumber status activeStatus siteName vehicleType vendorName dieselScope vehicleInDate vehicleOutDate transportProvider",
      )
      .sort({ id: 1 })
      .lean();
    return res.json({ success: true, vehicles });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
