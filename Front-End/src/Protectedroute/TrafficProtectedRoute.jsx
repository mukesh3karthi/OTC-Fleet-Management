import React, {
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

import { Navigate, Outlet } from "react-router-dom";
import Trafficlogin from "../Loginpage/Trafficlogin";
import { EmployeeAccessContext } from "../administration/administrationAccess";

const clearTrafficSession = () => {
  sessionStorage.removeItem("trafficLoggedIn");
  sessionStorage.removeItem("trafficUsername");
  sessionStorage.removeItem("trafficToken");
};

const TrafficProtectedRoute = ({ children }) => {
  const employee = useContext(EmployeeAccessContext);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loginClosed, setLoginClosed] = useState(false);

  // Clear Traffic session when leaving the module.
  useEffect(() => {
    return () => {
      clearTrafficSession();
    };
  }, []);

  if (employee) return children ?? <Outlet />;

  const handleLoginSuccess = useCallback(() => {
    sessionStorage.setItem("trafficLoggedIn", "true");

    setIsLoggedIn(true);
    setLoginClosed(false);
  }, []);

  const handleCloseLogin = useCallback(() => {
    clearTrafficSession();

    setIsLoggedIn(false);
    setLoginClosed(true);
  }, []);

  if (loginClosed) {
    return <Navigate to="/trip-dashboard" replace />;
  }

  if (isLoggedIn) {
    return children ?? <Outlet />;
  }

  return (
    <Trafficlogin
      open={true}
      onClose={handleCloseLogin}
      onLoginSuccess={handleLoginSuccess}
    />
  );
};

export default TrafficProtectedRoute;