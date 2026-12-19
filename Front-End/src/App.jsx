import { lazy, Suspense, useContext } from "react";
import { Navigate, Route, Routes, Outlet } from "react-router-dom";
import Login from "./Loginpage/Login";
import ICAccountsToastProvider from "./icaccounts/ICAccountsToast";
import Dashboard from "./component/Dashboard";
import EmployeeSession, { EmployeeProvider } from "./administration/EmployeeSession";
import { WorkspaceLoader } from "./icaccounts/ICAccountsSkeleton";
import EmployeeAccessDenied from "./administration/EmployeeAccessDenied";
import { hrGroups, accessPages, EmployeeAccessContext, canEmployeeAccessPath } from "./administration/administrationAccess";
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

const AdminProfile = lazy(() => import("./administration/AdminProfile"));
const EmployeeLogin = lazy(() => import("./administration/EmployeeLogin"));
const EmployeeMaster = lazy(() => import("./administration/EmployeeMaster"));
const EmployeePermissions = lazy(
  () => import("./administration/EmployeePermissions"),
);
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

function EmployeeAwareLayout() {
  return hasActiveMainSession() ? <ProtectedRoute><Dashboard /></ProtectedRoute> : <EmployeeSession />;
}

function HumanResourcesEntry() {
  return hasActiveMainSession()
    ? <ProtectedRoute><AdministrationGate module="humanResources"><HumanResourcesLayout /></AdministrationGate></ProtectedRoute>
    : <EmployeeSession standalone><HumanResourcesLayout /></EmployeeSession>;
}

function HumanResourcesIndex() {
  const employee = useContext(EmployeeAccessContext);
  const firstPage = hrGroups.flatMap(group => group.pages).find(([path]) =>
    !employee || canEmployeeAccessPath(employee, "/human-resources/" + path));
  return firstPage ? <Navigate to={"/human-resources/" + firstPage[0]} replace /> : <EmployeeAccessDenied />;
}

function AccountsEntry() {
  return hasActiveMainSession()
    ? <ProtectedRoute><IcAccountProtectedRoute><ICAccounts /></IcAccountProtectedRoute></ProtectedRoute>
    : <EmployeeSession standalone><ICAccounts /></EmployeeSession>;
}

function AccessManagementEntry() {
  return hasActiveMainSession()
    ? <ProtectedRoute><AdministrationGate module="accessManagement"><Dashboard /></AdministrationGate></ProtectedRoute>
    : <EmployeeSession />;
}

function AccessManagementIndex() {
  const employee = useContext(EmployeeAccessContext);
  const firstPage = accessPages.find(([path]) => !employee || canEmployeeAccessPath(employee, "/access-management/" + path));
  return firstPage ? <Navigate to={"/access-management/" + firstPage[0]} replace /> : <EmployeeAccessDenied />;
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
            <Route
              path="/admin/profile"
              element={<ProtectedRoute><Dashboard /></ProtectedRoute>}
            >
              <Route index element={<AdminProfile />} />
            </Route>
            <Route path="/employee/profile" element={<EmployeeSession />} />
            <Route
              path="/employee/welcome"
              element={<Navigate to="/employee/profile" replace />}
            />
            <Route
              path="/employee/change-password"
              element={
                <Navigate to="/employee/profile#change-password" replace />
              }
            />

            {/* DASHBOARD */}
            <Route
              path="/dashboard"
              element={<EmployeeAwareLayout />}
            >
              <Route index element={<DashContent />} />
            </Route>

            {/* EXISTING EMPLOYEE CONNECT CONTENT, INDEPENDENT OF FLEET DATA */}
            <Route path="/employee-connect" element={<EmployeeAwareLayout />}>
              <Route index element={<DashContent employeeConnectOnly />} />
            </Route>

            {/* ASSETS */}
            <Route
              path="/assets"
              element={<EmployeeAwareLayout />}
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
                <EmployeeAwareLayout />
              }
            >
              <Route index element={<Tracking />} />
            </Route>

            <Route
              path="/tracking-updates"
              element={<EmployeeAwareLayout />}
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

            {/* PROJECT MOVEMENT */}
            {/* Main login protection only */}
            <Route
              path="/project-movement/:id"
              element={
                <EmployeeAwareLayout />
              }
            >
              <Route index element={<ProjectMovement />} />
            </Route>

            <Route
              path="/line-movement/:id"
              element={<EmployeeAwareLayout />}
            >
              <Route index element={<VehicleDetails />} />
            </Route>

            <Route
              path="/intercarting-movement/:id"
              element={<EmployeeAwareLayout />}
            >
              <Route index element={<VehicleDetails />} />
            </Route>

            {/* Read-only Crane tracking list; retain existing Crane operations route. */}
            <Route
              path="/crane-tracking/:id"
              element={
                <EmployeeAwareLayout />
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
                <EmployeeAwareLayout />
              }
            >
              <Route index element={<VehicleDetails />} />
            </Route>

            {/* TRIP DETAILS */}
            <Route
              path="/trip-details"
              element={
                <EmployeeAwareLayout />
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
                <EmployeeAwareLayout />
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
                <EmployeeAwareLayout />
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
                <EmployeeAwareLayout />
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
              element={<EmployeeAwareLayout />}
            >
              <Route index element={<InAndOutBound />} />
            </Route>

            {/* VEHICLE MAINTENANCE */}
            <Route
              path="/vehicle-maintenance"
              element={
                <EmployeeAwareLayout />
              }
            >
              <Route index element={<Vehiclemaintenance />} />
            </Route>

            {/* WAREHOUSE */}
            <Route
              path="/warehouse"
              element={<EmployeeAwareLayout />}
            >
              <Route index element={<Warehouse />} />
            </Route>

            {/* DRIVER MANAGEMENT */}
            <Route
              path="/driver-management"
              element={
                <EmployeeAwareLayout />
              }
            >
              <Route index element={<DriverManagement />} />
            </Route>

            {/* VEHICLE DOCUMENTS */}
            <Route
              path="/vehicle-documents"
              element={
                <EmployeeAwareLayout />
              }
            >
              <Route index element={<VehicleDocuments />} />
            </Route>

            {/* OWN VEHICLE DASHBOARD */}
            <Route
              path="/ownvehicledetaildash"
              element={
                <EmployeeAwareLayout />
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
              element={<AccountsEntry />}
            />

            {/* INTERCARTING DASHBOARD */}
            <Route
              path="/intercartingdash"
              element={<EmployeeAwareLayout />}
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
              element={<EmployeeAwareLayout />}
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
              element={<HumanResourcesEntry />}
            >
              <Route index element={<HumanResourcesIndex />} />
              {hrGroups.flatMap((group) =>
                group.pages.map(([path, title]) => (
                  <Route
                    key={path}
                    path={path}
                    element={
                      path === "employee-master" ? (
                        <EmployeeMaster />
                      ) : (
                        <AdministrationPlaceholder
                          title={title}
                          section={"Human Resources / " + group.title}
                        />
                      )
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
              element={<AccessManagementEntry />}
            >
              <Route index element={<AccessManagementIndex />} />
              {accessPages.map(([path, title]) => (
                <Route
                  key={path}
                  path={path}
                  element={
                    path === "employee-login" ? (
                      <EmployeeLogin />
                    ) : path === "employee-permissions" ? (
                      <EmployeePermissions />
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
