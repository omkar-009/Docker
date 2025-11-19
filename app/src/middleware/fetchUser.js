const pool = require("../config/db");

const fetchUser = async (req, res, next) => {
  try {
    // Get user ID from token (could be userId, user_id, or id)
    const userId = req.user.userId || req.user.user_id || req.user.id;
    
    if (!userId) {
      return res.status(401).json({ error: "User ID not found in token" });
    }

    const [users] = await pool.query("SELECT * FROM user WHERE user_id = ?", [userId]);
    if (users.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }
    req.user = { ...req.user, ...users[0] }; // Merge token data with DB data
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = fetchUser;
