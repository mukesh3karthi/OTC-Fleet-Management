// Shared API configuration and vehicle status normalization.
const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");

export const API_URL = `${API_BASE_URL}/api/intercarting`;

export const API_OPTIONS = {
  timeout: 60000,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
    "X-Employee-Module": "intercarting.vehicleDetails",
  },
};

export const getVehicleStatus = (vehicle) => {
  const storedStatus = String(vehicle?.status || "")
    .trim()
    .toLowerCase();

  if (
    storedStatus === "maintenance" ||
    storedStatus === "under maintenance" ||
    storedStatus === "undermaintenance"
  ) {
    return "Maintenance";
  }
  if (
    ["under induction", "underinduction", "induction"].includes(storedStatus)
  ) {
    return "Under Induction";
  }
  if (
    storedStatus === "inactive" ||
    storedStatus === "released" ||
    storedStatus === "off duty" ||
    storedStatus === "off-duty"
  ) {
    return "Released";
  }

  if (storedStatus === "active") {
    return "Active";
  }

  return vehicle?.activeStatus === false ? "Released" : "Active";
};

