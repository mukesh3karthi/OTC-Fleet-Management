import axios from "axios";

import { getVerifiedEmployee, employeeApiBase } from "./employeeSessionApi";
export const employeeApi = axios.create({
  baseURL: (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/+$/, "") + "/api/administration/employees",
  timeout: 60000,
});
employeeApi.interceptors.request.use(config => {
  if (getVerifiedEmployee()) {
    config.baseURL = employeeApiBase + "/access-management/employees";
    config.withCredentials = true;
    return config;
  }
  config.headers.Authorization = "Bearer " + (localStorage.getItem("token") || "");
  return config;
});

// Locked fields are intentionally absent from the write payload and backend allowlist.
export const employeeTabs = [
  { title: "Basic Details", fields: [
    ["employeeCode", "Employee Code", "text", false, true], ["employeeName", "Employee Name", "text", false, true], ["designation", "Designation", "text", false, true],
    ["photograph", "Employee Photograph", "file", true], ["department", "Department"], ["mobileNumber", "Mobile Number", "tel", true],
    ["officialEmail", "Official Email", "email"], ["personalEmail", "Personal Email", "email", true],
  ] },
  { title: "Personal Details", locked: true, fields: [
    ["dateOfBirth", "Date of Birth", "date"], ["gender", "Gender"], ["bloodGroup", "Blood Group"], ["maritalStatus", "Marital Status"],
    ["emergencyContactName", "Emergency Contact Name"], ["emergencyContactNumber", "Emergency Contact Number", "tel"],
    ["currentAddress", "Current Address", "textarea"], ["permanentAddress", "Permanent Address", "textarea"],
  ] },
  { title: "Joining Details", fields: [
    ["dateOfJoining", "Date of Joining", "date"], ["branchOffice", "Branch / Office"], ["siteLocation", "Site Location"],
    ["employmentType", "Employment Type"], ["reportingManager", "Reporting Manager"], ["confirmationDate", "Confirmation Date", "date"],
    ["employmentStatus", "Employment Status"], ["workLocation", "Work Location"],
  ] },
  { title: "Education", fields: [
    ["highestQualification", "Highest Qualification"], ["totalExperience", "Total Experience (years)", "number"],
    ["previousCompany", "Previous Company"], ["previousDesignation", "Previous Designation"],
  ] },
  { title: "Bank Details", locked: true, fields: [
    ["accountHolderName", "Account Holder Name"], ["bankName", "Bank Name"], ["accountNumber", "Account Number"],
    ["ifscCode", "IFSC Code"], ["bankBranch", "Bank Branch"], ["accountType", "Account Type"],
  ] },
  { title: "Statutory Details", locked: true, fields: [
    ["panNumber", "PAN Number"], ["maskedAadhaarReference", "Masked Aadhaar Reference"], ["uanNumber", "UAN Number"], ["pfNumber", "PF Number"], ["esiNumber", "ESI Number"],
  ] },
  { title: "Documents", locked: true, fields: [
    ["identityProof", "Identity Proof", "file"], ["panCard", "PAN Card", "file"], ["resume", "Resume", "file"], ["offerLetter", "Offer Letter", "file"],
    ["appointmentLetter", "Appointment Letter", "file"], ["educationalCertificates", "Educational Certificates", "file"],
    ["experienceCertificate", "Experience Certificate", "file"], ["bankProof", "Bank Proof", "file"],
  ] },
  { title: "Login & Access", fields: [["remarks", "Remarks", "textarea"]] },
];
export const editableEmployeeFields = employeeTabs.flatMap(tab => tab.locked ? [] : tab.fields.filter(field => !field[3]).map(field => field[0]));
export const employeePayload = (draft, version) => ({
  ...Object.fromEntries(editableEmployeeFields.map(field => [field, draft[field] === "" ? null : draft[field] ?? null])),
  ...(version !== undefined ? { version } : {}),
});

export async function readEmployeeWorkbook(file) {
  if (file.size > 5 * 1024 * 1024) throw new Error("Select an Excel file smaller than 5 MB.");
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", sheetRows: 2001 });
  const records = [];
  const header = value => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  for (const name of workbook.SheetNames) {
    let columns = null;
    if (workbook.Sheets[name]["!fullref"] && XLSX.utils.decode_range(workbook.Sheets[name]["!fullref"]).e.r >= 2001) throw new Error("A worksheet has too many rows. Import a smaller workbook to avoid truncating employees.");
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: "", blankrows: false });
    for (const row of rows) {
      const labels = row.map(header);
      const codeColumn = labels.indexOf("EMPLOYEECODE"), nameColumn = labels.indexOf("NAME"), designationColumn = labels.indexOf("DESIGNATION");
      if (codeColumn >= 0 && nameColumn >= 0 && designationColumn >= 0) { columns = [codeColumn, nameColumn, designationColumn]; continue; }
      if (!columns) continue;
      const [employeeCode, employeeName, designation] = columns.map(index => String(row[index] ?? "").trim());
      if (!employeeCode && !designation) continue; // Blank rows, serial-only rows and section captions.
      records.push({ employeeCode, employeeName, designation });
      if (records.length > 1000) throw new Error("Import up to 1000 employee rows at a time.");
    }
  }
  if (!records.length) throw new Error("No employees found. Use SL.NO, NAME, DESIGNATION and EMPLOYEE CODE headers.");
  return records;
}

export async function downloadEmployeeTemplate() {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([["SL.NO", "NAME", "DESIGNATION", "EMPLOYEE CODE"]]);
  sheet["!cols"] = [{ wch: 10 }, { wch: 32 }, { wch: 28 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(workbook, sheet, "Employees");
  XLSX.writeFile(workbook, "OTC Employee Import Template.xlsx");
}
