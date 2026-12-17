"use strict";
const router = require("express").Router();
const auth = require("../../controllers/administration/employeeAuthController");
const c = require("../../controllers/icaccounts/icAccountsController");
const documents = require("../../controllers/icaccounts/icAccountDocumentsController");
const vendors = require("../../controllers/vendorController");
router.use(auth.auth);
const permit =
  (modules, action = "view") =>
  (req, res, next) => {
    const permissions = req.employeeAccess.effectivePermissions;
    if (
      !modules.some((module) =>
        permissions.includes(`icAccounts.${module}.${action}`),
      )
    )
      return res
        .status(403)
        .json({ success: false, message: "IC Accounts permission required." });
    next();
  };
router.get(
  "/months",
  (req, res, next) => {
    if (
      !req.employeeAccess.effectivePermissions.includes("icAccounts.view") &&
      ![
        "monthlyEntry",
        "payments",
        "vendorOnboarding",
        "customerBilling",
        "vendorLedger",
        "vehicleMaster",
        "history",
        "backupNotes",
      ].some((module) =>
        req.employeeAccess.effectivePermissions.includes(
          `icAccounts.${module}.view`,
        ),
      )
    )
      return res
        .status(403)
        .json({
          success: false,
          message: "IC Accounts View permission required.",
        });
    next();
  },
  c.months,
);
router.get(
  "/months/:month/entries",
  permit(["monthlyEntry", "payments", "vendorLedger", "history"]),
  c.entries,
);
router.get(
  "/months/:month/entries/:id/documents",
  permit(["monthlyEntry"]),
  documents.list,
);
router.post(
  "/months/:month/entries/:id/documents",
  permit(["monthlyEntry"], "edit"),
  documents.uploadFile,
  documents.create,
);
router.get(
  "/months/:month/entries/:id/documents/:documentId",
  permit(["monthlyEntry"]),
  documents.download,
);
router.post(
  "/months/:month/entries/:id/documents/:documentId/remove",
  permit(["monthlyEntry"], "edit"),
  documents.remove,
);
router.get(
  "/months/:month/payments",
  permit(["payments", "vendorLedger", "history"]),
  c.payments,
);
router.get(
  "/overview",
  (req, res, next) =>
    req.employeeAccess.effectivePermissions.includes("icAccounts.view")
      ? next()
      : res
          .status(403)
          .json({
            success: false,
            message: "IC Accounts View permission required.",
          }),
  c.overview,
);
router.get("/backup", permit(["backupNotes"], "download"), c.backup);
router.get("/vehicles", permit(["monthlyEntry", "vehicleMaster"]), c.vehicles);
router.get(
  "/customer-billing",
  permit(["monthlyEntry", "customerBilling"]),
  c.customerBilling,
);
router.put(
  "/customer-billing",
  permit(["customerBilling"], "edit"),
  c.saveCustomerBilling,
);
router.get("/vendors", permit(["vendorOnboarding"]), vendors.list);
router.get("/vendors/:id", permit(["vendorOnboarding"]), vendors.detail);
router.post("/vendors", permit(["vendorOnboarding"], "add"), vendors.save);
router.patch(
  "/vendors/:id",
  permit(["vendorOnboarding"], "edit"),
  vendors.save,
);
router.post(
  "/vendors/:id/documents/:slot",
  permit(["vendorOnboarding"], "upload"),
  vendors.upload,
);
router.get(
  "/vendors/:id/documents/:slot",
  permit(["vendorOnboarding"], "download"),
  vendors.download,
);
router.post("/months", permit(["monthlyEntry"], "add"), c.createMonth);
router.post(
  "/months/:month/entries",
  permit(["monthlyEntry"], "add"),
  c.addEntry,
);
router.post(
  "/months/:month/entries/import",
  permit(["monthlyEntry"], "add"),
  c.importEntries,
);
router.patch(
  "/months/:month/entries/:id",
  permit(["monthlyEntry"], "edit"),
  c.updateEntry,
);
router.post(
  "/months/:month/payments",
  permit(["payments"], "add"),
  c.addPayment,
);
router.patch(
  "/months/:month/lock",
  (req, res, next) => {
    return permit(
      ["monthlyEntry"],
      req.body.locked === false ? "unlockMonth" : "lockMonth",
    )(req, res, next);
  },
  (req, res, next) => {
    if (typeof req.body.locked !== "boolean")
      return res
        .status(400)
        .json({ success: false, message: "Select lock or unlock." });
    next();
  },
  c.lock,
);
router.use((req, res) =>
  res
    .status(403)
    .json({
      success: false,
      message: "This Accounts operation has no configured employee permission.",
    }),
);
module.exports = router;
