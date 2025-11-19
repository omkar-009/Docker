const express = require("express");
const router = express.Router();
const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const fetchUser = require("../../../middleware/fetchUser");
const validateRequiredFields = require("../../../middleware/validateRequiredFields");
const sendResponse = require("../../../utils/response");
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const validateCommunityFields = validateRequiredFields(["name", "description", "guidlines"]);
const validatePostFields = validateRequiredFields(["description", "community_id"]);

// Ensure upload directory exists for community pictures
const communityUploadDir = path.join(__dirname, '../../../../uploads/communities');
if (!fs.existsSync(communityUploadDir)) {
  fs.mkdirSync(communityUploadDir, { recursive: true });
}

// Ensure upload directory exists for posts
const postUploadDir = path.join(__dirname, '../../../../uploads/posts');
if (!fs.existsSync(postUploadDir)) {
  fs.mkdirSync(postUploadDir, { recursive: true });
}

// Configure multer for single picture upload (communities)
const communityStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, communityUploadDir);
  },
  filename: (req, file, cb) => {
    const timestamp = Date.now();
    const extension = path.extname(file.originalname);
    const filename = `community_${timestamp}_${Math.random().toString(36).substring(2)}${extension}`;
    cb(null, filename);
  }
});

const communityUpload = multer({
  storage: communityStorage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'), false);
    }
  }
});

// Configure multer for post file uploads
const postStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, postUploadDir);
  },
  filename: (req, file, cb) => {
    const timestamp = Date.now();
    const extension = path.extname(file.originalname);
    const filename = `post_${timestamp}_${Math.random().toString(36).substring(2)}${extension}`;
    cb(null, filename);
  }
});

const postUpload = multer({
  storage: postStorage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit per file
    files: 5 // Maximum 5 files
  },
  fileFilter: (req, file, cb) => {
    // Check file type
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'), false);
    }
  }
});

// Middleware to validate picture upload (optional)
const validatePicture = (req, res, next) => {
  // Picture is optional, so no strict validation
  next();
};

// Create a new community
router.post(
  "/create",
  AdminAuthorization,
  fetchAdmin,
  communityUpload.single("picture"),
  validateCommunityFields,
  validatePicture,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const { name, description, guidlines } = req.body;
      const picture = req.file ? `${req.file.filename}` : null;
      
      // Admin creating the community
      const admin_id = req.admin.admin_id;
      const admin_name = req.admin.name || 'Admin';
      const admin_email = req.admin.email || '';

      // Insert community
      const [communityResult] = await connection.query(
        `INSERT INTO communities (name, picture, description, guidlines, community_members, post_count)
         VALUES (?, ?, ?, ?, 0, 0)`,
        [name, picture, description, guidlines]
      );

      const community_id = communityResult.insertId;

      // Note: Admin creates community but doesn't need to be a member
      // Communities are managed by admins, not joined by them
      // community_members count starts at 0

      // Fetch full community data to return
      const [communityRows] = await connection.query(
        "SELECT * FROM communities WHERE community_id = ?",
        [community_id]
      );

      await connection.commit();
      connection.release();

      return res.status(201).json({
        success: true,
        message: "Community created successfully",
        data: communityRows[0],
      });
    } catch (error) {
      await connection.rollback();
      connection.release();

      // Delete uploaded picture if error occurred
      if (req.file) {
        fs.unlink(req.file.path, (err) => {
          if (err) console.error("Error deleting file:", err);
        });
      }

      console.error("Create community error:", error);
      next(error);
    }
  }
);

// Get all communities with pagination and search
router.get(
  "/getall", 
  AdminAuthorization,
  async (req, res, next) => {
    try {
      let { page = 1, search = "", sortBy = "newest" } = req.query;
      
      const limitNum = 20;
      let pageNum = Number(page) || 1;
      search = search.trim();

      // Search filter
      let searchQuery = "";
      let queryParams = [];

      if (search !== "") {
        searchQuery = `WHERE community_id LIKE ? OR name LIKE ? OR description LIKE ?`;
        const likeSearch = `%${search}%`;
        queryParams.push(likeSearch, likeSearch, likeSearch);
      }

      // Count total communities
      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM communities ${searchQuery}`,
        queryParams
      );

      const totalCommunities = countRows[0].total;
      const totalPages = Math.ceil(totalCommunities / limitNum);

      if (totalCommunities === 0) {
        return sendResponse(res, 404, false, "No communities found");
      }

      if (pageNum > totalPages) pageNum = totalPages;
      const newOffset = (pageNum - 1) * limitNum;

      // Determine sort order
      const orderBy = sortBy === "oldest" ? "community_id ASC" : "community_id DESC";

      // Fetch paginated communities
      const [rows] = await pool.query(
        `SELECT * FROM communities ${searchQuery} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
        [...queryParams, limitNum, newOffset]
      );

      sendResponse(res, 200, true, "Communities fetched successfully", {
        communities: rows,
        pagination: {
          totalCommunities,
          totalPages,
          currentPage: pageNum,
          limit: limitNum,
          search,
          sortBy,
        },
      });
    } catch (error) {
      console.error("Error fetching communities:", error);
      next(error);
    }
  }
);

