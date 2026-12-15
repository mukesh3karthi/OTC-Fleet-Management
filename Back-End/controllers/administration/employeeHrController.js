"use strict";

const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const {
  Employee,
  EmployeeCredential,
  EmployeeAudit,
  EmployeeHrProfile,
  EmployeeDocument,
} = require("../../models/administration/Employee");
const employeeAuth = require("./employeeAuthController");

const publicFields = [
  "employeeCode",
  "employeeName",
  "designation",
  "department",
  "officialEmail",
  "dateOfJoining",
  "branchOffice",
  "siteLocation",
  "employmentType",
  "reportingManager",
  "confirmationDate",
  "employmentStatus",
  "workLocation",
  "highestQualification",
  "totalExperience",
  "previousCompany",
  "previousDesignation",
];
const privateFields = [
  "mobileNumber",
  "alternateMobileNumber",
  "personalEmail",
  "dateOfBirth",
  "gender",
  "bloodGroup",
  "maritalStatus",
  "fatherName",
  "motherName",
  "spouseName",
  "emergencyContactName",
  "emergencyContactRelationship",
  "emergencyContactNumber",
  "currentAddress",
  "permanentAddress",
  "city",
  "state",
  "country",
  "pincode",
  "accountHolderName",
  "bankName",
  "accountNumber",
  "ifscCode",
  "bankBranch",
  "accountType",
  "panNumber",
  "maskedAadhaarReference",
  "uanNumber",
  "pfNumber",
  "esiNumber",
  "monthlySalary",
  "annualCtc",
  "salaryEffectiveDate",
  "payFrequency",
  "remarks",
];
const allFields = new Set([...publicFields, ...privateFields]);
const documentTypes = new Set([
  "photograph",
  "identityProof",
  "panCard",
  "resume",
  "offerLetter",
  "appointmentLetter",
  "educationalCertificates",
  "experienceCertificate",
  "bankProof",
]);
const documentLabels = {
  photograph: "Employee Photograph",
  identityProof: "Identity Proof",
  panCard: "PAN Card",
  resume: "Resume",
  offerLetter: "Offer Letter",
  appointmentLetter: "Appointment Letter",
  educationalCertificates: "Educational Certificates",
  experienceCertificate: "Experience Certificate",
  bankProof: "Bank Proof",
};
const completionFields = [...publicFields, ...privateFields];
const numericFields = new Set(["totalExperience", "monthlySalary", "annualCtc"]);
const dateFields = new Set([
  "dateOfJoining",
  "confirmationDate",
  "dateOfBirth",
  "salaryEffectiveDate",
]);
const employmentStatuses = new Set([
  "Active",
  "Probation",
  "On Leave",
  "Suspended",
  "Resigned",
  "Exited",
  "Notice Period",
  "Terminated",
]);

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const sendError = (res, error) => {
  if (error.code === 11000)
    return res.status(409).json({
      success: false,
      message:
        "Employee Code already exists. Existing employee records were not overwritten.",
    });
  if (error.name === "VersionError")
    return res.status(409).json({
      success: false,
      message: "Employee changed. Refresh before saving again.",
    });
  if (error.name === "ValidationError")
    return res.status(400).json({
      success: false,
      message: "Check the employee information and try again.",
    });
  if (!error.status)
    console.error("HR employee request failed", {
      name: error.name,
      code: error.code,
    });
  return res.status(error.status || 500).json({
    success: false,
    message: error.status
      ? error.message
      : "Unable to complete the HR employee request. Please retry.",
  });
};
const code = (value) => String(value || "").trim().toUpperCase();
const validId = (value) => {
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value))
    fail(400, "Invalid employee ID.");
  return value.toLowerCase();
};
const wrap = (handler) => async (req, res) => {
  try {
    res.set("Cache-Control", "no-store, private");
    res.json({ success: true, ...(await handler(req, res)) });
  } catch (error) {
    return sendError(res, error);
  }
};

