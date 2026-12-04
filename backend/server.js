
const fs = require("fs");
require("dotenv").config();

const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const pool = require("./database");
const path = require("path");
const os = require("os");

const { generateReportPDF } = require("./pdfGenerator");
const { generateChallanPDF } = require("./challanPdfGenerator");
const { getReportPDFPath } = require("./pdfStorage");

const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.json({ limit: "2mb" }));

if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.use(
  session({
    store: new PgSession({
      pool,
      createTableIfMissing: true,
    }),
    name: "service_report_sid",
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 8 * 60 * 60 * 1000,
    },
  })
);

// SECURITY: Check Employee and Admin active status on every request
app.use(async (req, res, next) => {
  const user = req.session?.user;

  if (!user || !["employee", "admin"].includes(user.role)) {
    return next();
  }

  try {
    const result = await pool.query(
      `SELECT active
       FROM employees
       WHERE id = $1
         AND company_id = $2
         AND role = $3`,
      [user.id, user.companyId, user.role]
    );

    const isActive =
      result.rowCount > 0 && result.rows[0].active === true;

    if (!isActive) {
      return req.session.destroy((error) => {
        if (error) {
          console.error("Inactive account session destroy error:", error.message);
        }

        res.clearCookie("service_report_sid", {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
        });

        return res.status(401).json({
          message: "Your account is inactive. Please contact Main Admin.",
        });
      });
    }

    return next();
  } catch (error) {
    console.error("Account active status check error:", error.message);

    return res.status(503).json({
      message: "Unable to verify your account status. Please try again.",
    });
  }
});

// CSRF
function checkCsrf(req, res, next) {
  const token = req.get("X-CSRF-Token");
  const expected = req.session?.csrfToken;

  if (
    !token ||
    !expected ||
    typeof token !== "string" ||
    token.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected))
  ) {
    return res.status(403).json({
      message: "Invalid security token. Please refresh and try again.",
    });
  }

  next();
}

app.get("/api/csrf", (req, res) => {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString("hex");
  }

  req.session.save((err) => {
    if (err) {
      return res.status(500).json({
        message: "Unable to create CSRF token",
      });
    }

    res.json({ csrfToken: req.session.csrfToken });
  });
});

// Health check
app.get("/api/health", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT current_database() AS database_name"
    );

    res.json({
      status: "OK",
      message: "Backend and PostgreSQL connected",
      database: result.rows[0].database_name,
    });
  } catch (error) {
    console.error("Health check failed:", error.message);
    res.status(500).json({
      message: "Database connection failed",
    });
  }
});

