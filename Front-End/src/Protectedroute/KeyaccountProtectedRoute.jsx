import { useContext } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import {
  EmployeeAccessContext,
  canEmployee,
  canViewEmployeeOrders,
} from "../administration/administrationAccess";
import { hasActiveMainSession } from "./MainloginProtectedRoute";
import EmployeeAccessDenied from "../administration/EmployeeAccessDenied";
export default function KeyaccountProtectedRoute({ children }) {
  const employee = useContext(EmployeeAccessContext);
  const { pathname } = useLocation();
  const allowed = employee
    ? canViewEmployeeOrders(employee) &&
      (!pathname.includes("/orders/") ||
        canEmployee(employee, "orderManagement.lifecycle.view"))
    : hasActiveMainSession();
  return allowed ? (
    (children ?? <Outlet />)
  ) : (
    employee ? <EmployeeAccessDenied /> : <Navigate to="/" replace />
  );
}