function encryptionKey() {
  const secret =
    process.env.EMPLOYEE_HR_DATA_KEY || process.env.JWT_SECRET || "";
  if (secret.length < 32)
    fail(
      503,
      "Encrypted HR profile storage is not configured. Contact the system administrator.",
    );
  return crypto
    .createHash("sha256")
    .update("otc-employee-hr-data-v1\0")
    .update(secret)
    .digest();
}

function encrypt(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return {
    iv: iv.toString("hex"),
    authTag: cipher.getAuthTag().toString("hex"),
    ciphertext: ciphertext.toString("base64"),
  };
}

function decrypt(record) {
  try {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      Buffer.from(record.iv, "hex"),
    );
    decipher.setAuthTag(Buffer.from(record.authTag, "hex"));
    return JSON.parse(
      Buffer.concat([
        decipher.update(Buffer.from(record.ciphertext, "base64")),
        decipher.final(),
      ]).toString("utf8"),
    );
  } catch (error) {
    if (error.status) throw error;
    fail(
      503,
      "Encrypted HR profile data cannot be opened. Check the configured HR data key.",
    );
  }
}

function validateDate(value, field) {
  if (
    value != null &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value)
  )
    fail(400, "Enter a valid date for " + field + ".");
}

function normalizeProfile(
  input,
  { importing = false, existingEmploymentStatus = "" } = {},
) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    fail(400, "Invalid employee details.");
  for (const field of Object.keys(input)) {
    if (
      !allFields.has(field) &&
      field !== "version" &&
      field !== "notApplicableFields"
    )
      fail(400, "Employee field is not supported: " + field + ".");
  }
  const result = {};
  for (const field of allFields) {
    if (!Object.prototype.hasOwnProperty.call(input, field)) continue;
    const value = input[field];
    if (value != null && !["string", "number"].includes(typeof value))
      fail(400, "Invalid value for " + field + ".");
    const text = value == null ? "" : String(value).trim();
    if (numericFields.has(field)) {
      if (!text) {
        result[field] = null;
        continue;
      }
      const number = Number(text);
      const maximum = field === "totalExperience" ? 80 : 1000000000;
      if (!Number.isFinite(number) || number < 0 || number > maximum)
        fail(400, "Enter a valid value for " + field + ".");
      result[field] = number;
      continue;
    }
    const maxLength =
      field === "employeeCode"
        ? 40
        : field === "employeeName"
          ? 160
          : field === "designation"
            ? 120
            : ["officialEmail", "personalEmail"].includes(field)
              ? 254
              : field === "remarks"
                ? 2000
                : privateFields.includes(field)
                  ? 500
                  : 200;
    if (text.length > maxLength)
      fail(400, field + " is too long.");
    result[field] = text || null;
    if (dateFields.has(field)) validateDate(result[field], field);
  }
  if (Object.prototype.hasOwnProperty.call(result, "employeeCode"))
    result.employeeCode = code(result.employeeCode);
  if (result.employeeCode && !/^(OTL-RSV|OTC-RS)[A-Z0-9-]+$/.test(result.employeeCode))
    fail(400, "Use the existing OTL-RSV or OTC-RS Employee Code format.");
  if (
    Object.prototype.hasOwnProperty.call(result, "employeeName") &&
    !result.employeeName
  )
    fail(400, "Employee Name is required.");
  if (
    (importing || Object.prototype.hasOwnProperty.call(result, "employeeCode")) &&
    !result.employeeCode
  )
    fail(400, "Employee Code is required.");
  if (importing && !result.employeeName)
    fail(400, "Employee Name is required.");
  if (
    Object.prototype.hasOwnProperty.call(result, "officialEmail") &&
    result.officialEmail &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.officialEmail)
  )
    fail(400, "Enter a valid Official Email.");
  if (
    Object.prototype.hasOwnProperty.call(result, "personalEmail") &&
    result.personalEmail &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.personalEmail)
  )
    fail(400, "Enter a valid Personal Email.");
  if (result.employmentStatus) {
    const supportedStatus = [...employmentStatuses].find(
      (status) => status.toLowerCase() === result.employmentStatus.toLowerCase(),
    );
    if (supportedStatus) result.employmentStatus = supportedStatus;
    else if (
      existingEmploymentStatus &&
      existingEmploymentStatus.toLowerCase() ===
        result.employmentStatus.toLowerCase()
    )
      result.employmentStatus = existingEmploymentStatus;
    else fail(400, "Choose a valid Employment Status.");
  }
  if (result.officialEmail) result.officialEmail = result.officialEmail.toLowerCase();
  if (result.personalEmail) result.personalEmail = result.personalEmail.toLowerCase();
  if (
    input.notApplicableFields !== undefined &&
    (!Array.isArray(input.notApplicableFields) ||
      input.notApplicableFields.some(
        (field) =>
          typeof field !== "string" ||
          (!allFields.has(field) &&
            ![...documentTypes].some((type) => "document:" + type === field)) ||
          ["employeeCode", "employeeName"].includes(field),
      ))
  )
    fail(400, "Invalid not-applicable employee fields.");
  const notApplicableFields =
    input.notApplicableFields === undefined
      ? undefined
      : [...new Set(input.notApplicableFields)];
  for (const field of Object.keys(result)) {
    if (result[field] != null) {
      const index = notApplicableFields?.indexOf(field) ?? -1;
      if (index >= 0) notApplicableFields.splice(index, 1);
    }
  }
  return { values: result, notApplicableFields };
}

