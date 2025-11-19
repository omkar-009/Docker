const express = require("express");
const router = express.Router();
const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const sendResponse = require("../../../utils/response");
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const uploadDir = path.join(__dirname, '../../../../uploads/news');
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
    const filename = `news_${timestamp}_${Math.random().toString(36).substring(2)}${extension}`;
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

// Create news
router.post(  
  "/create",
  AdminAuthorization,
  fetchAdmin,
  upload.single('image'),
  async (req, res, next) => {
    try {
      const { title, author, description, status } = req.body;

      if (!title || !author || !req.file) {
        // Cleanup uploaded file if any
        if (req.file) {
          const filePath = path.join(uploadDir, req.file.filename);
          fs.unlink(filePath, err => {
            if (err) console.error(`Failed to delete ${filePath}:`, err);
          });
        }
        return sendResponse(res, 400, false, "Title, author, and image are required.");
      }

      const url = req.protocol + "://" + req.get("host");
      const image = `${req.file.filename}`;
      console.log("Uploaded image:", image);

      const [result] = await pool.query(
        `INSERT INTO news (title, image, author, description, news_status, views, created_at)
         VALUES (?, ?, ?, ?, ?, 0, now())`,
        [title, image, author, description || null, status || 'draft']
      );

      sendResponse(res, 201, true, "News created successfully", {
        news_id: result.insertId,
        title,
        image,
        author,
        description: description || null,
        news_status: status || 'draft',
        views: 0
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

// Update news
router.put(
  "/update/:id",
  AdminAuthorization,
  fetchAdmin,
  upload.single('image'),
  async (req, res, next) => {
    try {
      const news_id = parseInt(req.params.id, 10);
      if (isNaN(news_id)) {
        // Cleanup if file uploaded
        if (req.file) {
          const filePath = path.join(uploadDir, req.file.filename);
          fs.unlink(filePath, err => {
            if (err) console.error(`Failed to delete ${filePath}:`, err);
          });
        }
        return sendResponse(res, 400, false, "Invalid news_id.");
      }

      const { title, author, description } = req.body;

      // Fetch existing news
      const [existing] = await pool.query(
        "SELECT * FROM news WHERE news_id = ?",
        [news_id]
      );
      if (existing.length === 0) {
        // Cleanup
        if (req.file) {
          const filePath = path.join(uploadDir, req.file.filename);
          fs.unlink(filePath, err => {
            if (err) console.error(`Failed to delete ${filePath}:`, err);
          });
        }
        return sendResponse(res, 404, false, "News not found.");
      }

      const oldNews = existing[0];
      let image = oldNews.image;
      if (req.file) {
        const url = req.protocol + "://" + req.get("host");
        image = `${req.file.filename}`;
        console.log("Updated image:", image);

        // Delete old image
        if (oldNews.image) {
          const oldFileName = path.basename(oldNews.image);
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
      if (author !== undefined) {
        updateFields.push("author = ?");
        updateValues.push(author);
      }
      if (description !== undefined) {
        updateFields.push("description = ?");
        updateValues.push(description);
      }
      if (image !== oldNews.image) {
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

      const updateQuery = `UPDATE news SET ${updateFields.join(", ")} WHERE news_id = ?`;
      updateValues.push(news_id);

      await pool.query(updateQuery, updateValues);

      // Fetch updated
      const [updated] = await pool.query("SELECT * FROM news WHERE news_id = ?", [news_id]);

      sendResponse(res, 200, true, "News updated successfully", updated[0]);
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

// Fetch all news with pagination and search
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
        searchQuery = `WHERE news_id LIKE ? OR title LIKE ? OR author LIKE ?`;
        const likeSearch = `%${search}%`;
        queryParams.push(likeSearch, likeSearch, likeSearch);
      }

      // Count total news
      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM news ${searchQuery}`,
        queryParams
      );

      const totalNews = countRows[0].total;
      const totalPages = Math.ceil(totalNews / limitNum);

      if (totalNews === 0) {
        return sendResponse(res, 404, false, "No news found");
      }

      if (pageNum > totalPages) pageNum = totalPages;
      const newOffset = (pageNum - 1) * limitNum;

      // Determine sort order
      const orderBy = sortBy === "oldest" ? "news_id ASC" : "news_id DESC";

      // Fetch paginated news
      const [news] = await pool.query(
        `SELECT * FROM news ${searchQuery} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
        [...queryParams, limitNum, newOffset]
      );

      sendResponse(res, 200, true, "News fetched successfully", {
        news,
        pagination: {
          totalNews,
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

// Fetch all published news
router.get(
  "/published",
  // AdminAuthorization,
  // fetchAdmin,
  async (req, res, next) => {
    try {
      const [news] = await pool.query("SELECT * FROM news WHERE news_status = 'published' ORDER BY created_at DESC");

      sendResponse(res, 200, true, "All news fetched successfully", news);

    } catch (error) {
      next(error);
    }
  }
);

// Fetch single news
router.get(
  "/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const news_id = parseInt(req.params.id, 10);
      if (isNaN(news_id)) {
        return sendResponse(res, 400, false, "Invalid news_id.");
      }

      const [news] = await pool.query("SELECT * FROM news WHERE news_id = ?", [news_id]);

      if (news.length === 0) {
        return sendResponse(res, 404, false, "News not found.");
      }

      sendResponse(res, 200, true, "News fetched successfully", news[0]);
    } catch (error) {
      next(error);
    }
  }
);

// Publish a news
router.post(
  "/publish/:id",
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const news_id = req.params.id;

      // Check if news exists
      const [news] = await pool.query(
        "SELECT news_id, news_status FROM news WHERE news_id = ?",
        [news_id]
      );

      if (news.length === 0) {
        return sendResponse(res, 404, false, "News not found");
      }

      if (news[0].news_status === "published") {
        return sendResponse(res, 400, false, "News is already published");
      }

      // Update to published
      const [result] = await pool.query(
        "UPDATE news SET news_status = 'published' WHERE news_id = ?",
        [news_id]
      );

      if (result.affectedRows === 0) {
        return sendResponse(res, 500, false, "Failed to publish news");
      }

      sendResponse(res, 200, true, "News published successfully");
    } catch (error) {
      next(error);
    }
  }
);

// Draft a news
router.post(
  "/draft/:id",
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const news_id = req.params.id;

      // Check if news exists
      const [news] = await pool.query(
        "SELECT news_id, news_status FROM news WHERE news_id = ?",
        [news_id]
      );

      if (news.length === 0) {
        return sendResponse(res, 404, false, "News not found");
      }

      if (news[0].news_status === "draft") {
        return sendResponse(res, 400, false, "News is already draft");
      }

      // Update to draft
      const [result] = await pool.query(
        "UPDATE news SET news_status = 'draft' WHERE news_id = ?",
        [news_id]
      );

      if (result.affectedRows === 0) {
        return sendResponse(res, 500, false, "Failed to move news to draft");
      }

      sendResponse(res, 200, true, "News moved to draft successfully");
    } catch (error) {
      next(error);
    }
  }
);

// Delete news
router.delete(
  "/delete/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const news_id = parseInt(req.params.id, 10);
      if (isNaN(news_id)) {
        return sendResponse(res, 400, false, "Invalid news_id.");
      }

      // Fetch to get image
      const [existing] = await pool.query(
        "SELECT image FROM news WHERE news_id = ?",
        [news_id]
      );
      if (existing.length === 0) {
        return sendResponse(res, 404, false, "News not found.");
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
      await pool.query("DELETE FROM news WHERE news_id = ?", [news_id]);

      sendResponse(res, 200, true, "News deleted successfully");
    } catch (error) {
      console.error(error);
      next(error);
    }
  }
);

module.exports = router;