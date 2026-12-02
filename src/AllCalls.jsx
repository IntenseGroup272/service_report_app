
import { useEffect, useState } from "react";

function AllCalls() {
  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadCalls = async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/service-calls", {
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load calls.");
      }

      setCalls(data.calls || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCalls();
  }, []);

  const styles = {
    panel: {
      width: "100%",
      maxWidth: "100%",
      minWidth: 0,
      boxSizing: "border-box",
      overflow: "hidden",
    },
    header: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      flexWrap: "wrap",
      gap: "12px",
      minWidth: 0,
    },
    description: {
      marginTop: "6px",
      overflowWrap: "anywhere",
    },
    refreshButton: {
      minHeight: "40px",
      padding: "9px 16px",
      border: "none",
      borderRadius: "7px",
      background: "#0f5c6e",
      color: "#ffffff",
      fontWeight: 600,
      fontSize: "14px",
      cursor: loading ? "not-allowed" : "pointer",
      opacity: loading ? 0.7 : 1,
      flexShrink: 0,
    },
    error: {
      marginTop: "16px",
      padding: "10px 12px",
      borderRadius: "6px",
      background: "#fdeaea",
      color: "#a12727",
      overflowWrap: "anywhere",
    },
    statusMessage: {
      marginTop: "18px",
      padding: "18px",
      textAlign: "center",
      overflowWrap: "anywhere",
    },
    tableWrapper: {
      width: "100%",
      maxWidth: "100%",
      overflowX: "auto",
      WebkitOverflowScrolling: "touch",
      marginTop: "20px",
      border: "1px solid #d5dbe2",
      borderRadius: "8px",
    },
    table: {
      width: "100%",
      minWidth: "1100px",
      borderCollapse: "collapse",
      background: "#ffffff",
      fontSize: "14px",
    },
    th: {
      padding: "12px 14px",
      background: "#0f5c6e",
      color: "#ffffff",
      textAlign: "left",
      whiteSpace: "nowrap",
      borderBottom: "1px solid #d5dbe2",
    },
    td: {
      padding: "11px 14px",
      textAlign: "left",
      verticalAlign: "top",
      borderBottom: "1px solid #e2e7ec",
      overflowWrap: "anywhere",
      maxWidth: "260px",
    },
  };

  return (
    <div className="admin-panel" style={styles.panel}>
      <div style={styles.header}>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0 }}>All Service Calls</h2>
          <p style={styles.description}>
            All service calls created in your company.
          </p>
        </div>

        <button
          type="button"
          onClick={loadCalls}
          disabled={loading}
          style={styles.refreshButton}
        >
          {loading ? "Loading..." : "↻ Refresh"}
        </button>
      </div>

      {error && (
        <p role="alert" style={styles.error}>
          {error}
        </p>
      )}

      {loading ? (
        <p style={styles.statusMessage}>Loading service calls...</p>
      ) : calls.length === 0 ? (
        <p style={styles.statusMessage}>No service calls found.</p>
      ) : (
        <div
          style={styles.tableWrapper}
          role="region"
          aria-label="All service calls table"
          tabIndex={0}
        >
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Call No.</th>
                <th style={styles.th}>Customer</th>
                <th style={styles.th}>Contact</th>
                <th style={styles.th}>Reported By</th>
                <th style={styles.th}>Communication On</th>
                <th style={styles.th}>Address</th>
                <th style={styles.th}>Call Type</th>
                <th style={styles.th}>Problem</th>
                <th style={styles.th}>Created By</th>
                <th style={styles.th}>Status</th>
              </tr>
            </thead>

            <tbody>
              {calls.map((call) => (
                <tr key={call.id}>
                  <td style={styles.td}>{call.id}</td>
                  <td style={styles.td}>{call.customer_name}</td>
                  <td style={styles.td}>{call.contact_number}</td>
                  <td style={styles.td}>{call.reported_by || "—"}</td>
                  <td style={styles.td}>{call.communication_on || "—"}</td>
                  <td style={styles.td}>{call.site_address}</td>
                  <td style={styles.td}>{call.call_type}</td>
                  <td style={styles.td}>{call.problem_description}</td>
                  <td style={styles.td}>{call.engineer_name}</td>
                  <td style={styles.td}>{call.status || "Pending"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default AllCalls;
