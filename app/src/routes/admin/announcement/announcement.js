const express = require("express");
const router = express.Router();
const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const sendResponse = require("../../../utils/response");
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const uploadDir = path.join(__dirname, '../../../../uploads/announcements');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Configure multer for image uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const timestamp = Date.now();
    const extension = path.extname(file.originalname);
    const filename = `announcement_${timestamp}_${Math.random().toString(36).substring(2)}${extension}`;
    cb(null, filename);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only images are allowed'), false);
    }
  }
});

// Create announcement
router.post(
  "/create",
  AdminAuthorization,
  fetchAdmin,
  upload.single('image'),
  async (req, res, next) => {
    try {
      const { title, description, category, start_date, end_date } = req.body;

      console.log("=== CREATE ANNOUNCEMENT DEBUG ===");
      console.log("Request body:", req.body);
      console.log("Category received:", category);
      console.log("Category type:", typeof category);
      console.log("File uploaded:", req.file ? req.file.filename : "No file");
      console.log("================================");

      if (!title || !category || !req.file) {
        // Cleanup uploaded file if any
        if (req.file) {
          const filePath = path.join(uploadDir, req.file.filename);
          fs.unlink(filePath, err => {
            if (err) console.error(`Failed to delete ${filePath}:`, err);
          });
        }
        return sendResponse(res, 400, false, "Title, category, and image are required.");
      }

      const image = `${req.file.filename}`;
      console.log("Uploaded image:", image);
      console.log("Inserting category into database:", category);

      const [result] = await pool.query(
        `INSERT INTO announcement (title, image, description, category, views, start_date, end_date, created_at)
         VALUES (?, ?, ?, ?, 0, ?, ?, now())`,
        [title, image, description || null, category, start_date || null, end_date || null]
      );

      console.log("Announcement inserted with ID:", result.insertId);

      sendResponse(res, 201, true, "Announcement created successfully", {
        announcement_id: result.insertId,
        title,
        image,
        description: description || null,
        category,
        views: 0,
        start_date: start_date || null,
        end_date: end_date || null
      });
    } catch (error) {
      console.error(error);
      // Cleanup uploaded file on error
      if (req.file) {
        const filePath = path.join(uploadDir, req.file.filename);
        fs.unlink(filePath, err => {
          if (err) console.error(`Failed to delete ${filePath}:`, err);
        });
      }
      next(error);
    }
  }
);