// Get active companies
app.get("/api/companies", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, company_name
       FROM companies
       WHERE active = TRUE
       ORDER BY company_name`
    );

    res.json({ companies: result.rows });
  } catch (error) {
    console.error("Companies fetch failed:", error.message);
    res.status(500).json({
      message: "Unable to load companies.",
    });
  }
});

// Employee Registration Request
app.post("/api/auth/register", checkCsrf, async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const mobile = String(req.body.mobile || "").trim();
    const password = req.body.password;
    const companyId = Number(req.body.companyId);

    if (name.length < 2 || name.length > 100) {
      return res.status(400).json({
        message: "Enter a name between 2 and 100 characters.",
      });
    }

    if (!/^[6-9]\d{9}$/.test(mobile)) {
      return res.status(400).json({
        message: "Enter a valid 10-digit mobile number.",
      });
    }

    if (
      typeof password !== "string" ||
      password.length < 8 ||
      password.length > 72
    ) {
      return res.status(400).json({
        message: "Password must be 8 to 72 characters long.",
      });
    }

    if (!Number.isSafeInteger(companyId) || companyId <= 0) {
      return res.status(400).json({
        message: "Select a valid company.",
      });
    }

    const company = await pool.query(
      "SELECT id FROM companies WHERE id = $1 AND active = TRUE",
      [companyId]
    );

    if (company.rowCount === 0) {
      return res.status(400).json({
        message: "Company not found or inactive.",
      });
    }

    const existing = await pool.query(
      `SELECT mobile FROM employees WHERE mobile = $1
       UNION
       SELECT mobile FROM employee_registration_requests WHERE mobile = $1`,
      [mobile]
    );

    if (existing.rowCount > 0) {
      return res.status(409).json({
        message: "This mobile number is already registered or has a pending request.",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await pool.query(
      `INSERT INTO employee_registration_requests
       (name, mobile, password_hash, company_id, status)
       VALUES ($1, $2, $3, $4, 'pending')`,
      [name, mobile, passwordHash, companyId]
    );

    return res.status(201).json({
      message: "Registration request submitted. Please wait for Admin approval.",
    });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        message: "This mobile number already has a registration request.",
      });
    }

    console.error("Registration failed:", error.message);
    return res.status(500).json({
      message: "Unable to submit registration request.",
    });
  }
});

// Login
app.post("/api/auth/login", checkCsrf, async (req, res) => {
  try {
    const mobile = String(req.body.mobile || "").trim();
    const password = req.body.password;

    if (!/^\d{10}$/.test(mobile) || typeof password !== "string") {
      return res.status(400).json({
        message: "Enter a valid 10-digit mobile number and password.",
      });
    }

    const result = await pool.query(
      `SELECT
         id, name, mobile, password_hash, role,
         company_id, is_main_admin
       FROM employees
       WHERE mobile = $1 AND active = TRUE`,
      [mobile]
    );

    const employee = result.rows[0];

    if (
      !employee ||
      !employee.company_id ||
      !(await bcrypt.compare(password, employee.password_hash))
    ) {
      return res.status(401).json({
        message: "Invalid mobile number or password.",
      });
    }

    req.session.regenerate((error) => {
      if (error) {
        console.error("Session regeneration failed:", error.message);
        return res.status(500).json({ message: "Login failed." });
      }

      req.session.user = {
        id: employee.id,
        name: employee.name,
        mobile: employee.mobile,
        role: employee.role,
        companyId: employee.company_id,
        isMainAdmin: employee.is_main_admin === true,
      };

      req.session.csrfToken = crypto.randomBytes(32).toString("hex");

      req.session.save((saveError) => {
        if (saveError) {
          console.error("Session save failed:", saveError.message);
          return res.status(500).json({ message: "Login failed." });
        }

        res.json({
          message: "Login successful.",
          user: req.session.user,
          csrfToken: req.session.csrfToken,
        });
      });
    });
  } catch (error) {
    console.error("Login failed:", error.message);
    res.status(500).json({ message: "Unable to login right now." });
  }
});

// ADMIN: GET ALL COMPANY REPORTS
app.get("/api/admin/all-reports", async (req, res) => {
  try {
    if (!req.session.user || req.session.user.role !== "admin") {
      return res.status(403).json({
        message: "Admin access required.",
      });
    }

    const result = await pool.query(
      `SELECT
         r.id,
         r.report_no,
         r.report_data,
         r.created_at,
         r.pdf_path,
         e.name AS employee_name
       FROM reports r
       JOIN employees e ON e.id = r.employee_id
       WHERE e.company_id = $1
       ORDER BY r.created_at DESC`,
      [req.session.user.companyId]
    );

    const reports = result.rows.map((row) => {
      const data =
        typeof row.report_data === "string"
          ? JSON.parse(row.report_data)
          : row.report_data || {};

      return {
        id: row.id,
        reportNo: row.report_no,
        callId: data.callId || "—",
        customerName: data.customer || "—",
        address: data.address || "—",
        department: data.department || "—",
        callType: data.callType || "—",
        date: data.date || row.created_at,
        problem: data.problem || "—",
        observation: data.observation || "—",
        status: data.status || "Pending",
        engineerName: data.engineer || row.employee_name || "—",
        pdfAvailable: Boolean(row.pdf_path),
      };
    });

    return res.json({
      totalReports: reports.length,
      reports,
    });
  } catch (error) {
    console.error("All reports error:", error.message);
    return res.status(500).json({
      message: "Unable to load all service reports.",
    });
  }
});

// Admin: Get pending registration requests
app.get("/api/admin/registration-requests", async (req, res) => {
  try {
    if (!req.session.user || req.session.user.role !== "admin") {
      return res.status(403).json({
        message: "Admin access required.",
      });
    }

    const result = await pool.query(
      `SELECT id, name, mobile, company_id, created_at
       FROM employee_registration_requests
       WHERE company_id = $1
         AND status = 'pending'
       ORDER BY created_at DESC`,
      [req.session.user.companyId]
    );

    return res.json({ requests: result.rows });
  } catch (error) {
    console.error("Registration requests error:", error.message);
    return res.status(500).json({
      message: "Unable to load registration requests.",
    });
  }
});

// Admin: Approve registration request
app.post(
  "/api/admin/registration-requests/:id/approve",
  checkCsrf,
  async (req, res) => {
    if (!req.session.user || req.session.user.role !== "admin") {
      return res.status(403).json({
        message: "Admin access required.",
      });
    }

    const requestId = Number(req.params.id);
    const companyId = req.session.user.companyId;

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        message: "Invalid registration request ID.",
      });
    }

    let client;

    try {
      client = await pool.connect();
      await client.query("BEGIN");

      const result = await client.query(
        `SELECT id, name, mobile, password_hash, company_id
         FROM employee_registration_requests
         WHERE id = $1
           AND company_id = $2
           AND status = 'pending'
         FOR UPDATE`,
        [requestId, companyId]
      );

      if (result.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({
          message: "Pending request not found for your company.",
        });
      }

      const registration = result.rows[0];

      const existing = await client.query(
        "SELECT id FROM employees WHERE mobile = $1",
        [registration.mobile]
      );

      if (existing.rows.length > 0) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          message: "An employee with this mobile number already exists.",
        });
      }

      await client.query(
        `INSERT INTO employees
          (name, mobile, password_hash, role, active, company_id)
         VALUES ($1, $2, $3, 'employee', TRUE, $4)`,
        [
          registration.name,
          registration.mobile,
          registration.password_hash,
          registration.company_id,
        ]
      );

      await client.query(
        `UPDATE employee_registration_requests
         SET status = 'approved',
             reviewed_by = $1,
             reviewed_at = CURRENT_TIMESTAMP
         WHERE id = $2
           AND company_id = $3
           AND status = 'pending'`,
        [req.session.user.id, requestId, companyId]
      );

      await client.query("COMMIT");

      return res.json({
        message: "Employee registration approved successfully.",
      });
    } catch (error) {
      if (client) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          console.error("Rollback error:", rollbackError.message);
        }
      }

      console.error("Approve registration error:", error.message);

      if (error.code === "23505") {
        return res.status(409).json({
          message: "This mobile number is already registered.",
        });
      }

      return res.status(500).json({
        message: "Unable to approve registration.",
      });
    } finally {
      if (client) client.release();
    }
  }
);

// Admin: Reject registration request
app.post(
  "/api/admin/registration-requests/:id/reject",
  checkCsrf,
  async (req, res) => {
    const requestId = Number(req.params.id);

    if (!req.session.user || req.session.user.role !== "admin") {
      return res.status(403).json({
        message: "Admin access required.",
      });
    }

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        message: "Invalid registration request ID.",
      });
    }

    try {
      const result = await pool.query(
        `UPDATE employee_registration_requests
         SET status = 'rejected',
             reviewed_by = $1,
             reviewed_at = CURRENT_TIMESTAMP
         WHERE id = $2
           AND company_id = $3
           AND status = 'pending'
         RETURNING id`,
        [
          req.session.user.id,
          requestId,
          req.session.user.companyId,
        ]
      );

      if (result.rowCount === 0) {
        return res.status(404).json({
          message: "Pending request not found for your company.",
        });
      }

      return res.json({
        message: "Employee registration rejected successfully.",
      });
    } catch (error) {
      console.error("Reject registration error:", error.message);
      return res.status(500).json({
        message: "Unable to reject registration.",
      });
    }
  }
);

// Current logged-in user
app.get("/api/auth/me", (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ message: "Please login." });
  }

  res.json({ user: req.session.user });
});

// Logout
app.post("/api/auth/logout", checkCsrf, (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);

    res.clearCookie("service_report_sid", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });

    res.json({ message: "Logout successful." });
  });
});

// MAIN ADMIN ONLY
async function requireMainAdmin(req, res, next) {
  try {
    const user = req.session.user;

    if (!user || user.role !== "admin") {
      return res.status(403).json({
        message: "Admin access required.",
      });
    }

    const result = await pool.query(
      `SELECT id
       FROM employees
       WHERE id = $1
         AND company_id = $2
         AND role = 'admin'
         AND active = TRUE
         AND is_main_admin = TRUE`,
      [user.id, user.companyId]
    );

    if (result.rowCount === 0) {
      return res.status(403).json({
        message: "Only Main Admin can perform this action.",
      });
    }

    return next();
  } catch (error) {
    console.error("Main Admin check error:", error.message);
    return res.status(503).json({
      message: "Unable to verify Main Admin.",
    });
  }
}

// MAIN ADMIN: CREATE ANOTHER ADMIN
app.post(
  "/api/admin/admins",
  checkCsrf,
  requireMainAdmin,
  async (req, res) => {
    let client;

    try {
      const user = req.session.user;
      const name = String(req.body.name || "").trim();
      const mobile = String(req.body.mobile || "").trim();
      const password = req.body.password;
      const companyId = Number(user.companyId);

      if (name.length < 2 || name.length > 100) {
        return res.status(400).json({
          message: "Enter a name between 2 and 100 characters.",
        });
      }

      if (!/^[6-9]\d{9}$/.test(mobile)) {
        return res.status(400).json({
          message: "Enter a valid 10-digit mobile number.",
        });
      }

      if (
        typeof password !== "string" ||
        password.length < 8 ||
        password.length > 72
      ) {
        return res.status(400).json({
          message: "Password must be 8 to 72 characters long.",
        });
      }

      const passwordHash = await bcrypt.hash(password, 12);

      client = await pool.connect();
      await client.query("BEGIN");

      // Serialize Admin creation per company
      await client.query(
        "SELECT pg_advisory_xact_lock($1, $2)",
        [741854, companyId]
      );

      const countResult = await client.query(
        `SELECT COUNT(*) AS total
         FROM employees
         WHERE company_id = $1
           AND role = 'admin'
           AND active = TRUE`,
        [companyId]
      );

      if (Number(countResult.rows[0].total) >= 3) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          message: "Maximum 3 active Admin accounts are allowed.",
        });
      }

      const existing = await client.query(
        `SELECT mobile FROM employees WHERE mobile = $1
         UNION
         SELECT mobile FROM employee_registration_requests WHERE mobile = $1`,
        [mobile]
      );

      if (existing.rowCount > 0) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          message: "This mobile number is already registered or has a pending request.",
        });
      }

      const result = await client.query(
        `INSERT INTO employees
         (name, mobile, password_hash, role, active, company_id, is_main_admin)
         VALUES ($1, $2, $3, 'admin', TRUE, $4, FALSE)
         RETURNING id, name, mobile, role, active, is_main_admin`,
        [name, mobile, passwordHash, companyId]
      );

      await client.query("COMMIT");

      return res.status(201).json({
        message: "Admin account created successfully.",
        admin: result.rows[0],
      });
    } catch (error) {
      if (client) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          console.error("Create Admin rollback error:", rollbackError.message);
        }
      }

      console.error("Create Admin error:", error.message);

      if (error.code === "23505") {
        return res.status(409).json({
          message: "This mobile number is already registered.",
        });
      }

      return res.status(500).json({
        message: "Unable to create Admin account.",
      });
    } finally {
      if (client) client.release();
    }
  }
);

// ADMIN: GET ALL COMPANY ADMINS
app.get("/api/admin/admins", async (req, res) => {
  try {
    const user = req.session.user;

    if (!user || user.role !== "admin") {
      return res.status(403).json({
        message: "Admin access required.",
      });
    }

    const result = await pool.query(
      `SELECT id, name, mobile, role, active, is_main_admin
       FROM employees
       WHERE company_id = $1
         AND role = 'admin'
       ORDER BY is_main_admin DESC, id ASC`,
      [user.companyId]
    );

    const activeCount = result.rows.filter(
      (admin) => admin.active === true
    ).length;

    return res.json({
      admins: result.rows,
      totalAdmins: activeCount,
      maxAdmins: 3,
      isMainAdmin: user.isMainAdmin === true,
    });
  } catch (error) {
    console.error("Fetch Admins error:", error.message);
    return res.status(500).json({
      message: "Unable to load Admin accounts.",
    });
  }
});

// MAIN ADMIN: DEACTIVATE ANOTHER ADMIN (SOFT DELETE)
app.delete(
  "/api/admin/admins/:id",
  checkCsrf,
  requireMainAdmin,
  async (req, res) => {
    try {
      const adminId = Number(req.params.id);
      const user = req.session.user;

      if (!Number.isSafeInteger(adminId) || adminId <= 0) {
        return res.status(400).json({
          message: "Invalid Admin ID.",
        });
      }

      if (adminId === user.id) {
        return res.status(400).json({
          message: "Main Admin cannot deactivate their own account.",
        });
      }

      const result = await pool.query(
        `UPDATE employees
         SET active = FALSE
         WHERE id = $1
           AND company_id = $2
           AND role = 'admin'
           AND is_main_admin = FALSE
           AND active = TRUE
         RETURNING id, name, mobile, role, active, is_main_admin`,
        [adminId, user.companyId]
      );

      if (result.rowCount === 0) {
        return res.status(404).json({
          message: "Admin not found, already inactive, or cannot be deactivated.",
        });
      }

      return res.json({
        message: "Admin deactivated successfully.",
        admin: result.rows[0],
      });
    } catch (error) {
      console.error("Deactivate Admin error:", error.message);
      return res.status(500).json({
        message: "Unable to deactivate Admin account.",
      });
    }
  }
);

// Admin: Get company employees
app.get("/api/admin/employees", async (req, res) => {
  try {
    if (!req.session.user || req.session.user.role !== "admin") {
      return res.status(403).json({
        message: "Admin access required.",
      });
    }

    const result = await pool.query(
      `SELECT id, name, mobile, active
       FROM employees
       WHERE company_id = $1
         AND role = 'employee'
       ORDER BY id DESC`,
      [req.session.user.companyId]
    );

    return res.json({ employees: result.rows });
  } catch (error) {
    console.error("Admin employees error:", error.message);
    return res.status(500).json({
      message: "Unable to load employees.",
    });
  }
});

// Admin: Activate or Deactivate employee
app.patch(
  "/api/admin/employees/:id/status",
  checkCsrf,
  async (req, res) => {
    try {
      if (!req.session.user || req.session.user.role !== "admin") {
        return res.status(403).json({
          message: "Admin access required.",
        });
      }

      const employeeId = Number(req.params.id);
      const active = req.body.active;

      if (!Number.isInteger(employeeId) || employeeId <= 0) {
        return res.status(400).json({
          message: "Invalid employee ID.",
        });
      }

      if (typeof active !== "boolean") {
        return res.status(400).json({
          message: "Valid Active or Inactive status is required.",
        });
      }

      if (employeeId === req.session.user.id) {
        return res.status(400).json({
          message: "You cannot change your own account status.",
        });
      }

      const result = await pool.query(
        `UPDATE employees
         SET active = $1
         WHERE id = $2
           AND company_id = $3
           AND role = 'employee'
         RETURNING id, name, mobile, active`,
        [active, employeeId, req.session.user.companyId]
      );

      if (result.rowCount === 0) {
        return res.status(404).json({
          message: "Employee not found.",
        });
      }

      return res.json({
        message: active
          ? "Employee activated successfully."
          : "Employee deactivated successfully.",
        employee: result.rows[0],
      });
    } catch (error) {
      console.error("Employee status update error:", error.message);
      return res.status(500).json({
        message: "Unable to update employee status.",
      });
    }
  }
);

// EMPLOYEE + ADMIN - GET SERVICE CALL BY ID (INCLUDING COMPLETED)
app.get("/api/service-calls/:callId", async (req, res) => {
  try {
    const user = req.session.user;

    if (!user || !["employee", "admin"].includes(user.role)) {
      return res.status(403).json({ message: "Access denied." });
    }

    const enteredCallId = String(req.params.callId || "").trim();

    if (!enteredCallId) {
      return res.status(400).json({ message: "Please enter a valid Call ID." });
    }

    const result = await pool.query(
      `SELECT
         id,
         call_number,
         customer_name,
         site_address,
         problem_description,
         reported_by,
         communication_on,
         call_type,
         status
       FROM service_calls
       WHERE company_id = $1
         AND (id::text = $2 OR call_number = $2)
       LIMIT 1`,
      [user.companyId, enteredCallId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: "Service Call ID not found." });
    }

    return res.json({ call: result.rows[0] });
  } catch (error) {
    console.error("Search Service Call error:", error.message);
    return res.status(500).json({ message: "Unable to search Service Call." });
  }
});

// Employee + Admin: Create New Service Call
app.post("/api/service-calls", checkCsrf, async (req, res) => {
  try {
    if (
      !req.session.user ||
      !["employee", "admin"].includes(req.session.user.role)
    ) {
      return res.status(403).json({
        message: "Employee or Admin access required.",
      });
    }

    const {
      customerName,
      contactNumber,
      reportedBy,
      communicationOn,
      siteAddress,
      callType,
      problemDescription,
    } = req.body;

    const employeeId = req.session.user.id;
    const companyId = req.session.user.companyId;
    const engineerName = req.session.user.name;

    if (
      !customerName?.trim() ||
      !contactNumber?.trim() ||
      !reportedBy?.trim() ||
      !communicationOn?.trim() ||
      !siteAddress?.trim() ||
      !callType?.trim() ||
      !problemDescription?.trim()
    ) {
      return res.status(400).json({
        message: "Please fill all required fields.",
      });
    }

    if (!/^[6-9]\d{9}$/.test(contactNumber.trim())) {
      return res.status(400).json({
        message: "Enter a valid 10-digit contact number.",
      });
    }

    const result = await pool.query(
      `WITH new_call AS (
        INSERT INTO service_calls
          (
            company_id, employee_id, customer_name, contact_number,
            reported_by, communication_on, site_address, call_type,
            problem_description, engineer_name
          )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING id
      )
      UPDATE service_calls AS sc
      SET call_number = new_call.id::text
      FROM new_call
      WHERE sc.id = new_call.id
      RETURNING sc.id, sc.call_number, sc.customer_name, sc.created_at`,
      [
        companyId,
        employeeId,
        customerName.trim(),
        contactNumber.trim(),
        reportedBy.trim(),
        communicationOn.trim(),
        siteAddress.trim(),
        callType.trim(),
        problemDescription.trim(),
        engineerName,
      ]
    );

    return res.status(201).json({
      message: "New Service Call created successfully.",
      call: result.rows[0],
    });
  } catch (error) {
    console.error("Create service call error:", error.message);
    return res.status(500).json({
      message: "Unable to create service call.",
    });
  }
});

// Employee: Get only my service reports
app.get("/api/my-reports", async (req, res) => {
  try {
    if (!req.session.user || req.session.user.role !== "employee") {
      return res.status(403).json({
        message: "Employee access required.",
      });
    }

    const result = await pool.query(
      `SELECT id, report_no, report_data, created_at, pdf_path
       FROM reports
       WHERE employee_id = $1
       ORDER BY created_at DESC`,
      [req.session.user.id]
    );

    const reports = result.rows.map((row) => {
      const data =
        typeof row.report_data === "string"
          ? JSON.parse(row.report_data)
          : row.report_data || {};

      return {
        id: row.id,
        reportNo: row.report_no,
        customerName: data.customer || "—",
        address: data.address || "—",
        department: data.department || "—",
        callType: data.callType || "—",
        date: data.date || row.created_at,
        problem: data.problem || "—",
        observation: data.observation || "—",
        status: data.status || "Pending",
        engineerName: data.engineer || req.session.user.name,
        pdfAvailable: true,
      };
    });

    return res.json({ reports });
  } catch (error) {
    console.error("My reports error:", error.message);
    return res.status(500).json({
      message: "Unable to load your service reports.",
    });
  }
});

// EMPLOYEE + ADMIN - GET ALL COMPANY SERVICE CALLS
app.get("/api/service-calls", async (req, res) => {
  try {
    const user = req.session.user;

    if (!user || !["employee", "admin"].includes(user.role)) {
      return res.status(403).json({
        message: "Access denied.",
      });
    }

    const result = await pool.query(
      `SELECT
         sc.id,
         sc.call_number,
         sc.customer_name,
         sc.contact_number,
         sc.reported_by,
         sc.communication_on,
         sc.site_address,
         sc.call_type,
         sc.problem_description,
         sc.engineer_name,
         sc.status,
         sc.created_at,
         (
           SELECT COUNT(*)
           FROM reports r
           JOIN employees e ON e.id = r.employee_id
           WHERE e.company_id = sc.company_id
             AND r.report_data->>'callId' = sc.id::text
         ) AS attempt_count
       FROM service_calls sc
       WHERE sc.company_id = $1
         AND LOWER(COALESCE(sc.status, 'pending')) <> 'completed'
       ORDER BY sc.created_at DESC`,
      [user.companyId]
    );

    return res.json({ calls: result.rows });
  } catch (error) {
    console.error("Fetch service calls error:", error.message);
    return res.status(500).json({
      message: "Unable to load service calls.",
    });
  }
});

app.post("/api/reports", checkCsrf, async (req, res) => {
  let client;

  try {
  if (
  !req.session.user ||
  !["employee", "admin"].includes(req.session.user.role)
) {
  return res.status(403).json({
    message: "Admin or Employee access required.",
  });
}

const employeeId = req.session.user.id;
const companyId = req.session.user.companyId;

    const {
      company,
      customer,
      address,
      department,
      callId,
      callType,
      engineer,
      reportedBy,
      date,
      commOn,
      problem,
      observation,
      inTime,
      outTime,
      status,
      engineerSign,
      userSign,
      officeSign,
      engineerSignature,
      customerSignature,
      parts,
      total,
    } = req.body;

    if (!customer?.trim() || !address?.trim() || !problem?.trim()) {
      return res.status(400).json({
        message: "Required report details are missing.",
      });
    }

    // Normalize report status
    const rawStatus = String(status || "Pending").trim().toLowerCase();

    const normalizedStatus = [
      "completed",
      "complete",
      "closed",
      "resolved",
    ].includes(rawStatus)
      ? "Completed"
      : ["in progress", "open"].includes(rawStatus)
      ? "In Progress"
      : "Pending";

    client = await pool.connect();
    await client.query("BEGIN");

  const employeeStatus = await client.query(
  `SELECT id
   FROM employees
   WHERE id = $1
     AND company_id = $2
     AND role = $3
     AND active = TRUE
   FOR SHARE`,
  [employeeId, companyId, req.session.user.role]
);

    if (employeeStatus.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(401).json({
        message: "Your account is inactive. Please contact Admin.",
      });
    }

    await client.query(
      "SELECT pg_advisory_xact_lock($1)",
      [741852]
    );

    const numberResult = await client.query(
      `SELECT
         COALESCE(
           MAX(SUBSTRING(report_no FROM '^SR-([0-9]+)$')::BIGINT),
           0
         ) + 1 AS next_number
       FROM reports
       WHERE report_no ~ '^SR-[0-9]+$'`
    );

    const nextNumber = Number(numberResult.rows[0].next_number);
    const reportNo = `SR-${String(nextNumber).padStart(4, "0")}`;

    let calculatedAttemptNo = "";

    if (String(callId || "").trim()) {
      const serviceCallId = Number(callId);

      if (!Number.isSafeInteger(serviceCallId) || serviceCallId <= 0) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          message: "Invalid Service Call ID.",
        });
      }

      const serviceCallResult = await client.query(
        `SELECT id, status
         FROM service_calls
         WHERE id = $1
           AND company_id = $2
         FOR UPDATE`,
        [serviceCallId, companyId]
      );

      if (
        serviceCallResult.rowCount === 0 ||
        String(serviceCallResult.rows[0].status || "Pending")
          .trim()
          .toLowerCase() === "completed"
      ) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          message: "This Service Call is already completed or not found.",
        });
      }

      const attemptResult = await client.query(
        `SELECT COUNT(*) AS attempt_count
         FROM reports r
         JOIN employees e ON e.id = r.employee_id
         WHERE e.company_id = $1
           AND r.report_data->>'callId' = $2`,
        [companyId, String(serviceCallId)]
      );

      calculatedAttemptNo =
        Number(attemptResult.rows[0].attempt_count) + 1;
    }

    const reportData = {
      reportNo,
      company,
      customer,
      address,
      department,
      callId,
      attemptNo: calculatedAttemptNo,
      callType,
      engineer,
      reportedBy,
      date,
      commOn,
      problem,
      observation,
      inTime,
      outTime,
      status: normalizedStatus,
      engineerSign,
      userSign,
      officeSign,
      engineerSignature,
      customerSignature,
      parts,
      total,
    };

    const result = await client.query(
      `INSERT INTO reports
        (report_no, employee_id, report_data)
       VALUES ($1, $2, $3)
       RETURNING id, report_no`,
      [reportNo, employeeId, JSON.stringify(reportData)]
    );

    // Mark Service Call as completed when report is completed
    if (
      normalizedStatus === "Completed" &&
      String(callId || "").trim()
    ) {
      const callIdNumber = Number(callId);

      const callUpdate = await client.query(
        `UPDATE service_calls
         SET status = 'Completed'
         WHERE id = $1
           AND company_id = $2
         RETURNING id`,
        [callIdNumber, companyId]
      );

      if (callUpdate.rowCount === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({
          message: "Service Call not found for your company.",
        });
      }
    }

    await client.query("COMMIT");

    let pdfGenerated = false;

    try {
      const pdfPath = getReportPDFPath(reportNo);
      await generateReportPDF(reportData, pdfPath);

      await pool.query(
        `UPDATE reports
         SET pdf_path = $1
         WHERE id = $2`,
        [pdfPath, result.rows[0].id]
      );

      pdfGenerated = true;
    } catch (pdfError) {
      console.error("PDF generation error:", pdfError.message);
    }

    return res.status(201).json({
      message: pdfGenerated
        ? "Service report saved and PDF generated successfully."
        : "Service report saved, but PDF generation failed.",
      pdfGenerated,
      report: result.rows[0],
    });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Rollback error:", rollbackError.message);
      }
    }

    console.error("Save report error:", error.message);
    return res.status(500).json({
      message: "Unable to save service report.",
    });
  } finally {
    if (client) client.release();
  }
});


// Admin: Search Service Report by Report Number
app.get("/api/admin/reports/:reportNo", async (req, res) => {
  try {
    if (!req.session.user || req.session.user.role !== "admin") {
      return res.status(403).json({
        message: "Admin access required.",
      });
    }

    const result = await pool.query(
      `SELECT
         r.id,
         r.report_no AS "reportNo",
         r.report_data AS "reportData",
         r.created_at AS "createdAt",
         e.name AS "employeeName"
       FROM reports r
       JOIN employees e ON e.id = r.employee_id
       WHERE e.company_id = $1
         AND UPPER(r.report_no) = UPPER($2)
       LIMIT 1`,
      [req.session.user.companyId, req.params.reportNo]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Service Report not found.",
      });
    }

    return res.json(result.rows[0]);
  } catch (error) {
    console.error("Admin report search error:", error.message);
    return res.status(500).json({
      message: "Unable to search Service Report.",
    });
  }
});

// COMMON FUNCTION - GENERATE SAVED SERVICE REPORT PDF
async function serveSavedReportPDF(req, res, role) {
  let tempPath;

  try {
    const user = req.session.user;

    if (!user || user.role !== role) {
      return res.status(403).json({
        message: "Access denied.",
      });
    }

    let result;

    if (role === "employee") {
      result = await pool.query(
        `SELECT report_no, report_data
         FROM reports
         WHERE employee_id = $1
           AND UPPER(report_no) = UPPER($2)
         LIMIT 1`,
        [user.id, req.params.reportNo]
      );
    } else {
      result = await pool.query(
        `SELECT r.report_no, r.report_data
         FROM reports r
         JOIN employees e ON e.id = r.employee_id
         WHERE e.company_id = $1
           AND UPPER(r.report_no) = UPPER($2)
         LIMIT 1`,
        [user.companyId, req.params.reportNo]
      );
    }

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Service Report not found.",
      });
    }

    const row = result.rows[0];
    const reportData =
      typeof row.report_data === "string"
        ? JSON.parse(row.report_data)
        : row.report_data || {};

    reportData.reportNo = row.report_no;

    tempPath = path.join(
      os.tmpdir(),
      `service-report-${crypto.randomBytes(8).toString("hex")}.pdf`
    );

    await generateReportPDF(reportData, tempPath);

    const customerName = String(reportData.customer || "Customer")
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "Customer";

    const safeReportNo = String(row.report_no)
      .replace(/[^a-zA-Z0-9_-]/g, "_");

    const downloadName = `${customerName}_${safeReportNo}.pdf`;
    const disposition =
      req.query.download === "1" ? "attachment" : "inline";

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `${disposition}; filename="${downloadName}"`
    );

    return res.sendFile(tempPath, (error) => {
      fs.promises.unlink(tempPath).catch(() => {});

      if (error) {
        console.error("Saved Report PDF send error:", error.message);

        if (!res.headersSent) {
          res.status(500).json({
            message: "Unable to send Service Report PDF.",
          });
        }
      }
    });
  } catch (error) {
    console.error("Saved Report PDF error:", error.message);

    if (tempPath) {
      fs.promises.unlink(tempPath).catch(() => {});
    }

    if (!res.headersSent) {
      return res.status(500).json({
        message: "Unable to generate Service Report PDF.",
      });
    }
  }
}

// EMPLOYEE - VIEW / DOWNLOAD SAVED SERVICE REPORT PDF
app.get("/api/reports/:reportNo/pdf", (req, res) => {
  return serveSavedReportPDF(req, res, "employee");
});

// ADMIN - VIEW / DOWNLOAD SAVED SERVICE REPORT PDF
app.get("/api/admin/reports/:reportNo/pdf", (req, res) => {
  return serveSavedReportPDF(req, res, "admin");
});

// EMPLOYEE + ADMIN - GENERATE DRAFT SERVICE REPORT PDF
app.post("/api/reports/draft-pdf", checkCsrf, async (req, res) => {
  let tempPath;

  try {
    const user = req.session.user;

    if (!user || !["employee", "admin"].includes(user.role)) {
      return res.status(403).json({
        message: "Access denied.",
      });
    }

    const {
      reportNo,
      company,
      customer,
      address,
      department,
      callId,
      attemptNo,
      callType,
      engineer,
      reportedBy,
      date,
      commOn,
      problem,
      observation,
      inTime,
      outTime,
      status,
      engineerSign,
      userSign,
      officeSign,
      engineerSignature,
      customerSignature,
      parts,
      total,
    } = req.body;

    if (
      !reportNo?.trim() ||
      !customer?.trim() ||
      !address?.trim() ||
      !problem?.trim()
    ) {
      return res.status(400).json({
        message: "Please fill Report No., Customer, Address and Problem.",
      });
    }

    const reportData = {
      reportNo,
      company,
      customer,
      address,
      department,
      callId,
      attemptNo,
      callType,
      engineer,
      reportedBy,
      date,
      commOn,
      problem,
      observation,
      inTime,
      outTime,
      status,
      engineerSign,
      userSign,
      officeSign,
      engineerSignature,
      customerSignature,
      parts: Array.isArray(parts) ? parts : [],
      total,
    };

    tempPath = path.join(
      os.tmpdir(),
      `draft-service-report-${crypto.randomBytes(8).toString("hex")}.pdf`
    );

    await generateReportPDF(reportData, tempPath);

    const safeReportNo = String(reportNo).replace(/[^a-zA-Z0-9_-]/g, "_");

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="draft-service-report-${safeReportNo}.pdf"`
    );

    return res.sendFile(tempPath, (error) => {
      if (tempPath && fs.existsSync(tempPath)) {
        fs.unlink(tempPath, () => {});
      }

      if (error) {
        console.error("Draft Service Report send error:", error.message);

        if (!res.headersSent) {
          res.status(500).json({
            message: "Unable to send draft Service Report PDF.",
          });
        }
      }
    });
  } catch (error) {
    console.error("Draft Service Report PDF error:", error.message);

    if (tempPath && fs.existsSync(tempPath)) {
      fs.unlink(tempPath, () => {});
    }

    if (!res.headersSent) {
      return res.status(500).json({
        message: "Unable to generate draft Service Report PDF.",
      });
    }
  }
});