function splitProfile(values) {
  const publicData = {};
  const privateData = {};
  for (const [field, value] of Object.entries(values)) {
    (publicFields.includes(field) ? publicData : privateData)[field] = value;
  }
  return { publicData, privateData };
}

function profileCompletion(employee, privateData = {}, notApplicableFields = []) {
  const notApplicable = new Set(notApplicableFields);
  if (String(employee.maritalStatus || privateData.maritalStatus || "").toLowerCase() !== "married")
    notApplicable.add("spouseName");
  if (Number(employee.totalExperience || 0) <= 0) {
    notApplicable.add("previousCompany");
    notApplicable.add("previousDesignation");
  }
  if (String(employee.employmentStatus || "").toLowerCase() === "probation")
    notApplicable.add("confirmationDate");
  const applicable = completionFields.filter((field) => !notApplicable.has(field));
  const completed = applicable.filter((field) => {
    const value =
      privateData[field] !== undefined
        ? privateData[field]
        : employee[field];
    return value !== undefined && value !== null && String(value).trim() !== "";
  }).length;
  const documentTypesApplicable = [...documentTypes].filter(
    (type) => !notApplicable.has("document:" + type),
  );
  const total = applicable.length + documentTypesApplicable.length;
  const presentDocuments = new Set(privateData.documentTypes || []);
  const documentCount = documentTypesApplicable.filter((type) =>
    presentDocuments.has(type),
  ).length;
  return total
    ? Math.round(((completed + documentCount) / total) * 100)
    : 100;
}

function publicEmployee(employee, privateData = {}, notApplicableFields = [], documentCount = 0) {
  const result = Object.fromEntries(
    [...publicFields, ...privateFields].map((field) => [
      field,
      privateData[field] !== undefined
        ? privateData[field]
        : employee[field] ?? null,
    ]),
  );
  return {
    id: String(employee._id),
    ...result,
    version: employee.__v || 0,
    notApplicableFields,
    profileCompletion: profileCompletion(
      employee,
      { ...privateData, documentTypes: privateData.documentTypes || [] },
      notApplicableFields,
    ),
    documentCount,
  };
}

async function privateProfile(employeeId, session) {
  let query = EmployeeHrProfile.findOne({ employeeId });
  if (session) query = query.session(session);
  const record = await query.lean();
  return record ? decrypt(record) : {};
}

