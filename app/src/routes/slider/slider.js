const express = require("express");
const router = express.Router();
const pool = require("../../config/db");
const Authorization = require("../../middleware/authorization");
const fetchUser = require("../../middleware/fetchUser");
const sendResponse = require("../../utils/response");

// Fetch all published announcements
router.get(
  "/announcements",
  Authorization,
  async (req, res, next) => {
    try {
      const [announcements] = await pool.query(
        "SELECT * FROM announcement WHERE announcement_status = 'published' ORDER BY created_at DESC"
      );

      if (announcements.length === 0) {
        return sendResponse(res, 404, false, "No published announcements found");
      }

      sendResponse(res, 200, true, "All announcements fetched successfully", announcements);
    } catch (error) {
      next(error);
    }
  }
);

// Fetch all published news
router.get(
  "/news",
  Authorization,
  async (req, res, next) => {
    try {
      const [news] = await pool.query(
        "SELECT * FROM news WHERE news_status = 'published' ORDER BY created_at DESC"
      );

      if (news.length === 0) {
        return sendResponse(res, 404, false, "No published news found");
      }

      sendResponse(res, 200, true, "All news fetched successfully", news);
    } catch (error) {
      next(error);
    }
  }
);


module.exports = router;
