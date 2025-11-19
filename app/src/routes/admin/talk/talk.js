const express = require("express");
const router = express.Router();
const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const validateRequiredFields = require("../../../middleware/validateRequiredFields");
const sendResponse = require("../../../utils/response");
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const uploadDir = path.join(__dirname, '../../../../uploads/talks');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const timestamp = Date.now();
    const extension = path.extname(file.originalname);
    const filename = `talk_${timestamp}_${Math.random().toString(36).substring(2)}${extension}`;
    cb(null, filename);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1 // Single file for cover photo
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

const validateTalkFields = validateRequiredFields(["title", "description", "video_link"]);

// Create a new talk
router.post(
  "/create",
  AdminAuthorization,
  fetchAdmin,
  upload.single('cover_photo'),
  validateTalkFields,
  async (req, res, next) => {
    try {
      const { title, author_name, description, video_link, category } = req.body;
      const admin_id = req.admin.admin_id;

      console.log("=== CREATE TALK DEBUG ===");
      console.log("Request body:", req.body);
      console.log("Category received:", category);
      console.log("Admin ID:", admin_id);
      console.log("File uploaded:", req.file ? req.file.filename : "No file");
      console.log("========================");

      let cover_photo = null;
      if (req.file) {
        const url = req.protocol + "://" + req.get("host");
        cover_photo = `${req.file.filename}`;
        console.log("Uploaded cover photo:", cover_photo);
      }

      const [result] = await pool.query(
        "INSERT INTO talks (title, author_name, cover_photo, description, video_link, category, admin_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [title, author_name, cover_photo, description, video_link, category, admin_id]
      );

      console.log("Talk inserted with ID:", result.insertId);

      sendResponse(res, 201, true, "Talk created successfully", {
        talk_id: result.insertId,
        title,
        author_name,
        cover_photo,
        category,
        description,
        video_link,
        admin_id,
      });
    } catch (error) {
      console.error("Create talk error:", error);

      // Clean up uploaded file if error
      if (req.file) {
        fs.unlink(req.file.path, err => {
          if (err) console.error("Error deleting file:", err);
        });
      }

      next(error);
    }
  }
);

// Get all talks 
// router.get(
//   "/getalltalks",
//   AdminAuthorization,
//   fetchAdmin,
//   async (req, res, next) => {
//     try {
//       const [rows] = await pool.query(
//         `SELECT t.talk_id, t.user_id, t.author_name, t.title, t.cover_photo, t.description, t.likes, t.video_link, t.approval_status, t.category, t.created_at, 
//         (SELECT COUNT(*) FROM talks_comments tc WHERE tc.talk_id = t.talk_id) as 
//         comment_count FROM talks t ORDER BY t.created_at DESC`
//       );

//       sendResponse(res, 200, true, "All talks fetched successfully", rows);
//     } catch (error) {
//       next(error);
//     }
//   }
// );

