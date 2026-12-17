// Presentation configuration only. The server registry remains the source of
// detailed authorization; selected full-access modules request registered actions.
const permission = (key, name, modules) => ({ key, name, modules });
export const simplifiedPermissionSections = [
  {
    key: "dashboard",
    name: "Dashboard",
    permissions: [
      permission("dashboard", "Dashboard", ["dashboard"]),
      permission("employeeConnect", "Employee Connect", [
        "dashboard.employeeConnect",
      ]),
    ],
  },
  {
    key: "intercarting",
    name: "Intercarting",
    permissions: [
      permission("intercartingDashboard", "Intercarting Dashboard", [
        "intercarting.dashboard",
      ]),
      permission("movementEntry", "Movement Entry", [
        "intercarting.movementEntry",
        "intercarting.vehicleDetails",
        "intercarting.dailyLogs",
        "intercarting.monthlyLogs",
        "intercarting.orders",
        "intercarting.maintenanceReports",
        "intercarting.absentReports",
        "intercarting.inOutReports",
      ]),
      permission("icAccounts", "IC Accounts", [
        "icAccounts",
        "icAccounts.monthlyEntry",
        "icAccounts.payments",
        "icAccounts.vendorOnboarding",
        "icAccounts.customerBilling",
        "icAccounts.vendorLedger",
        "icAccounts.vehicleMaster",
        "icAccounts.history",
        "icAccounts.backupNotes",
      ]),
    ],
  },
  {
    key: "orderManagement",
    name: "Order Management",
    permissions: [
      permission("orderDashboard", "Order Management Dashboard", [
        "orderManagement.dashboard",
      ]),
      permission("keyAccount", "Key Account", [
        "orderManagement.orders",
        "orderManagement.lifecycle",
        "orderManagement.documents",
        "orderManagement.invoices",
        "orderManagement.payments",
      ]),
    ],
  },
  {
    key: "trafficManagement",
    name: "Traffic Management",
    permissions: [
      permission("traffic", "Traffic Management Access", ["trafficManagement"]),
    ],
  },
  {
    key: "managementApproval",
    name: "Management Approval",
    permissions: [
      permission("approval", "Management Approval Access", [
        "managementApproval",
      ]),
    ],
  },
  {
    key: "tracking",
    name: "Tracking",
    permissions: [
      permission("trackingDashboard", "Tracking Dashboard", [
        "tracking.dashboard",
      ]),
      permission("trackingUpdates", "Tracking Updates", [
        "tracking.updates",
        "tracking.vehicleDetails",
        "tracking.vehicleAllocation",
        "tracking.tripDetails",
        "tracking.projectMovement",
        "tracking.lineMovement",
        "tracking.craneMovement",
        "tracking.intercartingMovement",
        "tracking.overview",
        "tracking.loadingUnloading",
        "tracking.contacts",
        "tracking.tripInformation",
        "tracking.reports",
        "tracking.documents",
      ]),
    ],
  },
  {
    key: "ownVehicle",
    name: "Own Vehicle",
    permissions: [
      permission("ownVehicleDashboard", "Own Vehicle Dashboard", [
        "ownVehicle.dashboard",
      ]),
      permission("vehicleRegistration", "Vehicle Registration", [
        "ownVehicle.vehicleRegistration",
        "ownVehicle.reports",
      ]),
      permission("fleetAssets", "Fleet Assets", ["ownVehicle.fleetAssets"]),
    ],
  },
  {
    key: "vehicleDocuments",
    name: "Vehicle Documents",
    permissions: [
      permission("vehicleDocuments", "Vehicle Documents Access", [
        "vehicleDocuments",
        "vehicleDocuments.reports",
      ]),
    ],
  },
  {
    key: "humanResources",
    name: "Human Resources",
    permissions: [
      permission("humanResources", "Human Resources Access", [
        "humanResources",
        "humanResources.dashboard",
        "humanResources.employeeManagement",
        "humanResources.employeeOnboarding",
        "humanResources.employeeDocuments",
        "humanResources.employeeExit",
        "humanResources.dailyAttendance",
        "humanResources.monthlyAttendance",
        "humanResources.leaveManagement",
        "humanResources.holidayMaster",
        "humanResources.attendanceCorrection",
        "humanResources.salaryStructure",
        "humanResources.monthlyPayroll",
        "humanResources.salaryAdvance",
        "humanResources.reimbursement",
        "humanResources.payslips",
        "humanResources.finalSettlement",
        "humanResources.departmentMaster",
        "humanResources.designationMaster",
        "humanResources.branchSiteMaster",
        "humanResources.leavePolicy",
        "humanResources.payrollSettings",
      ]),
    ],
  },
  {
    key: "accessManagement",
    name: "Access Management",
    permissions: [
      permission("employeeLogin", "Employee Login", [
        "accessManagement.employees",
      ]),
      {
        key: "employeePermissions",
        name: "Employee Permissions",
        modules: [],
        administratorOnly: true,
      },
    ],
  },
];

