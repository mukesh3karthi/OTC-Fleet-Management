"use strict";
const router = require("express").Router();
const auth = require("../../controllers/administration/employeeAuthController");
const c = require("../../controllers/icaccounts/icAccountsController");
router.use(auth.auth);
const permit = (modules, action = "view") => (req, res, next) => {
  const permissions = req.employeeAccess.effectivePermissions;
  if (!permissions.includes("icAccounts.view") ||
      !modules.some(module => permissions.includes(`icAccounts.${module}.${action}`)))
    return res.status(403).json({ success: false, message: "IC Accounts permission required." });
  next();
};
router.get("/months", (req, res, next) => {
  if (!req.employeeAccess.effectivePermissions.includes("icAccounts.view"))
    return res.status(403).json({ success: false, message: "IC Accounts View permission required." });
  next();
}, c.months);
router.get("/months/:month/entries", permit(["monthlyEntry", "payments", "vendorLedger", "history"]), c.entries);
router.get("/months/:month/payments", permit(["payments", "vendorLedger", "history"]), c.payments);
router.get("/vehicles", permit(["monthlyEntry"]), c.vehicles);
router.get("/customer-billing", permit(["monthlyEntry"]), c.customerBilling);
router.post("/months", permit(["monthlyEntry"], "add"), c.createMonth);
router.post("/months/:month/entries", permit(["monthlyEntry"], "add"), c.addEntry);
router.post("/months/:month/entries/import", permit(["monthlyEntry"], "add"), c.importEntries);
router.patch("/months/:month/entries/:id", permit(["monthlyEntry"], "edit"), c.updateEntry);
router.post("/months/:month/payments", permit(["payments"], "add"), c.addPayment);
// No employee action exists for locking, billing-master edits or vendor admin.
router.use((req, res) => res.status(403).json({ success: false, message: "This Accounts operation has no configured employee permission." }));
module.exports = router;
