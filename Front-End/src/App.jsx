import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, Outlet } from "react-router-dom";
import Login from "./Loginpage/Login";
import ICAccountsToastProvider from "./icaccounts/ICAccountsToast";
import Dashboard from "./component/Dashboard";
import EmployeeSession, { EmployeeProvider } from "./administration/EmployeeSession";
import { WorkspaceLoader } from "./icaccounts/ICAccountsSkeleton";
import { hrGroups, accessPages } from "./administration/administrationAccess";
import {
  AdministrationProvider,
  AdministrationGate,
  HumanResourcesLayout,
  AdministrationPlaceholder,
} from "./administration/Administration";

import ProtectedRoute from "./Protectedroute/MainloginProtectedRoute";
import { hasActiveMainSession } from "./Protectedroute/MainloginProtectedRoute";
import Intercartingprotected from "./Protectedroute/IntercartingProtectedRoute";
import Ownvehicleprotected from "./Protectedroute/OwnvehicleProtectedRoute";
import Trackingprotected from "./Protectedroute/TrackingProtectedRoute";
import AssetsProtectedRoute from "./Protectedroute/AssetsProtectedRoute";
import IcAccountProtectedRoute from "./Protectedroute/IcAccountProtectedRoute";
import KeyaccountProtectedRoute from "./Protectedroute/KeyaccountProtectedRoute";
import TrafficProtectedRoute from "./Protectedroute/TrafficProtectedRoute";
import ApprovalProtectedRoute from "./Protectedroute/ApprovalProtectedRoute";

const EmployeeLogin = lazy(() => import("./administration/EmployeeLogin"));
const RolesPermissions = lazy(() => import("./administration/RolesPermissions"));
const DashContent = lazy(() => import("./pages/DashContent"));
const Intercartingdash = lazy(() => import("./pages/Intercartingdash"));
const InAndOutBound = lazy(() => import("./pages/InAndOutBound"));
const Tracking = lazy(() => import("./pages/Tracking"));
const Warehouse = lazy(() => import("./pages/Warehouse"));
const DriverManagement = lazy(() => import("./pages/DriverManagement"));
const VehicleDocuments = lazy(() => import("./pages/Vehicledocument"));
const Assets = lazy(() => import("./pages/Assets"));
const Vehiclemaintenance = lazy(() => import("./pages/Vehiclemaintenance"));
const Ownvehicledash = lazy(() => import("./pages/Ownvehicledash"));
const TripDashboard = lazy(() => import("./pages/OrderManagement"));

const KeyAccount = lazy(() => import("./ordermanagement/KeyAccount"));
const Lifecyclemodal = lazy(() => import("./ordermanagement/Lifecyclemodal"));
const TrafficManagement = lazy(() => import("./ordermanagement/Traffic"));
const Approvalmanagement = lazy(
  () => import("./ordermanagement/Approvalmanagement"),
);

const Trackinginput = lazy(() => import("./Tracking/AllocateVehicle"));
const Tripdetails = lazy(() => import("./Tracking/Tripdetails"));
const VehicleDetails = lazy(() => import("./Tracking/VehicleDetails"));
const CraneVehicles = lazy(() => import("./Tracking/CraneVehicles"));
const CraneTrackingPage = lazy(() =>
  import("./Tracking/CraneVehicles").then((module) => ({
    default: module.CraneTrackingPage,
  })),
);
const ProjectMovement = lazy(() => import("./Tracking/ProjectMovement"));

const Ownvehicledetails = lazy(
  () => import("./Ownvehicledetails/Ownvehicledetails"),
);

const Intercarting = lazy(() => import("./intercarting/Intercarting"));
const Intercartingorder = lazy(
  () => import("./intercarting/Intercartingorder"),
);
const Vehicledetails = lazy(() => import("./intercarting/Vehicledetails"));
const IntercartingReports = lazy(() =>
  import("./intercarting/Vehicledetails").then((module) => ({
    default: module.IntercartingReports,
  })),
);
const Dailylog = lazy(() => import("./intercarting/Dailylog"));
const ICAccounts = lazy(() => import("./icaccounts/ICAccounts"));
const Monthlylog = lazy(() => import("./intercarting/Monthlylog"));