// CREATE CHALLAN - Employee and Admin
app.post("/api/challans", checkCsrf, async (req, res) => {
  let client;

  try {
    const user = req.session.user;

    if (!user || !["admin", "employee"].includes(user.role)) {
      return res.status(403).json({ message: "Access denied" });
    }

    const { callId, date, materials, poeNo, company } = req.body;
    const allowedCompanies = [
      "INTENSE TECHNOLOGIES",
      "INTENSE CORPORATION",
      "INTENSE FIRE INDUSTRIES",
    ];
    const companyName = String(company || "").trim();

    if (!allowedCompanies.includes(companyName)) {
      return res.status(400).json({
        message: "Please select a valid company.",
      });
    }

    const serviceCallId = Number(String(callId || "").trim());

    if (!Number.isSafeInteger(serviceCallId) || serviceCallId <= 0) {
      return res.status(400).json({
        message: "Please select a valid Call ID.",
      });
    }

    if (!date) {
      return res.status(400).json({
        message: "Please select Challan date.",
      });
    }

    if (!Array.isArray(materials) || materials.length === 0) {
      return res.status(400).json({
        message: "Add at least one material.",
      });
    }

    const cleanMaterials = materials.map((item) => {
      const materialName = String(item?.material || "").trim();
      const qty = Number(item?.qty);
      const rate = Number(item?.rate);

      if (
        !materialName ||
        !Number.isFinite(qty) ||
        !Number.isFinite(rate) ||
        qty <= 0 ||
        rate < 0
      ) {
        throw new Error("Invalid material details.");
      }

      return {
        material: materialName,
        qty,
        rate,
        amount: Number((qty * rate).toFixed(2)),
      };
    });

    const total = Number(
      cleanMaterials.reduce((sum, item) => sum + item.amount, 0).toFixed(2)
    );

    client = await pool.connect();
    await client.query("BEGIN");

    const companyId = user.companyId;

    const callResult = await client.query(
      `SELECT id, customer_name, site_address
       FROM service_calls
       WHERE id = $1
         AND company_id = $2
       FOR SHARE`,
      [serviceCallId, companyId]
    );

    if (callResult.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        message: "Selected Call ID not found for your company.",
      });
    }

    const serviceCall = callResult.rows[0];
    const finalCustomerName = serviceCall.customer_name;
    const finalAddress = serviceCall.site_address;
    const finalCallId = String(serviceCall.id);

    if (!finalCustomerName || !finalAddress) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        message: "Customer Name or Address is missing in this Service Call.",
      });
    }

    await client.query(
      "SELECT pg_advisory_xact_lock($1)",
      [741853]
    );

    const numberResult = await client.query(
      `SELECT COALESCE(
         MAX(SUBSTRING(challan_no FROM '^DC-([0-9]+)$')::BIGINT),
         0
       ) + 1 AS next_number
       FROM challans
       WHERE company_id = $1
         AND challan_no ~ '^DC-[0-9]+$'`,
      [companyId]
    );

    const nextNumber = Number(numberResult.rows[0].next_number);
    const challanNo = `DC-${String(nextNumber).padStart(2, "0")}`;

    const result = await client.query(
      `INSERT INTO challans (
        company_id, call_id, challan_no, customer_name, address,
        challan_date, poe_no, materials, total_amount, created_by, created_by_role,
        company_name
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      RETURNING *`,
      [
        companyId,
        finalCallId,
        challanNo,
        finalCustomerName,
        finalAddress,
        date,
        String(poeNo || "").trim() || null,
        JSON.stringify(cleanMaterials),
        total,
        user.id,
        user.role,
        companyName,
      ]
    );

    await client.query("COMMIT");

    return res.status(201).json({
      message: "Challan saved successfully.",
      challan: result.rows[0],
    });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Challan rollback error:", rollbackError.message);
      }
    }

    console.error("Create Challan error:", error.message);

    if (error.code === "23505") {
      return res.status(409).json({
        message: "Challan number already exists. Please try again.",
      });
    }

    return res.status(500).json({
      message: "Unable to save Challan.",
    });
  } finally {
    if (client) client.release();
  }
});