// Update announcement
router.put(
  "/update/:id",
  AdminAuthorization,
  fetchAdmin,
  upload.single('image'),
  async (req, res, next) => {
    try {
      const announcement_id = parseInt(req.params.id, 10);
      if (isNaN(announcement_id)) {
        // Cleanup if file uploaded
        if (req.file) {
          const filePath = path.join(uploadDir, req.file.filename);
          fs.unlink(filePath, err => {
            if (err) console.error(`Failed to delete ${filePath}:`, err);
          });
        }
        return sendResponse(res, 400, false, "Invalid announcement_id.");
      }

      const { title, description, category, start_date, end_date } = req.body;

      console.log("=== UPDATE ANNOUNCEMENT DEBUG ===");
      console.log("Announcement ID:", announcement_id);
      console.log("Request body:", req.body);
      console.log("Category received:", category);
      console.log("================================");

      // Fetch existing announcement
      const [existing] = await pool.query(
        "SELECT * FROM announcement WHERE announcement_id = ?",
        [announcement_id]
      );
      if (existing.length === 0) {
        // Cleanup
        if (req.file) {
          const filePath = path.join(uploadDir, req.file.filename);
          fs.unlink(filePath, err => {
            if (err) console.error(`Failed to delete ${filePath}:`, err);
          });
        }
        return sendResponse(res, 404, false, "Announcement not found.");
      }

      const oldAnnouncement = existing[0];
      let image = oldAnnouncement.image;
      if (req.file) {
        image = `${req.file.filename}`;
        console.log("Updated image:", image);

        // Delete old image
        if (oldAnnouncement.image) {
          const oldFileName = path.basename(oldAnnouncement.image);
          const oldFilePath = path.join(uploadDir, oldFileName);
          if (fs.existsSync(oldFilePath)) {
            fs.unlink(oldFilePath, err => {
              if (err) console.error(`Failed to delete old image ${oldFilePath}:`, err);
            });
          }
        }
      }

      // Build dynamic update
      const updateFields = [];
      const updateValues = [];

      if (title !== undefined) {
        updateFields.push("title = ?");
        updateValues.push(title);
      }
      if (description !== undefined) {
        updateFields.push("description = ?");
        updateValues.push(description);
      }
      if (category !== undefined) {
        updateFields.push("category = ?");
        updateValues.push(category);
      }
      if (start_date !== undefined) {
        updateFields.push("start_date = ?");
        updateValues.push(start_date);
      }
      if (end_date !== undefined) {
        updateFields.push("end_date = ?");
        updateValues.push(end_date);
      }
      if (image !== oldAnnouncement.image) {
        updateFields.push("image = ?");
        updateValues.push(image);
      }

      if (updateFields.length === 0) {
        // Cleanup if new image but no other changes
        if (req.file) {
          const filePath = path.join(uploadDir, req.file.filename);
          fs.unlink(filePath, err => {
            if (err) console.error(`Failed to delete ${filePath}:`, err);
          });
        }
        return sendResponse(res, 400, false, "No fields provided to update.");
      }

      const updateQuery = `UPDATE announcement SET ${updateFields.join(", ")} WHERE announcement_id = ?`;
      updateValues.push(announcement_id);

      await pool.query(updateQuery, updateValues);

      // Fetch updated
      const [updated] = await pool.query("SELECT * FROM announcement WHERE announcement_id = ?", [announcement_id]);

      sendResponse(res, 200, true, "Announcement updated successfully", updated[0]);
    } catch (error) {
      console.error(error);
      // Cleanup on error
      if (req.file) {
        const filePath = path.join(uploadDir, req.file.filename);
        fs.unlink(filePath, err => {
          if (err) console.error(`Failed to delete ${filePath}:`, err);
        });
      }
      next(error);
    }
  }
);