function OrderManagementLayout() {
  return hasActiveMainSession() ? <ProtectedRoute><Dashboard /></ProtectedRoute> : <EmployeeSession />;
}

function App() {
  return (
    <EmployeeProvider><AdministrationProvider>
      <ICAccountsToastProvider>
        <Suspense
          fallback={
            <WorkspaceLoader fullPage />
          }
        >
          <Routes>
            {/* MAIN LOGIN */}
            <Route path="/" element={<Login />} />
            <Route path="/employee/welcome" element={<EmployeeSession />} />
            <Route
              path="/employee/change-password"
              element={<EmployeeSession />}
            />

            {/* DASHBOARD */}
            <Route
              path="/dashboard"
              element={<OrderManagementLayout />}
            >
              <Route index element={<DashContent />} />
            </Route>

            {/* ASSETS */}
            <Route
              path="/assets"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route
                index
                element={
                  <AssetsProtectedRoute>
                    <Assets />
                  </AssetsProtectedRoute>
                }
              />
            </Route>

            {/* TRACKING DASHBOARD */}
            <Route
              path="/tracking"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route index element={<Tracking />} />
            </Route>

            {/* PROJECT MOVEMENT */}
            {/* Main login protection only */}
            <Route
              path="/project-movement/:id"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route index element={<ProjectMovement />} />
            </Route>

            {/* Read-only Crane tracking list; retain existing Crane operations route. */}
            <Route
              path="/crane-tracking/:id"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route
                index
                element={<CraneTrackingPage DetailsPage={VehicleDetails} />}
              />
            </Route>

            {/* VEHICLE DETAILS */}
            <Route
              path="/vehicle-details/:id"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route index element={<VehicleDetails />} />
            </Route>

            {/* TRIP DETAILS */}
            <Route
              path="/trip-details"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route
                index
                element={
                  <Trackingprotected>
                    <Tripdetails />
                  </Trackingprotected>
                }
              />
            </Route>

            {/* CRANE VEHICLES */}
            <Route
              path="/crane-vehicles/:id"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route
                index
                element={
                  <Trackingprotected>
                    <CraneVehicles />
                  </Trackingprotected>
                }
              />
            </Route>

            {/* CRANE VEHICLE MOVEMENT */}
            <Route
              path="/crane-vehicles/:id/movement/:allocationId"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route
                index
                element={
                  <Trackingprotected>
                    <Tripdetails movementOnly />
                  </Trackingprotected>
                }
              />
            </Route>

            {/* TRACKING INPUT / VEHICLE ALLOCATION */}
            <Route
              path="/tracking-input"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route
                index
                element={
                  <Trackingprotected>
                    <Trackinginput />
                  </Trackingprotected>
                }
              />
            </Route>

            {/* INBOUND AND OUTBOUND */}
            <Route
              path="/inbound-outbound"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route index element={<InAndOutBound />} />
            </Route>

            {/* VEHICLE MAINTENANCE */}
            <Route
              path="/vehicle-maintenance"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route index element={<Vehiclemaintenance />} />
            </Route>

            {/* WAREHOUSE */}
            <Route
              path="/warehouse"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route index element={<Warehouse />} />
            </Route>

            {/* DRIVER MANAGEMENT */}
            <Route
              path="/driver-management"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route index element={<DriverManagement />} />
            </Route>

            {/* VEHICLE DOCUMENTS */}
            <Route
              path="/vehicle-documents"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route index element={<VehicleDocuments />} />
            </Route>

            {/* OWN VEHICLE DASHBOARD */}
            <Route
              path="/ownvehicledetaildash"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route index element={<Ownvehicledash />} />

              <Route
                path="ownvehicledetails"
                element={
                  <Ownvehicleprotected>
                    <Ownvehicledetails />
                  </Ownvehicleprotected>
                }
              />
            </Route>

            {/* IC ACCOUNTS — independent layout, same existing URL */}
            <Route
              path="/intercartingdash/ic-accounts/*"
              element={
                <ProtectedRoute>
                  <IcAccountProtectedRoute>
                    <ICAccounts />
                  </IcAccountProtectedRoute>
                </ProtectedRoute>
              }
            />

            {/* INTERCARTING DASHBOARD */}
            <Route
              path="/intercartingdash"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            >
              <Route index element={<Intercartingdash />} />

              <Route
                path="reports/:reportType"
                element={<IntercartingReports />}
              />

              <Route
                path="intercarting"
                element={
                  <Intercartingprotected>
                    <Intercarting />
                  </Intercartingprotected>
                }
              />

              <Route
                path="intercarting/vehicle-details"
                element={
                  <Intercartingprotected>
                    <Vehicledetails />
                  </Intercartingprotected>
                }
              />

              <Route
                path="intercarting/daily-logs"
                element={
                  <Intercartingprotected>
                    <Dailylog />
                  </Intercartingprotected>
                }
              />

              <Route
                path="intercarting/monthly-logs"
                element={
                  <Intercartingprotected>
                    <Monthlylog />
                  </Intercartingprotected>
                }
              />

              <Route
                path="intercarting/intercarting-orders"
                element={
                  <Intercartingprotected>
                    <Intercartingorder />
                  </Intercartingprotected>
                }
              />
            </Route>

            {/* ORDER MANAGEMENT DASHBOARD */}
            <Route
              path="/trip-dashboard"
              element={<OrderManagementLayout />}
            >
              <Route index element={<TripDashboard />} />

              {/* KEY ACCOUNT - SHARED PROTECTED ROUTE */}
              <Route
                path="key-account"
                element={
                  <KeyaccountProtectedRoute>
                    <Outlet />
                  </KeyaccountProtectedRoute>
                }
              >
                {/* KEY ACCOUNT DASHBOARD */}
                <Route index element={<KeyAccount />} />

                {/* ORDER LIFECYCLE FULL PAGE */}
                <Route path="orders/:orderId" element={<Lifecyclemodal />} />
              </Route>

              {/* TRAFFIC MANAGEMENT - SHARED PROTECTED ROUTE */}
              <Route
                path="traffic-management"
                element={<TrafficProtectedRoute />}
              >
                <Route index element={<TrafficManagement />} />
                <Route
                  path="orders/:orderId"
                  element={<TrafficManagement key="traffic-order" />}
                />
              </Route>

              {/* APPROVAL MANAGEMENT */}
              <Route
                path="approval-management"
                element={
                  <ApprovalProtectedRoute>
                    <Approvalmanagement />
                  </ApprovalProtectedRoute>
                }
              />
            </Route>

            {/* Step 01 administration: independent module guards, existing main login. */}
            <Route
              path="/human-resources"
              element={
                <ProtectedRoute>
                  <AdministrationGate module="humanResources">
                    <HumanResourcesLayout />
                  </AdministrationGate>
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="dashboard" replace />} />
              {hrGroups.flatMap((group) =>
                group.pages.map(([path, title]) => (
                  <Route
                    key={path}
                    path={path}
                    element={
                      <AdministrationPlaceholder
                        title={title}
                        section={"Human Resources / " + group.title}
                      />
                    }
                  />
                )),
              )}
              <Route
                path="*"
                element={<Navigate to="/human-resources/dashboard" replace />}
              />
            </Route>
            <Route
              path="/access-management"
              element={
                <ProtectedRoute>
                  <AdministrationGate module="accessManagement">
                    <Dashboard />
                  </AdministrationGate>
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="employee-login" replace />} />
              {accessPages.map(([path, title]) => (
                <Route
                  key={path}
                  path={path}
                  element={
                    path === "employee-login" ? (
                      <EmployeeLogin />
                    ) : path === "roles-permissions" ? (
                      <RolesPermissions />
                    ) : (
                      <AdministrationPlaceholder
                        title={title}
                        section="Access Management"
                      />
                    )
                  }
                />
              ))}
              <Route
                path="*"
                element={
                  <Navigate to="/access-management/employee-login" replace />
                }
              />
            </Route>

            {/* FALLBACK ROUTE */}
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </Suspense>
      </ICAccountsToastProvider>
    </AdministrationProvider></EmployeeProvider>
  );
}

export default App;
