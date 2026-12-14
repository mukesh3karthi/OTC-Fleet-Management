import React, { useContext } from "react";

import {
  Navigate,
  useLocation,
} from "react-router-dom";
import { EmployeeAccessContext } from "../administration/administrationAccess";

const Intercartingprotected = ({
  children,
}) => {
  const location = useLocation();
  const employee = useContext(EmployeeAccessContext);
  if (employee) return children;

  const token =
    localStorage.getItem("token");

  const intercartingLoggedIn =
    sessionStorage.getItem(
      "intercartingLoggedIn"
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

  if (!intercartingLoggedIn) {
    return (
      <Navigate
        to="/intercartingdash"
        replace
        state={{
          openIntercartingLogin: true,
          from: location.pathname,
        }}
      />
    );
  }

  return children;
};

export default Intercartingprotected;