"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

process.env.JWT_SECRET = "isolated-employee-hr-test-secret-with-adequate-length";
const hr = require("../controllers/administration/employeeHrController");
const { Employee } = require("../models/administration/Employee");

test("employee code and name are sufficient to create a profile", () => {
  const result = hr.normalizeProfile({
    employeeCode: "otl-rsv026",
    employeeName: "Employee D",
  });
  assert.equal(result.values.employeeCode, "OTL-RSV026");
  assert.equal(result.values.employeeName, "Employee D");
  assert.equal(Object.hasOwn(result.values, "designation"), false);
});

test("shared employee schema keeps designation optional", async () => {
  const employee = new Employee({
    employeeCode: "OTL-RSV026",
    employeeName: "Employee D",
  });
  await assert.doesNotReject(employee.validate());
});

test("employee fields validate dates and email while leaving HR details optional", () => {
  assert.throws(
    () =>
      hr.normalizeProfile({
        employeeCode: "OTL-RSV026",
        employeeName: "Employee D",
        dateOfBirth: "2025-02-29",
      }),
    { status: 400 },
  );
  assert.throws(
    () =>
      hr.normalizeProfile({
        employeeCode: "OTL-RSV026",
        employeeName: "Employee D",
        officialEmail: "not-an-email",
      }),
    { status: 400 },
  );
  assert.equal(
    hr.normalizeProfile({
      employeeCode: "OTL-RSV026",
      employeeName: "Employee D",
      employmentStatus: "Exited",
    }).values.employmentStatus,
    "Exited",
  );
});

test("not-applicable fields do not reduce the employee profile completion score", () => {
  const employee = {
    employeeCode: "OTL-RSV026",
    employeeName: "Employee D",
  };
  const incomplete = hr.profileCompletion(employee);
  const markedNotApplicable = hr.profileCompletion(employee, {}, ["designation"]);
  assert.ok(markedNotApplicable > incomplete);
});

test("encrypted HR profile data decrypts and rejects tampering", () => {
  const encrypted = hr.encryptProfile({
    panNumber: "MASKED-TEST-VALUE",
    accountNumber: "000000000000",
  });
  assert.deepEqual(hr.decryptProfile(encrypted), {
    panNumber: "MASKED-TEST-VALUE",
    accountNumber: "000000000000",
  });
  const tampered = {
    ...encrypted,
    ciphertext:
      (encrypted.ciphertext[0] === "A" ? "B" : "A") +
      encrypted.ciphertext.slice(1),
  };
  assert.throws(() => hr.decryptProfile(tampered), { status: 503 });
});

test("private employee documents require matching supported file signatures", () => {
  const pdf = Buffer.from("%PDF-1.7 isolated HR fixture");
  assert.equal(
    hr.validateUpload(
      { originalname: "private.pdf", buffer: pdf, size: pdf.length },
      "resume",
    ).contentType,
    "application/pdf",
  );
  assert.throws(
    () =>
      hr.validateUpload(
        {
          originalname: "not-a-pdf.pdf",
          buffer: Buffer.from("not a PDF"),
          size: 9,
        },
        "resume",
      ),
    { status: 400 },
  );
  const content = Buffer.from("isolated encrypted document fixture");
  const encrypted = hr.encryptFile(content);
  assert.deepEqual(
    hr.decryptFile({
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      fileData: encrypted.encrypted,
    }),
    content,
  );
});
