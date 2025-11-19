const express = require("express");
const bcrypt = require("bcryptjs");
const pool = require("../../../config/db");
const validateRequiredFields = require("../../../middleware/validateRequiredFields");
const handleAdminLogin = require("../../../middleware/handleAdminLogin");
const Authorization = require("../../../middleware/authorization");
const sendResponse = require("../../../utils/response");
const router = express.Router();

// Admin Register
router.post(
  "/register",
  validateRequiredFields(["name", "email", "password"]),
  async (req, res) => {
    try {
      const { name, email, password } = req.body;

      // Check for duplicate email
      const [existingEmail] = await pool.query(
        "SELECT email FROM admin WHERE email = ?",
        [email]
      );
      if (existingEmail.length > 0) {
        return sendResponse(res, 409, false, "Email already exists");
      }

      // Create next admin_id like A1, A2, ...
      const [rows] = await pool.query(
        "SELECT MAX(CAST(SUBSTRING(admin_id, 2) AS UNSIGNED)) AS maxNum FROM admin"
      );
      const nextNum = (rows[0].maxNum || 0) + 1;
      const adminId = `A${nextNum}`;

      // Hash password
      const hashedPassword = await bcrypt.hash(password, 10);

      // Insert admin into admin table
      const [result] = await pool.query(
        `INSERT INTO admin (admin_id, name, email, password, cpassword, created_at)
         VALUES (?, ?, ?, ?, ?, NOW())`,
        [adminId, name, email, hashedPassword, password]
      );

      const adminData = {
        admin_id: adminId,
        name,
        email
      };

      sendResponse(res, 201, true, "Admin registered successfully", adminData);
    } catch (error) {
      console.error("Error in admin register:", error);
      sendResponse(res, 500, false, "Internal server error");
    }
  }
);

// Admin Login
router.post(
  "/login",
  validateRequiredFields(["email", "password"]),
  handleAdminLogin
);

// Admin Logout
router.post(
"/logout",
  Authorization, 
  async (req, res) => {
  try {
    const refreshToken =
      req.body.refreshToken || req.cookies?.refreshToken || null;

    if (!refreshToken) {
      return sendResponse(res, 400, false, "Refresh token required");
    }

    const [result] = await pool.query(
      "DELETE FROM admin_tokens WHERE refresh_token = ? AND admin_id = ?",
      [refreshToken, req.user.userId]
    );

    res.clearCookie("Authorization");
    res.clearCookie("refreshToken");

    if (result.affectedRows === 0) {
      return sendResponse(res, 200, true, "Already logged out");
    }

    return sendResponse(res, 200, true, "Logged out successfully");
  } catch (error) {
    console.error("Error in admin logout:", error);
    return sendResponse(res, 500, false, "Internal server error");
  }
});

module.exports = router;
