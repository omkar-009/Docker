const express = require("express");
const router = express.Router();
const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const sendResponse = require("../../../utils/response");

// Get overall statistics
router.get(
  "/stats",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      // Get user statistics
      const [userStats] = await pool.query(`
        SELECT 
          COUNT(*) as totalUsers,
          SUM(CASE WHEN gender = 'male' THEN 1 ELSE 0 END) as totalMale,
          SUM(CASE WHEN gender = 'female' THEN 1 ELSE 0 END) as totalFemale
        FROM user
      `);

      // Get content statistics
      const [contentStats] = await pool.query(`
        SELECT 
          (SELECT COUNT(*) FROM posts) as totalPosts,
          (SELECT COUNT(*) FROM communities) as totalCommunities,
          (SELECT COUNT(*) FROM events) as totalEvents,
          (SELECT COUNT(*) FROM talks) as totalTalks,
          (SELECT COUNT(*) FROM blogs) as totalBlogs,
          (SELECT COUNT(*) FROM surveys) as totalSurveys,
          (SELECT COUNT(*) FROM news) as totalNews,
          (SELECT COUNT(*) FROM announcement) as totalAnnouncements,
          (SELECT COUNT(*) FROM volunteer_applications) as totalVolunteers
      `);

      const stats = {
        ...userStats[0],
        ...contentStats[0]
      };

      console.log("Dashboard Stats being sent:", stats);
      sendResponse(res, 200, true, "Dashboard statistics fetched successfully", stats);
    } catch (error) {
      console.error("Error fetching dashboard stats:", error);
      next(error);
    }
  }
);

// Get user growth data (monthly)
router.get(
  "/user-growth",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT 
          DATE_FORMAT(created_at, '%Y-%m') as month,
          DATE_FORMAT(created_at, '%b') as monthName,
          COUNT(*) as users
        FROM user
        WHERE created_at >= DATE_SUB(NOW(), INTERVAL 12 MONTH)
        GROUP BY DATE_FORMAT(created_at, '%Y-%m'), DATE_FORMAT(created_at, '%b')
        ORDER BY month ASC
      `);

      sendResponse(res, 200, true, "User growth data fetched successfully", rows);
    } catch (error) {
      console.error("Error fetching user growth:", error);
      next(error);
    }
  }
);

// Get content distribution
router.get(
  "/content-distribution",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT 
          'Talks' as name, COUNT(*) as value FROM talks
        UNION ALL
        SELECT 'Blogs' as name, COUNT(*) as value FROM blogs
        UNION ALL
        SELECT 'News' as name, COUNT(*) as value FROM news
        UNION ALL
        SELECT 'Surveys' as name, COUNT(*) as value FROM surveys
        UNION ALL
        SELECT 'Announcements' as name, COUNT(*) as value FROM announcement
      `);

      sendResponse(res, 200, true, "Content distribution fetched successfully", rows);
    } catch (error) {
      console.error("Error fetching content distribution:", error);
      next(error);
    }
  }
);

// Get monthly activity (posts and events)
router.get(
  "/monthly-activity",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT 
          DATE_FORMAT(created_at, '%b') as month,
          SUM(CASE WHEN type = 'post' THEN 1 ELSE 0 END) as posts,
          SUM(CASE WHEN type = 'event' THEN 1 ELSE 0 END) as events
        FROM (
          SELECT created_at, 'post' as type FROM posts WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 MONTH)
          UNION ALL
          SELECT created_at, 'event' as type FROM events WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 MONTH)
        ) combined
        GROUP BY DATE_FORMAT(created_at, '%Y-%m'), DATE_FORMAT(created_at, '%b')
        ORDER BY DATE_FORMAT(created_at, '%Y-%m') ASC
      `);

      sendResponse(res, 200, true, "Monthly activity fetched successfully", rows);
    } catch (error) {
      console.error("Error fetching monthly activity:", error);
      next(error);
    }
  }
);

// Get community status distribution
router.get(
  "/community-status",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT 
          CASE 
            WHEN community_members >= 10 THEN 'Active'
            WHEN community_members > 0 THEN 'Growing'
            ELSE 'New'
          END as name,
          COUNT(*) as value
        FROM communities
        GROUP BY name
      `);

      sendResponse(res, 200, true, "Community status fetched successfully", rows);
    } catch (error) {
      console.error("Error fetching community status:", error);
      next(error);
    }
  }
);

// Get weekly engagement pattern
router.get(
  "/weekly-engagement",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT 
          DAYNAME(created_at) as day,
          COUNT(*) as engagement
        FROM (
          SELECT created_at FROM posts WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
          UNION ALL
          SELECT created_at FROM community_posts WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
          UNION ALL
          SELECT created_at FROM events WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
        ) combined
        GROUP BY DAYNAME(created_at), DAYOFWEEK(created_at)
        ORDER BY DAYOFWEEK(created_at)
      `);

      sendResponse(res, 200, true, "Weekly engagement fetched successfully", rows);
    } catch (error) {
      console.error("Error fetching weekly engagement:", error);
      next(error);
    }
  }
);

// Get recent activity
router.get(
  "/recent-activity",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT * FROM (
          SELECT 'post' as type, description as title, created_at FROM posts
          UNION ALL
          SELECT 'event' as type, event_name as title, created_at FROM events
          UNION ALL
          SELECT 'talk' as type, title, created_at FROM talks
          UNION ALL
          SELECT 'blog' as type, title, created_at FROM blogs
          UNION ALL
          SELECT 'community' as type, name as title, created_at FROM communities
        ) combined
        ORDER BY created_at DESC
        LIMIT 10
      `);

      sendResponse(res, 200, true, "Recent activity fetched successfully", rows);
    } catch (error) {
      console.error("Error fetching recent activity:", error);
      next(error);
    }
  }
);

// Get engagement metrics
router.get(
  "/engagement-metrics",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT 
          'Talks' as category, COUNT(*) as count FROM talks
        UNION ALL
        SELECT 'Blogs' as category, COUNT(*) as count FROM blogs
        UNION ALL
        SELECT 'News' as category, COUNT(*) as count FROM news
        UNION ALL
        SELECT 'Surveys' as category, COUNT(*) as count FROM surveys
      `);

      sendResponse(res, 200, true, "Engagement metrics fetched successfully", rows);
    } catch (error) {
      console.error("Error fetching engagement metrics:", error);
      next(error);
    }
  }
);

// Get top communities by members
router.get(
  "/top-communities",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT 
          name,
          community_members as members,
          post_count as posts
        FROM communities
        ORDER BY community_members DESC
        LIMIT 5
      `);

      sendResponse(res, 200, true, "Top communities fetched successfully", rows);
    } catch (error) {
      console.error("Error fetching top communities:", error);
      next(error);
    }
  }
);

// Get post engagement stats (likes and comments)
router.get(
  "/post-engagement",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT 
          SUM(likes) as totalLikes,
          (SELECT COUNT(*) FROM post_comments) as totalComments,
          COUNT(*) as totalPosts,
          ROUND(SUM(likes) / COUNT(*), 2) as avgLikesPerPost
        FROM posts
      `);

      sendResponse(res, 200, true, "Post engagement stats fetched successfully", rows[0]);
    } catch (error) {
      console.error("Error fetching post engagement:", error);
      next(error);
    }
  }
);

module.exports = router;

