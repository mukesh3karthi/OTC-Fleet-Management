"use strict";

const express = require("express");
const multer = require("multer");
const controller = require("../../controllers/administration/employeeHrController");
const {
  initializeEmployeeStorage,
  initializeEmployeeHrStorage,
} = require("../../models/administration/Employee");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 2 },
});

const ensureStorage = async (req, res, next) => {
  try {
    await initializeEmployeeStorage();
    await initializeEmployeeHrStorage();
    return next();
  } catch (error) {
    console.error("HR employee storage initialization failed", {
      name: error.name,
      code: error.code,
    });
    return res.status(503).json({
      success: false,
      message:
        "HR employee storage is unavailable. No employee changes were saved.",
    });
  }
};

module.exports = function createEmployeeHrRoutes(authorize) {
  const router = express.Router();
  router.get("/", authorize("view"), ensureStorage, controller.list);
  router.post("/records", authorize("add"), ensureStorage, controller.create);
  router.post("/import/preview", authorize("import"), ensureStorage, controller.previewImport);
  router.post("/import/confirm", authorize("import"), ensureStorage, controller.confirmImport);
  router.get("/:id/documents", authorize("view"), ensureStorage, controller.listDocuments);
  router.post(
    "/:id/documents",
    authorize("upload"),
    ensureStorage,
    upload.single("file"),
    controller.uploadDocument,
  );
  router.get(
    "/:id/documents/:documentId",
    authorize("download"),
    ensureStorage,
    controller.downloadDocument,
  );
  router.get("/:id", authorize("view"), ensureStorage, controller.get);
  router.put("/:id", authorize("edit"), ensureStorage, controller.update);
  router.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) {
      const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return res.status(status).json({
        success: false,
        message:
          error.code === "LIMIT_FILE_SIZE"
            ? "Employee documents must be 10 MB or smaller."
            : "Unable to process the employee document upload.",
      });
    }
    return next(error);
  });
  return router;
};
