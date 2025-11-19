const pool = require("../config/db");

const fetchAdmin = async (req, res, next) => {
  try {
    const [admins] = await pool.query(
      "SELECT admin_id, name, email FROM admin WHERE admin_id = ?",
      [req.user.userId]
    );
    if (admins.length === 0) {
      return res.status(403).json({ error: "Admin access required" });
    }
    req.user = { ...req.user, ...admins[0] }; // Merge token data with DB data
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = fetchAdmin;