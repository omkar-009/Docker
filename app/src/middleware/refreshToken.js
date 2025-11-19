const pool = require("../config/db");
const jwt = require("jsonwebtoken");

const refreshToken = async (req, res, next) => {
  const { refreshToken } = req.body;

  if (!refreshToken) {
    return res.status(401).json({ error: "Refresh token required" });
  }

  try {
    // Check DB if refresh token is still valid
    const [rows] = await pool.query(
      "SELECT * FROM tokens WHERE refresh_token = ? AND expires_at > NOW()",
      [refreshToken]
    );

    if (rows.length === 0) {
      return res.status(403).json({ error: "Invalid or expired refresh token" });
    }

    const tokenRow = rows[0];

    // Verify JWT
    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);

    if (decoded.tokenId !== tokenRow.token_id) {
      return res.status(403).json({ error: "Token mismatch" });
    }

    // Generate a new access token (even if old one is still valid)
    const newAccessToken = jwt.sign(
      { userId: decoded.userId },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    return res.status(200).json({
      accessToken: newAccessToken,
      message: "New access token generated successfully"
    });
  } catch (error) {
    return res.status(500).json({ error: "Server error", details: error.message });
  }
};

module.exports = refreshToken;
