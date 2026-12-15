"use strict";
const router = require("express").Router();
const auth = require("../../controllers/administration/employeeAuthController");
const employees = require("../../controllers/administration/employeeController");
router.use(auth.auth);
const permit = (module, action, legacyAction) => (req, res, next) => {
  const permissions = req.employeeAccess.effectivePermissions;
  const hasRequiredScope = ["accessManagement.view", `accessManagement.${module}.view`]
    .every(key => permissions.includes(key));
  const hasAction = permissions.includes(`accessManagement.${module}.${action}`);
  const hasLegacyAction = legacyAction && permissions.includes(`accessManagement.${module}.${legacyAction}`);
  if (!hasRequiredScope || (!hasAction && !hasLegacyAction))
    return res.status(403).json({ success: false, message: "Access Management permission required." });
  // Attribution only; never issue administrator identity or bypass tripAccess.
  req.user = { role: "employee", username: req.employeeIdentity.employeeCode };
  next();
};
router.get("/employees", permit("employees", "view"), employees.list);
router.get("/employees/:id", permit("employees", "view"), employees.get);
router.post("/employees/credentials/generate", permit("employees", "generateCredentials", "edit"), employees.generateCredentials);
router.post("/employees/:id/reset-password", permit("employees", "resetPassword", "edit"), employees.resetPassword);
router.patch("/employees/:id/account-status", permit("employees", "deactivate"), employees.accountStatus);
router.use((req, res) => res.status(403).json({ success: false, message: "This administration operation is not authorized." }));
module.exports = router;
