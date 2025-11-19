const express = require("express");
const router = express.Router();
const pool = require("../../config/db");
const sendResponse = require("../../utils/response");
const Authorization = require("../../middleware/authorization");

// Helper function to build leaderboard queries
function leaderboardQuery(period) {
  let where = "";
  if (period === "weekly") {
    where = "WHERE YEARWEEK(r.ride_date, 1) = YEARWEEK(CURDATE(), 1)";
  } else if (period === "monthly") {
    where =
      "WHERE YEAR(r.ride_date) = YEAR(CURDATE()) AND MONTH(r.ride_date) = MONTH(CURDATE())";
  }

  return `
    SELECT 
      u.user_id,
      u.full_name,
      u.profile_picture,
      ROUND(SUM(r.distance), 1) AS total_distance,   -- show like 34.5 km
      ROUND(SUM(r.carbon_saved), 1) AS total_carbon_saved, -- show carbon saved
      DENSE_RANK() OVER (ORDER BY SUM(r.distance) DESC) AS rank
    FROM user u
    JOIN rides r ON u.user_id = r.user_id
    ${where}
    GROUP BY u.user_id, u.full_name
    ORDER BY total_distance DESC;`;
}

// All-time leaderboard
router.get(
  "/alltime", 
  Authorization,
  async (req, res, next) => {
  try {
    const [rows] = await pool.query(leaderboardQuery("alltime"));

    if (rows.length === 0) {
      return sendResponse(res, 400, false, "No rides found for leaderboard");
    }

    sendResponse(res, 200, true, "All-time leaderboard fetched successfully", rows.length ? rows : []);
  } catch (err) {
    sendResponse(res, 500, false, "Server error while fetching all-time leaderboard", { error: err.message });
  }
});

// Weekly leaderboard
router.get(
  "/weekly", 
  Authorization,
  async (req, res, next) => {
  try {
    const [rows] = await pool.query(leaderboardQuery("weekly"));

    if (rows.length === 0) {
      return sendResponse(res, 400, false, "No rides found for leaderboard");
    }
    
    sendResponse(res, 200, true, "Weekly leaderboard fetched successfully", rows.length ? rows : []);
  } catch (err) {
    sendResponse(res, 500, false, "Server error while fetching weekly leaderboard", { error: err.message });
  }
});

// Monthly leaderboard
router.get(
  "/monthly", 
  Authorization,
  async (req, res, next) => {
  try {
    const [rows] = await pool.query(leaderboardQuery("monthly"));

    if (rows.length === 0) {
      return sendResponse(res, 400, false, "No rides found for leaderboard");
    }

    sendResponse(res, 200, true, "Monthly leaderboard fetched successfully", rows.length ? rows : []);
  } catch (err) {
    sendResponse(res, 500, false, "Server error while fetching monthly leaderboard", { error: err.message });
  }
});

module.exports = router;