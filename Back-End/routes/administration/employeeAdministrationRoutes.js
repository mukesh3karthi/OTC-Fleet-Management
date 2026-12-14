"use strict";
const router = require("express").Router();
const auth = require("../../controllers/administration/employeeAuthController");
const employees = require("../../controllers/administration/employeeController");
const roles = require("../../controllers/administration/roleController");
const { Role } = require("../../models/administration/Role");
router.use(auth.auth);
const permit = (module, action) => (req, res, next) => {
  const permissions = req.employeeAccess.effectivePermissions;
  if (!["accessManagement.view", `accessManagement.${module}.view`, `accessManagement.${module}.${action}`].every(key => permissions.includes(key)))
    return res.status(403).json({ success: false, message: "Access Management permission required." });
  // Attribution only; never issue administrator identity or bypass tripAccess.
  req.user = { role: "employee", username: req.employeeIdentity.employeeCode };
  next();
};
router.get("/employees", permit("employees", "view"), employees.list);
router.get("/employees/:id", permit("employees", "view"), employees.get);
router.post("/employees/records", permit("employees", "add"), employees.create);
router.post("/employees/import/preview", permit("employees", "add"), employees.previewImport);
router.post("/employees/import/confirm", permit("employees", "add"), employees.confirmImport);
router.put("/employees/:id", permit("employees", "edit"), employees.update);
router.post("/employees/credentials/generate", permit("employees", "edit"), employees.generateCredentials);
router.post("/employees/:id/reset-password", permit("employees", "edit"), employees.resetPassword);
router.patch("/employees/:id/account-status", permit("employees", "deactivate"), employees.accountStatus);
router.get("/roles", permit("roles", "view"), roles.list);
router.get("/roles/employees", permit("roles", "assign"), roles.employees);
router.post("/roles/records", permit("roles", "add"), roles.create);
router.post("/roles/:id/duplicate", permit("roles", "add"), roles.duplicate);
router.put("/roles/:id/permissions", permit("roles", "edit"), roles.permissions);
router.put("/roles/:id", permit("roles", "edit"), async (req, res, next) => {
  try {
    const role = await Role.findById(req.params.id).select("status").lean();
    if (role && req.body.status !== undefined && req.body.status !== role.status &&
        !req.employeeAccess.effectivePermissions.includes("accessManagement.roles.deactivate"))
      return res.status(403).json({ success: false, message: "Role activation permission required." });
    next();
  } catch (error) { next(error); }
}, roles.update);
router.post("/roles/assignments", permit("roles", "assign"), roles.assign);
router.use((req, res) => res.status(403).json({ success: false, message: "This administration operation is not authorized." }));
module.exports = router;