// Get a single community by ID
router.get(
  "/getone/:id", 
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        "SELECT * FROM communities WHERE community_id = ?",
        [req.params.id]
      );
      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Community not found", null);
      }
      sendResponse(res, 200, true, "Community fetched successfully", rows[0]);
    } catch (error) {
      console.error("Error fetching community:", error);
      next(error);
    }
  }
);

// Update a community
router.put(
  "/update/:id",
  AdminAuthorization,
  fetchAdmin,
  communityUpload.single('picture'),
  async (req, res, next) => {
    try {
      const { name, description, guidlines } = req.body;
      const communityId = req.params.id;

      // Fetch current community
      const [currentRows] = await pool.query(
        "SELECT * FROM communities WHERE community_id = ?",
        [communityId]
      );
      if (currentRows.length === 0) {
        return sendResponse(res, 404, false, "Community not found", null);
      }

      const community = currentRows[0];

      // Determine updated values
      const updatedName = name ?? community.name;
      const updatedDescription = description ?? community.description;
      const updatedGuidlines = guidlines ?? community.guidlines;

      // Handle picture upload
      let updatedPicture = community.picture;
      if (req.file) {
        // Delete old picture if exists
        if (community.picture) {
          const oldPath = path.join(communityUploadDir, path.basename(community.picture));
          if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        }
        updatedPicture = req.file.filename;
      }

      await pool.query(
        "UPDATE communities SET name = ?, picture = ?, description = ?, guidlines = ? WHERE community_id = ?",
        [updatedName, updatedPicture, updatedDescription, updatedGuidlines, communityId]
      );

      // Fetch and return updated community
      const [updatedRows] = await pool.query(
        "SELECT * FROM communities WHERE community_id = ?",
        [communityId]
      );

      sendResponse(res, 200, true, "Community updated successfully", updatedRows[0]);
    } catch (error) {
      console.error("Error updating community:", error);
      next(error);
    }
  }
);

// Delete a community
router.delete(
  "/delete/:id", 
  AdminAuthorization, 
  fetchAdmin, 
    async (req, res, next) => {
    try {
      const communityId = req.params.id;

      // Fetch picture to delete file
      const [rows] = await pool.query(
        "SELECT picture FROM communities WHERE community_id = ?",
        [communityId]
      );
      if (rows.length > 0 && rows[0].picture) {
        const filename = path.basename(rows[0].picture);
        const picturePath = path.join(communityUploadDir, filename);
        if (fs.existsSync(picturePath)) {
          fs.unlinkSync(picturePath);
        }
      }

      // Delete community (cascade will handle members and posts)
      await pool.query(
        "DELETE FROM communities WHERE community_id = ?",
        [communityId]
      );

      sendResponse(res, 200, true, "Community deleted successfully", null);
    } catch (error) {
      console.error("Error deleting community:", error);
      next(error);
    }
  }
);

// Get all members of a community
router.get(
  "/members/:id", 
  AdminAuthorization, 
  async (req, res, next) => {
  try {
    // Pagination & filters
    let { page = 1, search = "", sortBy = "newest" } = req.query;
    const communityId = req.params.id;

    const limitNum = 20;
    let pageNum = Number(page) || 1;
    search = (search || "").trim();

    // Build search filter over member fields
    let searchQuery = "";
    let queryParams = [communityId];
    if (search !== "") {
      searchQuery = `AND (user_id LIKE ? OR user_name LIKE ? OR user_email LIKE ? OR contact_no LIKE ? OR role LIKE ?)`;
      const like = `%${search}%`;
      queryParams.push(like, like, like, like, like);
    }

    // Count total members after search filter
    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM community_members WHERE community_id = ? ${searchQuery}`,
      queryParams
    );
    const totalMembers = countRows[0]?.total || 0;
    if (totalMembers === 0) {
      return sendResponse(res, 200, true, "Members fetched successfully", {
        data: [],
        pagination: {
          totalMembers: 0,
          totalPages: 0,
          currentPage: 1,
          limit: limitNum,
          search,
          sortBy,
        },
      });
    }

    const totalPages = Math.ceil(totalMembers / limitNum);
    if (pageNum > totalPages) pageNum = totalPages;
    const offset = (pageNum - 1) * limitNum;

    const orderBy = sortBy === "oldest" ? "joined_at ASC" : "joined_at DESC";

    // Fetch rows
    const [rows] = await pool.query(
      `SELECT member_id, user_id, user_name, user_email, contact_no, role, joined_at
       FROM community_members
       WHERE community_id = ? ${searchQuery}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [...queryParams, limitNum, offset]
    );

    return sendResponse(res, 200, true, "Members fetched successfully", {
      data: rows,
      pagination: {
        totalMembers,
        totalPages,
        currentPage: pageNum,
        limit: limitNum,
        search,
        sortBy,
      },
    });
  } catch (error) {
    console.error("Error fetching members:", error);
    next(error);
  }
});