async function savePrivateProfile(employeeId, data, actor, session) {
  const current = await privateProfile(employeeId, session);
  const merged = { ...current, ...data.privateData };
  const notApplicableFields =
    data.notApplicableFields === undefined
      ? current.notApplicableFields || []
      : data.notApplicableFields;
  for (const field of Object.keys(data.privateData)) {
    if (data.privateData[field] != null)
      merged.notApplicableFields = (merged.notApplicableFields || []).filter(
        (item) => item !== field,
      );
  }
  merged.notApplicableFields = notApplicableFields;
  const encrypted = encrypt(merged);
  let query = EmployeeHrProfile.findOne({ employeeId });
  if (session) query = query.session(session);
  const record = await query;
  if (record) {
    record.iv = encrypted.iv;
    record.authTag = encrypted.authTag;
    record.ciphertext = encrypted.ciphertext;
    record.updatedBy = actor;
    await record.save({ session });
  } else {
    await EmployeeHrProfile.create(
      [
        {
          employeeId,
          ...encrypted,
          updatedBy: actor,
        },
      ],
      { session },
    );
  }
  return merged;
}

const transaction = async (handler) => {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => handler(session));
  } finally {
    await session.endSession();
  }
};

exports.list = wrap(async (req) => {
  const query = {};
  const search = String(req.query.search || "").trim().slice(0, 160);
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    query.$or = [
      "employeeCode",
      "employeeName",
      "designation",
      "department",
    ].map((field) => ({ [field]: { $regex: escaped, $options: "i" } }));
  }
  for (const field of [
    "department",
    "designation",
    "employmentStatus",
    "branchOffice",
    "siteLocation",
    "employmentType",
  ]) {
    if (req.query[field]) query[field] = String(req.query[field]).slice(0, 120);
  }
  const [employees, allEmployees, profileRecords, documentRecords] =
    await Promise.all([
      Employee.find(query)
        .sort({ employeeCode: 1 })
        .collation({ locale: "en", numericOrdering: true })
        .lean(),
      Employee.find().lean(),
      EmployeeHrProfile.find().lean(),
      EmployeeDocument.find()
        .select("employeeId metadataIv metadataTag encryptedMetadata")
        .lean(),
    ]);
  const privateById = new Map(
    profileRecords.map((record) => [
      String(record.employeeId),
      decrypt(record),
    ]),
  );
  const documentDataById = new Map();
  for (const record of documentRecords) {
    const employeeId = String(record.employeeId);
    const metadata = decrypt({
      iv: record.metadataIv,
      authTag: record.metadataTag,
      ciphertext: record.encryptedMetadata,
    });
    const documentData = documentDataById.get(employeeId) || {
      count: 0,
      types: [],
    };
    documentData.count++;
    documentData.types.push(metadata.type);
    documentDataById.set(employeeId, documentData);
  }
  const makeSummary = (employee) => {
    const privateData = privateById.get(String(employee._id)) || {};
    const notApplicableFields = privateData.notApplicableFields || [];
    return {
      id: String(employee._id),
      employeeCode: employee.employeeCode,
      employeeName: employee.employeeName,
      designation: employee.designation || null,
      department: employee.department || null,
      officialEmail: employee.officialEmail || null,
      employmentStatus: employee.employmentStatus || null,
      profileCompletion: profileCompletion(
        employee,
        {
          ...privateData,
          documentTypes:
            documentDataById.get(String(employee._id))?.types || [],
        },
        notApplicableFields,
      ),
      documentCount:
        documentDataById.get(String(employee._id))?.count || 0,
    };
  };
  const filter = String(req.query.completion || "");
  if (filter && !["complete", "incomplete"].includes(filter))
    fail(400, "Invalid profile completion filter.");
  let rows = employees.map(makeSummary);
  if (filter === "complete")
    rows = rows.filter((employee) => employee.profileCompletion === 100);
  if (filter === "incomplete")
    rows = rows.filter((employee) => employee.profileCompletion < 100);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
  const stats = allEmployees.map(makeSummary);
  const status = (employee) =>
    String(employee.employmentStatus || "").trim().toLowerCase();
  return {
    employees: rows.slice((page - 1) * limit, page * limit),
    total: rows.length,
    page,
    limit,
    stats: {
      totalEmployees: allEmployees.length,
      activeEmployees: stats.filter((employee) =>
        ["active", "probation"].includes(status(employee)),
      ).length,
      exitedEmployees: stats.filter((employee) =>
        ["exited", "resigned", "terminated"].includes(status(employee)),
      ).length,
      incompleteProfiles: stats.filter(
        (employee) => employee.profileCompletion < 100,
      ).length,
    },
    departments: [...new Set(allEmployees.map((row) => row.department).filter(Boolean))].sort(),
    designations: [...new Set(allEmployees.map((row) => row.designation).filter(Boolean))].sort(),
    branches: [...new Set(allEmployees.map((row) => row.branchOffice).filter(Boolean))].sort(),
    sites: [...new Set(allEmployees.map((row) => row.siteLocation).filter(Boolean))].sort(),
    employmentTypes: [...new Set(allEmployees.map((row) => row.employmentType).filter(Boolean))].sort(),
    employmentStatuses: [
      ...new Set([
        ...employmentStatuses,
        ...allEmployees.map((row) => row.employmentStatus).filter(Boolean),
      ]),
    ].sort(),
  };
});