// ADMIN - GET ALL CHALLANS
app.get("/api/admin/challans", async (req, res) => {
  try {
    const user = req.session.user;

    if (!user || user.role !== "admin") {
      return res.status(403).json({ message: "Access denied" });
    }

    const result = await pool.query(
      `SELECT c.*, e.name AS creator_name
       FROM challans c
       LEFT JOIN employees e ON e.id = c.created_by
       WHERE c.company_id = $1
       ORDER BY c.created_at DESC`,
      [user.companyId]
    );

    res.json(result.rows);
  } catch (error) {
    console.error("Fetch challans error:", error);
    res.status(500).json({ message: "Unable to fetch challans" });
  }
});

// ADMIN - VIEW / DOWNLOAD CHALLAN PDF
app.get("/api/admin/challans/:id/pdf", async (req, res) => {
  let tempPath;

  try {
    const user = req.session.user;

    if (!user || user.role !== "admin") {
      return res.status(403).json({ message: "Access denied" });
    }

    const challanId = Number(req.params.id);

    if (!Number.isInteger(challanId) || challanId <= 0) {
      return res.status(400).json({ message: "Invalid Challan ID" });
    }

    const result = await pool.query(
      `SELECT *
       FROM challans
       WHERE id = $1 AND company_id = $2`,
      [challanId, user.companyId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Challan not found" });
    }

    const challan = result.rows[0];
    const fileName = `challan-${challan.id}-${crypto.randomBytes(6).toString("hex")}.pdf`;

    tempPath = path.join(os.tmpdir(), fileName);
    await generateChallanPDF(challan, tempPath);

    const customerName = String(challan.customer_name || "Customer")
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "Customer";

    const safeChallanNo = String(challan.challan_no || challan.id)
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, "_");

    const downloadName = `${customerName}_${safeChallanNo}.pdf`;
    const disposition =
      req.query.download === "1" ? "attachment" : "inline";

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `${disposition}; filename="${downloadName}"`
    );

    res.sendFile(tempPath, (error) => {
      fs.promises.unlink(tempPath).catch(() => {});
      if (error) console.error("Challan PDF send error:", error);
    });
  } catch (error) {
    console.error("Challan PDF Error:", error);

    if (tempPath) {
      fs.promises.unlink(tempPath).catch(() => {});
    }

    if (!res.headersSent) {
      res.status(500).json({
        message: "Unable to generate Challan PDF",
      });
    }
  }
});

