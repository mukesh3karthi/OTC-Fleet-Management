"use strict";

const express = require("express");
const { login, loginTracking, verifyAdminSession, getAdministrationAccess } = require("../controllers/authController");
const { getAdminProfile, changeAdminPassword } = require("../controllers/adminCredentials");
const tripAccess = require("../middleware/tripAccess");
const employeeAuth = require("../controllers/administration/employeeAuthController");

const router = express.Router();

router.post("/login", login);
router.get("/admin/profile", getAdminProfile);
router.post("/admin/change-password", changeAdminPassword);
router.use("/employee", employeeAuth.security);
router.get("/employee/session", employeeAuth.auth, employeeAuth.session);
router.get("/employee/welcome", employeeAuth.auth, employeeAuth.welcome);
router.post("/employee/activity", employeeAuth.auth, employeeAuth.activity);
router.post("/employee/change-password", employeeAuth.auth, employeeAuth.changePassword);
router.post("/employee/logout", employeeAuth.logout);
router.use("/employee/intercarting", require("./administration/employeeIntercartingRoutes"));
router.use("/employee/ic-accounts", require("./administration/employeeAccountsRoutes"));
router.use("/employee/access-management", require("./administration/employeeAdministrationRoutes"));
router.use("/employee/human-resources", require("./administration/employeeHumanResourcesRoutes"));
router.use("/employee/key-account", require("./administration/employeeKeyAccountRoutes"));
router.use("/employee", employeeAuth.error);
router.post("/tracking/login", loginTracking);
router.get("/verify", verifyAdminSession);
router.get("/administration-access", tripAccess, getAdministrationAccess);

module.exports = router;
