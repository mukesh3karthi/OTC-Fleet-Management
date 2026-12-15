"use strict";

const express = require("express");
const auth = require("../../controllers/administration/employeeAuthController");
const createEmployeeHrRoutes = require("./employeeHrRouteFactory");

const router = express.Router();
router.use(auth.auth);

const authorize = (action) => (req, res, next) => {
  const permissions = req.employeeAccess.effectivePermissions;
  const required = [
    "humanResources.view",
    "humanResources.employeeManagement.view",
    "humanResources.employeeManagement." + action,
  ];
  if (!required.every((permission) => permissions.includes(permission)))
    return res.status(403).json({
      success: false,
      message: "Human Resources Employee Management permission required.",
    });
  req.user = {
    role: "employee",
    username: req.employeeIdentity.employeeCode,
  };
  return next();
};

router.use("/employees", createEmployeeHrRoutes(authorize));
router.use((req, res) =>
  res.status(403).json({
    success: false,
    message: "This Human Resources operation is not authorized.",
  }),
);
module.exports = router;