exports.get = wrap(async (req) => {
  const employeeId = validId(req.params.id);
  const employee = await Employee.findById(employeeId).lean();
  if (!employee) fail(404, "Employee not found.");
  const [privateData, documents] = await Promise.all([
    privateProfile(employee._id),
    EmployeeDocument.find({ employeeId: employee._id })
      .sort({ createdAt: -1 })
      .select("-fileData")
      .lean(),
  ]);
  const documentList = documents.map((document) => {
    const metadata = decrypt({
      iv: document.metadataIv,
      authTag: document.metadataTag,
      ciphertext: document.encryptedMetadata,
    });
    return {
      id: String(document._id),
      ...metadata,
      uploadedAt: document.createdAt,
    };
  });
  const documentTypes = [...new Set(documentList.map((item) => item.type))];
  return {
    employee: publicEmployee(
      employee,
      { ...privateData, documentTypes },
      privateData.notApplicableFields || [],
      documentList.length,
    ),
    documents: documentList,
  };
});

exports.create = wrap(async (req) => {
  const normalized = normalizeProfile(req.body);
  const { publicData, privateData } = splitProfile(normalized.values);
  publicData.employeeCode = code(publicData.employeeCode);
  if (!publicData.employeeCode || !publicData.employeeName)
    fail(400, "Employee Code and Employee Name are required.");
  const actor = req.user.username;
  return transaction(async (session) => {
    const [employee] = await Employee.create([publicData], { session });
    await EmployeeCredential.create([{ employeeId: employee._id }], { session });
    const privateProfileData =
      privateFields.some((field) => privateData[field] != null) ||
      (normalized.notApplicableFields || []).length
      ? await savePrivateProfile(
          employee._id,
          {
            privateData,
            notApplicableFields: normalized.notApplicableFields,
          },
          actor,
          session,
        )
      : {
          ...privateData,
          notApplicableFields: normalized.notApplicableFields || [],
        };
    await EmployeeAudit.create(
      [
        {
          employeeId: employee._id,
          actor,
          action: "Created",
          fields: Object.keys(normalized.values),
        },
      ],
      { session },
    );
    return {
      employee: publicEmployee(
        employee,
        privateProfileData,
        normalized.notApplicableFields || [],
      ),
    };
  });
});

