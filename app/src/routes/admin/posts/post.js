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

const validatePostFields = validateRequiredFields(["description"]);

const uploadDir = path.join(__dirname, '../../../../uploads/posts');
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
    const filename = `post_${timestamp}_${Math.random().toString(36).substring(2)}${extension}`;
    cb(null, filename);
  }
});

const upload = multer({
  storage: storage,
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

// New middleware for images - REMOVED as images are now optional

// Create a new post
router.post(
  "/create",
  AdminAuthorization,
  fetchAdmin,
  upload.any(),
  validatePostFields,
  async (req, res, next) => {
    try {
      const { description } = req.body;
      const admin_id = req.admin.admin_id;

      let images = null;

      // Handle uploaded files → generate full URLs
      if (req.files && req.files.length > 0) {
        const url = req.protocol + "://" + req.get("host");
        const imageUrls = req.files.map(
          (file) => `${file.filename}`
        );
        images = JSON.stringify(imageUrls);

        console.log("Uploaded images:", imageUrls);
      }

      // Get admin's full name for author_name
      const [userResult] = await pool.query(
        "SELECT name FROM admin WHERE admin_id = ?",
        [admin_id]
      );
      const author_name = req.admin.name || "Anonymous";

      // Insert new post
      const [result] = await pool.query(
        "INSERT INTO posts (description, images, admin_id, author_name) VALUES (?, ?, ?, ?)",
        [
          description,
          images,
          admin_id,
          author_name,
        ]
      );

      // Fetch the created post
      const [createdPost] = await pool.query(
        "SELECT post_id, description, likes, images, created_at, admin_id, author_name FROM posts WHERE post_id = ?",
        [result.insertId]
      );

      if (createdPost.length === 0) {
        return res.status(500).json({ error: "Failed to fetch created post" });
      }

      const post = createdPost[0];

      // Parse images JSON back into array
      if (post.images) {
        try {
          post.images = JSON.parse(post.images);
        } catch (error) {
          console.error("Error parsing images:", error);
          post.images = null;
        }
      }

      sendResponse(res, 201, true, "Post created successfully", post);
    } catch (error) {
      console.error("Create post error:", error);

      // Clean up uploaded files if there was an error
      if (req.files) {
        req.files.forEach(file => {
          fs.unlink(file.path, err => {
            if (err) console.error("Error deleting file:", err);
          });
        });
      }

      next(error);
    }
  }
);

// Get all posts with pagination and search
router.get(
  "/getallposts", 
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
      searchQuery = `WHERE p.post_id LIKE ? OR p.description LIKE ? OR p.author_name LIKE ?`;
      const likeSearch = `%${search}%`;
      queryParams.push(likeSearch, likeSearch, likeSearch);
    }

    // Count total posts
    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM posts p ${searchQuery}`,
      queryParams
    );

    const totalPosts = countRows[0].total;
    const totalPages = Math.ceil(totalPosts / limitNum);

    if (totalPosts === 0) {
      return sendResponse(res, 404, false, "No posts found");
    }

    if (pageNum > totalPages) pageNum = totalPages;
    const newOffset = (pageNum - 1) * limitNum;

    // Determine sort order
    const orderBy = sortBy === "oldest" ? "p.post_id ASC" : "p.post_id DESC";

    // Fetch paginated posts
    const [rows] = await pool.query(
      `SELECT p.*, 
      (SELECT COUNT(*) FROM posts_comments pc WHERE pc.post_id = p.post_id)
      as comment_count FROM posts p ${searchQuery} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      [...queryParams, limitNum, newOffset]
    );

    const posts = rows.map((post) => ({
      ...post,
      images: post.images ? JSON.parse(post.images) : null,
    }));

    sendResponse(res, 200, true, "Posts fetched successfully", {
      posts,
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
    next(error);
  }
});