// Get ride analytics for community members within a date range
router.get(
  "/members/:id/analytics",
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const communityId = req.params.id;
      let { fromDate, toDate } = req.query;

      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (fromDate && !dateRegex.test(fromDate)) {
        return sendResponse(res, 400, false, "Invalid fromDate format. Use YYYY-MM-DD");
      }
      if (toDate && !dateRegex.test(toDate)) {
        return sendResponse(res, 400, false, "Invalid toDate format. Use YYYY-MM-DD");
      }

      if (fromDate && toDate) {
        const from = new Date(`${fromDate}T00:00:00Z`);
        const to = new Date(`${toDate}T00:00:00Z`);
        if (from > to) {
          return sendResponse(res, 400, false, "fromDate cannot be later than toDate");
        }
      }

      const joinConditions = ["r.user_id = cm.user_id", "r.mode = 'CYCLING'"];
      const joinParams = [];

      if (fromDate) {
        joinConditions.push("r.ride_date >= ?");
        joinParams.push(`${fromDate} 00:00:00`);
      }

      if (toDate) {
        joinConditions.push("r.ride_date <= ?");
        joinParams.push(`${toDate} 23:59:59`);
      }

      const joinClause = joinConditions.join(" AND ");

      const [rows] = await pool.query(
        `
          SELECT
            cm.member_id,
            cm.user_id,
            cm.user_name,
            cm.user_email,
            cm.contact_no,
            cm.role,
            cm.joined_at,
            COALESCE(SUM(r.distance), 0) AS total_distance,
            COALESCE(SUM(r.ride_duration), 0) AS total_duration,
            COALESCE(SUM(r.carbon_saved), 0) AS total_carbon_saved,
            COUNT(r.ride_id) AS ride_count
          FROM community_members cm
          LEFT JOIN rides r ON ${joinClause}
          WHERE cm.community_id = ?
          GROUP BY cm.member_id, cm.user_id, cm.user_name, cm.user_email, cm.contact_no, cm.role, cm.joined_at
          ORDER BY cm.user_name ASC
        `,
        [...joinParams, communityId]
      );

      const summary = rows.reduce(
        (acc, row) => {
          const distance = Number(row.total_distance || 0);
          const duration = Number(row.total_duration || 0);
          const carbon = Number(row.total_carbon_saved || 0);
          const rides = Number(row.ride_count || 0);

          acc.totalMembers += 1;
          acc.totalDistance += Number.isFinite(distance) ? distance : 0;
          acc.totalDuration += Number.isFinite(duration) ? duration : 0;
          acc.totalCarbonSaved += Number.isFinite(carbon) ? carbon : 0;
          acc.totalRides += Number.isFinite(rides) ? rides : 0;
          return acc;
        },
        {
          totalMembers: 0,
          totalDistance: 0,
          totalDuration: 0,
          totalCarbonSaved: 0,
          totalRides: 0,
        }
      );

      const dailyParams = [...joinParams, communityId];
      const [dailyRows] = await pool.query(
        `
          SELECT 
            DATE(r.ride_date) AS ride_day,
            COALESCE(SUM(r.distance), 0) AS total_distance,
            COALESCE(SUM(r.ride_duration), 0) AS total_duration,
            COALESCE(SUM(r.carbon_saved), 0) AS total_carbon_saved,
            COUNT(r.ride_id) AS ride_count
          FROM community_members cm
          JOIN rides r ON ${joinClause}
          WHERE cm.community_id = ?
          GROUP BY DATE(r.ride_date)
          ORDER BY ride_day ASC
        `,
        dailyParams
      );

      const dailySummary = dailyRows.map((row) => ({
        date: row.ride_day ? row.ride_day.toISOString().split("T")[0] : null,
        total_distance: Number(row.total_distance || 0),
        total_duration: Number(row.total_duration || 0),
        total_carbon_saved: Number(row.total_carbon_saved || 0),
        ride_count: Number(row.ride_count || 0),
      }));

      const memberDailyParams = [...joinParams, communityId];
      const [memberDailyRows] = await pool.query(
        `
          SELECT
            cm.user_id,
            cm.user_name,
            DATE(r.ride_date) AS ride_day,
            COALESCE(SUM(r.distance), 0) AS total_distance,
            COALESCE(SUM(r.ride_duration), 0) AS total_duration,
            COALESCE(SUM(r.carbon_saved), 0) AS total_carbon_saved,
            COUNT(r.ride_id) AS ride_count
          FROM community_members cm
          LEFT JOIN rides r ON ${joinClause}
          WHERE cm.community_id = ?
          GROUP BY cm.user_id, cm.user_name, DATE(r.ride_date)
          ORDER BY cm.user_name ASC, ride_day ASC
        `,
        memberDailyParams
      );

      const memberDailySummary = memberDailyRows
        .filter((row) => row.ride_day instanceof Date && !Number.isNaN(row.ride_day.getTime()))
        .map((row) => ({
          user_id: row.user_id,
          user_name: row.user_name,
          date: row.ride_day.toISOString().split("T")[0],
          total_distance: Number(row.total_distance || 0),
          total_duration: Number(row.total_duration || 0),
          total_carbon_saved: Number(row.total_carbon_saved || 0),
          ride_count: Number(row.ride_count || 0),
        }));

      return sendResponse(res, 200, true, "Ride analytics fetched successfully", {
        members: rows,
        summary,
        filters: {
          fromDate: fromDate || null,
          toDate: toDate || null,
        },
        dailySummary,
        memberDailySummary,
      });
    } catch (error) {
      console.error("Error fetching ride analytics:", error);
      next(error);
    }
  }
);