exports.update = wrap(async (req) => {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body))
    fail(400, "Invalid employee details.");
  if (!Number.isInteger(req.body.version) || req.body.version < 0)
    fail(400, "Refresh employee details before editing.");
  const actor = req.user.username;
  let becameIneligible = false;
  const result = await transaction(async (session) => {
    const employee = await Employee.findById(validId(req.params.id)).session(session);
    if (!employee) fail(404, "Employee not found.");
    if (employee.__v !== req.body.version)
      fail(409, "Employee changed. Refresh before saving again.");
    const normalized = normalizeProfile(req.body, {
      existingEmploymentStatus: employee.employmentStatus,
    });
    const { publicData, privateData } = splitProfile(normalized.values);
    const previousStatus = employee.employmentStatus;
    employee.set(publicData);
    await employee.save({ session });
    const savedPrivate = await savePrivateProfile(
      employee._id,
      {
        privateData,
        notApplicableFields: normalized.notApplicableFields,
      },
      actor,
      session,
    );
    await EmployeeAudit.create(
      [
        {
          employeeId: employee._id,
          actor,
          action: "Updated",
          fields: Object.keys(normalized.values),
        },
      ],
      { session },
    );
    becameIneligible =
      !["resigned", "exited", "terminated"].includes(
        String(previousStatus || "").trim().toLowerCase(),
      ) &&
      ["resigned", "exited", "terminated"].includes(
        String(employee.employmentStatus || "").trim().toLowerCase(),
      );
    return {
      employee: publicEmployee(
        employee,
        savedPrivate,
        savedPrivate.notApplicableFields || [],
      ),
    };
  });
  if (becameIneligible) await employeeAuth.revokeEmployeeSessions(result.employee.id);
  return result;
});

function parseImportRows(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 1000)
    fail(400, "Import between 1 and 1000 employee rows.");
  return rows.map((row, index) => {
    try {
      return {
        index,
        values: normalizeProfile(row, { importing: true }).values,
        error: null,
      };
    } catch (error) {
      return {
        index,
        values: null,
        error: error.status ? error.message : "Invalid employee row.",
      };
    }
  });
}
function importRows(rows) {
  const parsed = parseImportRows(rows);
  const invalid = parsed.find((entry) => entry.error);
  if (invalid)
    fail(400, "Import row " + (invalid.index + 1) + ": " + invalid.error);
  return parsed.map((entry) => entry.values);
}
const digest = (rows) =>
  crypto.createHash("sha256").update(JSON.stringify(rows)).digest("hex");

exports.previewImport = wrap(async (req) => {
  const rows = parseImportRows(req.body?.rows);
  const seen = new Set();
  const validRows = rows
    .filter((entry) => !entry.error)
    .map((entry) => entry.values);
  const existing = new Set(
    (
      await Employee.find({
        employeeCode: { $in: validRows.map((row) => row.employeeCode) },
      })
        .collation({ locale: "en", strength: 2 })
        .distinct("employeeCode")
    ).map(code),
  );
  const ready = [];
  const preview = [];
  for (const entry of rows) {
    const row = entry.values || {};
    let status = entry.error ? "Invalid" : "Ready";
    let message = entry.error || "New employee; login remains inactive until Access Management acts.";
    if (!entry.error && existing.has(row.employeeCode)) {
      status = "Existing";
      message = "Already exists; profile, credentials and permissions will be preserved.";
    } else if (!entry.error && seen.has(row.employeeCode)) {
      status = "Duplicate";
      message = "Repeated Employee Code in this workbook.";
    }
    if (!entry.error) seen.add(row.employeeCode);
    if (status === "Ready") ready.push(row);
    preview.push({
      employeeCode: row.employeeCode,
      employeeName: row.employeeName,
      designation: row.designation || null,
      row: entry.index + 1,
      status,
      message,
    });
  }
  const previewToken = jwt.sign(
    { digest: digest(ready), actor: req.user.username },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      issuer: "otc-administration",
      audience: "hr-employee-import",
      expiresIn: "10m",
    },
  );
  return { preview, ready, previewToken };
});

