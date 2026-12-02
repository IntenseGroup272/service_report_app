
import { useEffect, useRef, useState } from "react";
import SignatureCanvas from "react-signature-canvas";
import "./NewServiceReport.css";

const DRAFT_KEY = "service-report-draft";

const companies = [
  "Intense Technologies",
  "Intense Corporation",
  "Intense Fire Industries",
];

function readJSON(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function blankForm(reportNo = "") {
  return {
    reportNo,
    company: companies[0],
    customer: "",
    address: "",
    department: "",
    callId: "",
    attemptNo: "",
    callType: "",
    engineer: "",
    reportedBy: "",
    date: new Date().toISOString().slice(0, 10),
    commOn: "",
    problem: "",
    observation: "",
    inTime: "",
    outTime: "",
    status: "Pending",
    engineerSign: "",
    userSign: "",
    officeSign: "",
  };
}

export default function NewServiceReport({
  onBack,
  initialData = null,
  readOnly = false,
}) {
  const reportInitialData = initialData?.reportData || initialData;

  const engineerSignaturePadRef = useRef(null);
  const customerSignaturePadRef = useRef(null);
  const signaturesRestoredRef = useRef(false);

  const initialReportNo =
    initialData?.reportNo ||
    initialData?.report_no ||
    reportInitialData?.reportNo ||
    "";

  const [form, setForm] = useState(() => {
    if (reportInitialData) {
      return {
        ...blankForm(initialReportNo),
        ...reportInitialData,
        reportNo: initialReportNo,
      };
    }

    const draft = readJSON(DRAFT_KEY, null);

    if (draft?.form) {
      return {
        ...blankForm(""),
        ...draft.form,
        reportNo: "",
      };
    }

    return blankForm("");
  });

  const [parts, setParts] = useState(() => {
    if (reportInitialData?.parts) {
      return reportInitialData.parts;
    }

    const draft = readJSON(DRAFT_KEY, null);

    return draft?.parts || [
      { description: "", qty: 1, price: 0 },
    ];
  });

  const [message, setMessage] = useState("");
  const [loggedInUser, setLoggedInUser] = useState(null);
  const [savedReportNo, setSavedReportNo] = useState(initialReportNo);
  const [sharing, setSharing] = useState(false);

  const [engineerSignature, setEngineerSignature] = useState(() => {
    const draft = readJSON(DRAFT_KEY, null);
    return (
      reportInitialData?.engineerSignature ||
      draft?.engineerSignature ||
      ""
    );
  });

  const [customerSignature, setCustomerSignature] = useState(() => {
    const draft = readJSON(DRAFT_KEY, null);
    return (
      reportInitialData?.customerSignature ||
      draft?.customerSignature ||
      ""
    );
  });

  const [engineerSignatureLocked, setEngineerSignatureLocked] =
    useState(() => {
      const draft = readJSON(DRAFT_KEY, null);

      return reportInitialData
        ? Boolean(reportInitialData.engineerSignature)
        : Boolean(draft?.engineerSignatureLocked);
    });

  const [customerSignatureLocked, setCustomerSignatureLocked] =
    useState(() => {
      const draft = readJSON(DRAFT_KEY, null);

      return reportInitialData
        ? Boolean(reportInitialData.customerSignature)
        : Boolean(draft?.customerSignatureLocked);
    });

  // Restore saved signatures only once, not after every stroke.
  useEffect(() => {
    if (signaturesRestoredRef.current) return;

    const engineerPad = engineerSignaturePadRef.current;
    const customerPad = customerSignaturePadRef.current;

    if (engineerPad && engineerSignature) {
      engineerPad.fromDataURL(engineerSignature);
    }

    if (customerPad && customerSignature) {
      customerPad.fromDataURL(customerSignature);
    }

    signaturesRestoredRef.current = true;
  }, [engineerSignature, customerSignature]);

  useEffect(() => {
    const loadLoggedInUser = async () => {
      try {
        const response = await fetch("/api/auth/me", {
          credentials: "include",
        });

        if (!response.ok) {
          throw new Error("Unable to load employee details.");
        }

        const data = await response.json();
        setLoggedInUser(data.user);
      } catch (error) {
        console.error("Login user error:", error);
      }
    };

    loadLoggedInUser();
  }, []);

  const findServiceCall = async () => {
    const enteredCallId = form.callId.trim();

    if (!enteredCallId) return;

    try {
      setMessage("Searching Service Call...");

      const response = await fetch("/api/service-calls", {
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to search Service Call.");
      }

      const matchedCall = (data.calls || []).find(
        (call) => String(call.id) === enteredCallId
      );

      if (!matchedCall) {
        setMessage("Service Call ID not found.");
        return;
      }

      setForm((old) => ({
        ...old,
        callId: String(matchedCall.id),
        customer: matchedCall.customer_name || old.customer,
        address: matchedCall.site_address || old.address,
        problem: matchedCall.problem_description || old.problem,
        reportedBy: matchedCall.reported_by || old.reportedBy,
        commOn: matchedCall.communication_on || old.commOn,
        attemptNo: Number(matchedCall.attempt_count || 0) + 1,
        callType:
          matchedCall.call_type === "Complaint"
            ? "Breakdown"
            : matchedCall.call_type === "Maintenance"
            ? "Preventive Maintenance"
            : matchedCall.call_type === "Inspection"
            ? "Inspection"
            : matchedCall.call_type || old.callType,
      }));

      setMessage("Service Call details filled successfully.");
    } catch (error) {
      setMessage(error.message);
    }
  };

  const update = (name, value) => {
    if (readOnly) return;

    setSavedReportNo("");
    setForm((old) => ({ ...old, [name]: value }));
    setMessage("");
  };

  const updatePart = (index, name, value) => {
    if (readOnly) return;

    setParts((old) =>
      old.map((part, i) =>
        i === index ? { ...part, [name]: value } : part
      )
    );
  };

  const addPart = () => {
    if (readOnly) return;

    setParts((old) => [
      ...old,
      { description: "", qty: 1, price: 0 },
    ]);
  };

  const removePart = (index) => {
    if (readOnly) return;
    setParts((old) => old.filter((_, i) => i !== index));
  };

  const total = parts.reduce(
    (sum, part) =>
      sum +
      (Number(part.qty) || 0) * (Number(part.price) || 0),
    0
  );

  const saveDraft = () => {
    if (readOnly) return;

    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        form: {
          ...form,
          reportNo: "",
        },
        parts,
        engineerSignature,
        customerSignature,
        engineerSignatureLocked,
        customerSignatureLocked,
      })
    );

    setMessage("Draft saved successfully.");
  };

  const shareReportPDF = async (type) => {
    if (sharing) return;

    try {
      setSharing(true);
      setMessage("Preparing Service Report PDF...");

      let response;
      let fileName;
      let reportNo;

      if (type === "draft") {
        if (
          !form.customer?.trim() ||
          !form.address?.trim() ||
          !form.problem?.trim()
        ) {
          throw new Error("Please fill Customer, Address and Problem.");
        }

        const csrfResponse = await fetch("/api/csrf", {
          credentials: "include",
        });

        const csrfData = await csrfResponse.json();

        if (!csrfResponse.ok || !csrfData.csrfToken) {
          throw new Error("Unable to verify security token.");
        }

        response = await fetch("/api/reports/draft-pdf", {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfData.csrfToken,
          },
          body: JSON.stringify({
            ...form,
            reportNo: "DRAFT",
            engineerSignature,
            customerSignature,
            engineerSignatureLocked,
            customerSignatureLocked,
            parts,
            total,
          }),
        });

        fileName = "draft-service-report.pdf";
        reportNo = "DRAFT";
      } else {
        if (!savedReportNo) {
          throw new Error("No saved Service Report available.");
        }

        response = await fetch(
          `/api/reports/${encodeURIComponent(savedReportNo)}/pdf`,
          { credentials: "include" }
        );

        fileName = `service-report-${savedReportNo}.pdf`;
        reportNo = savedReportNo;
      }

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(
          errorData.message || "Unable to generate Service Report PDF."
        );
      }

      const blob = await response.blob();
      const file = new File([blob], fileName, {
        type: "application/pdf",
      });

      if (
        navigator.share &&
        navigator.canShare &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          files: [file],
          title: "Intense Technologies Service Report",
          text: `Service Report No. ${reportNo}`,
        });

        setMessage("PDF shared successfully.");
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();

        URL.revokeObjectURL(url);

        window.open(
          `https://wa.me/?text=${encodeURIComponent(
            `Intense Technologies - Service Report No. ${reportNo}`
          )}`,
          "_blank"
        );

        setMessage("PDF downloaded. Attach the downloaded PDF in WhatsApp.");
      }
    } catch (error) {
      if (error.name === "AbortError") {
        setMessage("PDF sharing cancelled.");
      } else {
        console.error("Service Report sharing error:", error);
        setMessage(error.message || "Unable to share PDF.");
      }
    } finally {
      setSharing(false);
    }
  };

  const handlePrintSavePDF = async () => {
    let printWindow = null;

    try {
      printWindow = window.open("about:blank", "_blank");

      if (!printWindow) {
        throw new Error("Please allow pop-ups for this website.");
      }

      setMessage("Preparing PDF for printing...");

      let response;

      if (savedReportNo) {
        response = await fetch(
          `/api/reports/${encodeURIComponent(savedReportNo)}/pdf`,
          { credentials: "include" }
        );
      } else {
        if (
          !form.customer?.trim() ||
          !form.address?.trim() ||
          !form.problem?.trim()
        ) {
          throw new Error("Please fill Customer, Address and Problem.");
        }

        const csrfResponse = await fetch("/api/csrf", {
          credentials: "include",
        });

        const csrfData = await csrfResponse.json();

        if (!csrfResponse.ok || !csrfData.csrfToken) {
          throw new Error("Unable to verify security token.");
        }

        response = await fetch("/api/reports/draft-pdf", {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfData.csrfToken,
          },
          body: JSON.stringify({
            ...form,
            reportNo: "DRAFT",
            engineerSignature,
            customerSignature,
            engineerSignatureLocked,
            customerSignatureLocked,
            parts,
            total,
          }),
        });
      }

      if (!response.ok) {
        let errorMessage = "Unable to generate PDF.";

        try {
          const errorData = await response.json();
          errorMessage = errorData.message || errorMessage;
        } catch {}

        throw new Error(errorMessage);
      }

      const blob = await response.blob();
      const pdfUrl = URL.createObjectURL(blob);

      printWindow.location.href = pdfUrl;

      setMessage("PDF generated successfully. You can now print or save it.");
    } catch (error) {
      if (printWindow && !printWindow.closed) {
        printWindow.close();
      }

      console.error("Print PDF error:", error);
      setMessage(error.message || "Unable to generate PDF.");
    }
  };