// Get all specific users posts by id
router.get(
  "/usersposts/:user_id", 
  AdminAuthorization,
  fetchAdmin, 
  async (req, res, next) => {
    try {
      const userId = parseInt(req.params.user_id, 10);

      const [rows] = await pool.query(
        `SELECT 
        p.post_id, 
        p.description, 
        p.likes, 
        p.images, 
        p.created_at, 
        p.user_id, 
        p.author_name, 
        (SELECT COUNT(*) FROM posts_comments pc 
        WHERE pc.post_id = p.post_id) as comment_count FROM posts p WHERE p.user_id = ? 
        ORDER BY p.created_at DESC`,
        [userId]
      );

      if(rows.length === 0) {
        sendResponse(res, 400, false, "Failed to fetch users posts");
      }

      const posts = rows.map((post) => ({
        ...post,
        images: post.images ? JSON.parse(post.images) : null,
      }));

      sendResponse(res, 200, true, "User's posts fetched successfully", posts);
    } catch (error) {
      next(error);
    }
  }
);

// Get a single post by post_id
router.get(
  "/getapost/:id", 
  AdminAuthorization, 
  async (req, res, next) => {
  try {
    const { id } = req.params;

    const [rows] = await pool.query(
      `SELECT 
      p.post_id, 
      p.description, 
      p.author_name, 
      p.likes, 
      p.images, 
      p.created_at, 
      p.admin_id, 
      (SELECT COUNT(*) FROM posts_comments pc WHERE pc.post_id = p.post_id) 
      as comment_count FROM posts p WHERE p.post_id = ?`,
      [id]
    );

    if (rows.length === 0) {
      return sendResponse(res, 404, false, "Post not found");
    }

    const post = {
      ...rows[0],
      images: rows[0].images ? JSON.parse(rows[0].images) : null,
    };

    sendResponse(res, 200, true, "Post fetched successfully", post);
  } catch (error) {
    next(error);
  }
});