// Remove a member from community
router.delete(
  "/removemember/:communityId/:userId",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const { communityId, userId } = req.params;

      // Check if member exists
      const [memberRows] = await connection.query(
        "SELECT * FROM community_members WHERE community_id = ? AND user_id = ?",
        [communityId, userId]
      );
      if (memberRows.length === 0) {
        await connection.rollback();
        connection.release();
        return sendResponse(res, 404, false, "Member not found in this community");
      }

      // Delete member
      await connection.query(
        "DELETE FROM community_members WHERE community_id = ? AND user_id = ?",
        [communityId, userId]
      );

      // Update communities.member count
      await connection.query(
        `UPDATE communities 
         SET community_members = (
           SELECT COUNT(*) FROM community_members WHERE community_id = ?
         )
         WHERE community_id = ?`,
        [communityId, communityId]
      );

      await connection.commit();
      connection.release();
      return sendResponse(res, 200, true, "Member removed successfully");
    } catch (error) {
      await connection.rollback();
      connection.release();
      console.error("Error removing member:", error);
      next(error);
    }
  }
);

// Make a member admin of a community
router.put(
  "/makeadmin/:communityId/:userId",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { communityId, userId } = req.params;
      
      // Check if member exists in the community
      const [memberCheck] = await pool.query(
        "SELECT * FROM community_members WHERE community_id = ? AND user_id = ?",
        [communityId, userId]
      );
      
      if (memberCheck.length === 0) {
        return sendResponse(res, 404, false, "Member not found in this community");
      }
      
      // Check if already admin
      if (memberCheck[0].role === 'admin') {
        return sendResponse(res, 400, false, "Member is already an admin");
      }
      
      // Update role to admin
      await pool.query(
        "UPDATE community_members SET role = 'admin' WHERE community_id = ? AND user_id = ?",
        [communityId, userId]
      );
      
      sendResponse(res, 200, true, "Member promoted to admin successfully");
    } catch (error) {
      console.error("Error making member admin:", error);
      next(error);
    }
  }
);

// Demote an admin to member in a community
router.put(
  "/makemember/:communityId/:userId",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { communityId, userId } = req.params;
      
      // Check if member exists in the community
      const [memberCheck] = await pool.query(
        "SELECT * FROM community_members WHERE community_id = ? AND user_id = ?",
        [communityId, userId]
      );
      
      if (memberCheck.length === 0) {
        return sendResponse(res, 404, false, "Member not found in this community");
      }
      
      // Check if already a regular member
      if (memberCheck[0].role === 'member') {
        return sendResponse(res, 400, false, "User is already a regular member");
      }
      
      // Update role to member
      await pool.query(
        "UPDATE community_members SET role = 'member' WHERE community_id = ? AND user_id = ?",
        [communityId, userId]
      );
      
      sendResponse(res, 200, true, "Admin demoted to member successfully");
    } catch (error) {
      console.error("Error demoting admin to member:", error);
      next(error);
    }
  }
);

// Get all communities of a user (where they are members)
router.get(
  "/mycommunities", 
  AdminAuthorization, 
  fetchAdmin, 
  async (req, res, next) => {
  try {
    const admin_id = req.admin.admin_id;

    const [rows] = await pool.query(
      `SELECT 
        c.community_id, 
        c.name, 
        c.picture, 
        c.description, 
        c.created_at,
        (SELECT COUNT(*) FROM community_members cm WHERE cm.community_id = c.community_id) as member_count,
        (SELECT COUNT(*) FROM posts p WHERE p.community_id = c.community_id) as post_count
       FROM communities c
       JOIN community_members cm ON c.community_id = cm.community_id
       WHERE cm.user_id = ?
       ORDER BY c.created_at DESC`,
      [admin_id]
    );

    sendResponse(res, 200, true, "User's communities fetched successfully", rows);
  } catch (error) {
    next(error);
  }
});