const handleSubmit = async (event) => {
  event.preventDefault();

  if (readOnly) return;

  const currentTime = new Date().toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const normalizedStatus =
    String(form.status || "Pending").trim().toLowerCase() === "completed"
      ? "Completed"
      : "Pending";

  const updatedForm = {
    ...form,
    status: normalizedStatus,
    outTime: currentTime,
  };

  const requiredFields = [
    "customer",
    "address",
    "department",
    "date",
    "problem",
    "observation",
    "inTime",
    "outTime",
    "status",
  ];

  const missing = requiredFields.filter(
    (field) => !String(updatedForm[field] || "").trim()
  );

  if (missing.length) {
    setMessage("Please complete all required fields.");
    return;
  }

  if (
    !engineerSignature ||
    !customerSignature ||
    !engineerSignatureLocked ||
    !customerSignatureLocked
  ) {
    setMessage("Please complete and lock both digital signatures.");
    return;
  }

  try {
    setMessage("Saving service report...");

    const csrfResponse = await fetch("/api/csrf", {
      credentials: "include",
    });

    const csrfData = await csrfResponse.json();

    if (!csrfResponse.ok || !csrfData.csrfToken) {
      throw new Error(
        "Unable to verify security token. Please refresh and try again."
      );
    }

    const response = await fetch("/api/reports", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfData.csrfToken,
      },
      body: JSON.stringify({
        ...updatedForm,
        status: normalizedStatus,
        engineer: form.engineer,
        engineerSignature,
        customerSignature,
        engineerSignatureLocked,
        customerSignatureLocked,
        parts,
        total,
        submittedAt: new Date().toISOString(),
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Unable to save report.");
    }

    localStorage.removeItem(DRAFT_KEY);

    localStorage.setItem(
      "last-submitted-service-report",
      JSON.stringify({
        callId: updatedForm.callId,
        customer: updatedForm.customer,
        address: updatedForm.address,
      })
    );

    const assignedReportNo = data.report.report_no;

    setSavedReportNo(assignedReportNo);

    setMessage(
      `Service report ${assignedReportNo} saved successfully with status ${normalizedStatus}.`
    );

    setForm(blankForm(""));
    setParts([{ description: "", qty: 1, price: 0 }]);

    engineerSignaturePadRef.current?.clear();
    customerSignaturePadRef.current?.clear();

    setEngineerSignature("");
    setCustomerSignature("");

    setEngineerSignatureLocked(false);
    setCustomerSignatureLocked(false);

    signaturesRestoredRef.current = true;
  } catch (error) {
    console.error("Report submission error:", error);
    setMessage(error.message || "Unable to save service report.");
  }
};


  const lockEngineerSignature = () => {
    const pad = engineerSignaturePadRef.current;

    if (pad && !pad.isEmpty()) {
      setEngineerSignature(pad.toDataURL("image/png"));
      setEngineerSignatureLocked(true);
    } else {
      setMessage("Please complete Engineer Signature first.");
    }
  };

  const clearEngineerSignature = () => {
    engineerSignaturePadRef.current?.clear();
    setEngineerSignature("");
    setEngineerSignatureLocked(false);
  };

  const lockCustomerSignature = () => {
    const pad = customerSignaturePadRef.current;

    if (pad && !pad.isEmpty()) {
      setCustomerSignature(pad.toDataURL("image/png"));
      setCustomerSignatureLocked(true);
    } else {
      setMessage("Please complete Customer Signature first.");
    }
  };

  const clearCustomerSignature = () => {
    customerSignaturePadRef.current?.clear();
    setCustomerSignature("");
    setCustomerSignatureLocked(false);
  };

  return (
    <main className="service-report-page">
      <header className="service-report-header">
        <div className="header-left">
          <img
            src="/intense-logo.png"
            alt="Intense Technologies Logo"
            className="report-logo"
          />

          <div className="company-info">
            <h1>INTENSE GROUP</h1>

            <div className="company-contact">
              Cell: 8083272272 | Email: mail.intensegroup@gmail.com
            </div>

            <div className="company-options">
              {companies.map((company) => (
                <label className="company-option" key={company}>
                  <input
                    type="radio"
                    name="company"
                    value={company}
                    checked={form.company === company}
                    onChange={() => update("company", company)}
                    disabled={readOnly}
                  />
                  {company}
                </label>
              ))}
            </div>

            <div className="report-number">
              {form.reportNo || " SR-NO"}
            </div>
          </div>
        </div>
      </header>

      <form onSubmit={handleSubmit}>
        <fieldset disabled={readOnly} className="report-fields">
          <section className="report-section">
            <h2>Customer Details</h2>

            <div className="report-grid">
              <div className="report-field">
                <label>Customer Name *</label>
                <input
                  required
                  value={form.customer}
                  onChange={(e) => update("customer", e.target.value)}
                />
              </div>

              <div className="report-field">
                <label>Department *</label>
                <input
                  required
                  value={form.department}
                  onChange={(e) => update("department", e.target.value)}
                />
              </div>

              <div className="report-field full-width">
                <label>Address *</label>
                <textarea
                  required
                  value={form.address}
                  onChange={(e) => update("address", e.target.value)}
                />
              </div>

              <div className="report-field">
                <label>Call ID</label>
                <input
                  value={form.callId}
                  onChange={(e) => update("callId", e.target.value)}
                  onBlur={findServiceCall}
                  placeholder="Enter CALL-000001"
                />
              </div>

              <div className="report-field">
                <label>Attempt No.</label>
                <input value={form.attemptNo} readOnly />
              </div>

              <div className="report-field">
                <label>Call Type</label>
                <select
                  value={form.callType}
                  onChange={(e) => update("callType", e.target.value)}
                >
                  <option value="">Select Call Type</option>
                  <option value="Installation">C</option>
                  <option value="Breakdown">A</option>
                  <option value="Preventive Maintenance">W</option>
                
                </select>
              </div>

              <div className="report-field">
                <label>Reported By</label>
                <input
                  value={form.reportedBy}
                  onChange={(e) => update("reportedBy", e.target.value)}
                />
              </div>

              <div className="report-field">
                <label>Date *</label>
                <input
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => update("date", e.target.value)}
                />
              </div>

              <div className="report-field">
                <label>Communication On</label>
                <input
                  value={form.commOn}
                  onChange={(e) => update("commOn", e.target.value)}
                />
              </div>

              <div className="report-field full-width">
                <label>Description / Problem *</label>
                <textarea
                  required
                  value={form.problem}
                  onChange={(e) => update("problem", e.target.value)}
                />
              </div>

              <div className="report-field full-width">
                <label>Observation *</label>
                <textarea
                  required
                  value={form.observation}
                  onChange={(e) => update("observation", e.target.value)}
                />
              </div>
            </div>
          </section>

          <section className="report-section">
            <h2>Service Details</h2>

            <div className="report-grid">
              <div className="report-field">
                <label>Engineer Name *</label>
                <input
                  required
                  value={form.engineer}
                  onChange={(e) => update("engineer", e.target.value)}
                  placeholder="Enter Engineer Name"
                />
              </div>

              <div className="report-field">
                <label>Status *</label>
                <select
                  required
                  value={form.status}
                  onChange={(e) => update("status", e.target.value)}
                >
                  <option value="Pending">Pending</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>

              <div className="report-field">
                <label>In Time *</label>
                <input
                  type="time"
                  required
                  value={form.inTime}
                  onChange={(e) => update("inTime", e.target.value)}
                />
              </div>

              <div className="report-field">
                <label>Out Time</label>
                <input type="time" value={form.outTime} readOnly />
              </div>
            </div>
          </section>

          <section className="report-section">
            <h2>Signatures</h2>

            <div className="report-grid">
              <div className="report-field full-width">
                <label>Engineer Digital Signature *</label>

                <SignatureCanvas
                  ref={engineerSignaturePadRef}
                  penColor="black"
                  canvasProps={{
                    width: 500,
                    height: 150,
                    className: "signature-canvas",
                    style: {
                      pointerEvents:
                        readOnly || engineerSignatureLocked
                          ? "none"
                          : "auto",
                      touchAction: "none",
                      userSelect: "none",
                      WebkitUserSelect: "none",
                      WebkitTouchCallout: "none",
                    },
                  }}
                  onEnd={() => {
                    const pad = engineerSignaturePadRef.current;

                    if (pad && !pad.isEmpty()) {
                      setEngineerSignature(pad.toDataURL("image/png"));
                    }
                  }}
                />

                <div className="signature-actions">
                  {!engineerSignatureLocked && !readOnly && (
                    <button
                      type="button"
                      className="primary-button"
                      onClick={lockEngineerSignature}
                    >
                      Done - Lock Signature
                    </button>
                  )}

                  {!readOnly && (
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={clearEngineerSignature}
                    >
                      Clear Engineer Signature
                    </button>
                  )}
                </div>

                {engineerSignatureLocked && (
                  <p className="signature-locked">
                    ✓ Engineer Signature Locked
                  </p>
                )}
              </div>

              <div className="report-field full-width">
                <label>Customer Digital Signature *</label>

                <SignatureCanvas
                  ref={customerSignaturePadRef}
                  penColor="black"
                  canvasProps={{
                    width: 500,
                    height: 150,
                    className: "signature-canvas",
                    style: {
                      pointerEvents:
                        readOnly || customerSignatureLocked
                          ? "none"
                          : "auto",
                      touchAction: "none",
                      userSelect: "none",
                      WebkitUserSelect: "none",
                      WebkitTouchCallout: "none",
                    },
                  }}
                  onEnd={() => {
                    const pad = customerSignaturePadRef.current;

                    if (pad && !pad.isEmpty()) {
                      setCustomerSignature(pad.toDataURL("image/png"));
                    }
                  }}
                />

                <div className="signature-actions">
                  {!customerSignatureLocked && !readOnly && (
                    <button
                      type="button"
                      className="primary-button"
                      onClick={lockCustomerSignature}
                    >
                      Done - Lock Signature
                    </button>
                  )}

                  {!readOnly && (
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={clearCustomerSignature}
                    >
                      Clear Customer Signature
                    </button>
                  )}
                </div>

                {customerSignatureLocked && (
                  <p className="signature-locked">
                    ✓ Customer Signature Locked
                  </p>
                )}
              </div>

              <div className="report-field">
                <label>Office Sign</label>
                <input
                  value={form.officeSign}
                  onChange={(e) => update("officeSign", e.target.value)}
                />
              </div>
            </div>
          </section>
        </fieldset>

        {message && (
          <p className="report-message" role="status">
            {message}
          </p>
        )}

        <div className="report-actions">
          {!readOnly && (
            <>
              <button
                type="button"
                className="secondary-button"
                onClick={saveDraft}
              >
                Save Draft
              </button>

              <button type="submit" className="primary-button">
                Submit Report
              </button>
            </>
          )}

          {onBack && (
            <button
              type="button"
              className="secondary-button"
              onClick={onBack}
            >
              Back
            </button>
          )}
        </div>
      </form>

      <footer className="service-report-footer">
        <p>Intense Technologies | Service Report</p>

        <div className="footer-share-options">
          <button
            type="button"
            className="secondary-button"
            onClick={handlePrintSavePDF}
          >
            Print / Save PDF
          </button>

          {!readOnly && (
            <button
              type="button"
              className="secondary-button"
              onClick={() => shareReportPDF("draft")}
              disabled={sharing}
            >
              {sharing ? "Preparing PDF..." : "Share Draft PDF"}
            </button>
          )}

          <button
            type="button"
            className="secondary-button"
            onClick={() => shareReportPDF("saved")}
            disabled={sharing || !savedReportNo}
          >
            Share Saved Report PDF
          </button>
        </div>
      </footer>
    </main>
  );
}
