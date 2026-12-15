# Final permission inventory

85 registry sections; 210 exact action keys; 198 assignable keys. Append an action to the prefix with a dot, for example `intercarting.monthlyLogs.export`. Every action requires View for that same section. Parent and sibling permissions are independent.

| Permission section | Exact prefix | Actions | Assignment |
| --- | --- | --- | --- |
| Dashboard | `dashboard` | view | Assignable |
| Employee Connect | `dashboard.employeeConnect` | view | Assignable |
| Intercarting | `intercarting` | view, add, edit, delete, release, export | Compatibility / administrator only |
| Intercarting Dashboard | `intercarting.dashboard` | view | Assignable |
| Movement Entry | `intercarting.movementEntry` | view, add, edit, delete, release, export | Assignable |
| Vehicle Details / Vehicle Registration | `intercarting.vehicleDetails` | view, add, edit, delete, release, export | Assignable |
| Daily Logs | `intercarting.dailyLogs` | view, add, edit, release, export | Assignable |
| Monthly Logs | `intercarting.monthlyLogs` | view, export | Assignable |
| Intercarting Orders | `intercarting.orders` | view | Assignable |
| In & Out Reports | `intercarting.inOutReports` | view, export | Assignable |
| Maintenance Reports | `intercarting.maintenanceReports` | view, close, export | Assignable |
| Absent Reports | `intercarting.absentReports` | view, close, export | Assignable |
| IC Accounts | `icAccounts` | view | Assignable |
| Monthly Entry | `icAccounts.monthlyEntry` | view, add, edit, export, lockMonth (sensitive), unlockMonth (sensitive) | Assignable |
| Payments | `icAccounts.payments` | view, add, export | Assignable |
| Vendor Onboarding | `icAccounts.vendorOnboarding` | view, add, edit, upload, download | Assignable |
| Customer Billing | `icAccounts.customerBilling` | view, edit (sensitive) | Assignable |
| Vehicle Master | `icAccounts.vehicleMaster` | view | Assignable |
| Backup & Notes | `icAccounts.backupNotes` | view, download (sensitive), editNotes | Assignable |
| Vendor Ledger | `icAccounts.vendorLedger` | view, export | Assignable |
| Month-wise History | `icAccounts.history` | view, export | Assignable |
| Order Management | `orderManagement` | view | Assignable |
| Order Management Dashboard | `orderManagement.dashboard` | view | Assignable |
| Key Account · Enquiries & Orders | `orderManagement.orders` | view, add, edit, discussion, confirmRate, export | Assignable |
| Order Lifecycle | `orderManagement.lifecycle` | view, edit | Assignable |
| Order Documents | `orderManagement.documents` | view, upload, download, delete | Assignable |
| Invoice Management | `orderManagement.invoices` | view, add, edit, upload, download | Assignable |
| Payment Management | `orderManagement.payments` | view, add, edit, download | Assignable |
| Traffic Management | `trafficManagement` | view, add, edit | Assignable |
| Management Approval | `managementApproval` | view, approve, reject | Assignable |
| Tracking | `tracking` | view | Compatibility / administrator only |
| Tracking Dashboard | `tracking.dashboard` | view, export | Assignable |
| Tracking Updates | `tracking.updates` | view, add, edit, export | Assignable |
| Vehicle Details | `tracking.vehicleDetails` | view, edit, upload, download, export | Assignable |
| Vehicle Allocation | `tracking.vehicleAllocation` | view, add, edit, export | Assignable |
| Trip Details | `tracking.tripDetails` | view, edit, upload, download, export | Assignable |
| Project Movement | `tracking.projectMovement` | view, edit, upload, download, export | Assignable |
| Line Movement | `tracking.lineMovement` | view, edit, upload, download, export | Assignable |
| Crane Movement | `tracking.craneMovement` | view, add, edit, upload, download, export | Assignable |
| Intercarting Movement | `tracking.intercartingMovement` | view, edit, upload, download, export | Assignable |
| Vehicle Overview Tab | `tracking.overview` | view | Assignable |
| Loading / Unloading Tab | `tracking.loadingUnloading` | view | Assignable |
| Contacts Tab | `tracking.contacts` | view | Assignable |
| Trip Information Tab | `tracking.tripInformation` | view | Assignable |
| Movement History / Tracking Reports | `tracking.reports` | view, export | Assignable |
| Tracking Documents | `tracking.documents` | view, upload, download, delete | Assignable |
| Own Vehicle | `ownVehicle` | view | Compatibility / administrator only |
| Own Vehicle Dashboard | `ownVehicle.dashboard` | view | Assignable |
| Vehicle Registration | `ownVehicle.vehicleRegistration` | view, add, edit, delete, upload, download | Assignable |
| Fleet Assets | `ownVehicle.fleetAssets` | view, edit, export | Assignable |
| Own Vehicle Reports | `ownVehicle.reports` | view, export | Assignable |
| Vehicle Documents | `vehicleDocuments` | view, add, edit, upload, download, export | Assignable |
| Vehicle Document Reports | `vehicleDocuments.reports` | view, export | Assignable |
| Vehicle Maintenance | `vehicleMaintenance` | view | Assignable |
| Driver Management | `driverManagement` | view | Assignable |
| Human Resources | `humanResources` | view | Assignable |
| HR Dashboard | `humanResources.dashboard` | view | Assignable |
| Employee Management | `humanResources.employeeManagement` | view, add, edit, export, upload, download, import | Assignable |
| Employee Onboarding | `humanResources.employeeOnboarding` | view | Assignable |
| Employee Documents | `humanResources.employeeDocuments` | view, upload, download | Assignable |
| Employee Exit | `humanResources.employeeExit` | view | Assignable |
| Daily Attendance | `humanResources.dailyAttendance` | view | Assignable |
| Monthly Attendance | `humanResources.monthlyAttendance` | view | Assignable |
| Leave Management | `humanResources.leaveManagement` | view | Assignable |
| Holiday Master | `humanResources.holidayMaster` | view | Assignable |
| Attendance Correction | `humanResources.attendanceCorrection` | view | Assignable |
| Salary Structure | `humanResources.salaryStructure` | view | Assignable |
| Monthly Payroll | `humanResources.monthlyPayroll` | view | Assignable |
| Salary Advance | `humanResources.salaryAdvance` | view | Assignable |
| Reimbursement | `humanResources.reimbursement` | view | Assignable |
| Payslips | `humanResources.payslips` | view | Assignable |
| Final Settlement | `humanResources.finalSettlement` | view | Assignable |
| Department Master | `humanResources.departmentMaster` | view | Assignable |
| Designation Master | `humanResources.designationMaster` | view | Assignable |
| Branch & Site Master | `humanResources.branchSiteMaster` | view | Assignable |
| Leave Policy | `humanResources.leavePolicy` | view | Assignable |
| Payroll Settings | `humanResources.payrollSettings` | view | Assignable |
| Attendance & Leave | `humanResources.attendanceLeave` | view | Assignable |
| Payroll Management | `humanResources.payroll` | view | Assignable |
| HR Settings | `humanResources.settings` | view | Assignable |
| Access Management | `accessManagement` | view | Assignable |
| Employee Login | `accessManagement.employees` | view, add, edit, deactivate, generateCredentials (sensitive), resetPassword (sensitive) | Some actions restricted |
| Employee Permissions | `accessManagement.employeePermissions` | view, edit | Compatibility / administrator only |
| Warehouse | `warehouse` | view | Assignable |
| Inbound & Outbound | `inboundOutbound` | view | Assignable |

