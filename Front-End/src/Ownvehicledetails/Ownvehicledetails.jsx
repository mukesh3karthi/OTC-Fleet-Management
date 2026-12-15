import { useEmployeeAction } from "../administration/administrationAccess";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import axios from "axios";
import { createPortal } from "react-dom";

import {
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  FolderOpen,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wrench,
} from "lucide-react";

import "./ownvehicledetails.css";

import DocumentUploadModal, {
  createInitialDocuments,
} from "./Documentuploadmodal";

import Ownvehiclemodal from "./Ownvehiclemodal";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  "http://localhost:5000"
).replace(/\/+$/, "");

const OWN_VEHICLE_API =
  `${API_BASE_URL}/api/ownvehicles`;

const API_OPTIONS = {
  timeout: 60000,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
    "X-Employee-Module": "ownVehicle.vehicleRegistration",
  },
};

const RECORDS_PER_PAGE = 10;

/*
 * IMPORTANT:
 * The backend own-vehicle routes use the numeric `id` field,
 * not MongoDB `_id`.
 */
const getVehicleId = (vehicle) =>
  vehicle?.id ??
  vehicle?.vehicleId ??
  vehicle?.ownVehicleId ??
  null;

const VEHICLE_COLUMNS = [
  { key: "serial", label: "S.No", width: "4%" },
  { key: "vehicleNo", label: "Vehicle No.", width: "9%" },
  { key: "type", label: "Vehicle Type", width: "7%" },
  { key: "vehicleMake", label: "Vehicle Make", width: "10%" },
  { key: "vehicleModel", label: "Vehicle Model", width: "8%" },
  { key: "horsepower", label: "Horsepower (HP)", width: "7%" },
  { key: "manufacturingYear", label: "Manufacturing Year", width: "9%" },
  { key: "registrationDate", label: "Registration Date", width: "9%" },
  { key: "transportOwner", label: "Transport Owner", width: "11%" },
  { key: "engineNo", label: "Engine No.", width: "9%" },
  { key: "chassisNo", label: "Chassis No.", width: "9%" },
  { key: "purchaseYear", label: "Purchase Year", width: "7%" },
  { key: "documents", label: "Documents", width: "9%" },
  { key: "actions", label: "Actions", width: "7%" },
];

