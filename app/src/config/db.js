const mysql = require("mysql2/promise");

// Create a connection pool
const pool = mysql.createPool({
  host: "host.docker.internal",
  user: "root",
  password: "",
  database: "cyclist",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// Test connection
(async () => {
  try {
    const connection = await pool.getConnection();
    console.log("✅ MySQL Database connected successfully!");
    connection.release();
  } catch (error) {
    console.error("❌ MySQL connection failed:", error.message);
  }
})();

module.exports = pool;