exports.confirmImport = wrap(async (req) => {
  const rows = importRows(req.body?.rows);
  let claims;
  try {
    claims = jwt.verify(req.body.previewToken, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: "otc-administration",
      audience: "hr-employee-import",
    });
  } catch {
    fail(409, "Import preview expired or is invalid. Preview the workbook again.");
  }
  if (
    claims.actor !== req.user.username ||
    claims.digest !== digest(rows)
  )
    fail(409, "Import preview changed. Preview the workbook again.");
  return transaction(async (session) => {
    const codes = rows.map((row) => row.employeeCode);
    const existing = new Set(
      (
        await Employee.find({ employeeCode: { $in: codes } })
          .collation({ locale: "en", strength: 2 })
          .session(session)
          .distinct("employeeCode")
      ).map(code),
    );
    const fresh = rows.filter((row) => !existing.has(row.employeeCode));
    if (!fresh.length) return { imported: 0, skipped: rows.length };
    const employees = await Employee.insertMany(
      fresh.map((row) => splitProfile(row).publicData),
      { session },
    );
    await EmployeeCredential.insertMany(
      employees.map((employee) => ({ employeeId: employee._id })),
      { session },
    );
    const profileRows = [];
    const audits = [];
    for (let index = 0; index < employees.length; index++) {
      const employee = employees[index];
      const row = fresh[index];
      const { privateData } = splitProfile(row);
      if (privateFields.some((field) => privateData[field] != null)) {
        profileRows.push({
          employeeId: employee._id,
          ...encrypt({
            ...privateData,
            notApplicableFields: [],
          }),
          updatedBy: req.user.username,
        });
      }
      audits.push({
        employeeId: employee._id,
        actor: req.user.username,
        action: "Imported",
        fields: Object.keys(row),
      });
    }
    if (profileRows.length)
      await EmployeeHrProfile.insertMany(profileRows, { session });
    await EmployeeAudit.insertMany(audits, { session });
    return { imported: employees.length, skipped: rows.length - employees.length };
  });
});

function encryptFile(buffer) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  return {
    iv: iv.toString("hex"),
    authTag: cipher.getAuthTag().toString("hex"),
    encrypted,
  };
}

function decryptFile(record) {
  try {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      Buffer.from(record.iv, "hex"),
    );
    decipher.setAuthTag(Buffer.from(record.authTag, "hex"));
    return Buffer.concat([decipher.update(record.fileData), decipher.final()]);
  } catch (error) {
    if (error.status) throw error;
    fail(503, "The private employee document could not be decrypted.");
  }
}

function safeFilename(value) {
  const name = String(value || "employee-document")
    .replace(/[\/\\\x00-\x1f\x7f]/g, "_")
    .trim()
    .slice(0, 180);
  return name || "employee-document";
}

function validateUpload(file, type) {
  if (!file || !Buffer.isBuffer(file.buffer) || !file.buffer.length)
    fail(400, "Choose an employee document to upload.");
  if (!documentTypes.has(type))
    fail(400, "Choose a valid employee document type.");
  if (file.size > 10 * 1024 * 1024)
    fail(413, "Employee documents must be 10 MB or smaller.");
  const extension = safeFilename(file.originalname)
    .split(".")
    .pop()
    .toLowerCase();
  const pdf = extension === "pdf" && file.buffer.subarray(0, 5).toString() === "%PDF-";
  const jpeg = extension === "jpg" || extension === "jpeg"
    ? file.buffer[0] === 0xff && file.buffer[1] === 0xd8 && file.buffer[2] === 0xff
    : false;
  const png = extension === "png" && file.buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const webp = extension === "webp" && file.buffer.subarray(0, 4).toString() === "RIFF" && file.buffer.subarray(8, 12).toString() === "WEBP";
  const word = extension === "doc" && file.buffer.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]));
  const wordZip = extension === "docx" && file.buffer.subarray(0, 2).toString() === "PK";
  if (!(pdf || jpeg || png || webp || word || wordZip))
    fail(400, "Upload a valid PDF, Word document, JPEG, PNG or WebP file.");
  const contentType = pdf
    ? "application/pdf"
    : jpeg
      ? "image/jpeg"
      : png
        ? "image/png"
        : webp
          ? "image/webp"
          : word
            ? "application/msword"
            : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return { contentType, filename: safeFilename(file.originalname) };
}

