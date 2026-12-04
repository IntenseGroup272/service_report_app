import NewServiceReport from "./NewServiceReport";
import NewChallan from "./NewChallan";
import NewCall from "./NewCall";
import AllCalls from "./AllCalls";
import { useCallback, useEffect, useState } from "react";
import "./AdminDashboard.css";
const API_BASE_URL = (
  import.meta.env.VITE_API_URL || ""
).replace(/\/$/, "");

function AdminDashboard({ user, onLogout }) {
  const [registrationRequests, setRegistrationRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestMessage, setRequestMessage] = useState("");
  const [activePage, setActivePage] = useState("Dashboard");
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [processingId, setProcessingId] = useState(null);

  const [employees, setEmployees] = useState([]);
  const [employeesLoading, setEmployeesLoading] = useState(false);
  const [employeesError, setEmployeesError] = useState("");
  const [updatingEmployeeId, setUpdatingEmployeeId] = useState(null);

  const [reportsOverview, setReportsOverview] = useState({
    totalReports: 0,
    completedReports: 0,
    pendingReports: 0,
    totalValue: 0,
    recentReports: [],
  });

  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState("");

  const [allReports, setAllReports] = useState([]);
  const [allReportsLoading, setAllReportsLoading] = useState(false);
  const [allReportsError, setAllReportsError] = useState("");
  const [allReportsSearch, setAllReportsSearch] = useState("");
  const [allReportsStatus, setAllReportsStatus] = useState("All");

  const [challanSearch, setChallanSearch] = useState("");
  const [allChallans, setAllChallans] = useState([]);
  const [challansLoading, setChallansLoading] = useState(false);
  const [challansError, setChallansError] = useState("");

  const [searchReportNo, setSearchReportNo] = useState("");
  const [searchingReport, setSearchingReport] = useState(false);
  const [searchReportError, setSearchReportError] = useState("");
  const [selectedReport, setSelectedReport] = useState(null);

  const [admins, setAdmins] = useState([]);
  const [adminsLoading, setAdminsLoading] = useState(false);
  const [adminsError, setAdminsError] = useState("");
  const [adminMessage, setAdminMessage] = useState("");
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const [deletingAdminId, setDeletingAdminId] = useState(null);
  const [isMainAdmin, setIsMainAdmin] = useState(
    user?.isMainAdmin === true
  );

  const [adminForm, setAdminForm] = useState({
    name: "",
    mobile: "",
    password: "",
    confirmPassword: "",
  });

  // Normalize report status
  const getReportStatus = (report) => {
    const reportData = report.reportData || report.report_data || {};

    return String(
      report.status || reportData.status || "Pending"
    )
      .trim()
      .toLowerCase();
  };

  const isPendingReport = (report) => {
    const status = getReportStatus(report);

    return ["pending", "in progress", "open"].includes(status);
  };

  const isCompletedReport = (report) => {
    const status = getReportStatus(report);

    return ["completed", "complete", "closed", "resolved"].includes(status);
  };

  // CSRF helper
  const getCsrfToken = async () => {
    const response = await fetch("/api/csrf", {
      credentials: "include",
    });

    const data = await response.json();

    if (!response.ok || !data.csrfToken) {
      throw new Error(data.message || "Unable to get security token.");
    }

    return data.csrfToken;
  };

  // Search service report
  const handleReportSearch = async (event) => {
    event.preventDefault();

    const reportNumber = searchReportNo.trim();

    if (!/^\d+$/.test(reportNumber)) {
      setSearchReportError("Please enter numbers only.");
      return;
    }

    const reportNo = `SR-${reportNumber.padStart(4, "0")}`;

    setSearchingReport(true);
    setSearchReportError("");
    setSelectedReport(null);

    try {
      const response = await fetch(
        `/api/admin/reports/${encodeURIComponent(reportNo)}`,
        { credentials: "include" }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Report not found.");
      }

      setSelectedReport(data);
    } catch (error) {
      setSearchReportError(error.message || "Unable to search report.");
    } finally {
      setSearchingReport(false);
    }
  };

  // Load all reports
  const loadAllReports = useCallback(async () => {
  
    setAllReportsError("");

    try {
      const response = await fetch("/api/admin/all-reports", {
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load all reports.");
      }

      setAllReports(Array.isArray(data.reports) ? data.reports : []);
      console.log("ALL REPORTS API DATA:", data.reports);
    } catch (error) {
      setAllReportsError(error.message || "Unable to load all reports.");
    } finally {
      setAllReportsLoading(false);
    }
  }, []);

  const filteredAllReports = allReports.filter((report) => {
    const reportData = report.reportData || report.report_data || {};
    const query = allReportsSearch.trim().toLowerCase();

    const searchable = [
      report.callId,
      report.call_id,
      reportData.callId,
      reportData.call_id,
      report.reportNo,
      report.report_no,
      report.customerName,
      report.customer_name,
      reportData.customer,
      reportData.customerName,
      reportData.customer_name,
      report.address,
      reportData.address,
      report.department,
      report.callType,
      report.call_type,
      reportData.callType,
      reportData.call_type,
      report.engineerName,
      report.engineer_name,
      reportData.engineer,
      report.problem,
      report.observation,
      report.status,
      reportData.status,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    const matchesSearch = !query || searchable.includes(query);

    const matchesStatus =
      allReportsStatus === "All" ||
      (allReportsStatus === "Completed" && isCompletedReport(report)) ||
      (allReportsStatus === "Pending" && isPendingReport(report));

    return matchesSearch && matchesStatus;
  });

  // Load challans
  const loadAllChallans = useCallback(async () => {
    setChallansLoading(true);
    setChallansError("");

    try {
      const response = await fetch("/api/admin/challans", {
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load challans.");
      }

      setAllChallans(Array.isArray(data) ? data : []);
    } catch (error) {
      setChallansError(error.message || "Unable to load challans.");
    } finally {
      setChallansLoading(false);
    }
  }, []);

  const filteredChallans = allChallans.filter((challan) => {
    const query = challanSearch.trim().toLowerCase();

    const searchable = [
      challan.challan_no,
      challan.challanNo,
      challan.customer_name,
      challan.customerName,
      challan.address,
      challan.creator_name,
      challan.creatorName,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return !query || searchable.includes(query);
  });

  // Dashboard overview
  const loadReportsOverview = useCallback(async () => {

    setReportsError("");

    try {
      const response = await fetch("/api/admin/reports-overview", {
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load reports overview.");
      }

      setReportsOverview({
        totalReports: data.totalReports || 0,
        completedReports: data.completedReports || 0,
        pendingReports: data.pendingReports || 0,
        totalValue: data.totalValue || 0,
        recentReports: data.recentReports || [],
      });
    } catch (error) {
      setReportsError(error.message || "Unable to load reports.");
    } finally {
      setReportsLoading(false);
    }
  }, []);

  // Load data when page changes
  useEffect(() => {
    if (activePage === "Dashboard") {
      loadReportsOverview();
      loadAllReports();
    }

    if (activePage === "All Service Reports") {
      loadAllReports();
    }
if (
  activePage === "All Challans" ||
  activePage === "Create Challan"
) {
  loadAllChallans();
}
  }, [
    activePage,
    loadReportsOverview,
    loadAllReports,
    loadAllChallans,
  ]);

  // Auto-refresh Dashboard reports every 5 seconds
  useEffect(() => {
    if (activePage !== "Dashboard") return;

    const interval = setInterval(() => {
      loadReportsOverview();
      loadAllReports();
    }, 5000);

    return () => clearInterval(interval);
  }, [activePage, loadReportsOverview, loadAllReports]);

  // Auto-refresh All Service Reports
  useEffect(() => {
    if (activePage !== "All Service Reports") return;

    const interval = setInterval(() => {
      loadAllReports();
    }, 5000);

    return () => clearInterval(interval);
  }, [activePage, loadAllReports]);

  // Employees
  const loadEmployees = useCallback(async () => {
    setEmployeesLoading(true);
    setEmployeesError("");

    try {
      const response = await fetch("/api/admin/employees", {
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load employees.");
      }

      setEmployees(data.employees || []);
    } catch (error) {
      setEmployeesError(error.message || "Unable to load employees.");
    } finally {
      setEmployeesLoading(false);
    }
  }, []);

  // Admin accounts
  const loadAdmins = useCallback(async () => {
    setAdminsLoading(true);
    setAdminsError("");

    try {
      const response = await fetch("/api/admin/admins", {
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load Admin accounts.");
      }

      setAdmins(data.admins || []);
      setIsMainAdmin(data.isMainAdmin === true);
    } catch (error) {
      setAdminsError(error.message || "Unable to load Admin accounts.");
    } finally {
      setAdminsLoading(false);
    }
  }, []);

  // Create Admin
  const handleCreateAdmin = async (event) => {
    event.preventDefault();

    if (!isMainAdmin) {
      setAdminsError("Only Main Admin can create Admin accounts.");
      return;
    }

    const name = adminForm.name.trim();
    const mobile = adminForm.mobile.trim();

    if (name.length < 2 || name.length > 100) {
      setAdminsError("Name must be between 2 and 100 characters.");
      return;
    }

    if (!/^[6-9]\d{9}$/.test(mobile)) {
      setAdminsError("Enter a valid 10-digit mobile number.");
      return;
    }

    if (
      adminForm.password.length < 8 ||
      adminForm.password.length > 72
    ) {
      setAdminsError("Password must be 8 to 72 characters.");
      return;
    }

    if (adminForm.password !== adminForm.confirmPassword) {
      setAdminsError("Passwords do not match.");
      return;
    }

    if (admins.filter((admin) => admin.active === true).length >= 3) {
      setAdminsError("Maximum 3 active Admin accounts are allowed.");
      return;
    }

    setCreatingAdmin(true);
    setAdminsError("");
    setAdminMessage("");

    try {
      const csrfToken = await getCsrfToken();

      const response = await fetch("/api/admin/admins", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({
          name,
          mobile,
          password: adminForm.password,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to create Admin.");
      }

      setAdminMessage(data.message || "Admin created successfully.");

      setAdminForm({
        name: "",
        mobile: "",
        password: "",
        confirmPassword: "",
      });

      await loadAdmins();
    } catch (error) {
      setAdminsError(error.message || "Unable to create Admin.");
    } finally {
      setCreatingAdmin(false);
    }
  };

  // Deactivate Admin
  const handleDeleteAdmin = async (admin) => {
    if (!isMainAdmin) {
      setAdminsError("Only Main Admin can deactivate Admin accounts.");
      return;
    }

    if (Number(admin.id) === Number(user?.id)) {
      setAdminsError("Main Admin cannot deactivate their own account.");
      return;
    }

    if (admin.is_main_admin) {
      setAdminsError("Main Admin account cannot be deactivated.");
      return;
    }

    if (!admin.active) {
      setAdminsError("This Admin account is already inactive.");
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to deactivate Admin ${admin.name}?`
    );

    if (!confirmed) return;

    setDeletingAdminId(admin.id);
    setAdminsError("");
    setAdminMessage("");

    try {
      const csrfToken = await getCsrfToken();

      const response = await fetch(
        `/api/admin/admins/${admin.id}`,
        {
          method: "DELETE",
          credentials: "include",
          headers: {
            "X-CSRF-Token": csrfToken,
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to deactivate Admin.");
      }

      setAdminMessage(
        data.message || "Admin account deactivated successfully."
      );

      await loadAdmins();
    } catch (error) {
      setAdminsError(error.message || "Unable to deactivate Admin.");
    } finally {
      setDeletingAdminId(null);
    }
  };

  useEffect(() => {
    if (activePage === "Manage Admins") {
      loadAdmins();
    }
  }, [activePage, loadAdmins]);

  // Employee status
  const handleEmployeeStatus = async (employee) => {
    const newStatus = !employee.active;
    const actionText = newStatus ? "activate" : "deactivate";

    if (
      !window.confirm(
        `Are you sure you want to ${actionText} ${employee.name}?`
      )
    ) {
      return;
    }

    setUpdatingEmployeeId(employee.id);
    setEmployeesError("");
    setRequestMessage("");

    try {
      const csrfToken = await getCsrfToken();

      const response = await fetch(
        `/api/admin/employees/${employee.id}/status`,
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken,
          },
          body: JSON.stringify({
            active: newStatus,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to update employee status.");
      }

      await loadEmployees();

      setRequestMessage(
        data.message || "Employee status updated successfully."
      );
    } catch (error) {
      setEmployeesError(error.message || "Unable to update employee status.");
    } finally {
      setUpdatingEmployeeId(null);
    }
  };

  useEffect(() => {
    if (activePage === "Dashboard" || activePage === "Employees") {
      loadEmployees();
    }
  }, [activePage, loadEmployees]);

  // Registration requests
  const loadRegistrationRequests = useCallback(async () => {
    setRequestsLoading(true);

    try {
      const response = await fetch("/api/admin/registration-requests", {
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load requests.");
      }

      setRegistrationRequests(data.requests || []);
    } catch (error) {
      setRequestMessage(error.message || "Unable to load requests.");
    } finally {
      setRequestsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRegistrationRequests();
  }, [loadRegistrationRequests]);

  const handleRegistrationAction = async (requestId, action) => {
    const actionText = action === "approve" ? "approve" : "reject";

    if (
      !window.confirm(
        `Are you sure you want to ${actionText} this registration request?`
      )
    ) {
      return;
    }

    setProcessingId(requestId);
    setRequestMessage("");

    try {
      const csrfToken = await getCsrfToken();

      const response = await fetch(
        `/api/admin/registration-requests/${requestId}/${action}`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken,
          },
          body: JSON.stringify({}),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || `Unable to ${actionText} request.`);
      }

      setRequestMessage(
        data.message ||
          (action === "approve"
            ? "Employee approved successfully."
            : "Registration request rejected successfully.")
      );

      await loadRegistrationRequests();
      await loadEmployees();
    } catch (error) {
      setRequestMessage(error.message || "Something went wrong.");
    } finally {
      setProcessingId(null);
    }
  };

  const menuItems = [
    { name: "Dashboard", icon: "⌂" },
    { name: "New Call", icon: "＋" },
    { name: "All Calls", icon: "▤" },
    { name: "Create Challan", icon: "＋" },
    { name: "All Challans", icon: "▤" },
    { name: "New Service Report", icon: "＋" },
    { name: "All Service Reports", icon: "▤" },
    { name: "Employees", icon: "♙" },
    { name: "Manage Admins", icon: "♙" },
    { name: "Attendance", icon: "◷" },
    { name: "Notice Board", icon: "♧" },
    { name: "Company Settings", icon: "⚙" },
  ];

  const pageDescriptions = {
    Employees: "Manage employees belonging to your company.",
    "New Call": "Create a new service call for your company.",
    "All Service Reports": "Review service reports submitted by employees.",
    Attendance: "Employee attendance management will be available here.",
    "Notice Board": "Create and manage company notices here.",
    "Company Settings": "Manage your company information and settings here.",
  };

  // Recent Service Reports - Today's Pending and Completed
  const todayRecentReports = allReports.filter((report) => {
    const submittedAt =
      report.createdAt ||
      report.created_at ||
      report.submittedAt ||
      report.submitted_at;

    if (!submittedAt) return false;

    const reportDate = new Date(submittedAt);

    if (Number.isNaN(reportDate.getTime())) return false;

    const today = new Date();

    const isToday =
      reportDate.getDate() === today.getDate() &&
      reportDate.getMonth() === today.getMonth() &&
      reportDate.getFullYear() === today.getFullYear();

    return (
      isToday &&
      (isPendingReport(report) || isCompletedReport(report))
    );
  }).sort((a, b) => {
    const dateA = new Date(a.createdAt || a.created_at || 0);
    const dateB = new Date(b.createdAt || b.created_at || 0);
    return dateB - dateA;
  });

  // Reusable Dashboard report table rows
  const renderDashboardReportRows = (reports) => {
    return reports.map((report, index) => {
      const reportData = report.reportData || report.report_data || {};

      return (
        <tr key={report.id || report.reportNo || report.report_no || index}>
          <td>{report.reportNo || report.report_no || "—"}</td>

          <td>
            {report.callId ||
              report.call_id ||
              reportData.callId ||
              reportData.call_id ||
              "—"}
          </td>

          <td>
            {reportData.customer_name ||
              reportData.customerName ||
              report.customerName ||
              report.customer_name ||
              "—"}
          </td>

          <td>
            {report.createdAt || report.created_at
              ? new Date(
                  report.createdAt || report.created_at
                ).toLocaleDateString("en-IN")
              : report.date
                ? new Date(report.date).toLocaleDateString("en-IN")
                : "—"}
          </td>

          <td>
            {isCompletedReport(report)
              ? "Completed"
              : report.status || reportData.status || "Pending"}
          </td>

          <td>
            ₹
            {report.amount ||
              report.totalAmount ||
              reportData.amount ||
              reportData.totalAmount ||
              0}
          </td>
        </tr>
      );
    });
  };

  return (
    <div className="admin-app">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <div className="admin-logo">SR</div>
          <div>
  <h2>Service Report</h2>
  <p>INTENSE TECHNOLOGIES</p>
</div>
        </div>

        <p className="admin-menu-label">ADMIN WORKSPACE</p>

        <nav className="admin-navigation">
          {menuItems.map((item) => (
            <button
              key={item.name}
              type="button"
              className={
                activePage === item.name
                  ? "admin-nav-item active"
                  : "admin-nav-item"
              }
              onClick={() => setActivePage(item.name)}
            >
              <span>{item.icon}</span>
              {item.name}
            </button>
          ))}
        </nav>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div>
            <span>INTENSE TECHNOLOGIES / ADMIN</span>
            <h1>{activePage}</h1>
          </div>

          <div className="admin-profile-wrapper">
            <button
              type="button"
              className="admin-profile"
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              aria-expanded={showProfileMenu}
            >
              <div className="admin-avatar">
                {(user?.name || "A").charAt(0).toUpperCase()}
              </div>
              <div>
                <strong>{user?.name || "Administrator"}</strong>
                <p>
                  {isMainAdmin ? "Main Administrator" : "Company Administrator"}
                </p>
              </div>
            </button>

            {showProfileMenu && (
              <div className="admin-profile-menu">
                <button type="button" onClick={onLogout}>
                  ↪ Sign Out
                </button>
              </div>
            )}
          </div>
        </header>

        <section className="admin-content">
          {activePage === "Dashboard" ? (
            <>
              <div className="admin-panel admin-search-panel">
                <h3>Search Service Report</h3>

                <form onSubmit={handleReportSearch}>
                  <div className="admin-search-form">
                    <input
                      type="text"
                      value={searchReportNo}
                      onChange={(event) =>
                        setSearchReportNo(event.target.value)
                      }
                      placeholder="Enter report number (e.g. 23)"
                      aria-label="Service Report Number"
                    />

                    <button type="submit" disabled={searchingReport}>
                      {searchingReport ? "Searching..." : "Search"}
                    </button>
                  </div>
                </form>

                {searchReportError && (
                  <p role="alert" style={{ color: "#dc2626" }}>
                    {searchReportError}
                  </p>
                )}
              </div>

              {selectedReport && (
                <div className="admin-panel admin-search-result">
                  <h3>SERVICE REPORT No. {selectedReport.reportNo}</h3>

                  <div style={{ overflowX: "auto" }}>
                    <table>
                      <thead>
                        <tr>
                          <th>Customer Name</th>
                          <th>Address</th>
                          <th>Department</th>
                          <th>Call Type</th>
                          <th>Date</th>
                          <th>Problem</th>
                          <th>Observation</th>
                          <th>Status</th>
                          <th>Engineer Name</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>{selectedReport.reportData?.customer || "—"}</td>
                          <td>{selectedReport.reportData?.address || "—"}</td>
                          <td>{selectedReport.reportData?.department || "—"}</td>
                          <td>{selectedReport.reportData?.callType || "—"}</td>
                          <td>{selectedReport.reportData?.date || "—"}</td>
                          <td>{selectedReport.reportData?.problem || "—"}</td>
                          <td>{selectedReport.reportData?.observation || "—"}</td>
                          <td>{selectedReport.reportData?.status || "Pending"}</td>
                          <td>{selectedReport.reportData?.engineer || "—"}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="admin-welcome">
                <span>ADMINISTRATOR WORKSPACE</span>
                <h2>Welcome back, {user?.name || "Admin"}!</h2>
                <p>
                  Manage your company employees and service reporting
                  operations from one place.
                </p>
              </div>

              <div className="admin-stats">
                <article>
                  <span className="admin-stat-icon">♙</span>
                  <p>Company Employees</p>
                  <strong>
                    {employeesLoading
                      ? "..."
                      : employees.filter((employee) => employee.active === true).length}
                  </strong>
                  <small>Registered employees</small>
                </article>

                <article>
                  <span className="admin-stat-icon">▤</span>
                  <p>Total Service Reports</p>
                  <strong>
                    {reportsLoading ? "..." : reportsOverview.totalReports}
                  </strong>
                  <small>Reports in your company</small>
                </article>

                <article>
                  <span className="admin-stat-icon">◷</span>
                  <p>Pending Reports</p>
                  <strong>
                    {reportsLoading ? "..." : reportsOverview.pendingReports}
                  </strong>
                  <small>Awaiting completion</small>
                </article>

                <article>
                  <span className="admin-stat-icon">✓</span>
                  <p>Completed Reports</p>
                  <strong>
                    {reportsLoading ? "..." : reportsOverview.completedReports}
                  </strong>
                  <small>Completed service reports</small>
                </article>
              </div>

              {reportsError && (
                <p role="alert" style={{ color: "#dc2626" }}>
                  {reportsError}
                </p>
              )}

              {allReportsError && (
                <p role="alert" style={{ color: "#dc2626" }}>
                  {allReportsError}
                </p>
              )}

              {/* Recent Service Reports */}
              <div className="admin-panel reports-overview-panel">
                <h3>Recent Service Reports</h3>
                <p>Today's pending and completed service reports submitted by employees.</p>

                {reportsLoading ? (
                  <p>Loading recent reports...</p>
                ) : todayRecentReports.length === 0 ? (
                  <p>No reports submitted today.</p>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table>
                      <thead>
                        <tr>
                          <th>Report ID</th>
                          <th>Call ID</th>
                          <th>Customer / Site</th>
                          <th>Date</th>
                          <th>Status</th>
                          <th>Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {renderDashboardReportRows(todayRecentReports)}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="admin-panel">
                <h3>Employee Management</h3>
                <p>Manage company employees and view their registration details.</p>
                <button
                  type="button"
                  onClick={() => setActivePage("Employees")}
                >
                  Manage Employees →
                </button>
              </div>

              <div className="admin-panel">
                <h3>Employee Registration Requests</h3>

                {requestMessage && (
                  <p role="status" aria-live="polite">
                    {requestMessage}
                  </p>
                )}

                {requestsLoading ? (
                  <p>Loading registration requests...</p>
                ) : registrationRequests.length === 0 ? (
                  <p>No pending registration requests.</p>
                ) : (
                  <div>
                    {registrationRequests.map((request) => (
                      <div
                        key={request.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "12px",
                          padding: "14px 0",
                          borderBottom: "1px solid #e5e7eb",
                          flexWrap: "wrap",
                        }}
                      >
                        <div>
                          <strong>{request.name}</strong>
                          <p>{request.mobile}</p>
                          <small>
                            Requested:{" "}
                            {request.created_at
                              ? new Date(request.created_at).toLocaleDateString()
                              : "Date unavailable"}
                          </small>
                          <p><small>Status: Pending approval</small></p>
                        </div>

                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                          <button
                            type="button"
                            disabled={processingId !== null}
                            onClick={() =>
                              handleRegistrationAction(request.id, "approve")
                            }
                            style={{
                              background: "#15803d",
                              color: "#ffffff",
                              border: "none",
                              borderRadius: "6px",
                              padding: "9px 14px",
                              cursor: processingId !== null ? "not-allowed" : "pointer",
                              opacity: processingId !== null ? 0.6 : 1,
                            }}
                          >
                            {processingId === request.id ? "Processing..." : "✓ Approve"}
                          </button>

                          <button
                            type="button"
                            disabled={processingId !== null}
                            onClick={() =>
                              handleRegistrationAction(request.id, "reject")
                            }
                            style={{
                              background: "#dc2626",
                              color: "#ffffff",
                              border: "none",
                              borderRadius: "6px",
                              padding: "9px 14px",
                              cursor: processingId !== null ? "not-allowed" : "pointer",
                              opacity: processingId !== null ? 0.6 : 1,
                            }}
                          >
                            ✕ Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="admin-notice">
                <strong>Security</strong>
                <p>
                  Registration approval and rejection must be validated by
                  the backend. Only authorized administrators should be able
                  to perform these actions.
                </p>
              </div>
            </>
          ) : activePage === "All Service Reports" ? (
            <div className="admin-panel">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <h2>All Service Reports</h2>
                  <p>All service reports submitted by your company employees.</p>
                  <strong>Total Reports: {allReports.length}</strong>
                </div>

                <button
                  type="button"
                  onClick={loadAllReports}
                  disabled={allReportsLoading}
                >
                  {allReportsLoading ? "Loading..." : "↻ Refresh"}
                </button>
              </div>

              <div
                style={{
                  display: "flex",
                  gap: "12px",
                  flexWrap: "wrap",
                  marginTop: "20px",
                  marginBottom: "16px",
                }}
              >
                <input
                  type="search"
                  value={allReportsSearch}
                  onChange={(event) => setAllReportsSearch(event.target.value)}
                  placeholder="Search report, customer, site, engineer..."
                  aria-label="Search service reports"
                  style={{
                    flex: "1",
                    minWidth: "220px",
                    padding: "10px 12px",
                    border: "1px solid #d1d5db",
                    borderRadius: "6px",
                  }}
                />

                <select
                  value={allReportsStatus}
                  onChange={(event) => setAllReportsStatus(event.target.value)}
                  aria-label="Filter reports by status"
                  style={{
                    minWidth: "160px",
                    padding: "10px 12px",
                    border: "1px solid #d1d5db",
                    borderRadius: "6px",
                  }}
                >
                  <option value="All">All Statuses</option>
                  <option value="Completed">Completed</option>
                  <option value="Pending">Pending</option>
                </select>
              </div>

              <p style={{ marginTop: 0 }}>
                Showing {filteredAllReports.length} of {allReports.length} reports
              </p>

              {allReportsError && (
                <p role="alert" style={{ color: "#dc2626" }}>
                  {allReportsError}
                </p>
              )}

              {allReportsLoading && allReports.length === 0 ? (
                <p>Loading service reports...</p>
              ) : filteredAllReports.length === 0 ? (
                <p>
                  {allReports.length > 0
                    ? "No reports match your search or status filter."
                    : "No service reports found."}
                </p>
              ) : (
                <div style={{ overflowX: "auto", marginTop: "20px" }}>
                  <table
                    style={{
                      width: "100%",
                      minWidth: "1100px",
                      borderCollapse: "collapse",
                      textAlign: "left",
                    }}
                  >
                    <thead>
                      <tr>
                        <th>Call ID</th>
                        <th>SR No</th>
                        <th>Address</th>
                        <th>Customer Name</th>
                        <th>Call Type</th>
                        <th>Date</th>
                        <th>Status</th>
                        <th>Engineer Name</th>
                        <th>PDF</th>
                      </tr>
                    </thead>

                    <tbody>
                      {filteredAllReports.map((report) => {
                        const reportData =
                          report.reportData || report.report_data || {};

                        const callId =
                          report.callId ||
                          report.call_id ||
                          reportData.callId ||
                          reportData.call_id ||
                          "—";

                        const reportNo =
                          report.reportNo ||
                          report.report_no ||
                          reportData.reportNo ||
                          reportData.report_no;

                        const address =
                          report.address ||
                          reportData.address ||
                          "—";

                        const customerName =
                          report.customerName ||
                          report.customer_name ||
                          reportData.customer ||
                          reportData.customerName ||
                          reportData.customer_name ||
                          "—";

                        const rawCallType =
                          report.callType ||
                          report.call_type ||
                          reportData.callType ||
                          reportData.call_type;

                        const callType =
                          rawCallType === "Installation"
                            ? "C"
                            : rawCallType === "Breakdown"
                              ? "A"
                              : rawCallType === "Preventive Maintenance"
                                ? "W"
                                : rawCallType || "—";

                        const reportDate =
                          report.date || reportData.date;

                        const status =
                          report.status ||
                          reportData.status ||
                          "Pending";

                        const engineerName =
                          report.engineerName ||
                          report.engineer_name ||
                          reportData.engineer ||
                          reportData.engineerName ||
                          "—";

                        return (
                          <tr key={report.id || reportNo || callId}>
                            <td>{callId}</td>
                            <td>{reportNo || "—"}</td>
                            <td>{address}</td>
                            <td>{customerName}</td>
                            <td>{callType}</td>
                            <td>
                              {reportDate
                                ? new Date(reportDate).toLocaleDateString("en-IN")
                                : "—"}
                            </td>
                            <td>{status}</td>
                            <td>{engineerName}</td>
                           <td>
  {reportNo ? (
    <button
      type="button"
      onClick={() =>
        window.open(
          `/api/admin/reports/${encodeURIComponent(reportNo)}/pdf`,
          "_blank",
          "noopener,noreferrer"
        )
      }
    >
      Generate PDF
    </button>
  ) : (
    "Report Not Available"
  )}
</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : activePage === "All Challans" ? (
            <div className="admin-panel">
              <h2>All Challans</h2>

              <div className="search-box">
                <input
                  type="text"
                  placeholder="Search Challan No, Customer Name or Address..."
                  value={challanSearch}
                  onChange={(e) => setChallanSearch(e.target.value)}
                />

                <button
                  type="button"
                  onClick={() => setChallanSearch("")}
                >
                  Clear
                </button>
              </div>

              <p>Total Challans: {allChallans.length}</p>

              <button
                type="button"
                onClick={loadAllChallans}
                disabled={challansLoading}
              >
                {challansLoading ? "Loading..." : "Refresh"}
              </button>

              {challansError && (
                <p style={{ color: "red" }}>{challansError}</p>
              )}

              {challansLoading ? (
                <p>Loading challans...</p>
              ) : allChallans.length === 0 ? (
                <p>No challans found.</p>
              ) : filteredChallans.length === 0 ? (
                <p>No challans match your search.</p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr>
                        <th>Challan No.</th>
                        <th>Call ID</th>
                        <th>Customer Name</th>
                        <th>Address</th>
                        <th>Date</th>
                        <th>Total Amount</th>
                        <th>Created By</th>
                        <th>Role</th>
                        <th>PDF</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredChallans.map((challan) => (
                        <tr key={challan.id}>
                          <td>{challan.challan_no}</td>
                          <td>{challan.call_id || "—"}</td>
                          <td>{challan.customer_name}</td>
                          <td>{challan.address}</td>
                          <td>
                            {challan.challan_date
                              ? new Date(challan.challan_date).toLocaleDateString("en-IN")
                              : "—"}
                          </td>
                          <td>₹{Number(challan.total_amount || 0).toFixed(2)}</td>
                          <td>{challan.creator_name || "Admin"}</td>
                          <td>{challan.created_by_role || "—"}</td>
                          <td>
                            <button
                              type="button"
                              onClick={() =>
                                window.open(
                                  `/api/admin/challans/${challan.id}/pdf`,
                                  "_blank",
                                  "noopener,noreferrer"
                                )
                              }
                            >
                              Generate PDF
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : activePage === "All Calls" ? (
            <AllCalls />
          ) : activePage === "New Call" ? (
            <NewCall onBack={() => setActivePage("Dashboard")} />
        ) : activePage === "Create Challan" ? (
  <>
    <NewChallan
      role="admin"
      onBack={() => setActivePage("Dashboard")}
      onSaved={loadAllChallans}
    />

    <div className="admin-panel">
      <h2>Saved Challans</h2>

      <p>Total Challans: {allChallans.length}</p>

      <button
        type="button"
        onClick={loadAllChallans}
        disabled={challansLoading}
      >
        {challansLoading ? "Loading..." : "Refresh"}
      </button>

      {challansError && (
        <p style={{ color: "red" }}>
          {challansError}
        </p>
      )}

      {challansLoading ? (
        <p>Loading challans...</p>
      ) : allChallans.length === 0 ? (
        <p>No challans found.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
            }}
          >
            <thead>
              <tr>
                <th>Challan No.</th>
                <th>Call ID</th>
                <th>Customer Name</th>
                <th>Address</th>
                <th>Date</th>
                <th>Total Amount</th>
                <th>Created By</th>
                <th>PDF</th>
              </tr>
            </thead>

            <tbody>
              {allChallans.map((challan) => (
                <tr key={challan.id}>
                  <td>{challan.challan_no}</td>
                  <td>{challan.call_id || "—"}</td>
                  <td>{challan.customer_name}</td>
                  <td>{challan.address}</td>

                  <td>
                    {challan.challan_date
                      ? new Date(
                          challan.challan_date
                        ).toLocaleDateString("en-IN")
                      : "—"}
                  </td>

                  <td>
                    ₹
                    {Number(
                      challan.total_amount || 0
                    ).toFixed(2)}
                  </td>

                  <td>
                    {challan.creator_name || "Admin"}
                  </td>

                  <td>
                    <button
                      type="button"
                      onClick={() =>
                        window.open(
                          `/api/admin/challans/${challan.id}/pdf`,
                          "_blank",
                          "noopener,noreferrer"
                        )
                      }
                    >
                      Generate PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  </>
): activePage === "New Service Report" ? (
            <NewServiceReport
              role="admin"
              onBack={() => setActivePage("Dashboard")}
            />
          ) : activePage === "Employees" ? (
            <div className="admin-panel">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <h2>Company Employees</h2>
                  <p>View employees registered under your company.</p>
                </div>

                <button
                  type="button"
                  onClick={loadEmployees}
                  disabled={employeesLoading}
                >
                  {employeesLoading ? "Loading..." : "↻ Refresh"}
                </button>
              </div>

              {employeesError && (
                <p role="alert" style={{ color: "#dc2626" }}>
                  {employeesError}
                </p>
              )}

              {employeesLoading ? (
                <p>Loading employees...</p>
              ) : employees.length === 0 && !employeesError ? (
                <p>No employees found.</p>
              ) : (
                <div style={{ overflowX: "auto", marginTop: "20px" }}>
                  <table
                    style={{
                      width: "100%",
                      borderCollapse: "collapse",
                      textAlign: "left",
                    }}
                  >
                    <thead>
                      <tr>
                        <th>Employee ID</th>
                        <th>Name</th>
                        <th>Mobile</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {employees.map((employee, index) => (
                        <tr key={employee.id}>
                          <td>Employee {index + 1}</td>
                          <td>{employee.name}</td>
                          <td>{employee.mobile}</td>
                          <td>
                            <span
                              style={{
                                color: employee.active ? "#15803d" : "#dc2626",
                                fontWeight: "600",
                              }}
                            >
                              {employee.active ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              onClick={() => handleEmployeeStatus(employee)}
                              disabled={updatingEmployeeId !== null}
                              style={{
                                background: employee.active ? "#dc2626" : "#15803d",
                                color: "#ffffff",
                                border: "none",
                                borderRadius: "6px",
                                padding: "7px 12px",
                                cursor:
                                  updatingEmployeeId !== null
                                    ? "not-allowed"
                                    : "pointer",
                                opacity: updatingEmployeeId !== null ? 0.6 : 1,
                              }}
                            >
                              {updatingEmployeeId === employee.id
                                ? "Updating..."
                                : employee.active
                                  ? "Deactivate"
                                  : "Activate"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : activePage === "Manage Admins" ? (
            <div className="admin-panel">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "12px",
                }}
              >
                <div>
                  <h2>Manage Admins</h2>
                  <p>
                    View and manage administrator accounts belonging to your company.
                  </p>

                  <strong>
                    Active Admin Accounts:{" "}
                    {admins.filter((admin) => admin.active === true).length} / 3
                  </strong>

                  <p style={{ marginTop: "8px" }}>
                    Your Access:{" "}
                    <strong style={{ color: isMainAdmin ? "#15803d" : "#2563eb" }}>
                      {isMainAdmin ? "Main Admin" : "Admin"}
                    </strong>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={loadAdmins}
                  disabled={adminsLoading}
                >
                  {adminsLoading ? "Loading..." : "↻ Refresh"}
                </button>
              </div>

              {adminsError && (
                <p role="alert" style={{ color: "#dc2626" }}>
                  {adminsError}
                </p>
              )}

              {adminMessage && (
                <p role="status" style={{ color: "#15803d" }}>
                  {adminMessage}
                </p>
              )}

              {isMainAdmin &&
                admins.filter((admin) => admin.active).length < 3 && (
                  <div
                    style={{
                      marginTop: "24px",
                      padding: "20px",
                      border: "1px solid #e5e7eb",
                      borderRadius: "10px",
                    }}
                  >
                    <h3>Create New Admin</h3>

                    <form onSubmit={handleCreateAdmin}>
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                          gap: "14px",
                        }}
                      >
                        <input
                          type="text"
                          placeholder="Admin Name"
                          value={adminForm.name}
                          onChange={(e) =>
                            setAdminForm({ ...adminForm, name: e.target.value })
                          }
                          required
                          minLength={2}
                          maxLength={100}
                        />

                        <input
                          type="tel"
                          placeholder="10-digit Mobile Number"
                          value={adminForm.mobile}
                          onChange={(e) =>
                            setAdminForm({
                              ...adminForm,
                              mobile: e.target.value.replace(/\D/g, "").slice(0, 10),
                            })
                          }
                          required
                          maxLength={10}
                        />

                        <input
                          type="password"
                          placeholder="Password (minimum 8 characters)"
                          value={adminForm.password}
                          onChange={(e) =>
                            setAdminForm({ ...adminForm, password: e.target.value })
                          }
                          required
                          minLength={8}
                          maxLength={72}
                        />

                        <input
                          type="password"
                          placeholder="Confirm Password"
                          value={adminForm.confirmPassword}
                          onChange={(e) =>
                            setAdminForm({
                              ...adminForm,
                              confirmPassword: e.target.value,
                            })
                          }
                          required
                          minLength={8}
                          maxLength={72}
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={creatingAdmin}
                        style={{ marginTop: "16px" }}
                      >
                        {creatingAdmin ? "Creating Admin..." : "+ Create Admin"}
                      </button>
                    </form>
                  </div>
                )}

              {isMainAdmin &&
                admins.filter((admin) => admin.active).length >= 3 && (
                  <p style={{ color: "#b45309", marginTop: "20px" }}>
                    Maximum 3 active Admin accounts reached.
                  </p>
                )}

              {!isMainAdmin && (
                <div
                  style={{
                    marginTop: "20px",
                    padding: "14px",
                    background: "#eff6ff",
                    borderRadius: "8px",
                  }}
                >
                  <strong>Admin Access</strong>
                  <p>
                    You can view Admin accounts. Only Main Admin can create or
                    deactivate Admin accounts.
                  </p>
                </div>
              )}

              <div style={{ marginTop: "28px" }}>
                <h3>Company Admin Accounts</h3>

                {adminsLoading ? (
                  <p>Loading Admin accounts...</p>
                ) : admins.length === 0 ? (
                  <p>No Admin accounts found.</p>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table
                      style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        textAlign: "left",
                      }}
                    >
                      <thead>
                        <tr>
                          <th>Admin ID</th>
                          <th>Name</th>
                          <th>Mobile</th>
                          <th>Type</th>
                          <th>Status</th>
                          {isMainAdmin && <th>Action</th>}
                        </tr>
                      </thead>

                      <tbody>
                        {admins.map((admin, index) => (
                          <tr key={admin.id}>
                            <td>Admin {index + 1}</td>
                            <td>
                              {admin.name}
                              {Number(admin.id) === Number(user?.id) && (
                                <small style={{ color: "#2563eb", marginLeft: "6px" }}>
                                  (You)
                                </small>
                              )}
                            </td>
                            <td>{admin.mobile}</td>
                            <td>
                              {admin.is_main_admin ? (
                                <strong style={{ color: "#15803d" }}>
                                  Main Admin
                                </strong>
                              ) : (
                                "Admin"
                              )}
                            </td>
                            <td>
                              <span
                                style={{
                                  color: admin.active ? "#15803d" : "#dc2626",
                                  fontWeight: "600",
                                }}
                              >
                                {admin.active ? "Active" : "Inactive"}
                              </span>
                            </td>

                            {isMainAdmin && (
                              <td>
                                {!admin.is_main_admin && admin.active && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteAdmin(admin)}
                                    disabled={deletingAdminId !== null}
                                    style={{
                                      background: "#dc2626",
                                      color: "#ffffff",
                                      border: "none",
                                      borderRadius: "6px",
                                      padding: "7px 12px",
                                      cursor:
                                        deletingAdminId !== null
                                          ? "not-allowed"
                                          : "pointer",
                                      opacity: deletingAdminId !== null ? 0.6 : 1,
                                    }}
                                  >
                                    {deletingAdminId === admin.id
                                      ? "Deactivating..."
                                      : "Delete"}
                                  </button>
                                )}

                                {admin.is_main_admin && (
                                  <span style={{ color: "#64748b" }}>
                                    Protected
                                  </span>
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="admin-panel admin-placeholder">
              <h2>{activePage}</h2>
              <p>
                {pageDescriptions[activePage] ||
                  "This section will be connected to the backend."}
              </p>
              <button
                type="button"
                onClick={() => setActivePage("Dashboard")}
              >
                ← Back to Dashboard
              </button>
            </div>
          )}
        </section>

        <footer className="admin-footer">
          © {new Date().getFullYear()} Intense Technologies
          <span>Admin Portal</span>
        </footer>
      </main>
    </div>
  );
}

export default AdminDashboard;