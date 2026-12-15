import axios from "axios";

import { getVerifiedEmployee, employeeApiBase } from "./employeeSessionApi";

export const employeeApi = axios.create({
  baseURL:
    (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(
      /\/+$/,
      "",
    ) + "/api/administration/employees",
  timeout: 60000,
});
employeeApi.interceptors.request.use((config) => {
  if (getVerifiedEmployee()) {
    config.baseURL = employeeApiBase + "/access-management/employees";
    config.withCredentials = true;
    return config;
  }
  config.headers.Authorization = "Bearer " + (localStorage.getItem("token") || "");
  return config;
});

export const employeeTabs = [
  {
    title: "Basic Details",
    fields: [
      { key: "employeeCode", label: "Employee Code", required: true },
      { key: "employeeName", label: "Employee Name", required: true },
      { key: "designation", label: "Designation" },
      { key: "department", label: "Department" },
      { key: "officialEmail", label: "Official Email", type: "email" },
      { key: "dateOfJoining", label: "Date of Joining", type: "date" },
      { key: "employmentStatus", label: "Employment Status", options: ["Active", "Probation", "On Leave", "Suspended", "Notice Period", "Resigned", "Exited", "Terminated"] },
      { key: "employmentType", label: "Employment Type", options: ["Permanent", "Contract", "Temporary", "Intern", "Consultant"] },
      { key: "branchOffice", label: "Branch / Office" },
      { key: "siteLocation", label: "Site Location" },
      { key: "workLocation", label: "Work Location" },
      { key: "reportingManager", label: "Reporting Manager" },
      { key: "confirmationDate", label: "Confirmation Date", type: "date" },
    ],
  },
  {
    title: "Personal Details",
    fields: [
      { key: "dateOfBirth", label: "Date of Birth", type: "date", private: true },
      { key: "gender", label: "Gender", options: ["Female", "Male", "Other", "Prefer not to say"], private: true },
      { key: "bloodGroup", label: "Blood Group", options: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"], private: true },
      { key: "maritalStatus", label: "Marital Status", options: ["Single", "Married", "Divorced", "Widowed"], private: true },
      { key: "fatherName", label: "Father / Guardian Name", private: true },
      { key: "motherName", label: "Mother Name", private: true },
      { key: "spouseName", label: "Spouse Name", private: true },
      { key: "personalEmail", label: "Personal Email", type: "email", private: true },
      { key: "mobileNumber", label: "Mobile Number", type: "tel", private: true },
      { key: "alternateMobileNumber", label: "Alternate Mobile Number", type: "tel", private: true },
      { key: "currentAddress", label: "Current Address", type: "textarea", private: true },
      { key: "permanentAddress", label: "Permanent Address", type: "textarea", private: true },
      { key: "city", label: "City", private: true },
      { key: "state", label: "State", private: true },
      { key: "country", label: "Country", private: true },
      { key: "pincode", label: "PIN Code", private: true },
      { key: "emergencyContactName", label: "Emergency Contact Name", private: true },
      { key: "emergencyContactRelationship", label: "Emergency Contact Relationship", private: true },
      { key: "emergencyContactNumber", label: "Emergency Contact Number", type: "tel", private: true },
    ],
  },
  {
    title: "Education & Experience",
    fields: [
      { key: "highestQualification", label: "Highest Qualification" },
      { key: "totalExperience", label: "Total Experience (years)", type: "number", max: 80 },
      { key: "previousCompany", label: "Previous Company" },
      { key: "previousDesignation", label: "Previous Designation" },
    ],
  },
  {
    title: "Bank Details",
    fields: [
      { key: "accountHolderName", label: "Account Holder Name", private: true },
      { key: "bankName", label: "Bank Name", private: true },
      { key: "accountNumber", label: "Account Number", private: true },
      { key: "ifscCode", label: "IFSC Code", private: true },
      { key: "bankBranch", label: "Bank Branch", private: true },
      { key: "accountType", label: "Account Type", options: ["Savings", "Current", "Other"], private: true },
    ],
  },
  {
    title: "Statutory Details",
    fields: [
      { key: "panNumber", label: "PAN Number", private: true },
      { key: "maskedAadhaarReference", label: "Masked Aadhaar Reference", private: true },
      { key: "uanNumber", label: "UAN Number", private: true },
      { key: "pfNumber", label: "PF Number", private: true },
      { key: "esiNumber", label: "ESI Number", private: true },
    ],
  },
  {
    title: "Salary Details",
    fields: [
      { key: "monthlySalary", label: "Monthly Salary", type: "number", private: true },
      { key: "annualCtc", label: "Annual CTC", type: "number", private: true },
      { key: "salaryEffectiveDate", label: "Salary Effective Date", type: "date", private: true },
      { key: "payFrequency", label: "Pay Frequency", options: ["Monthly", "Weekly", "Other"], private: true },
    ],
  },
  {
    title: "Remarks",
    fields: [{ key: "remarks", label: "HR Remarks", type: "textarea", private: true }],
  },
];

export const documentTypes = [
  ["photograph", "Employee Photograph"],
  ["identityProof", "Identity Proof"],
  ["panCard", "PAN Card"],
  ["resume", "Resume"],
  ["offerLetter", "Offer Letter"],
  ["appointmentLetter", "Appointment Letter"],
  ["educationalCertificates", "Educational Certificates"],
  ["experienceCertificate", "Experience Certificate"],
  ["bankProof", "Bank Proof"],
];
export const employeeFields = employeeTabs.flatMap((tab) => tab.fields);
const employeeFieldByKey = new Map(
  employeeFields.map((field) => [field.key, field]),
);
export const editableEmployeeFields = employeeFields.map((field) => field.key);
export const employeePayload = (draft, version, notApplicableFields = []) => ({
  ...Object.fromEntries(
    editableEmployeeFields.map((field) => [
      field,
      draft[field] === "" ? null : draft[field] ?? null,
    ]),
  ),
  notApplicableFields,
  ...(version !== undefined ? { version } : {}),
});

const normalizeHeader = (value) =>
  String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
const headerFields = new Map(
  employeeFields.flatMap((field) => [
    [normalizeHeader(field.key), field.key],
    [normalizeHeader(field.label), field.key],
  ]),
);
headerFields.set("NAME", "employeeName");
headerFields.set("EMPLOYEENAME", "employeeName");
headerFields.set("EMPLOYEECODE", "employeeCode");
headerFields.set("CODE", "employeeCode");

export async function readEmployeeWorkbook(file) {
  if (file.size > 5 * 1024 * 1024)
    throw new Error("Select an Excel file smaller than 5 MB.");
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), {
    type: "array",
    sheetRows: 2001,
  });
  const records = [];
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (
      sheet["!fullref"] &&
      XLSX.utils.decode_range(sheet["!fullref"]).e.r >= 2001
    )
      throw new Error(
        "A worksheet has too many rows. Import a smaller workbook to avoid truncating employees.",
      );
    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: "",
      blankrows: false,
    });
    let columns = null;
    for (const row of rows) {
      const mapped = row.map((value) => headerFields.get(normalizeHeader(value)));
      const hasCode = mapped.includes("employeeCode");
      const hasName = mapped.includes("employeeName");
      if (hasCode && hasName) {
        columns = mapped.map((field, index) => field ? [index, field] : null).filter(Boolean);
        continue;
      }
      if (!columns) continue;
      const record = {};
      for (const [index, field] of columns) {
        const value = row[index];
        if (employeeFieldByKey.get(field)?.type === "date" && typeof value === "number") {
          const date = XLSX.SSF.parse_date_code(value);
          if (!date)
            throw new Error(
              "An Excel date value could not be read. Use a valid spreadsheet date or YYYY-MM-DD.",
            );
          record[field] = new Date(Date.UTC(date.y, date.m - 1, date.d))
            .toISOString()
            .slice(0, 10);
        } else record[field] = String(value ?? "").trim();
      }
      if (!record.employeeCode && !record.employeeName) continue;
      records.push(record);
      if (records.length > 1000)
        throw new Error("Import up to 1000 employee rows at a time.");
    }
  }
  if (!records.length)
    throw new Error(
      "No employees found. Include Employee Code and Employee Name headers.",
    );
  return records;
}

export async function downloadEmployeeTemplate() {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  const headers = [
    "SL.NO",
    ...employeeFields.map((field) => field.label),
  ];
  const sheet = XLSX.utils.aoa_to_sheet([headers]);
  sheet["!cols"] = headers.map((header) => ({
    wch: Math.max(14, Math.min(32, header.length + 2)),
  }));
  XLSX.utils.book_append_sheet(workbook, sheet, "Employees");
  XLSX.writeFile(workbook, "OTC HR Employee Import Template.xlsx");
}
