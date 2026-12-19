import React, { useContext, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { ArrowLeft, Search } from "lucide-react";
import { EmployeeAccessContext, canEmployeeAction } from "../administration/administrationAccess";
import { API_URL, API_OPTIONS, getVehicleStatus } from "./intercartingVehicleShared";
import "./vehicledetails.css";

// Shared report view. The inventory can reuse its already loaded vehicle data.
export default function InOutReport({
  vehicles,
  loading,
  pageError,
  onRefresh,
  onDismissError,
  onBack,
  openReport,
  backLabel = "Back to dashboard",
}) {
  const employee = useContext(EmployeeAccessContext);
  const canViewInOutReports = !employee || canEmployeeAction(employee, "intercarting.inOutReports", "view");
  const canViewMaintenanceReports = !employee || canEmployeeAction(employee, "intercarting.maintenanceReports", "view");
  const canViewIssueReports = canViewMaintenanceReports || canEmployeeAction(employee, "intercarting.absentReports", "view");
  const [inOutSearch, setInOutSearch] = useState("");

  const formatInOutDate = (value) => {
    if (!value) return "-";
    const normalized = String(value).slice(0, 10);
    const parsed = new Date(`${normalized}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return String(value);
    return parsed.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  // Include every inventory record here, including released vehicles.
  // The existing vehicleOutDate / releasedAt fields supply the release date.
  const inOutSiteGroups = useMemo(() => {
    const query = inOutSearch.trim().toLowerCase();
    const matchingVehicles = vehicles.filter((vehicle) => {
      const values = [
        vehicle.siteName,
        vehicle.vehicleNumber,
        vehicle.transportProvider,
        vehicle.vendorName,
        vehicle.vehicleType,
        vehicle.vehicleInDate,
        vehicle.vehicleOutDate,
        vehicle.releasedAt,
      ];
      return (
        !query ||
        values.some((value) =>
          String(value ?? "").toLowerCase().includes(query),
        )
      );
    });

    const grouped = new Map();
    matchingVehicles.forEach((vehicle) => {
      const site = String(vehicle.siteName || "Unassigned Site").trim();
      if (!grouped.has(site)) grouped.set(site, []);
      grouped.get(site).push(vehicle);
    });

    return Array.from(grouped.entries()).sort(([a], [b]) =>
      a.localeCompare(b),
    );
  }, [vehicles, inOutSearch]);

  return (
    <main className="vehicle-page inout-page">
      <div className="vehicle-breadcrumb">
        Fleet Management <span>/</span> Intercarting <span>/</span> In &amp; Out
      </div>

      <header className="vehicle-header inout-page-header">
        <div className="vehicle-title-section">
          <button
            type="button"
            className="vehicle-back-button"
            onClick={onBack}
            aria-label={backLabel}
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1>Vehicle In &amp; Out Register</h1>
            <p className="vehicle-header-subtitle">
              Site-wise vehicle arrival and release details.
            </p>
          </div>
        </div>

        <div className="vehicle-header-actions">
          <select className="daily-report-select" aria-label="Report type" value="inout" onChange={e => openReport(e.target.value)}>{canViewInOutReports && <option value="inout">In &amp; Out</option>}{canViewIssueReports && <option value={canViewMaintenanceReports ? "issues" : "absent"}>Maintenance &amp; Absent</option>}</select>
          <label className="vehicle-search-box">
            <Search size={18} />
            <input
              type="search"
              placeholder="Search site, vehicle or provider..."
              value={inOutSearch}
              onChange={(event) => setInOutSearch(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="inout-refresh-btn"
            onClick={onRefresh}
            disabled={loading}
          >
            <span>{loading ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>
      </header>

      {pageError && (
        <div className="vehicle-page-error" role="alert">
          <span>{pageError}</span>
          <button type="button" onClick={onDismissError}>×</button>
        </div>
      )}

      <section className="inout-summary-row">
        <div className="inout-summary-card">
          <span>Total Vehicles</span>
          <strong>{vehicles.length}</strong>
        </div>
        <div className="inout-summary-card">
          <span>Released Vehicles</span>
          <strong>
            {vehicles.filter((vehicle) => getVehicleStatus(vehicle) === "Released").length}
          </strong>
        </div>
        <div className="inout-summary-card">
          <span>Currently On Site</span>
          <strong>
            {vehicles.filter((vehicle) => getVehicleStatus(vehicle) !== "Released").length}
          </strong>
        </div>
      </section>

      {loading ? (
        <div className="inout-empty-state">Loading vehicle records...</div>
      ) : inOutSiteGroups.length > 0 ? (
        <div className="inout-site-list">
          {inOutSiteGroups.map(([siteName, siteVehicles]) => (
            <section className="inout-site-card" key={siteName}>
              <h2>{siteName}</h2>
              <div className="table-wrapper inout-table-wrapper">
                <table className="inout-table">
                  <thead>
                    <tr>
                      <th>S.NO</th>
                      <th>Vehicle no</th>
                      <th>Logistics Service provider</th>
                      <th>Type of vehicle</th>
                      <th>Veh reached Date</th>
                      <th>Release Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {siteVehicles.map((vehicle, index) => {
                      const releaseDate =
                        vehicle.vehicleOutDate || vehicle.releasedAt || "";
                      const released = getVehicleStatus(vehicle) === "Released";
                      return (
                        <tr
                          key={
                            vehicle._id ??
                            vehicle.id ??
                            vehicle.vehicleId ??
                            `${siteName}-${vehicle.vehicleNumber}-${index}`
                          }
                        >
                          <td>{index + 1}</td>
                          <td className="inout-vehicle-number">
                            {vehicle.vehicleNumber || "-"}
                          </td>
                          <td>
                            {vehicle.transportProvider || vehicle.vendorName || "-"}
                          </td>
                          <td>{vehicle.vehicleType || "-"}</td>
                          <td>{formatInOutDate(vehicle.vehicleInDate)}</td>
                          <td>
                            {released || releaseDate
                              ? formatInOutDate(releaseDate)
                              : "-"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="inout-empty-state">
          {inOutSearch
            ? "No vehicle records match your search."
            : "No vehicle records available."}
        </div>
      )}
    </main>
  );
}

// Dedicated report route loads data with its original report permission header.
export function InOutReportPage({ onBack, openReport }) {
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const fetchVehicles = async () => {
    try {
      setLoading(true);
      setPageError("");

      const response = await axios.get(API_URL, { ...API_OPTIONS, headers: { "X-Employee-Module": "intercarting.inOutReports" } });

      const vehicleList = Array.isArray(response.data?.vehicles)
        ? response.data.vehicles
        : Array.isArray(response.data?.data)
          ? response.data.data
          : Array.isArray(response.data)
            ? response.data
            : [];

      setVehicles(vehicleList);
    } catch (error) {
      console.error(
        "Fetch vehicles error:",
        error.response?.data || error.message,
      );

      setVehicles([]);

      setPageError(
        error.response?.data?.message ||
        error.message ||
        "Unable to load vehicles.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVehicles();
  }, []);

  return (
    <InOutReport
      vehicles={vehicles}
      loading={loading}
      pageError={pageError}
      onRefresh={fetchVehicles}
      onDismissError={() => setPageError("")}
      onBack={onBack}
      openReport={openReport}
    />
  );
}