router.get(
  "/getalltalks",
  AdminAuthorization,
  fetchAdmin,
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
        searchQuery = `WHERE t.talk_id LIKE ? OR t.title LIKE ? OR t.author_name LIKE ? OR t.category LIKE ?`;
        const likeSearch = `%${search}%`;
        queryParams.push(likeSearch, likeSearch, likeSearch, likeSearch);
      }

      // Count total talks
      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM talks t ${searchQuery}`,
        queryParams
      );

      const totalTalks = countRows[0].total;
      const totalPages = Math.ceil(totalTalks / limitNum) || 1;

      if (totalTalks === 0) {
        return sendResponse(res, 200, true, "No talks found", {
          talks: [],
          pagination: {
            totalTalks: 0,
            totalPages: 1,
            currentPage: 1,
            limit: limitNum,
            search,
            sortBy,
          },
        });
      }

      if (pageNum > totalPages) pageNum = totalPages;
      const newOffset = (pageNum - 1) * limitNum;

      // Determine sort order
      const orderBy = sortBy === "oldest" ? "t.talk_id ASC" : "t.talk_id DESC";

      // Fetch paginated talks
      const [rows] = await pool.query(
        `SELECT 
          t.talk_id, 
          t.user_id, 
          t.author_name, 
          t.title, 
          t.cover_photo, 
          t.description, 
          t.likes, 
          t.video_link, 
          t.approval_status, 
          t.category, 
          t.created_at,
          t.views,
          0 AS comment_count
        FROM talks t
        ${searchQuery}
        ORDER BY ${orderBy}
        LIMIT ? OFFSET ?`,
        [...queryParams, limitNum, newOffset]
      );
      
      console.log("Query executed successfully, rows:", rows.length);
      
      sendResponse(res, 200, true, "Talks fetched successfully", {
        talks: rows,
        pagination: {
          totalTalks,
          totalPages,
          currentPage: pageNum,
          limit: limitNum,
          search,
          sortBy,
        },
      });
    } catch (error) {
      console.error("❌ ERROR in /getalltalks:", error.message);
      console.error("Error stack:", error.stack);
      sendResponse(res, 500, false, "Internal server error", null);
    }
  }
);

// Get a single talk post by ID
router.get(
  "/getatalk/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const [rows] = await pool.query(
        `SELECT t.talk_id, t.user_id, t.author_name, t.title, t.cover_photo, t.description, t.likes, t.video_link, t.approval_status, t.category, t.created_at, 
        (SELECT COUNT(*) FROM talks_comments tc WHERE tc.talk_id = t.talk_id) as 
        comment_count FROM talks t WHERE t.talk_id = ?`,
        [id]
      );

      if (!rows.length) {
        return sendResponse(res, 404, false, "Talk not found");
      }

      sendResponse(res, 200, true, "Talk fetched successfully", rows[0]);
    } catch (error) {
      next(error);
    }
  }
);

// Get specific user's all talks
router.get(
  "/talks/:user_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const user_id = parseInt(req.params.user_id, 10);

      const [rows] = await pool.query(
        `SELECT t.talk_id, t.user_id, t.author_name, t.title, t.cover_photo, t.description, t.likes, t.video_link, t.approval_status, t.category, t.created_at, 
        (SELECT COUNT(*) FROM talks_comments tc WHERE tc.talk_id = t.talk_id) as 
        comment_count FROM talks t WHERE t.user_id = ? ORDER BY t.created_at DESC`,
        [user_id]
      );

      sendResponse(res, 200, true, "User's talks fetched successfully", rows);
    } catch (error) {
      next(error);
    }
  }
);

// Get all talks created by admin only
router.get(
  "/getadmintalks",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT t.*, (SELECT COUNT(*) FROM talks_comments tc 
        WHERE tc.talk_id = t.talk_id) as 
        comment_count FROM talks t WHERE t.user_id IS NULL ORDER BY t.created_at DESC`
      );

      sendResponse(res, 200, true, "All admin talks fetched successfully", rows);
    } catch (error) {
      next(error);
    }
  }
);

