
import NewChallan from "./NewChallan";
import NewCall from "./NewCall";
import AllCalls from "./AllCalls";
import { useEffect, useMemo, useState } from "react";
import NewServiceReport from "./NewServiceReport";
import "./EmployeeDashboard.css";

function getStatus(report) {
  return String(
    report.status || report.serviceStatus || report.reportStatus || "Pending"
  ).toLowerCase();
}

function formatMoney(value) {
  const amount = Number(value) || 0;
  return amount.toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  });
}

function EmployeeDashboard({ user, onLogout }) {
  const [showNewReport, setShowNewReport] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showNewCall, setShowNewCall] = useState(false);
  const [showNewChallan, setShowNewChallan] = useState(false);
  const [activePage, setActivePage] = useState("Dashboard");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  const [reports, setReports] = useState([]);
  const [loadingReports, setLoadingReports] = useState(true);
  const [reportsError, setReportsError] = useState("");

  const refreshReports = async () => {
    try {
      setLoadingReports(true);
      setReportsError("");

      const response = await fetch("/api/my-reports", {
        method: "GET",
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load reports.");
      }

      setReports(Array.isArray(data.reports) ? data.reports : []);
    } catch (error) {
      setReportsError(error.message);
    } finally {
      setLoadingReports(false);
    }
  };

  useEffect(() => {
    refreshReports();
  }, []);

  const filteredReports = useMemo(() => {
    const query = search.trim().toLowerCase();

    return reports.filter((report) => {
      const searchable = [
        report.reportNo,
        report.reportNumber,
        report.id,
        report.customerName,
        report.customer,
        report.clientName,
        report.siteName,
        report.technician,
        report.technicianName,
        report.serviceType,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesSearch = !query || searchable.includes(query);
      const status = getStatus(report);

      const matchesStatus =
        statusFilter === "All" ||
        (statusFilter === "Completed" &&
          ["completed", "complete", "closed", "resolved"].includes(status)) ||
        (statusFilter === "Pending" &&
          ["pending", "in progress", "open"].includes(status));

      return matchesSearch && matchesStatus;
    });
  }, [reports, search, statusFilter]);

  const menuItems = [
    { name: "Dashboard", icon: "⌂" },
    { name: "New Call", icon: "＋" },
    { name: "All Calls", icon: "▤" },
    { name: "New Service Report", icon: "+" },
    { name: "Challan", icon: "▤" },
    { name: "My Reports", icon: "▤" },
    { name: "Attendance", icon: "◷" },
    { name: "Location", icon: "⌖" },
    { name: "Notice Board", icon: "♧" },
    { name: "Contact Details", icon: "☎" },
    { name: "Settings", icon: "⚙" },
  ];

  const openPage = (name) => {
    if (name === "Challan") {
      setShowNewChallan(true);
      return;
    }

    if (name === "All Calls") {
      setActivePage("All Calls");
      return;
    }

    if (name === "New Call") {
      refreshReports();
      setShowNewCall(true);
      return;
    }

    if (name === "New Service Report") {
      refreshReports();
      setShowNewReport(true);
      return;
    }

    refreshReports();
    setActivePage(name);
  };

  if (showNewChallan) {
    return (
      <NewChallan
        role="employee"
        onBack={() => {
          setShowNewChallan(false);
          setActivePage("Dashboard");
        }}
      />
    );
  }

  if (showNewCall) {
    return (
      <NewCall
        onBack={() => {
          setShowNewCall(false);
          setActivePage("Dashboard");
        }}
      />
    );
  }

  if (showNewReport) {
    return (
      <NewServiceReport
        onBack={() => {
          setShowNewReport(false);
          refreshReports();
          setActivePage("Dashboard");
        }}
      />
    );
  }

  const getReportNumber = (report, index) =>
    report.reportNo ||
    report.report_no ||
    report.reportNumber ||
    report.id ||
    `SR-${String(index + 1).padStart(4, "0")}`;

  const getCustomer = (report) =>
    report.customerName ||
    report.customer ||
    report.clientName ||
    report.siteName ||
    "—";

  const getDate = (report) =>
    report.date || report.createdAt || report.reportDate || "";

  const getStatusLabel = (report) => {
    const status = getStatus(report);

    if (["completed", "complete", "closed", "resolved"].includes(status)) {
      return "Completed";
    }

    if (["in progress"].includes(status)) return "In Progress";
    if (["pending", "open"].includes(status)) return "Pending";

    return report.status || report.serviceStatus || "Unknown";
  };

  const renderReportsTable = (items, showPdfActions = false) => (
    <div className="sr-table-wrap">
      <table className="sr-table">
        <thead>
          <tr>
            <th>Report ID</th>
            <th>Customer / Site</th>
            <th>Date</th>
            <th>Status</th>
            <th>Amount</th>
            {showPdfActions && <th>PDF Actions</th>}
          </tr>
        </thead>

        <tbody>
          {items.length ? (
            items.map((report, index) => (
              <tr key={String(report.id || report.reportNo || index)}>
                <td className="sr-report-id">
                  {getReportNumber(report, index)}
                </td>

                <td>{getCustomer(report)}</td>

                <td>{getDate(report) || "—"}</td>

                <td>
                  <span
                    className={`sr-status sr-status-${getStatusLabel(report)
                      .toLowerCase()
                      .replace(/\s+/g, "-")}`}
                  >
                    {getStatusLabel(report)}
                  </span>
                </td>

                <td>
                  {formatMoney(
                    report.totalAmount ??
                      report.total ??
                      report.amount ??
                      report.grandTotal
                  )}
                </td>

                {showPdfActions && (
                  <td>
                    <div className="sr-pdf-actions">
                      <button
                        type="button"
                        className="sr-small-btn sr-primary-btn"
                        onClick={() =>
                          window.open(
                            `/api/reports/${encodeURIComponent(
                              getReportNumber(report, index)
                            )}/pdf`,
                            "_blank",
                            "noopener,noreferrer"
                          )
                        }
                      >
                        View PDF
                      </button>

                      <a
                        className="sr-small-btn sr-download-btn"
                        href={`/api/reports/${encodeURIComponent(
                          getReportNumber(report, index)
                        )}/pdf?download=1`}
                        download
                      >
                        Download PDF
                      </a>
                    </div>
                  </td>
                )}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={showPdfActions ? 6 : 5} className="sr-empty">
                <span className="sr-empty-icon">▤</span>
                <strong>No reports found</strong>

                <p>
                  {reports.length
                    ? "Try changing the search or status filter."
                    : "Create a service report to see it listed here."}
                </p>

                {!reports.length && (
                  <button
                    className="sr-primary-btn sr-small-btn"
                    onClick={() => openPage("New Service Report")}
                    type="button"
                  >
                    + Create Report
                  </button>
                )}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );

  // Dashboard: Overview आणि Status Breakdown काढले आहेत.
  const renderDashboard = () => (
    <>
      <section className="sr-hero">
        <div className="sr-hero-content">
          <span className="sr-eyebrow">EMPLOYEE WORKSPACE</span>
          <h2>Welcome back! 👋</h2>
          <p>Manage your field service reports and daily activities.</p>

          <button
            type="button"
            className="sr-hero-btn"
            onClick={() => openPage("New Service Report")}
          >
            <span>＋</span> Create New Report
          </button>
        </div>

        <div className="sr-hero-art" aria-hidden="true">
          <div className="sr-art-circle sr-art-circle-one" />
          <div className="sr-art-circle sr-art-circle-two" />

          <div className="sr-art-document">
            <span>✓</span>
            <i />
            <i />
            <i />
          </div>
        </div>
      </section>

      <section className="sr-panel sr-recent-panel">
        <div className="sr-panel-heading sr-recent-heading">
          <div>
            <h3>Recent Service Reports</h3>
            <p>Your latest saved service reports</p>
          </div>

          <div>
            <button
              type="button"
              className="sr-refresh-btn"
              onClick={refreshReports}
            >
              ↻ Refresh
            </button>

            <button
              type="button"
              className="sr-text-btn"
              onClick={() => setActivePage("My Reports")}
            >
              View All Reports →
            </button>
          </div>
        </div>

        {loadingReports && <p>Loading your reports...</p>}

        {reportsError && (
          <p style={{ color: "red" }}>{reportsError}</p>
        )}

        {renderReportsTable([...reports].reverse().slice(0, 5))}
      </section>

      <section className="sr-reminder">
        <span className="sr-reminder-icon">ⓘ</span>

        <div>
          <strong>Field Work Reminder</strong>
          <p>Save your service report after completing each service call.</p>
        </div>

        <span className="sr-ready-pill">Workspace Ready</span>
      </section>
    </>
  );

  const renderMyReports = () => (
    <section className="sr-panel sr-reports-page">
      <div className="sr-panel-heading sr-reports-heading">
        <div>
          <h3>My Service Reports</h3>
          <p>Search and review your saved reports.</p>
        </div>

        <button
          type="button"
          className="sr-primary-btn"
          onClick={() => openPage("New Service Report")}
        >
          ＋ New Report
        </button>
      </div>

      <div className="sr-report-controls">
        <label className="sr-search-box">
          <span>⌕</span>

          <input
            id="reportSearch"
            name="reportSearch"
            type="search"
            placeholder="Search report, customer or site..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>

        <select
          aria-label="Filter reports by status"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="All">All Statuses</option>
          <option value="Completed">Completed</option>
          <option value="Pending">Pending</option>
        </select>
      </div>

      {loadingReports && <p>Loading your reports...</p>}

      {reportsError && (
        <p style={{ color: "red" }}>{reportsError}</p>
      )}

      <p className="sr-results-count">
        Showing {filteredReports.length} of {reports.length} reports
      </p>

      {renderReportsTable(filteredReports, true)}
    </section>
  );

  const renderPlaceholder = () => {
    const content = {
      Attendance: {
        icon: "◷",
        description:
          "Attendance tracking is not connected yet. This section can be connected to your check-in and check-out workflow.",
      },

      Location: {
        icon: "⌖",
        description:
          "Location tracking is not connected yet. A location feature can be added when you decide how employee locations should be recorded.",
      },

      "Notice Board": {
        icon: "♧",
        description:
          "Company notices will appear here when notice data is connected.",
      },

      "Contact Details": {
        icon: "☎",
        description:
          "Add your company administrator's contact information here.",
      },

      Settings: {
        icon: "⚙",
        description:
          "Dashboard preferences and account settings can be added here.",
      },
    }[activePage];

    return (
      <section className="sr-placeholder">
        <div className="sr-placeholder-icon">
          {content?.icon || "✦"}
        </div>

        <span className="sr-eyebrow sr-placeholder-eyebrow">
          EMPLOYEE WORKSPACE
        </span>

        <h2>{activePage}</h2>

        <p>
          {content?.description ||
            "This section is ready for future development."}
        </p>

        <button
          type="button"
          className="sr-primary-btn"
          onClick={() => setActivePage("Dashboard")}
        >
          ← Back to Dashboard
        </button>
      </section>
    );
  };

  return (
    <div className="sr-app">
      <aside className="sr-sidebar">
        <div className="sr-brand">
          <div className="sr-brand-logo">SR</div>

          <div>
            <h2>Service Report</h2>
            <p>INTENSE TECHNOLOGIES</p>
          </div>
        </div>

        <div className="sr-workspace-label">WORKSPACE</div>

        <nav className="sr-navigation">
          {menuItems.map((item) => (
            <button
              key={item.name}
              type="button"
              onClick={() => openPage(item.name)}
              className={`sr-nav-item ${
                activePage === item.name ? "sr-nav-active" : ""
              }`}
            >
              <span className="sr-nav-icon">{item.icon}</span>
              <span>{item.name}</span>

              {item.name === "Notice Board" && (
                <span className="sr-notice-dot" />
              )}
            </button>
          ))}
        </nav>

        <div className="sr-sidebar-help">
          <span className="sr-help-symbol">?</span>
          <strong>Need help?</strong>
          <p>Contact your administrator for assistance.</p>

          <button
            type="button"
            onClick={() => setActivePage("Contact Details")}
          >
            Contact Support →
          </button>
        </div>
      </aside>

      <main className="sr-main">
        <header className="sr-topbar">
          <div className="sr-topbar-title">
            <span className="sr-company-title">
              INTENSE TECHNOLOGIES
            </span>

            <h1>{activePage}</h1>
          </div>

          <div className="sr-profile-wrapper">
            <button
              type="button"
              className="sr-user-profile"
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              aria-expanded={showProfileMenu}
            >
              <div className="sr-user-avatar">
                {(user?.name || "E").charAt(0).toUpperCase()}
              </div>

              <div>
                <strong>{user?.name || "Employee"}</strong>
                <span>Field Engineer</span>
              </div>

              <span className="sr-profile-chevron">⌄</span>
            </button>

            {showProfileMenu && (
              <div className="sr-profile-menu">
                <button type="button" onClick={onLogout}>
                  ↪ Sign Out
                </button>
              </div>
            )}
          </div>
        </header>

        <div className="sr-page-content">
          {activePage === "Dashboard" && renderDashboard()}

          {activePage === "My Reports" && renderMyReports()}

          {activePage === "All Calls" && <AllCalls />}

          {![
            "Dashboard",
            "My Reports",
            "All Calls",
            "New Service Report",
          ].includes(activePage) && renderPlaceholder()}
        </div>

        <footer className="sr-footer">
          <span>© {new Date().getFullYear()} Intense Technology</span>
          <span>
            Service Report Management <i>•</i> Employee Portal
          </span>
        </footer>
      </main>
    </div>
  );
}

export default EmployeeDashboard;
