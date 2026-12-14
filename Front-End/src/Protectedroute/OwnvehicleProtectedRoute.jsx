import React from "react";
import { useContext } from "react";

import {
  Navigate,
  useLocation,
} from "react-router-dom";
import { EmployeeAccessContext } from "../administration/administrationAccess";

const Ownvehicleprotected = ({
  children,
}) => {
  const location = useLocation();
  const employee = useContext(EmployeeAccessContext);

  const token =
    localStorage.getItem("token");

  if (employee) return children;

  const ownVehicleLoggedIn =
    sessionStorage.getItem(
      "ownVehicleLoggedIn"
    ) === "true";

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

  if (!ownVehicleLoggedIn) {
    return (
      <Navigate
        to="/ownvehicledetaildash"
        replace
        state={{
          openOwnVehicleLogin: true,
          from: location.pathname,
        }}
      />
    );
  }

  return children;
};

export default Ownvehicleprotected;