const Ownvehicledetails = () => {
  const allowed = useEmployeeAction("ownVehicle.vehicleRegistration");
  const documentsAllowed = useEmployeeAction("vehicleDocuments");
  const [vehicles, setVehicles] =
    useState([]);

  const [loading, setLoading] =
    useState(true);

  const [apiError, setApiError] =
    useState("");

  const [saving, setSaving] =
    useState(false);

  const [deleting, setDeleting] =
    useState(false);

  /* ==========================================
     Add / Edit modal
  ========================================== */

  const [vehicleModalOpen, setVehicleModalOpen] =
    useState(false);

  const [selectedVehicle, setSelectedVehicle] =
    useState(null);

  /* ==========================================
     Document modal
  ========================================== */

  const [
    documentModalOpen,
    setDocumentModalOpen,
  ] = useState(false);

  const [
    selectedDocumentVehicle,
    setSelectedDocumentVehicle,
  ] = useState(null);

  const [
    vehicleDocuments,
    setVehicleDocuments,
  ] = useState(createInitialDocuments);

  const [
    documentSaving,
    setDocumentSaving,
  ] = useState(false);

  /* ==========================================
     Action menu
  ========================================== */

  const [
    activeActionMenu,
    setActiveActionMenu,
  ] = useState(null);

  const [actionMenuPosition, setActionMenuPosition] = useState({
    top: 0,
    left: 0,
  });

  /* ==========================================
     Delete confirmation
  ========================================== */

  const [
    deleteConfirmation,
    setDeleteConfirmation,
  ] = useState({
    open: false,
    vehicle: null,
  });

  /* ==========================================
     Pagination
  ========================================== */

  const [currentPage, setCurrentPage] =
    useState(1);
  const [searchQuery, setSearchQuery] = useState("");

  /* ==========================================
     Fetch own vehicles
  ========================================== */

  const fetchVehicles = useCallback(async () => {
    try {
      setLoading(true);
      setApiError("");

      const response = await axios.get(
        OWN_VEHICLE_API,
        API_OPTIONS
      );

      const vehicleList = Array.isArray(
        response.data?.ownVehicles
      )
        ? response.data.ownVehicles
        : Array.isArray(response.data)
          ? response.data
          : [];

      setVehicles(vehicleList);
    } catch (error) {
      console.error(
        "Fetch own vehicles error:",
        error.response?.data ||
        error.message
      );

      setVehicles([]);

      setApiError(
        error.response?.data?.message ||
        "Unable to fetch own vehicles. Please check whether the backend server is running."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchVehicles();
  }, [fetchVehicles]);

  /* ==========================================
     Close action menu outside
  ========================================== */

  useEffect(() => {
    if (activeActionMenu === null) {
      return undefined;
    }

    const closeActionMenu = () => {
      setActiveActionMenu(null);
    };

    document.addEventListener(
      "mousedown",
      closeActionMenu
    );

    return () => {
      document.removeEventListener(
        "mousedown",
        closeActionMenu
      );
    };
  }, [activeActionMenu]);

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key !== "Escape") {
        return;
      }

      setActiveActionMenu(null);

      if (deleteConfirmation.open && !deleting) {
        setDeleteConfirmation({
          open: false,
          vehicle: null,
        });
      }

      if (vehicleModalOpen && !saving) {
        setVehicleModalOpen(false);
        setSelectedVehicle(null);
      }

      if (documentModalOpen && !documentSaving) {
        setDocumentModalOpen(false);
        setSelectedDocumentVehicle(null);
        setVehicleDocuments(createInitialDocuments());
      }
    };

    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("keydown", handleEscape);
    };
  }, [
    deleteConfirmation.open,
    deleting,
    vehicleModalOpen,
    saving,
    documentModalOpen,
    documentSaving,
  ]);

  useEffect(() => {
    const modalIsOpen =
      vehicleModalOpen ||
      documentModalOpen ||
      deleteConfirmation.open;

    document.documentElement.classList.toggle(
      "ownvehicle-modal-open",
      modalIsOpen
    );
    document.body.classList.toggle(
      "ownvehicle-modal-open",
      modalIsOpen
    );

    return () => {
      document.documentElement.classList.remove(
        "ownvehicle-modal-open"
      );
      document.body.classList.remove(
        "ownvehicle-modal-open"
      );
    };
  }, [
    vehicleModalOpen,
    documentModalOpen,
    deleteConfirmation.open,
  ]);

  /* ==========================================
     Pagination calculations
  ========================================== */

  const filteredVehicles = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return vehicles;
    return vehicles.filter((vehicle) =>
      [vehicle.vehicleNo, vehicle.type, vehicle.vehicleMake,
        vehicle.vehicleModel, vehicle.horsepower, vehicle.transportOwner,
        vehicle.engineNo, vehicle.chassisNo, vehicle.manufacturingYear,
        vehicle.purchaseYear].some((value) =>
        String(value ?? "").toLowerCase().includes(query)
      )
    );
  }, [vehicles, searchQuery]);

  const totalPages = Math.max(
    1,
    Math.ceil(
      filteredVehicles.length / RECORDS_PER_PAGE
    )
  );

  const currentVehicles = useMemo(() => {
    const lastIndex =
      currentPage * RECORDS_PER_PAGE;

    const firstIndex =
      lastIndex - RECORDS_PER_PAGE;

    return filteredVehicles.slice(
      firstIndex,
      lastIndex
    );
  }, [filteredVehicles, currentPage]);

  const firstRecord =
    filteredVehicles.length === 0
      ? 0
      : (currentPage - 1) *
      RECORDS_PER_PAGE +
      1;

  const lastRecord = Math.min(
    currentPage * RECORDS_PER_PAGE,
    filteredVehicles.length
  );

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  /* ==========================================
     Statistics
  ========================================== */

  const activeVehiclesCount =
    vehicles.filter(
      (vehicle) =>
        String(vehicle.status || vehicle.vehicleStatus || "")
          .trim()
          .toLowerCase() === "active"
    ).length;

  const maintenanceVehiclesCount =
    vehicles.filter(
      (vehicle) =>
        ["maintenance", "in maintenance", "under maintenance", "undermaintenance"]
          .includes(String(vehicle.status || vehicle.vehicleStatus || "").trim().toLowerCase())
    ).length;

  const currentYear = String(
    new Date().getFullYear()
  );

  const purchasedThisYearCount =
    vehicles.filter(
      (vehicle) =>
        String(vehicle.purchaseYear) ===
        currentYear
    ).length;

  /* ==========================================
     Open add vehicle modal
  ========================================== */

  const openAddVehicleModal = () => {
    if (!allowed("add")) return;
    setSelectedVehicle(null);
    setApiError("");
    setActiveActionMenu(null);
    setVehicleModalOpen(true);
  };

  /* ==========================================
     Open edit vehicle modal
  ========================================== */

  const openEditVehicleModal = (
    vehicle
  ) => {
    if (!allowed("edit")) return;
    setSelectedVehicle(vehicle);
    setApiError("");
    setActiveActionMenu(null);
    setVehicleModalOpen(true);
  };

  /* ==========================================
     Close vehicle modal
  ========================================== */

  const closeVehicleModal = () => {
    if (saving) {
      return;
    }

    setVehicleModalOpen(false);
    setSelectedVehicle(null);
    setApiError("");
  };

  /* ==========================================
     Add / update vehicle
  ========================================== */

  const saveVehicle = async (
    vehicleData
  ) => {
    if (!allowed(selectedVehicle ? "edit" : "add")) return;
    try {
      setSaving(true);
      setApiError("");

      const vehicleId =
        vehicleData.id ??
        vehicleData._id ??
        getVehicleId(selectedVehicle);

      // Do not send MongoDB/client-only IDs inside the request body.
      const { id, _id, ...requestData } = vehicleData;

      if (vehicleId) {
        await axios.put(
          `${OWN_VEHICLE_API}/${vehicleId}`,
          requestData,
          API_OPTIONS
        );
      } else {
        await axios.post(
          OWN_VEHICLE_API,
          requestData,
          API_OPTIONS
        );
      }

      await fetchVehicles();

      setVehicleModalOpen(false);
      setSelectedVehicle(null);
    } catch (error) {
      console.error(
        "Save own vehicle error:",
        error.response?.data ||
        error.message
      );

      const errorMessage =
        error.response?.data?.message ||
        "Unable to save vehicle.";

      setApiError(errorMessage);

      throw new Error(errorMessage);
    } finally {
      setSaving(false);
    }
  };

  /* ==========================================
     Open document modal
  ========================================== */

  const openDocumentModal = (
    vehicle
  ) => {
    setSelectedDocumentVehicle(
      vehicle
    );

    setVehicleDocuments({
      ...createInitialDocuments(),
      ...(vehicle.documents || {}),
    });

    setActiveActionMenu(null);
    setDocumentModalOpen(true);
  };

  /* ==========================================
     Close document modal
  ========================================== */

  const closeDocumentModal = () => {
    if (documentSaving) {
      return;
    }

    setDocumentModalOpen(false);

    setSelectedDocumentVehicle(null);

    setVehicleDocuments(
      createInitialDocuments()
    );
  };

  /* ==========================================
     Save documents
  ========================================== */

  const saveVehicleDocuments = async (documents) => {
    if (!documentsAllowed("edit") || !documentsAllowed("upload")) return;
  if (!selectedDocumentVehicle) {
    throw new Error("Vehicle information is missing.");
  }

  try {
    setDocumentSaving(true);
    setApiError("");

    const vehicleId =
      getVehicleId(
        selectedDocumentVehicle
      );

    const numericVehicleId =
      Number(vehicleId);

    if (
      !Number.isInteger(
        numericVehicleId
      ) ||
      numericVehicleId <= 0
    ) {
      console.error(
        "Invalid own vehicle ID:",
        {
          vehicleId,
          selectedDocumentVehicle,
        }
      );

      throw new Error(
        "Vehicle ID is missing or invalid."
      );
    }

    const formData = new FormData();

    const documentKeys = [
      "insurance",
      "fitness",
      "nationalPermit",
      "permit",
      "tax",
      "puc",
      "rcBook",
    ];

    documentKeys.forEach((key) => {
      const documentData = documents[key] || {};

      // Save start date
      formData.append(
        `${key}StartDate`,
        documentData.startDate || ""
      );

      // Save expiry date
      formData.append(
        `${key}ExpiryDate`,
        documentData.expiryDate || ""
      );

      // Upload new or replacement file
      if (documentData.file instanceof File) {
        formData.append(
          `${key}File`,
          documentData.file
        );
      }

      // Inform backend when an old file was cancelled
      formData.append(
        `${key}RemoveExisting`,
        documentData.replacementRequired
          ? "true"
          : "false"
      );
    });

    const response = await axios.put(
      `${OWN_VEHICLE_API}/${numericVehicleId}/documents`,
      formData,
      {
        timeout: 30000,
        withCredentials: true,
      }
    );

    await fetchVehicles();

    setDocumentModalOpen(false);
    setSelectedDocumentVehicle(null);
    setVehicleDocuments(
      createInitialDocuments()
    );

    return response.data;
  } catch (error) {
    console.error(
      "Save vehicle documents error:",
      error.response?.data ||
        error.message
    );

    throw new Error(
      error.response?.data?.message ||
        "Unable to save vehicle documents."
    );
  } finally {
    setDocumentSaving(false);
  }
};

  /* ==========================================
   Open delete confirmation
========================================== */

  const openDeleteConfirmation = (
    vehicle
  ) => {
    setDeleteConfirmation({
      open: true,
      vehicle,
    });

    setActiveActionMenu(null);
  };

  /* ==========================================
     Close delete confirmation
  ========================================== */

  const closeDeleteConfirmation = () => {
    if (deleting) {
      return;
    }

    setDeleteConfirmation({
      open: false,
      vehicle: null,
    });
  };

  /* ==========================================
     Delete vehicle
  ========================================== */

  const confirmDeleteVehicle = async () => {
    if (!allowed("delete")) return;
    const vehicle =
      deleteConfirmation.vehicle;

    const vehicleId = getVehicleId(vehicle);

    if (!vehicleId) {
      setApiError("Vehicle ID is missing.");
      closeDeleteConfirmation();
      return;
    }

    try {
      setDeleting(true);
      setApiError("");

      await axios.delete(
        `${OWN_VEHICLE_API}/${vehicleId}`,
        API_OPTIONS
      );

      setDeleteConfirmation({
        open: false,
        vehicle: null,
      });

      await fetchVehicles();
    } catch (error) {
      console.error(
        "Delete own vehicle error:",
        error.response?.data ||
        error.message
      );

      setApiError(
        error.response?.data?.message ||
        "Unable to delete vehicle."
      );
    } finally {
      setDeleting(false);
    }
  };

  /* ==========================================
     Toggle action menu
  ========================================== */

  const toggleActionMenu = (event, vehicleId) => {
    event.preventDefault();
    event.stopPropagation();

    if (!vehicleId) {
      setApiError("Vehicle ID is missing.");
      return;
    }

    if (activeActionMenu === vehicleId) {
      setActiveActionMenu(null);
      return;
    }

    const buttonRect = event.currentTarget.getBoundingClientRect();
    const menuWidth = 200;
    const menuHeight = 104;
    const gap = 8;

    const availableBelow = window.innerHeight - buttonRect.bottom;
    const openAbove = availableBelow < menuHeight + gap;

    const top = openAbove
      ? Math.max(8, buttonRect.top - menuHeight - gap)
      : buttonRect.bottom + gap;

    const left = Math.min(
      Math.max(8, buttonRect.right - menuWidth),
      window.innerWidth - menuWidth - 8
    );

    setActionMenuPosition({ top, left });
    setActiveActionMenu(vehicleId);
  };

  /* ==========================================
     Pagination handlers
  ========================================== */

  const goToPreviousPage = () => {
    setCurrentPage((page) =>
      Math.max(1, page - 1)
    );
  };

  const goToNextPage = () => {
    setCurrentPage((page) =>
      Math.min(totalPages, page + 1)
    );
  };

  /* ==========================================
     Format date
  ========================================== */

  const formatDate = (dateValue) => {
    if (!dateValue) {
      return "-";
    }

    const date = new Date(
      `${dateValue}T00:00:00`
    );

    if (
      Number.isNaN(date.getTime())
    ) {
      return dateValue;
    }

    return date.toLocaleDateString(
      "en-IN",
      {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }
    );
  };

  return (
    <section className="ownvehicle-page" data-ownvehicle-build="12-column-actions-v2">
      <div className="ownvehicle-page-header">
        <div>
          <span className="ownvehicle-page-eyebrow">Fleet Management</span>
          <h1>Own Vehicle Management</h1>
          <p>Manage company-owned vehicles, fleet status, documents, purchase details and vehicle records.</p>
        </div>
        <button type="button" className="btn-success ownvehicle-add-top" disabled={!allowed("add")} onClick={openAddVehicleModal}>
          <Plus size={17} /> Add Vehicle
        </button>
      </div>
{/* API error */}

      {apiError &&
        !vehicleModalOpen && (
          <div
            className="error-message"
            role="alert"
          >
            {apiError}
          </div>
        )}

      {/* Statistics */}

      <div className="stats-grid">
        <article className="stat-card">
          <div className="stat-details">
            <h4>Total Vehicles</h4>

            <h2>{vehicles.length}</h2>
          </div>

          <div className="stat-icon">
            <TruckIcon />
          </div>
        </article>

        <article className="stat-card">
          <div className="stat-details">
            <h4>Active Vehicles</h4>

            <h2>
              {activeVehiclesCount}
            </h2>
          </div>

          <div className="stat-icon">
            <CircleCheck size={25} />
          </div>
        </article>

        <article className="stat-card">
          <div className="stat-details">
            <h4>In Maintenance</h4>

            <h2>{maintenanceVehiclesCount}</h2>
          </div>

          <div className="stat-icon">
            <Wrench size={25} />
          </div>
        </article>

        <article className="stat-card">
          <div className="stat-details">
            <h4>
              Purchased This Year
            </h4>

            <h2>
              {purchasedThisYearCount}
            </h2>
          </div>

          <div className="stat-icon">
            {currentYear}
          </div>
        </article>
      </div>

      {/* Toolbar */}

      <div className="toolbar">
        <div className="toolbar-left">
          <div>
            <h3>Vehicle Records</h3>

            <p>
              Complete information about
              company-owned vehicles.
            </p>
          </div>
        </div>

        <div className="toolbar-right">
          <div className="vehicle-search-box">
            <Search size={16} aria-hidden="true" />
            <input type="search" value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search vehicle records..."
              aria-label="Search vehicle records" />
          </div>
        </div>
      </div>

      {/* Headings and cells use the same column definition. */}
      <div className="table-container">
        <table className="vehicle-table" data-column-count={VEHICLE_COLUMNS.length}>
          <colgroup>
            {VEHICLE_COLUMNS.map((column) => (
              <col key={column.key} style={{ width: column.width }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {VEHICLE_COLUMNS.map((column) => (
                <th key={column.key} scope="col">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading || currentVehicles.length === 0 ? (
              <tr>
                <td colSpan={VEHICLE_COLUMNS.length} className="no-data">
                  {loading ? "Loading vehicle records..." : searchQuery.trim() ? "No matching vehicles found." : "No vehicles found."}
                </td>
              </tr>
            ) : (
              currentVehicles.map((vehicle, index) => {
                const vehicleId = getVehicleId(vehicle);
                return (
                  <tr key={vehicleId ?? index}>
                    {VEHICLE_COLUMNS.map((column) => (
                      <td key={column.key}>
                        {column.key === "serial" ? (
                          (currentPage - 1) * RECORDS_PER_PAGE + index + 1
                        ) : column.key === "vehicleNo" ? (
                          <span className="vehicle-number">{vehicle.vehicleNo || "-"}</span>
                        ) : column.key === "registrationDate" ? (
                          formatDate(vehicle.registrationDate)
                        ) : column.key === "horsepower" ? (
                          vehicle.horsepower !== null && vehicle.horsepower !== undefined && vehicle.horsepower !== ""
                            ? `${vehicle.horsepower} HP`
                            : "-"
                        ) : column.key === "documents" ? (
                          <button type="button" className="upload-btn" disabled={!documentsAllowed("view")}
                            onClick={() => openDocumentModal(vehicle)}>
                            <FolderOpen size={15} /><span>Open</span>
                          </button>
                        ) : column.key === "actions" ? (
                          <div className="vehicle-action-menu">
                            <button
                              type="button"
                              className="action-btn"
                              title="Edit or delete vehicle"
                              aria-label={`Actions for ${vehicle.vehicleNo || "vehicle"}`}
                              aria-haspopup="menu"
                              aria-expanded={activeActionMenu === vehicleId}
                              onMouseDown={(event) => event.stopPropagation()}
                              onClick={(event) => toggleActionMenu(event, vehicleId)}
                            >
                              <MoreVertical size={20} />
                            </button>
                            {activeActionMenu === vehicleId && createPortal(
                              <div
                                className="action-dropdown action-dropdown-portal"
                                role="menu"
                                style={{
                                  top: actionMenuPosition.top,
                                  left: actionMenuPosition.left,
                                }}
                                onMouseDown={(event) => event.stopPropagation()}
                              >
                                <button type="button" role="menuitem"
                                  disabled={!allowed("edit")} onClick={() => openEditVehicleModal(vehicle)}>
                                  <Pencil size={16} /><span>Edit Vehicle</span>
                                </button>
                                <div className="action-menu-divider" />
                                <button type="button" role="menuitem"
                                  className="delete-action"
                                  disabled={!allowed("delete")} onClick={() => openDeleteConfirmation(vehicle)}>
                                  <Trash2 size={16} /><span>Delete Vehicle</span>
                                </button>
                              </div>,
                              document.body
                            )}
                          </div>
                        ) : (
                          vehicle[column.key] || "-"
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}

      {!loading &&
        filteredVehicles.length > 0 && (
          <div className="pagination">
            <p className="pagination-info">
              Showing {firstRecord}–
              {lastRecord} of{" "}
              {filteredVehicles.length} vehicles
            </p>

            <div className="pagination-buttons">
              <button
                type="button"
                className="page-btn"
                onClick={
                  goToPreviousPage
                }
                disabled={
                  currentPage === 1
                }
                aria-label="Previous page"
              >
                <ChevronLeft
                  size={18}
                />
              </button>

              {Array.from(
                {
                  length: totalPages,
                },
                (_, index) =>
                  index + 1
              ).map((pageNumber) => (
                <button
                  type="button"
                  key={pageNumber}
                  className={`page-btn ${currentPage ===
                      pageNumber
                      ? "active"
                      : ""
                    }`}
                  onClick={() =>
                    setCurrentPage(
                      pageNumber
                    )
                  }
                >
                  {pageNumber}
                </button>
              ))}

              <button
                type="button"
                className="page-btn"
                onClick={goToNextPage}
                disabled={
                  currentPage ===
                  totalPages
                }
                aria-label="Next page"
              >
                <ChevronRight
                  size={18}
                />
              </button>
            </div>
          </div>
        )}

      {/* Add / Edit modal */}

      <Ownvehiclemodal
        open={vehicleModalOpen}
        vehicle={selectedVehicle}
        saving={saving}
        apiError={apiError}
        onClose={closeVehicleModal}
        onSave={saveVehicle}
      />

      {/* Document upload modal */}

      <DocumentUploadModal
        open={documentModalOpen}
        vehicleNumber={
          selectedDocumentVehicle
            ?.vehicleNo || ""
        }
        initialDocuments={
          vehicleDocuments
        }
        saving={documentSaving}
        onClose={closeDocumentModal}
        onSave={
          saveVehicleDocuments
        }
      />

      {/* Delete confirmation modal */}

      {deleteConfirmation.open && (
        <div
          className="delete-confirm-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeDeleteConfirmation();
            }
          }}
        >
          <div
            className="delete-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-title"
            aria-describedby="delete-description"
          >
            <div
              className="delete-confirm-icon"
              aria-hidden="true"
            >
              <Trash2 size={25} />
            </div>

            <h2 id="delete-title">
              Delete Vehicle?
            </h2>

            <p id="delete-description">
              Are you sure you want to
              delete vehicle{" "}
              <strong>
                {
                  deleteConfirmation
                    .vehicle?.vehicleNo
                }
              </strong>
              ? This action cannot be
              undone.
            </p>

            <div className="delete-confirm-actions">
              <button
                type="button"
                className="delete-cancel-button"
                onClick={
                  closeDeleteConfirmation
                }
                disabled={deleting}
              >
                Cancel
              </button>

              <button
                type="button"
                className="delete-submit-button"
                onClick={
                  confirmDeleteVehicle
                }
                disabled={deleting}
              >
                <Trash2 size={16} />

                {deleting
                  ? "Deleting..."
                  : "Delete Vehicle"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

/* ==========================================
   Small truck icon
========================================== */

const TruckIcon = () => (
  <svg
    width="25"
    height="25"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M10 17h4V5H2v12h3" />
    <path d="M14 9h4l4 4v4h-3" />
    <circle cx="7.5" cy="17.5" r="2.5" />
    <circle cx="16.5" cy="17.5" r="2.5" />
  </svg>
);

export default Ownvehicledetails;