// EMPLOYEE + ADMIN - VIEW / DOWNLOAD SAVED CHALLAN PDF
app.get("/api/challans/:id/pdf", async (req, res) => {
  let tempPath;

  try {
    const user = req.session.user;

    if (!user || !["admin", "employee"].includes(user.role)) {
      return res.status(403).json({ message: "Access denied" });
    }

    const challanId = Number(req.params.id);

    if (!Number.isInteger(challanId) || challanId <= 0) {
      return res.status(400).json({ message: "Invalid Challan ID" });
    }

    const result = await pool.query(
      `SELECT *
       FROM challans
       WHERE id = $1 AND company_id = $2`,
      [challanId, user.companyId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Challan not found" });
    }

    const challan = result.rows[0];
    const fileName = `challan-${challan.id}-${crypto.randomBytes(6).toString("hex")}.pdf`;

    tempPath = path.join(os.tmpdir(), fileName);
    await generateChallanPDF(challan, tempPath);

    const customerName = String(challan.customer_name || "Customer")
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "Customer";

    const safeChallanNo = String(challan.challan_no || challan.id)
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, "_");

    const downloadName = `${customerName}_${safeChallanNo}.pdf`;

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${downloadName}"`
    );

    res.sendFile(tempPath, (error) => {
      fs.promises.unlink(tempPath).catch(() => {});
      if (error) console.error("Saved Challan PDF send error:", error);
    });
  } catch (error) {
    console.error("Saved Challan PDF error:", error);

    if (tempPath) {
      fs.promises.unlink(tempPath).catch(() => {});
    }

    if (!res.headersSent) {
      res.status(500).json({
        message: "Unable to generate Challan PDF",
      });
    }
  }
});