export const majorPermissions = simplifiedPermissionSections.flatMap(
  (section) => section.permissions,
);
const moduleOf = (key) => key.slice(0, key.lastIndexOf("."));
export const viewPermissionKeys = (registry, item) =>
  item.administratorOnly
    ? []
    : item.modules.flatMap((key) => {
        const view = registry
          .find((module) => module.key === key)
          ?.actions.find(
            (action) => action.key === "view" && action.assignable !== false,
          );
        return view ? [`${key}.view`] : [];
      });
const isFullAccessModule = (item) =>
  [
    "keyAccount",
    "traffic",
    "approval",
    "trackingDashboard",
    "trackingUpdates",
    "vehicleRegistration",
    "fleetAssets",
    "vehicleDocuments",
  ].includes(item.key);
const requiredPermissionKeys = (registry, item) => {
  if (item.administratorOnly) return [];
  if (isFullAccessModule(item)) {
    return item.modules.flatMap((key) => {
      const module = registry.find((entry) => entry.key === key);
      const actions = (module?.actions || []).filter(
        (action) => action.assignable !== false,
      );
      return actions.some((action) => action.key === "view")
        ? actions.map((action) => `${key}.${action.key}`)
        : [];
    });
  }
  return viewPermissionKeys(registry, item);
};
export function majorPermissionState(registry, selected, item) {
  const keys = requiredPermissionKeys(registry, item);
  const expected = isFullAccessModule(item) ? keys.length : item.modules.length;
  const completeRegistry = item.modules.every((key) =>
    keys.includes(`${key}.view`),
  );
  const count = keys.filter((key) => selected.has(key)).length;
  const hasDetails =
    !item.administratorOnly &&
    [...selected].some((key) => item.modules.includes(moduleOf(key)));
  const checked =
    completeRegistry &&
    keys.length === expected &&
    keys.length > 0 &&
    count === keys.length;
  return {
    checked,
    partial: hasDetails && !checked,
    enabled:
      !item.administratorOnly &&
      completeRegistry &&
      keys.length === expected &&
      keys.length > 0,
  };
}

// Build a reviewable change without mutating the current selection. Partial
// grants and dependent actions require an explicit confirmation in the popup.
export function planMajorPermissionChange(registry, selected, items, action) {
  const next = new Set(selected);
  const conflicts = [];
  for (const item of items) {
    const state = majorPermissionState(registry, selected, item);
    if (!state.enabled) continue;
    const current = [...selected].filter((key) =>
      item.modules.includes(moduleOf(key)),
    );
    if (action === "select") {
      requiredPermissionKeys(registry, item).forEach((key) => next.add(key));
      if (state.partial || (isFullAccessModule(item) && !state.checked))
        conflicts.push({
          name: item.name,
          reason: isFullAccessModule(item)
            ? `Selecting ${item.name} grants all existing assignable actions within this module.`
            : "Existing page access is partial. Selecting this permission adds view access to the remaining pages; existing actions stay unchanged.",
        });
    } else if (action === "clear") {
      current.forEach((key) => next.delete(key));
      if (current.some((key) => !key.endsWith(".view")))
        conflicts.push({
          name: item.name,
          reason:
            "Existing action permissions depend on this access. Clearing it also removes those actions.",
        });
      else if (state.partial)
        conflicts.push({
          name: item.name,
          reason:
            "Existing page access is partial. Clearing this permission removes its currently authorized pages.",
        });
    }
  }
  return {
    next,
    conflicts,
    added: [...next].filter((key) => !selected.has(key)),
    removed: [...selected].filter((key) => !next.has(key)),
  };
}