// Get all posts in a community
router.get(
  "/posts/:id", 
  AdminAuthorization, 
  async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT p.*,
      (SELECT COUNT(*) FROM community_post_likes l WHERE l.post_id = p.post_id) as like_count,
      (SELECT COUNT(*) FROM community_posts_comments c WHERE c.post_id = p.post_id) as comment_count
      FROM community_posts p
      WHERE p.community_id = ?
      ORDER BY p.created_at DESC`,
      [req.params.id]
    );

    // Parse images for each post
    rows.forEach(row => {
      if (row.images) {
        try {
          row.images = JSON.parse(row.images);
        } catch (error) {
          console.error('Error parsing images:', error);
          row.images = null;
        }
      }
    });

    sendResponse(res, 200, true, "Community posts fetched successfully", { data: rows });
  } catch (error) {
    console.error("Error fetching community posts:", error);
    next(error);
  }
});

// Get community posts with pagination, search, and sort
router.get(
  "/posts/getall/:id",
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const communityId = req.params.id;
      let { page = 1, search = "", sortBy = "newest" } = req.query;

      const limitNum = 20;
      let pageNum = Number(page) || 1;
      search = (search || "").trim();

      // Search filter
      let searchQuery = "WHERE p.community_id = ?";
      let queryParams = [communityId];
      if (search !== "") {
        searchQuery += ` AND (p.post_id LIKE ? OR p.description LIKE ? OR p.author_name LIKE ?)`;
        const likeSearch = `%${search}%`;
        queryParams.push(likeSearch, likeSearch, likeSearch);
      }

      // Count total posts for this community
      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM community_posts p ${searchQuery}`,
        queryParams
      );
      const totalPosts = countRows[0]?.total || 0;

      if (totalPosts === 0) {
        return sendResponse(res, 200, true, "Community posts fetched successfully", {
          posts: [],
          pagination: {
            totalPosts: 0,
            totalPages: 0,
            currentPage: 1,
            limit: limitNum,
            search,
            sortBy,
          },
        });
      }

      const totalPages = Math.ceil(totalPosts / limitNum);
      if (pageNum > totalPages) pageNum = totalPages;
      const offset = (pageNum - 1) * limitNum;

      const orderBy = sortBy === "oldest" ? "p.created_at ASC" : "p.created_at DESC";

      const [rows] = await pool.query(
        `SELECT p.*,
         (SELECT COUNT(*) FROM community_post_likes l WHERE l.post_id = p.post_id) as like_count,
         (SELECT COUNT(*) FROM community_posts_comments c WHERE c.post_id = p.post_id) as comment_count
         FROM community_posts p
         ${searchQuery}
         ORDER BY ${orderBy}
         LIMIT ? OFFSET ?`,
        [...queryParams, limitNum, offset]
      );

      return sendResponse(res, 200, true, "Community posts fetched successfully", {
        posts: rows,
        pagination: {
          totalPosts,
          totalPages,
          currentPage: pageNum,
          limit: limitNum,
          search,
          sortBy,
        },
      });
    } catch (error) {
      console.error("Error fetching community posts (paginated):", error);
      next(error);
    }
  }
);

// Create a new post
router.post(
  "/posts/create",
  AdminAuthorization,
  fetchAdmin,
  postUpload.array('images'),
  validatePostFields,
  async (req, res, next) => {
    try {
      const { description, community_id } = req.body;
      const admin_id = req.admin.admin_id;
      
      console.log('Create post request:', {
        description: description?.substring(0, 50),
        community_id,
        filesCount: req.files?.length || 0,
        admin_id
      });

      const url = req.protocol + "://" + req.get("host");
      let images = null;
      
      // Handle uploaded files → generate full URLs
      if (req.files && req.files.length > 0) {
        const imageUrls = req.files.map(file => `${url}/uploads/posts/${file.filename}`);
        images = JSON.stringify(imageUrls);
        console.log('Uploaded images:', imageUrls);
      }

      const author_name = req.admin.name || 'Anonymous';

      // Insert the post
      const [result] = await pool.query(
        "INSERT INTO community_posts (community_id, admin_id, author_name, description, images) VALUES (?, ?, ?, ?, ?)",
        [community_id, admin_id, author_name, description, images]
      );

      // Update post count
      await pool.query(
        "UPDATE communities SET post_count = post_count + 1 WHERE community_id = ?",
        [community_id]
      );

      // Fetch the inserted post
      const [rows] = await pool.query(
        `SELECT p.*,
        (SELECT COUNT(*) FROM community_post_likes l WHERE l.post_id = p.post_id) as like_count,
        (SELECT COUNT(*) FROM community_posts_comments c WHERE c.post_id = p.post_id) as comment_count
        FROM community_posts p
        WHERE p.post_id = ?`,
        [result.insertId]
      );

      if (rows.length === 0) {
        return sendResponse(res, 500, false, "Failed to fetch created post", null);
      }

      const post = rows[0];
      if (post.images) {
        try {
          post.images = JSON.parse(post.images);
        } catch (error) {
          console.error('Error parsing images:', error);
          post.images = null;
        }
      }

      sendResponse(res, 201, true, "Post created successfully", post);
    } catch (error) {
      console.error("Create post error:", error);
      
      // Clean up uploaded files if there was an error
      if (req.files) {
        req.files.forEach(file => {
          fs.unlink(file.path, (err) => {
            if (err) console.error('Error deleting file:', err);
          });
        });
      }
      
      next(error);
    }
  }
);

// Get all posts
router.get(
  "/posts/getallposts", 
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT p.*,
        (SELECT COUNT(*) FROM community_post_likes l WHERE l.post_id = p.post_id) as like_count,
        (SELECT COUNT(*) FROM community_posts_comments c WHERE c.post_id = p.post_id) as comment_count
        FROM community_posts p
        ORDER BY p.created_at DESC`
      );

      // Parse images for each post
      rows.forEach(row => {
        if (row.images) {
          try {
            row.images = JSON.parse(row.images);
          } catch (error) {
            console.error('Error parsing images:', error);
            row.images = null;
          }
        }
      });

      sendResponse(res, 200, true, "Posts fetched successfully", { data: rows });
    } catch (error) {
      console.error("Error fetching all posts:", error);
      next(error);
    }
  }
);

// Get a single post by ID
router.get(
  "/posts/getapost/:id", 
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT p.*,
        (SELECT COUNT(*) FROM community_post_likes l WHERE l.post_id = p.post_id) as like_count,
        (SELECT COUNT(*) FROM community_posts_comments c WHERE c.post_id = p.post_id) as comment_count
        FROM community_posts p
        WHERE p.post_id = ?`,
        [req.params.id]
      );
      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Post not found", null);
      }

      const post = rows[0];
      if (post.images) {
        try {
          post.images = JSON.parse(post.images);
        } catch (error) {
          console.error('Error parsing images:', error);
          post.images = null;
        }
      }

      sendResponse(res, 200, true, "Post fetched successfully", post);
    } catch (error) {
      console.error("Error fetching post:", error);
      next(error);
    }
  }
);