## Compatibility

Older records without permissionVersion 2 are interpreted at read time. No database migration or automatic write occurs. Explicit individual saves use permissionVersion 2 and do not expand legacy aliases. The frontend consumes only server-resolved effective permissions.

- `dashboard.view` ? `dashboard.employeeConnect.view`
- `intercarting.view` ? `intercarting.dashboard.view`, `intercarting.movementEntry.view`, `intercarting.vehicleDetails.view`
- `intercarting.add` ? `intercarting.movementEntry.add`, `intercarting.vehicleDetails.add`
- `intercarting.edit` ? `intercarting.movementEntry.edit`, `intercarting.vehicleDetails.edit`
- `intercarting.delete` ? `intercarting.movementEntry.delete`, `intercarting.vehicleDetails.delete`
- `intercarting.release` ? `intercarting.movementEntry.release`, `intercarting.vehicleDetails.release`
- `intercarting.export` ? `intercarting.movementEntry.export`, `intercarting.vehicleDetails.export`
- `intercarting.dailyLogs.view` ? `intercarting.monthlyLogs.view`, `intercarting.inOutReports.view`
- `intercarting.dailyLogs.export` ? `intercarting.monthlyLogs.export`
- `intercarting.issues.view` ? `intercarting.maintenanceReports.view`, `intercarting.absentReports.view`
- `intercarting.issues.close` ? `intercarting.maintenanceReports.close`, `intercarting.absentReports.close`
- `intercarting.issues.export` ? `intercarting.maintenanceReports.export`, `intercarting.absentReports.export`
- `ownVehicle.view` ? `ownVehicle.dashboard.view`, `ownVehicle.vehicleRegistration.view`, `ownVehicle.fleetAssets.view`
- `ownVehicle.add` ? `ownVehicle.vehicleRegistration.add`
- `ownVehicle.edit` ? `ownVehicle.vehicleRegistration.edit`, `ownVehicle.fleetAssets.edit`
- `ownVehicle.delete` ? `ownVehicle.vehicleRegistration.delete`
- `ownVehicle.export` ? `ownVehicle.fleetAssets.export`
- `vehicleDocuments.view` ? `vehicleDocuments.reports.view`
- `vehicleDocuments.download` ? `vehicleDocuments.reports.export`
- `tracking.view` ? `tracking.dashboard.view`, `tracking.updates.view`, `tracking.vehicleDetails.view`, `tracking.vehicleAllocation.view`, `tracking.tripDetails.view`, `tracking.projectMovement.view`, `tracking.lineMovement.view`, `tracking.craneMovement.view`, `tracking.intercartingMovement.view`, `tracking.reports.view`, `tracking.documents.view`, `tracking.overview.view`, `tracking.loadingUnloading.view`, `tracking.contacts.view`, `tracking.tripInformation.view`
- `tracking.add` ? `tracking.updates.add`, `tracking.vehicleAllocation.add`, `tracking.craneMovement.add`
- `tracking.edit` ? `tracking.updates.edit`, `tracking.vehicleDetails.edit`, `tracking.vehicleAllocation.edit`, `tracking.tripDetails.edit`, `tracking.projectMovement.edit`, `tracking.lineMovement.edit`, `tracking.craneMovement.edit`, `tracking.intercartingMovement.edit`
- `tracking.upload` ? `tracking.vehicleDetails.upload`, `tracking.tripDetails.upload`, `tracking.projectMovement.upload`, `tracking.lineMovement.upload`, `tracking.craneMovement.upload`, `tracking.intercartingMovement.upload`, `tracking.documents.upload`
- `tracking.download` ? `tracking.dashboard.export`, `tracking.updates.export`, `tracking.vehicleDetails.export`, `tracking.vehicleAllocation.export`, `tracking.tripDetails.export`, `tracking.projectMovement.export`, `tracking.lineMovement.export`, `tracking.craneMovement.export`, `tracking.intercartingMovement.export`, `tracking.reports.export`, `tracking.documents.download`
- `orderManagement.view` ? `orderManagement.dashboard.view`
- `humanResources.employeeManagement.view` ? `humanResources.dashboard.view`, `humanResources.employeeOnboarding.view`, `humanResources.employeeDocuments.view`, `humanResources.employeeExit.view`
- `humanResources.attendanceLeave.view` ? `humanResources.dailyAttendance.view`, `humanResources.monthlyAttendance.view`, `humanResources.leaveManagement.view`, `humanResources.holidayMaster.view`, `humanResources.attendanceCorrection.view`
- `humanResources.payroll.view` ? `humanResources.salaryStructure.view`, `humanResources.monthlyPayroll.view`, `humanResources.salaryAdvance.view`, `humanResources.reimbursement.view`, `humanResources.payslips.view`, `humanResources.finalSettlement.view`
- `humanResources.settings.view` ? `humanResources.departmentMaster.view`, `humanResources.designationMaster.view`, `humanResources.branchSiteMaster.view`, `humanResources.leavePolicy.view`, `humanResources.payrollSettings.view`

Legacy release access also maps to daily-log release when the older record includes daily-log View. Retired accessManagement.roles action keys remain accepted for compatibility, but employee role/permission administration remains unavailable.

## Existing scope limits

Placeholder ERP pages remain placeholders. Registry entries do not create screens, endpoints, or workflows. Own Vehicle Reports has no dedicated report route. Per-movement upload/download entries and vehicle-registration upload/download entries retained from the incomplete registry are not alternate document authorization: implemented document controls use tracking.documents or vehicleDocuments. Export checks govern built-in export controls; View necessarily allows the returned data to reach the browser.
