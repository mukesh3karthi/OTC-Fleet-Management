import React from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { InOutReportPage } from "./InOutReport";
import MaintenanceAbsentReport from "./MaintenanceAbsentReport";

export default function IntercartingReports() {
  const navigate = useNavigate();
  const { reportType: mode } = useParams();
  const onBack = () => navigate("/intercartingdash");
  const openReport = (nextMode) => {
    if (["inout", "issues", "absent"].includes(nextMode)) {
      navigate(`/intercartingdash/reports/${nextMode}`);
    }
  };

  // Existing App route and employee permission guards remain unchanged.
  if (mode === "issues" || mode === "absent") {
    return <MaintenanceAbsentReport key={mode} onBack={onBack} />;
  }
  if (mode === "inout") {
    return <InOutReportPage onBack={onBack} openReport={openReport} />;
  }
  return <Navigate to="/intercartingdash" replace />;
}
