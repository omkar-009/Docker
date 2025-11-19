const jwt = require("jsonwebtoken");

const AdminAuthorization = async (req, res, next) => {
  try {
    // Extract token from cookie or Authorization header
    let token = null;

    if (req.cookies?.Authorization) {
      const cookieValue = req.cookies.Authorization;
      if (cookieValue.startsWith("Bearer ")) {
        token = cookieValue.slice(7);
      } else {
        token = cookieValue;
      }
    } else if (req.headers.authorization) {
      const parts = req.headers.authorization.split(" ");
      if (parts.length === 2 && parts[0] === "Bearer") {
        token = parts[1];
      }
    }

    if (!token) {
      return res.status(401).json({ error: "Admin access token required" });
    }

    // Verify JWT
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
      if (error.name === "TokenExpiredError") {
        res.clearCookie("Authorization");
        return res.status(419).json({ error: "Session has expired, please login again" });
      }
      res.clearCookie("Authorization");
      return res.status(401).json({ error: "Invalid token. Please login again." });
    }

    // Check if the token belongs to an admin
    if (decoded.role !== "admin") {
      return res.status(403).json({ error: "Access denied. Admin only." });
    }

    // Attach admin info to request and continue
    req.user = decoded; // Use req.user to maintain consistency with other middlewares
    req.admin = decoded; // Also keep req.admin for admin-specific usage
    next();
  } catch (error) {
    console.error("Admin Authorization middleware error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
};

module.exports = AdminAuthorization;