// get all talks created by users only
router.get(
  "/getusertalks",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT t.*, 
        (SELECT COUNT(*) FROM talks_comments tc 
        WHERE tc.talk_id = t.talk_id) as 
        comment_count FROM talks t WHERE t.admin_id IS NULL ORDER BY t.created_at DESC`
      );

      sendResponse(res, 200, true, "All user talks fetched successfully", rows);
    } catch (error) {
      next(error);
    }
  }
);

// Update a talk post
router.put(
  "/updateatalk/:id",
  AdminAuthorization,
  fetchAdmin,
  upload.single("cover_photo"),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { title, author_name, description, video_link, category } = req.body;

      // Fetch existing record
      const [rows] = await pool.query("SELECT * FROM talks WHERE talk_id = ?", [id]);
      if (!rows.length) {
        return sendResponse(res, 404, false, "Talk not found");
      }

      let talk = rows[0];

      // Handle cover photo
      let cover_photo = talk.cover_photo;
      if (req.file) {
        const url = req.protocol + "://" + req.get("host");
        const newCoverPhoto = `${req.file.filename}`;
        console.log("Updated cover photo:", newCoverPhoto);

        // Delete old cover photo file if exists
        if (cover_photo) {
          const oldFilename = path.basename(cover_photo);
          const oldFilePath = path.join(uploadDir, oldFilename);
          fs.unlink(oldFilePath, err => {
            if (err) console.error("Error deleting old file:", err);
          });
        }
        cover_photo = newCoverPhoto;
      }

      // Merge new values with old
      const updatedTalk = {
        title: title || talk.title,
        author_name: author_name || talk.author_name,
        cover_photo,
        description: description || talk.description,
        video_link: video_link || talk.video_link,
        category: category || talk.category,
      };

      await pool.query(
        "UPDATE talks SET title = ?, author_name = ?, cover_photo = ?, description = ?, video_link = ?, category = ? WHERE talk_id = ?",
        [
          updatedTalk.title,
          updatedTalk.author_name,
          updatedTalk.cover_photo,
          updatedTalk.description,
          updatedTalk.video_link,
          updatedTalk.category,
          id,
        ]
      );

      sendResponse(res, 200, true, "Talk updated successfully", {
        talk_id: id,
        ...updatedTalk,
      });
    } catch (error) {
      console.error("Update talk error:", error);

      // Clean up uploaded file if error
      if (req.file) {
        fs.unlink(req.file.path, err => {
          if (err) console.error("Error deleting file:", err);
        });
      }

      next(error);
    }
  }
);

// Delete a talk post
router.delete(
  "/deleteatalk/:id", 
  AdminAuthorization, 
  fetchAdmin, 
  async (req, res, next) => {
    try {
      const { id } = req.params;

      const [rows] = await pool.query("SELECT cover_photo FROM talks WHERE talk_id = ?", [id]);

      if (!rows.length) {
        return sendResponse(res, 404, false, "Talk not found");
      }

      // Delete cover photo if exists
      if (rows[0].cover_photo && fs.existsSync(path.join(uploadDir, rows[0].cover_photo))) {
        fs.unlinkSync(path.join(uploadDir, rows[0].cover_photo));
      }

      await pool.query("DELETE FROM talks WHERE talk_id = ?", [id]);

      sendResponse(res, 200, true, "Talk deleted successfully");
    } catch (error) {
      next(error);
    }
  }
);

// Approve a talk
router.post(
  "/approve/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const talk_id = req.params.id;

      // Check if talk exists
      const [talk] = await pool.query(
        "SELECT talk_id, approval_status FROM talks WHERE talk_id = ?",
        [talk_id]
      );

      if (talk.length === 0) {
        return sendResponse(res, 404, false, "Talk not found");
      }

      if (talk[0].approval_status === 'approved') {
        return sendResponse(res, 400, false, "Talk is already approved");
      }

      // Update status to approved
      const [result] = await pool.query(
        "UPDATE talks SET approval_status = 'approved', updated_at = CURRENT_TIMESTAMP WHERE talk_id = ?",
        [talk_id]
      );

      if (result.affectedRows === 0) {
        return sendResponse(res, 500, false, "Failed to approve talk");
      }

      sendResponse(res, 200, true, "Talk approved successfully");
    } catch (error) {
      next(error);
    }
  }
);

// Reject a talk
router.post(
  "/reject/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const talk_id = req.params.id;

      // Check if talk exists
      const [talk] = await pool.query(
        "SELECT talk_id, approval_status FROM talks WHERE talk_id = ?",
        [talk_id]
      );

      if (talk.length === 0) {
        return sendResponse(res, 404, false, "Talk not found");
      }

      if (talk[0].approval_status === 'rejected') {
        return sendResponse(res, 400, false, "Talk is already rejected");
      }

      // Update status to rejected
      const [result] = await pool.query(
        "UPDATE talks SET approval_status = 'rejected', updated_at = CURRENT_TIMESTAMP WHERE talk_id = ?",
        [talk_id]
      );

      if (result.affectedRows === 0) {
        return sendResponse(res, 500, false, "Failed to reject talk");
      }

      sendResponse(res, 200, true, "Talk rejected successfully");
    } catch (error) {
      next(error);
    }
  }
);

// Get talk likes
router.get(
  "/gettalklikes/:talk_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { talk_id } = req.params;

      const [rows] = await pool.query(
        `SELECT tl.id as like_id, tl.talk_id, tl.user_id, tl.created_at, u.full_name, u.email 
         FROM talk_likes tl
         LEFT JOIN user u ON tl.user_id = u.user_id
         WHERE tl.talk_id = ?
         ORDER BY tl.created_at DESC`,
        [talk_id]
      );

      sendResponse(res, 200, true, "Talk likes fetched successfully", {
        likes: rows,
      });
    } catch (error) {
      console.error("Error fetching talk likes:", error);
      next(error);
    }
  }
);

module.exports = router;