// Fetch all announcements with pagination and search
router.get(
  "/getall",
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
        searchQuery = `WHERE announcement_id LIKE ? OR title LIKE ? OR category LIKE ?`;
        const likeSearch = `%${search}%`;
        queryParams.push(likeSearch, likeSearch, likeSearch);
      }

      // Count total announcements
      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM announcement ${searchQuery}`,
        queryParams
      );

      const totalAnnouncements = countRows[0].total;
      const totalPages = Math.ceil(totalAnnouncements / limitNum);

      if (totalAnnouncements === 0) {
        return sendResponse(res, 404, false, "No announcements found");
      }

      if (pageNum > totalPages) pageNum = totalPages;
      const newOffset = (pageNum - 1) * limitNum;

      // Determine sort order
      const orderBy = sortBy === "oldest" ? "announcement_id ASC" : "announcement_id DESC";

      // Fetch paginated announcements
      const [announcements] = await pool.query(
        `SELECT * FROM announcement ${searchQuery} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
        [...queryParams, limitNum, newOffset]
      );

      console.log("=== FETCH ANNOUNCEMENTS DEBUG ===");
      console.log("Total announcements fetched:", announcements.length);
      if (announcements.length > 0) {
        console.log("First announcement category:", announcements[0].category);
        console.log("Sample categories:", announcements.map(a => a.category).slice(0, 5));
      }
      console.log("=================================");

      sendResponse(res, 200, true, "Announcements fetched successfully", {
        announcements,
        pagination: {
          totalAnnouncements,
          totalPages,
          currentPage: pageNum,
          limit: limitNum,
          search,
          sortBy,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// Fetch all published announcements
router.get(
  "/published",
  // AdminAuthorization,
  // fetchAdmin,
  async (req, res, next) => {
    try {
      const [announcements] = await pool.query(
        "SELECT * FROM announcement WHERE announcement_status = 'published' ORDER BY created_at DESC"
    );

      if(announcements.length === 0) {
        return sendResponse(res, 404, false, "No published announcements found");
      }

      sendResponse(res, 200, true, "All announcements fetched successfully", announcements);
    } catch (error) {
      next(error);
    }
  }
);

// Fetch single announcement
router.get(
  "/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const announcement_id = parseInt(req.params.id, 10);
      if (isNaN(announcement_id)) {
        return sendResponse(res, 400, false, "Invalid announcement_id.");
      }

      const [announcement] = await pool.query(
        "SELECT * FROM announcement WHERE announcement_id = ?", 
        [announcement_id]
    );

      if (announcement.length === 0) {
        return sendResponse(res, 404, false, "Announcement not found.");
      }

      sendResponse(res, 200, true, "Announcement fetched successfully", announcement[0]);
    } catch (error) {
      next(error);
    }
  }
);

// Publish an announcement
router.post(
  "/publish/:id",
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const announcement_id = req.params.id;

      const [announcement] = await pool.query(
        "SELECT announcement_id, announcement_status FROM announcement WHERE announcement_id = ?",
        [announcement_id]
      );

      if (announcement.length === 0) {
        return sendResponse(res, 404, false, "Announcement not found");
      }

      if (announcement[0].news_status === "published") {
        return sendResponse(res, 400, false, "Announcement is already published");
      }

      const [result] = await pool.query(
        "UPDATE announcement SET announcement_status = 'published' WHERE announcement_id = ?",
        [announcement_id]
      );

      if (result.affectedRows === 0) {
        return sendResponse(res, 500, false, "Failed to publish announcement");
      }

      sendResponse(res, 200, true, "Announcement published successfully");
    } catch (error) {
      next(error);
    }
  }
);

// Move announcement to draft
router.post(
  "/draft/:id",
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const announcement_id = req.params.id;

      const [announcement] = await pool.query(
        "SELECT announcement_id, announcement_status FROM announcement WHERE announcement_id = ?",
        [announcement_id]
      );

      if (announcement.length === 0) {
        return sendResponse(res, 404, false, "Announcement not found");
      }

      if (announcement[0].news_status === "draft") {
        return sendResponse(res, 400, false, "Announcement is already draft");
      }

      const [result] = await pool.query(
        "UPDATE announcement SET announcement_status = 'draft' WHERE announcement_id = ?",
        [announcement_id]
      );

      if (result.affectedRows === 0) {
        return sendResponse(res, 500, false, "Failed to move announcement to draft");
      }

      sendResponse(res, 200, true, "Announcement moved to draft successfully");
    } catch (error) {
      next(error);
    }
  }
);

// Delete announcement
router.delete(
  "/delete/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const announcement_id = parseInt(req.params.id, 10);
      if (isNaN(announcement_id)) {
        return sendResponse(res, 400, false, "Invalid announcement_id.");
      }

      // Fetch to get image
      const [existing] = await pool.query(
        "SELECT image FROM announcement WHERE announcement_id = ?",
        [announcement_id]
      );
      if (existing.length === 0) {
        return sendResponse(res, 404, false, "Announcement not found.");
      }

      const { image } = existing[0];

      // Delete image if exists
      if (image) {
        const fileName = path.basename(image);
        const filePath = path.join(uploadDir, fileName);
        if (fs.existsSync(filePath)) {
          fs.unlink(filePath, err => {
            if (err) console.error(`Failed to delete ${filePath}:`, err);
          });
        }
      }

      // Delete record
      await pool.query("DELETE FROM announcement WHERE announcement_id = ?", [announcement_id]);

      sendResponse(res, 200, true, "Announcement deleted successfully");
    } catch (error) {
      console.error(error);
      next(error);
    }
  }
);

module.exports = router;