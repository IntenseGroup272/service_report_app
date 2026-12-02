
const { Pool } = require("pg");
require("dotenv").config();

const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    })
  : new Pool({
      host: process.env.DB_HOST || "localhost",
      port: Number(process.env.DB_PORT || 5432),
      database: process.env.DB_NAME || "service_report_db",
      user: process.env.DB_USER || "postgres",
      password: process.env.DB_PASSWORD,
    });

pool.connect()
  .then((client) => {
    console.log("Supabase Database Connected!");
    client.release();
  })
  .catch((error) => {
    console.error("Database Connection Failed:", error.message);
  });

pool.on("error", (error) => {
  console.error("PostgreSQL error:", error.message);
});

module.exports = pool;
