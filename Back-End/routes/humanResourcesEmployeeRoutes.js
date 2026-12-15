"use strict";

const express = require("express");
const tripAccess = require("../middleware/tripAccess");
const createEmployeeHrRoutes = require("./administration/employeeHrRouteFactory");

const router = express.Router();
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store, private");
  next();
});
router.use(tripAccess);
router.use((req, res, next) => {
  if (req.user?.role !== "admin")
    return res.status(403).json({
      success: false,
      message: "Verified Human Resources administrator access required.",
    });
  return next();
});
const allowVerifiedAdministrator = (_req, _res, next) => next();
router.use(createEmployeeHrRoutes(() => allowVerifiedAdministrator));

module.exports = router;