// EMPLOYEE + ADMIN - GENERATE DRAFT CHALLAN PDF
app.post("/api/challans/draft-pdf", checkCsrf, async (req, res) => {
  let tempPath;

  try {
    const user = req.session.user;

    if (!user || !["admin", "employee"].includes(user.role)) {
      return res.status(403).json({ message: "Access denied" });
    }

    const { challanNo, callId, date, materials, poeNo, company } = req.body;
    const allowedCompanies = [
      "INTENSE TECHNOLOGIES",
      "INTENSE CORPORATION",
      "INTENSE FIRE INDUSTRIES",
    ];
    const companyName = String(company || "").trim();

    if (!allowedCompanies.includes(companyName)) {
      return res.status(400).json({
        message: "Please select a valid company.",
      });
    }

    const serviceCallId = Number(String(callId || "").trim());

    if (!Number.isSafeInteger(serviceCallId) || serviceCallId <= 0) {
      return res.status(400).json({
        message: "Please select a valid Call ID.",
      });
    }

    if (!date) {
      return res.status(400).json({
        message: "Please select Challan date.",
      });
    }

    if (!Array.isArray(materials) || materials.length === 0) {
      return res.status(400).json({
        message: "Add at least one material.",
      });
    }

    const callResult = await pool.query(
      `SELECT id, customer_name, site_address
       FROM service_calls
       WHERE id = $1
         AND company_id = $2`,
      [serviceCallId, user.companyId]
    );

    if (callResult.rowCount === 0) {
      return res.status(404).json({
        message: "Selected Call ID not found for your company.",
      });
    }

    const serviceCall = callResult.rows[0];

    if (!serviceCall.customer_name || !serviceCall.site_address) {
      return res.status(400).json({
        message: "Customer Name or Address is missing in this Service Call.",
      });
    }

    const cleanMaterials = materials.map((item) => {
      const materialName = String(item?.material || "").trim();
      const qty = Number(item?.qty);
      const rate = Number(item?.rate);

      if (
        !materialName ||
        !Number.isFinite(qty) ||
        !Number.isFinite(rate) ||
        qty <= 0 ||
        rate < 0
      ) {
        throw new Error("Invalid material details.");
      }

      return {
        material: materialName,
        qty,
        rate,
        amount: Number((qty * rate).toFixed(2)),
      };
    });

    const total = Number(
      cleanMaterials.reduce((sum, item) => sum + item.amount, 0).toFixed(2)
    );

    const draftChallan = {
      challan_no: String(challanNo || "").trim() || "DRAFT",
      company_name: companyName,
      call_id: String(serviceCall.id),
      customer_name: serviceCall.customer_name,
      address: serviceCall.site_address,
      challan_date: date,
      poe_no: String(poeNo || "").trim(),
      materials: cleanMaterials,
      total_amount: total,
    };

    tempPath = path.join(
      os.tmpdir(),
      `draft-challan-${crypto.randomBytes(8).toString("hex")}.pdf`
    );

    await generateChallanPDF(draftChallan, tempPath);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="draft-challan.pdf"'
    );

    return res.sendFile(tempPath, (error) => {
      if (tempPath) {
        fs.promises.unlink(tempPath).catch(() => {});
      }

      if (error) {
        console.error("Draft Challan PDF send error:", error.message);
      }
    });
  } catch (error) {
    console.error("Draft Challan PDF error:", error.message);

    if (tempPath) {
      fs.promises.unlink(tempPath).catch(() => {});
    }

    if (!res.headersSent) {
      return res.status(400).json({
        message: error.message || "Unable to generate draft Challan PDF.",
      });
    }
  }
});