// update post
router.put(
  "/posts/updateapost/:id",
  AdminAuthorization,
  fetchAdmin,
  postUpload.array('images'),
  validatePostFields,
  async (req, res, next) => {
    try {
      const { description } = req.body;
      const postId = req.params.id;
      const url = req.protocol + "://" + req.get("host");

      // Fetch current post to get old images
      const [currentRows] = await pool.query(
        "SELECT images FROM community_posts WHERE post_id = ?",
        [postId]
      );
      if (currentRows.length === 0) {
        return sendResponse(res, 404, false, "Post not found", null);
      }

      let images = currentRows[0].images;
      if (req.files && req.files.length > 0) {
        // Delete old images if exists
        if (images) {
          const oldImages = JSON.parse(images);
          const oldFilenames = oldImages.map(img => path.basename(img));
          oldFilenames.forEach(filename => {
            const oldPath = path.join(postUploadDir, filename);
            if (fs.existsSync(oldPath)) {
              fs.unlinkSync(oldPath);
            }
          });
        }
        const imageUrls = req.files.map(file => `${url}/uploads/posts/${file.filename}`);
        images = JSON.stringify(imageUrls);
      }

      // Update the post
      await pool.query(
        "UPDATE community_posts SET description = ?, images = ? WHERE post_id = ?",
        [description, images, postId]
      );

      // Fetch the updated post
      const [updatedRows] = await pool.query(
        `SELECT p.*,
        (SELECT COUNT(*) FROM community_post_likes l WHERE l.post_id = p.post_id) as like_count,
        (SELECT COUNT(*) FROM community_posts_comments c WHERE c.post_id = p.post_id) as comment_count
        FROM community_posts p
        WHERE p.post_id = ?`,
        [postId]
      );

      const updatedPost = updatedRows[0];
      if (updatedPost.images) {
        try {
          updatedPost.images = JSON.parse(updatedPost.images);
        } catch (error) {
          console.error('Error parsing images:', error);
          updatedPost.images = null;
        }
      }

      sendResponse(res, 200, true, "Post updated successfully", updatedPost);
    } catch (error) {
      console.error("Error updating post:", error);
      next(error);
    }
  }
);

// Delete a post
router.delete(
  "/posts/deleteapost/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const postId = req.params.id;

      // Fetch images to delete files
      const [rows] = await pool.query(
        "SELECT images, community_id FROM community_posts WHERE post_id = ?",
        [postId]
      );
      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Post not found", null);
      }

      // Delete images files
      if (rows[0].images) {
        const images = JSON.parse(rows[0].images);
        const filenames = images.map(img => path.basename(img));
        filenames.forEach(filename => {
          const imgPath = path.join(postUploadDir, filename);
          if (fs.existsSync(imgPath)) {
            fs.unlinkSync(imgPath);
          }
        });
      }

      // Delete post
      await pool.query(
        "DELETE FROM community_posts WHERE post_id = ?",
        [postId]
      );

      // Update post count
      await pool.query(
        "UPDATE communities SET post_count = post_count - 1 WHERE community_id = ?",
        [rows[0].community_id]
      );

      sendResponse(res, 200, true, "Post deleted successfully", null);
    } catch (error) {
      console.error("Error deleting post:", error);
      next(error);
    }
  }
);

// Update a post comment
router.put(
  "/posts/updatepostcomment/:id",
  AdminAuthorization,
  fetchAdmin,
  validateRequiredFields(["comment"]),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { comment } = req.body;
      const admin_id = req.admin.admin_id;

      const [rows] = await pool.query(
        "SELECT user_id FROM posts_comments WHERE comment_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Comment not found");
      }
      if (rows[0].user_id !== admin_id) {
        return sendResponse(
          res,
          403,
          false,
          "Unauthorized to edit this comment"
        );
      }

      await pool.query(
        "UPDATE posts_comments SET comment = ? WHERE comment_id = ?",
        [comment, id]
      );

      const [updatedComment] = await pool.query(
        `SELECT c.comment_id, c.comment, c.created_at, c.user_id, c.post_id, COALESCE(a.name, u.full_name) as full_name
         FROM posts_comments c
         LEFT JOIN admin a ON c.user_id = a.admin_id
         LEFT JOIN user u ON c.user_id = u.user_id
         WHERE c.comment_id = ?`,
        [id]
      );

      sendResponse(
        res,
        200,
        true,
        "Post comment updated successfully",
        updatedComment[0]
      );
    } catch (error) {
      next(error);
    }
  }
);