// Get all likes for a specific post with user details
router.get(
  "/getpostlikes/:post_id",
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const { post_id } = req.params;

      // Check if post exists
      const [postCheck] = await pool.query(
        "SELECT post_id FROM posts WHERE post_id = ?",
        [post_id]
      );

      if (postCheck.length === 0) {
        return sendResponse(res, 404, false, "Post not found");
      }

      // Fetch all likes with user details
      const [likes] = await pool.query(
        `SELECT 
          pl.like_id,
          pl.post_id,
          pl.user_id,
          pl.created_at,
          u.full_name,
          u.email,
          u.profile_picture
        FROM post_likes pl
        LEFT JOIN user u ON pl.user_id = u.user_id
        WHERE pl.post_id = ?
        ORDER BY pl.created_at DESC`,
        [post_id]
      );

      sendResponse(res, 200, true, "Post likes fetched successfully", {
        post_id: parseInt(post_id),
        total_likes: likes.length,
        likes: likes,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get all comments for a specific post with user details
router.get(
  "/getpostcomments/:post_id",
  AdminAuthorization,
  async (req, res, next) => {
    try {
      const { post_id } = req.params;

      // Check if post exists
      const [postCheck] = await pool.query(
        "SELECT post_id FROM posts WHERE post_id = ?",
        [post_id]
      );

      if (postCheck.length === 0) {
        return sendResponse(res, 404, false, "Post not found");
      }

      // Fetch all comments with user details
      const [comments] = await pool.query(
        `SELECT 
          pc.comment_id,
          pc.post_id,
          pc.user_id,
          pc.comment,
          pc.created_at,
          pc.updated_at,
          u.full_name,
          u.email,
          u.profile_picture
        FROM posts_comments pc
        LEFT JOIN user u ON pc.user_id = u.user_id
        WHERE pc.post_id = ?
        ORDER BY pc.created_at DESC`,
        [post_id]
      );

      sendResponse(res, 200, true, "Post comments fetched successfully", {
        post_id: parseInt(post_id),
        total_comments: comments.length,
        comments: comments,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Delete a comment from a post
router.delete(
  "/deletecomment/:comment_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { comment_id } = req.params;

      // Check if comment exists
      const [commentCheck] = await pool.query(
        "SELECT comment_id, post_id FROM posts_comments WHERE comment_id = ?",
        [comment_id]
      );

      if (commentCheck.length === 0) {
        return sendResponse(res, 404, false, "Comment not found");
      }

      // Delete the comment
      await pool.query(
        "DELETE FROM posts_comments WHERE comment_id = ?",
        [comment_id]
      );

      sendResponse(res, 200, true, "Comment deleted successfully", {
        comment_id: parseInt(comment_id),
        post_id: commentCheck[0].post_id,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Update a post
router.put(
  "/updatepost/:id",
  AdminAuthorization,
  fetchAdmin,
  upload.any(),
  async (req, res, next) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) {
        return sendResponse(res, 400, false, "Invalid post ID");
      }

      const { description } = req.body;

      // Check if the post exists
      const [rows] = await pool.query(
        "SELECT admin_id, images FROM posts WHERE post_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Post not found");
      }

      const existingPost = rows[0];
      const existingImages = existingPost.images ? JSON.parse(existingPost.images) : null;

      // ----- IMAGE HANDLING PATCH START -----
      let bodyImages = req.body.images;
      console.log('BODY IMAGES:', bodyImages);
      let parsedImages;
      if (bodyImages !== undefined) {
        if (typeof bodyImages === 'string') {
          try {
            parsedImages = JSON.parse(bodyImages);
          } catch (e) {
            // If it is not JSON (e.g., single image string), put in array
            parsedImages = [bodyImages];
          }
        } else if (Array.isArray(bodyImages)) {
          parsedImages = bodyImages;
        } else {
          // Unknown structure, fallback to []
          parsedImages = [];
        }
      }
      // ----- IMAGE HANDLING PATCH END -----

      // Then instead of using old images logic, use this for validation and updateImages:
      if (parsedImages) {
        if (!Array.isArray(parsedImages)) {
          return sendResponse(res, 400, false, "Images must be an array");
        }
        updateImages = parsedImages.length > 0 ? JSON.stringify(parsedImages) : null;
        // (optional) clean-up logic as before for deleted images if updateImages is null
      }

      // Build dynamic query for partial updates
      const updates = [];
      const values = [];

      if (description !== undefined) {
        if (typeof description !== 'string') {
          return sendResponse(res, 400, false, "Invalid description");
        }
        updates.push("description = ?");
        values.push(description);
      }

      let updateImages = null;
      if (req.files && req.files.length > 0) {
        // New images uploaded: replace existing
        const url = req.protocol + "://" + req.get("host");
        const imageUrls = req.files.map(
          (file) => `${file.filename}`
        );
        updateImages = JSON.stringify(imageUrls);
        console.log("Updated images:", imageUrls);

        // Clean up old images files
        if (existingImages && Array.isArray(existingImages)) {
          existingImages.forEach((imgUrl) => {
            const filename = path.basename(imgUrl);
            const oldFilePath = path.join(uploadDir, filename);
            fs.unlink(oldFilePath, (err) => {
              if (err) console.error("Error deleting old file:", err);
            });
          });
        }
      } else if (bodyImages !== undefined) {
        // Handle both array and string formats (from FormData)
        let parsedImages;
        if (typeof bodyImages === 'string') {
          try {
            parsedImages = JSON.parse(bodyImages);
          } catch (error) {
            return sendResponse(res, 400, false, "Invalid images format");
          }
        } else if (Array.isArray(bodyImages)) {
          parsedImages = bodyImages;
        } else {
          return sendResponse(res, 400, false, "Images must be an array");
        }
        
        updateImages = parsedImages.length > 0 ? JSON.stringify(parsedImages) : null;

        // If clearing or replacing with empty, clean up old files
        if (updateImages === null && existingImages && Array.isArray(existingImages)) {
          existingImages.forEach((imgUrl) => {
            const filename = path.basename(imgUrl);
            const oldFilePath = path.join(uploadDir, filename);
            fs.unlink(oldFilePath, (err) => {
              if (err) console.error("Error deleting old file:", err);
            });
          });
        }
      }

      if (updateImages !== null) {
        updates.push("images = ?");
        values.push(updateImages);
      }

      if (updates.length === 0) {
        return sendResponse(res, 400, false, "No fields provided to update");
      }

      // Add post_id to values for the WHERE clause
      values.push(id);

      // Construct and execute the update query
      const query = `UPDATE posts SET ${updates.join(", ")} WHERE post_id = ?`;
      await pool.query(query, values);

      // Fetch the updated post (include approval_status)
      const [updatedPost] = await pool.query(
        "SELECT post_id, author_name, description, likes, images, created_at, admin_id, user_id FROM posts WHERE post_id = ?",
        [id]
      );

      sendResponse(res, 200, true, "Post updated successfully", {
        ...updatedPost[0],
        images: updatedPost[0].images
          ? JSON.parse(updatedPost[0].images)
          : null,
      });
    } catch (error) {
      console.error("Update post error:", error);

      // Clean up newly uploaded files if there was an error
      if (req.files) {
        req.files.forEach(file => {
          fs.unlink(file.path, err => {
            if (err) console.error("Error deleting file:", err);
          });
        });
      }

      next(error);
    }
  }
);

// Delete a post
router.delete(
  "/deletepost/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const admin_id = req.admin.admin_id;

      const [rows] = await pool.query(
        "SELECT post_id FROM posts WHERE post_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Post not found");
      }

      await pool.query("DELETE FROM posts WHERE post_id = ?", [id]);

      sendResponse(res, 200, true, "Post deleted successfully", {
        post_id: id,
      });
    } catch (error) {
      next(error);
    }
  }
);

// // Approve a post
// router.post(
//   "/:id/approve",
//   AdminAuthorization,
//   fetchAdmin,
//   async (req, res, next) => {
//     try {
//       const post_id = req.params.id;

//       // Check if post exists
//       const [post] = await pool.query(
//         "SELECT post_id, approval_status FROM posts WHERE post_id = ?",
//         [post_id]
//       );

//       if (post.length === 0) {
//         return sendResponse(res, 404, false, "Post not found");
//       }

//       if (post[0].approval_status === 'approved') {
//         return sendResponse(res, 400, false, "Post is already approved");
//       }

//       // Update status to approved
//       const [result] = await pool.query(
//         "UPDATE posts SET approval_status = 'approved' WHERE post_id = ?",
//         [post_id]
//       );

//       if (result.affectedRows === 0) {
//         return sendResponse(res, 500, false, "Failed to approve post");
//       }

//       sendResponse(res, 200, true, "Post approved successfully");
//     } catch (error) {
//       next(error);
//     }
//   }
// );

// // Reject a post
// router.post(
//   "/:id/reject",
//   AdminAuthorization,
//   fetchAdmin,
//   async (req, res, next) => {
//     try {
//       const post_id = req.params.id;

//       // Check if post exists
//       const [post] = await pool.query(
//         "SELECT post_id, approval_status FROM posts WHERE post_id = ?",
//         [post_id]
//       );

//       if (post.length === 0) {
//         return sendResponse(res, 404, false, "Post not found");
//       }

//       if (post[0].approval_status === 'rejected') {
//         return sendResponse(res, 400, false, "Post is already rejected");
//       }

//       // Update status to rejected
//       const [result] = await pool.query(
//         "UPDATE posts SET approval_status = 'rejected' WHERE post_id = ?",
//         [post_id]
//       );

//       if (result.affectedRows === 0) {
//         return sendResponse(res, 500, false, "Failed to reject post");
//       }

//       sendResponse(res, 200, true, "Post rejected successfully");
//     } catch (error) {
//       next(error);
//     }
//   }
// );

module.exports = router;