exports.listDocuments = wrap(async (req) => {
  const employeeId = validId(req.params.id);
  if (!(await Employee.exists({ _id: employeeId })))
    fail(404, "Employee not found.");
  const records = await EmployeeDocument.find({ employeeId })
    .sort({ createdAt: -1 })
    .select("-fileData")
    .lean();
  const documents = records.map((record) => ({
    id: String(record._id),
    ...decrypt({
      iv: record.metadataIv,
      authTag: record.metadataTag,
      ciphertext: record.encryptedMetadata,
    }),
    uploadedAt: record.createdAt,
  }));
  return { documents };
});

exports.uploadDocument = wrap(async (req) => {
  const employeeId = validId(req.params.id);
  if (!(await Employee.exists({ _id: employeeId })))
    fail(404, "Employee not found.");
  const { contentType, filename } = validateUpload(
    req.file,
    String(req.body.documentType || ""),
  );
  const metadata = encrypt({
    type: req.body.documentType,
    label: documentLabels[req.body.documentType],
    filename,
    contentType,
    size: req.file.size,
  });
  const file = encryptFile(req.file.buffer);
  const document = await transaction(async (session) => {
    const [savedDocument] = await EmployeeDocument.create(
      [
        {
          employeeId,
          metadataIv: metadata.iv,
          metadataTag: metadata.authTag,
          encryptedMetadata: metadata.ciphertext,
          iv: file.iv,
          authTag: file.authTag,
          fileData: file.encrypted,
          uploadedBy: req.user.username,
        },
      ],
      { session },
    );
    const existingProfile = await EmployeeHrProfile.findOne({
      employeeId,
    }).session(session);
    if (existingProfile) {
      const current = decrypt(existingProfile);
      const notApplicableFields = current.notApplicableFields || [];
      const next = notApplicableFields.filter(
        (value) => value !== "document:" + req.body.documentType,
      );
      if (next.length !== notApplicableFields.length)
        await savePrivateProfile(
          employeeId,
          { privateData: {}, notApplicableFields: next },
          req.user.username,
          session,
        );
    }
    await EmployeeAudit.create(
      [
        {
          employeeId,
          actor: req.user.username,
          action: "DocumentUploaded",
          fields: ["document:" + req.body.documentType],
        },
      ],
      { session },
    );
    return savedDocument;
  });
  return {
    document: {
      id: String(document._id),
      ...decrypt(metadata),
      uploadedAt: document.createdAt,
    },
  };
});

exports.downloadDocument = async (req, res) => {
  res.set("Cache-Control", "no-store, private");
  try {
    const employeeId = validId(req.params.id);
    const documentId = validId(req.params.documentId);
    const record = await EmployeeDocument.findOne({
      _id: documentId,
      employeeId,
    }).select("+fileData");
    if (!record) fail(404, "Employee document not found.");
    const metadata = decrypt({
      iv: record.metadataIv,
      authTag: record.metadataTag,
      ciphertext: record.encryptedMetadata,
    });
    const content = decryptFile(record);
    const filename = safeFilename(metadata.filename);
    res.set({
      "Content-Type": metadata.contentType,
      "Content-Length": String(content.length),
      "Content-Disposition":
        "attachment; filename=\"" +
        filename.replace(/["\\]/g, "_") +
        "\"; filename*=UTF-8''" +
        encodeURIComponent(filename),
      "X-Content-Type-Options": "nosniff",
    });
    return res.send(content);
  } catch (error) {
    return sendError(res, error);
  }
};

exports.profileCompletion = profileCompletion;
exports.normalizeProfile = normalizeProfile;
exports.encryptProfile = encrypt;
exports.decryptProfile = decrypt;
exports.encryptFile = encryptFile;
exports.decryptFile = decryptFile;
exports.validateUpload = validateUpload;
exports.documentTypes = [...documentTypes];