// Get all comments on a post
router.get(
  "/posts/getallpostcomments/:post_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { post_id } = req.params;
      const currentAdminId = req.admin.admin_id;

      const [rows] = await pool.query(
        `SELECT c.comment_id, c.comment, c.created_at, c.user_id, c.post_id, COALESCE(a.name, u.full_name) as full_name
       FROM posts_comments c
       LEFT JOIN admin a ON c.user_id = a.admin_id
       LEFT JOIN user u ON c.user_id = u.user_id
       WHERE c.post_id = ?
       ORDER BY CASE WHEN c.user_id = ? THEN 0 ELSE 1 END, c.created_at DESC`,
        [post_id, currentAdminId]
      );

      sendResponse(
        res,
        200,
        true,
        "All comments fetched successfully",
        rows.length ? rows : []
      );
    } catch (error) {
      next(error);
    }
  }
);

// Delete a post comment
router.delete(
  "/posts/deletepostcomment/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const admin_id = req.admin.admin_id;

      const [rows] = await pool.query(
        "SELECT user_id FROM posts_comments WHERE comment_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Comment not found");
      }
      if (rows[0].user_id !== admin_id) {
        return sendResponse(
          res,
          403,
          false,
          "Unauthorized to delete this comment"
        );
      }

      await pool.query("DELETE FROM posts_comments WHERE comment_id = ?", [id]);

      sendResponse(res, 200, true, "Post comment deleted successfully", {
        comment_id: id,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get likes for a community post
router.get(
  "/posts/getpostlikes/:post_id",
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const { post_id } = req.params;

      const [rows] = await pool.query(
        `SELECT l.like_id, l.user_id, l.post_id, l.created_at, u.full_name, u.email
         FROM community_post_likes l
         LEFT JOIN user u ON l.user_id = u.user_id
         WHERE l.post_id = ?
         ORDER BY l.created_at DESC`,
        [post_id]
      );

      sendResponse(
        res,
        200,
        true,
        "Post likes fetched successfully",
        { likes: rows }
      );
    } catch (error) {
      console.error("Error fetching post likes:", error);
      next(error);
    }
  }
);

// Get comments for a community post
router.get(
  "/posts/getpostcomments/:post_id",
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const { post_id } = req.params;

      const [rows] = await pool.query(
        `SELECT c.comment_id, c.comment, c.created_at, c.updated_at, c.user_id, c.post_id, u.full_name, u.email
         FROM community_posts_comments c
         LEFT JOIN user u ON c.user_id = u.user_id
         WHERE c.post_id = ?
         ORDER BY c.created_at DESC`,
        [post_id]
      );

      sendResponse(
        res,
        200,
        true,
        "Post comments fetched successfully",
        { comments: rows }
      );
    } catch (error) {
      console.error("Error fetching post comments:", error);
      next(error);
    }
  }
);

// Delete a community post comment
router.delete(
  "/posts/deletepostcomment/:comment_id",
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const { comment_id } = req.params;

      // Check if comment exists
      const [rows] = await pool.query(
        "SELECT * FROM community_posts_comments WHERE comment_id = ?",
        [comment_id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Comment not found");
      }

      // Delete comment
      await pool.query("DELETE FROM community_posts_comments WHERE comment_id = ?", [comment_id]);

      sendResponse(res, 200, true, "Comment deleted successfully", {
        comment_id: comment_id,
      });
    } catch (error) {
      console.error("Error deleting comment:", error);
      next(error);
    }
  }
);

// Get all pending requests
router.get(
  "/pendingrequest",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next ) => {
    
    try {
      const [rows] = await pool.query(
        "SELECT * FROM community_join_requests WHERE status = 'pending'"
        );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "No pending requests found", null);
      }

      sendResponse(res, 200, true, "All pending requests fetched successfully", rows);

    } catch (error) {
      next(error)   
    }
  }
);

// Approve community join request
router.put(
  "/approve/:request_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const { request_id } = req.params;
      const admin_id = req.admin.admin_id;
      const { notes } = req.body;

      // Get the join request details
      const [requestRows] = await connection.query(
        `SELECT * FROM community_join_requests 
         WHERE request_id = ? AND status = 'pending'`,
        [request_id]
      );

      if (requestRows.length === 0) {
        await connection.rollback();
        return sendResponse(res, 404, false, "Join request not found or already processed");
      }

      const request = requestRows[0];

      // Check if user is already a member
      const [existingMember] = await connection.query(
        `SELECT * FROM community_members 
         WHERE community_id = ? AND user_id = ?`,
        [request.community_id, request.user_id]
      );

      if (existingMember.length > 0) {
        await connection.rollback();
        return sendResponse(res, 400, false, "User is already a member of this community");
      }

      // Add user to community_members table
      await connection.query(
        `INSERT INTO community_members 
         (community_id, user_id, user_name, user_email, contact_no) 
         VALUES (?, ?, ?, ?, ?)`,
        [
          request.community_id,
          request.user_id,
          request.user_name,
          request.user_email,
          request.contact_no || "0000000000"
        ]
      );

      // Update join request status
      await connection.query(
        `UPDATE community_join_requests 
         SET status = 'approved', processed_at = CURRENT_TIMESTAMP, processed_by = ?, notes = ? 
         WHERE request_id = ?`,
        [admin_id, notes, request_id]
      );

      // Update community_members count column
      await connection.query(
        `UPDATE communities 
         SET community_members = (
           SELECT COUNT(*) FROM community_members WHERE community_id = ?
         )
         WHERE community_id = ?`,
        [request.community_id, request.community_id]
      );

      // Commit transaction
      await connection.commit();

      sendResponse(res, 200, true, "Join request approved successfully", {
        request_id,
        community_id: request.community_id,
        user_id: request.user_id,
        status: "approved"
      });
    } catch (error) {
      await connection.rollback();
      console.error("Error approving join request:", error);
      next(error);
    } finally {
      connection.release();
    }
  }
);

