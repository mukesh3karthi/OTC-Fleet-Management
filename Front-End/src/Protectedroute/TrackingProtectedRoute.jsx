import React from "react";
import EmployeeAccessDenied from "../administration/EmployeeAccessDenied";
import { useContext } from "react";

import {
  Navigate,
  useLocation,
} from "react-router-dom";
import {
  EmployeeAccessContext,
  canEmployeeAccessPath,
} from "../administration/administrationAccess";

const Trackingprotected = ({
  children,
}) => {
  const location = useLocation();
  const employee = useContext(EmployeeAccessContext);

  const token =
    localStorage.getItem("token");

  if (employee)
    return canEmployeeAccessPath(employee, location.pathname)
      ? children
      : <EmployeeAccessDenied />;

  const trackingLoggedIn =
    sessionStorage.getItem(
      "trackingLoggedIn"
    ) === "true";

  /* MAIN LOGIN PROTECTION */

  if (!token || !token.trim()) {
    return (
      <Navigate
        to="/"
        replace
        state={{
          from: location,
        }}
      />
    );
  }

  /* TRACKING LOGIN PROTECTION */

  if (!trackingLoggedIn) {
    return (
      <Navigate
        to="/tracking"
        replace
        state={{
          openTrackingLogin: true,
          from: location.pathname,
        }}
      />
    );
  }

  return children;
};

export default Trackingprotected;