// ADMIN - DASHBOARD REPORTS OVERVIEW
app.get("/api/admin/reports-overview", async (req, res) => {
  try {
    if (!req.session.user || req.session.user.role !== "admin") {
      return res.status(403).json({
        message: "Admin access required.",
      });
    }

    const companyId = req.session.user.companyId;

    // Total Reports = all individual report rows.
    // Completed Reports = each completed Call ID counted only once.
    // Pending Reports = pending report rows whose Call ID is not completed.
    const summaryResult = await pool.query(
      `SELECT
         COUNT(*) AS total_reports,

         COUNT(DISTINCT CASE
           WHEN
             LOWER(TRIM(COALESCE(sc.status, '')))
               IN ('completed', 'complete', 'closed', 'resolved')
             OR
             LOWER(TRIM(COALESCE(r.report_data->>'status', 'pending')))
               IN ('completed', 'complete', 'closed', 'resolved')
           THEN
             COALESCE(
               NULLIF(TRIM(r.report_data->>'callId'), ''),
               'report:' || r.id::text
             )
         END) AS completed_reports,

         COUNT(*) FILTER (
           WHERE
             LOWER(TRIM(COALESCE(r.report_data->>'status', 'pending')))
               IN ('pending', 'in progress', 'open')
             AND
             LOWER(TRIM(COALESCE(sc.status, '')))
               NOT IN ('completed', 'complete', 'closed', 'resolved')
         ) AS pending_reports

       FROM reports r
       JOIN employees e ON e.id = r.employee_id

       LEFT JOIN service_calls sc
         ON sc.id::text = NULLIF(TRIM(r.report_data->>'callId'), '')
         AND sc.company_id = e.company_id

       WHERE e.company_id = $1`,
      [companyId]
    );

    // Completed Call ID che pending reports Dashboard list madhun hide hotil.
    const recentResult = await pool.query(
      `SELECT
         r.id,
         r.report_no AS "reportNo",
         r.report_data AS "reportData",
         r.created_at AS "createdAt",
         COALESCE(r.report_data->>'status', 'Pending') AS status

       FROM reports r
       JOIN employees e ON e.id = r.employee_id

       LEFT JOIN service_calls sc
         ON sc.id::text = NULLIF(TRIM(r.report_data->>'callId'), '')
         AND sc.company_id = e.company_id

       WHERE e.company_id = $1

         AND LOWER(TRIM(COALESCE(r.report_data->>'status', 'pending')))
           IN ('pending', 'in progress', 'open')

         AND LOWER(TRIM(COALESCE(sc.status, '')))
           NOT IN ('completed', 'complete', 'closed', 'resolved')

       ORDER BY r.created_at DESC
       LIMIT 50`,
      [companyId]
    );

    const summary = summaryResult.rows[0];

    return res.json({
      totalReports: Number(summary.total_reports),
      completedReports: Number(summary.completed_reports),
      pendingReports: Number(summary.pending_reports),
      totalValue: 0,
      recentReports: recentResult.rows,
    });

  } catch (error) {
    console.error("Reports overview error:", error.message);

    return res.status(500).json({
      message: "Unable to load reports overview.",
    });
  }
});


app.listen(PORT, "0.0.0.0", () => {
  console.log(`Backend running at port ${PORT}`);
});