// Reject community join request
router.put(
  "/reject/:request_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const admin_id = req.admin.admin_id;
      const { request_id } = req.params;
      const { notes } = req.body;

      const [existing] = await pool.query(
        "SELECT * FROM community_join_requests WHERE request_id = ?",
        [request_id]
      );

      if (existing.length === 0) {
        return sendResponse(res, 404, false, "Request not found", null);
      }

      const [result] = await pool.query(
        `UPDATE community_join_requests 
         SET status = 'rejected', processed_at = CURRENT_TIMESTAMP, processed_by = ?, notes = ?
         WHERE request_id = ? AND status = 'pending'`,
        [admin_id, notes || 'Request rejected by admin', request_id]
      );

      if (result.affectedRows === 0) {
        return sendResponse(res, 404, false, "Join request not found or already processed");
      }

      sendResponse(res, 200, true, "Join request rejected successfully", {
        request_id,
        status: 'rejected'
      });
    } catch (error) {
      console.error("Error occurred while rejecting request:", error);
      next(error);
    }
  }
);

// Add user to community
router.post(
  "/adduser/:community_id/:user_id",
  AdminAuthorization,
  async (req, res, next) => {
    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      const { community_id, user_id } = req.params;

      if (!community_id || !user_id) {
        connection.release();
        return sendResponse(res, 400, false, "Community ID and User ID are required");
      }

      // Check if community exists
      const [communityRows] = await connection.query(
        "SELECT * FROM communities WHERE community_id = ?",
        [community_id]
      );

      if (communityRows.length === 0) {
        connection.release();
        return sendResponse(res, 404, false, "Community not found");
      }

      // Check if user exists
      const [userRows] = await connection.query(
        "SELECT user_id, full_name, email, contact_no FROM user WHERE user_id = ?",
        [user_id]
      );

      if (userRows.length === 0) {
        connection.release();
        return sendResponse(res, 404, false, "User not found");
      }

      const { full_name, email, contact_no } = userRows[0];

      // Check if user already a member
      const [existingMember] = await connection.query(
        "SELECT * FROM community_members WHERE community_id = ? AND user_id = ?",
        [community_id, user_id]
      );

      if (existingMember.length > 0) {
        connection.release();
        return sendResponse(res, 409, false, "User is already a member of this community");
      }

      // Insert user as member
      await connection.query(
        `INSERT INTO community_members (community_id, user_id, user_name, user_email, contact_no, role)
         VALUES (?, ?, ?, ?, ?, 'member')`,
        [community_id, user_id, full_name, email, contact_no]
      );

      // Update community_members count
      await connection.query(
        `UPDATE communities 
         SET community_members = (
           SELECT COUNT(*) FROM community_members WHERE community_id = ?
         )
         WHERE community_id = ?`,
        [community_id, community_id]
      );

      await connection.commit();
      connection.release();

      return sendResponse(res, 201, true, "User added to community successfully");
    } catch (error) {
      await connection.rollback();
      connection.release();

      console.error("Error adding user to community:", error);
      next(error);
    }
  }
);

// Change user role to admin
router.post(
  "/admin/:user_id",
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const { user_id } = req.params;

      // Check if user exists
      const [userRows] = await pool.query(
        "SELECT * FROM user WHERE user_id = ?",
        [user_id]
      );

      if (userRows.length === 0) {
        return sendResponse(res, 404, false, "User not found");
      }

      // Update role in community_members
      const [updateResult] = await pool.query(
        "UPDATE community_members SET role = 'admin' WHERE user_id = ?",
        [user_id]
      );

      if (updateResult.affectedRows === 0) {
        return sendResponse(res, 404, false, "User not found in community_members");
      }

      return sendResponse(res, 200, true, "User role changed to community admin", userRows[0]);
    } catch (error) {
      console.error("Error while changing role to admin:", error);
      next(error);
    }
  }
);

// Change user role to member
router.post(
  "/member/:user_id",
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const { user_id } = req.params;

      // Check if user exists
      const [userRows] = await pool.query(
        "SELECT * FROM user WHERE user_id = ?",
        [user_id]
      );

      if (userRows.length === 0) {
        return sendResponse(res, 404, false, "User not found");
      }

      // Update role in community_members
      const [updateResult] = await pool.query(
        "UPDATE community_members SET role = 'member' WHERE user_id = ?",
        [user_id]
      );

      if (updateResult.affectedRows === 0) {
        return sendResponse(res, 404, false, "User not found in community_members");
      }

      return sendResponse(res, 200, true, "User role changed to community member", userRows[0]);
    } catch (error) {
      console.error("Error while changing role to member:", error);
      next(error);
    }
  }
);

module.exports = router;