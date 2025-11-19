const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const pool = require("../config/db");
const sendResponse = require("../utils/response");

const handleAdminLogin = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Find admin by email
    const [rows] = await pool.query(
      `SELECT admin_id, name, email, password
       FROM admin 
       WHERE email = ?`,
      [email]
    );

    if (rows.length === 0) {
      return sendResponse(res, 401, false, "Email not found", null);
    }

    const admin = rows[0];

    // Verify password
    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) {
      return sendResponse(res, 401, false, "Incorrect password", null);
    }

    // Generate access token
    const accessToken = jwt.sign(
      {
        userId: admin.admin_id,
        name: admin.name,
        email: admin.email,
        role: "admin"
      },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    // Generate refresh token
    const refreshToken = jwt.sign(
      { userId: admin.admin_id },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    // Store refresh token in admin_tokens table
    await pool.query(
      `INSERT INTO admin_tokens (admin_id, refresh_token, expires_at) 
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))`,
      [admin.admin_id, refreshToken]
    );

    // Set cookies
    res.cookie("Authorization", `Bearer ${accessToken}`, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      maxAge: 3600 * 1000 // 1 hour
    });

    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      maxAge: 7 * 24 * 3600 * 1000 // 7 days
    });

    // Send success response with admin data and both tokens
    sendResponse(res, 200, true, "Admin login successful", {
      admin_id: admin.admin_id,
      name: admin.name,
      email: admin.email,
      accessToken: accessToken,
      refreshToken: refreshToken
    });
  } catch (error) {
    console.error("Error in admin login:", error);
    return sendResponse(res, 500, false, "Internal server error", null);
  }
};

module.exports = handleAdminLogin;