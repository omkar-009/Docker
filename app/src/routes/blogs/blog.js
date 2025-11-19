const express = require("express");
const router = express.Router();
const pool = require("../../config/db");
const Authorization = require("../../middleware/authorization");
const fetchUser = require("../../middleware/fetchUser");
const validateRequiredFields = require("../../middleware/validateRequiredFields");
const sendResponse = require("../../utils/response");
const { createBlogLikeNotification, removeBlogLikeNotification, createBlogCommentNotification } = require("../../utils/notificationHelper");
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Ensure upload directory exists
const uploadDir = path.join(__dirname, '../../../uploads/blogs');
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
    const filename = `blog_${timestamp}_${Math.random().toString(36).substring(2)}${extension}`;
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

const validateBlogFields = validateRequiredFields(["title", "description"]);

router.post(
  "/create",
  Authorization,
  fetchUser,
  upload.any(), // Accept any files
  validateBlogFields,
  async (req, res, next) => {
    try {
      const { title, description } = req.body;
      const user_id = req.user.user_id;
      
      console.log('Create blog request:', {
        title: title?.substring(0, 50),
        description: description?.substring(0, 50),
        filesCount: req.files?.length || 0,
        user_id
      });

      let images = null;
      
      // Handle uploaded files
      if (req.files && req.files.length > 0) {
        const imageFilenames = req.files.map(file => file.filename);
        images = JSON.stringify(imageFilenames);
        console.log('Uploaded images:', imageFilenames);
      }

      // Get user's full name for author_name
      const [userResult] = await pool.query(
        "SELECT full_name FROM user WHERE user_id = ?",
        [user_id]
      );
      
      const author_name = userResult[0]?.full_name || 'Anonymous';

      // Insert the blog
      const [result] = await pool.query(
        "INSERT INTO blogs (title, description, images, user_id, author_name) VALUES (?, ?, ?, ?, ?)",
        [title, description, images, user_id, author_name]
      );

      // Fetch the inserted blog
      const [rows] = await pool.query(
        "SELECT blog_id, title, description, images, user_id, author_name, created_at, approval_status FROM blogs WHERE blog_id = ?",
        [result.insertId]
      );

      if (rows.length === 0) {
        return res.status(500).json({ error: "Failed to fetch created blog" });
      }

      const blog = rows[0];
      if (blog.images) {
        try {
          blog.images = JSON.parse(blog.images);
        } catch (error) {
          console.error('Error parsing images:', error);
          blog.images = null;
        }
      }

      res.status(201).json({
        success: true,
        message: "Blog created successfully",
        data: blog,
      });
    } catch (error) {
      console.error("Create blog error:", error);
      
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

// Get all blog posts
router.get(
  "/getallblogs",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        "SELECT blog_id, title, description, likes, images, created_at, author_name, user_id FROM blogs WHERE approval_status = 'approved' ORDER BY created_at DESC"
      );

      const blogs = rows.map((blog) => ({
        ...blog,
        images: blog.images ? JSON.parse(blog.images) : null,
      }));

      sendResponse(res, 200, true, "All blogs fetched successfully", blogs);
    } catch (error) {
      next(error);
    }
  }
);

// Get user's own blogs
router.get(
  "/getmyblogs",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const user_id = req.user.user_id;

      const [rows] = await pool.query(
        `SELECT 
          b.blog_id, 
          b.title, 
          b.description, 
          b.likes, 
          b.images, 
          b.created_at, 
          b.user_id,
          b.approval_status,
          b.author_name,
          u.full_name as author_full_name
        FROM blogs b 
        LEFT JOIN user u ON b.user_id = u.user_id 
        WHERE b.user_id = ? 
        ORDER BY b.created_at DESC`,
        [user_id]
      );

      const blogs = rows.map((blog) => ({
        ...blog,
        images: blog.images ? JSON.parse(blog.images) : null,
        author_name: blog.author_name || blog.author_full_name || 'Anonymous'
      }));

      sendResponse(res, 200, true, "User blogs fetched successfully", blogs);
    } catch (error) {
      next(error);
    }
  }
);

// Get a single blog post by ID
router.get(
  "/getablog/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;

      const [rows] = await pool.query(
        "SELECT blog_id, title, description, likes, images, created_at, user_id FROM blogs WHERE blog_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Blog not found");
      }

      const blog = {
        ...rows[0],
        images: rows[0].images ? JSON.parse(rows[0].images) : null,
      };

      sendResponse(res, 200, true, "Blog fetched successfully", blog);
    } catch (error) {
      next(error);
    }
  }
);

// Update a blog post
router.put(
  "/updateablog/:id",
  Authorization,
  fetchUser,
  validateBlogFields,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { title, description, images } = req.body;
      const user_id = req.user.user_id;

      const [rows] = await pool.query(
        "SELECT * FROM blogs WHERE blog_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Blog not found");
      }

      if (rows[0].user_id !== user_id) {
        return sendResponse(res, 403, false, "Unauthorized to edit this blog");
      }

      await pool.query(
        "UPDATE blogs SET title = ?, description = ?, images = ? WHERE blog_id = ?",
        [title, description, images ? JSON.stringify(images) : null, id]
      );

      const updatedBlog = {
        blog_id: id,
        title,
        description,
        images: images || null,
        user_id,
      };

      sendResponse(res, 200, true, "Blog updated successfully", updatedBlog);
    } catch (error) {
      next(error);
    }
  }
);

// Delete a blog post
router.delete(
  "/deleteablog/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const user_id = req.user.user_id;

      const [rows] = await pool.query(
        "SELECT * FROM blogs WHERE blog_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Blog not found");
      }

      if (rows[0].user_id !== user_id) {
        return sendResponse(res, 403, false, "Unauthorized to delete this blog");
      }

      await pool.query("DELETE FROM blogs WHERE blog_id = ?", [id]);

      sendResponse(res, 200, true, "Blog deleted successfully", rows[0]);
    } catch (error) {
      next(error);
    }
  }
);

// Like a blog post
router.post(
  "/likeblog/:id", 
  Authorization, 
  fetchUser, 
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const user_id = req.user.user_id;

      // Check if blog exists
      const [blogRows] = await pool.query(
        "SELECT blog_id, likes FROM blogs WHERE blog_id = ?",
        [id]
      );

      if (blogRows.length === 0) {
        return sendResponse(res, 404, false, "Blog not found");
      }

      // Check if user already liked this blog
      const [existingLike] = await pool.query(
        "SELECT like_id FROM blog_likes WHERE blog_id = ? AND user_id = ?",
        [id, user_id]
      );

      if (existingLike.length > 0) {
        return sendResponse(res, 400, false, "You have already liked this blog");
      }

      // Start transaction
      await pool.query("START TRANSACTION");

      try {
        // Insert like record
        await pool.query(
          "INSERT INTO blog_likes (blog_id, user_id) VALUES (?, ?)",
          [id, user_id]
        );

        // Update likes count
        await pool.query(
          "UPDATE blogs SET likes = likes + 1 WHERE blog_id = ?", 
          [id]
        );

        // Commit transaction
        await pool.query("COMMIT");

        // Create notification for blog like
        await createBlogLikeNotification(id, user_id);

        // Get updated blog info
        const [updatedBlog] = await pool.query(
          "SELECT blog_id, likes FROM blogs WHERE blog_id = ?",
          [id]
        );

        sendResponse(res, 200, true, "Blog liked successfully", {
          blog_id: id,
          likes: updatedBlog[0].likes,
          user_liked: true
        });

      } catch (error) {
        await pool.query("ROLLBACK");
        throw error;
      }

    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        return sendResponse(res, 400, false, "You have already liked this blog");
      }
      next(error);
    }
  }
);

// router.post(
//   "/likeblog/:id",
//   Authorization,
//   fetchUser,
//   async (req, res, next) => {
//     try {
//       const { id } = req.params;

//       const [rows] = await pool.query(
//         "SELECT * FROM blogs WHERE blog_id = ?",
//         [id]
//       );

//       if (rows.length === 0) {
//         return sendResponse(res, 404, false, "Blog not found");
//       }

//       await pool.query("UPDATE blogs SET likes = likes + 1 WHERE blog_id = ?", [id]);

//       const updatedBlog = { ...rows[0], likes: rows[0].likes + 1 };

//       sendResponse(res, 200, true, "Blog liked successfully", updatedBlog);
//     } catch (error) {
//       next(error);
//     }
//   });
// router.get(
//   "/getmyblogs",
//   Authorization,
//   fetchUser,
//   async (req, res, next) => {
//     try {
//       const user_id = req.user.user_id;

//       const [rows] = await pool.query(
//         `SELECT 
//           b.blog_id, 
//           b.title, 
//           b.description, 
//           b.likes, 
//           b.images, 
//           b.created_at, 
//           b.user_id,
//           b.approval_status,
//           b.author_name,
//           u.full_name as author_full_name
//         FROM blogs b 
//         LEFT JOIN user u ON b.user_id = u.user_id 
//         WHERE b.user_id = ? 
//         ORDER BY b.created_at DESC`,
//         [user_id]
//       );

//       const blogs = rows.map((blog) => ({
//         ...blog,
//         images: blog.images ? JSON.parse(blog.images) : null,
//         author_name: blog.author_name || blog.author_full_name || 'Anonymous'
//       }));

//       sendResponse(res, 200, true, "User blogs fetched successfully", blogs);
//     } catch (error) {
//       next(error);
//     }
//   }
// );
// Unlike a blog post
router.post(
  "/unlikeblog/:id", 
  Authorization, 
  fetchUser, 
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const user_id = req.user.user_id;

      // Check if blog exists
      const [blogRows] = await pool.query(
        "SELECT blog_id, likes FROM blogs WHERE blog_id = ?",
        [id]
      );

      if (blogRows.length === 0) {
        return sendResponse(res, 404, false, "Blog not found");
      }

      // Check if user has liked this blog
      const [existingLike] = await pool.query(
        "SELECT like_id FROM blog_likes WHERE blog_id = ? AND user_id = ?",
        [id, user_id]
      );

      if (existingLike.length === 0) {
        return sendResponse(res, 400, false, "You haven't liked this blog");
      }

      // Start transaction
      await pool.query("START TRANSACTION");

      try {
        // Remove like record
        await pool.query(
          "DELETE FROM blog_likes WHERE blog_id = ? AND user_id = ?",
          [id, user_id]
        );

        // Update likes count (ensure it doesn't go below 0)
        await pool.query(
          "UPDATE blogs SET likes = GREATEST(0, likes - 1) WHERE blog_id = ?", 
          [id]
        );

        // Commit transaction
        await pool.query("COMMIT");

        // Remove notification for blog unlike
        await removeBlogLikeNotification(id, user_id);

        // Get updated blog info
        const [updatedBlog] = await pool.query(
          "SELECT blog_id, likes FROM blogs WHERE blog_id = ?",
          [id]
        );

        sendResponse(res, 200, true, "Blog unliked successfully", {
          blog_id: parseInt(id),
          likes: updatedBlog[0].likes,
          user_liked: false
        });

      } catch (error) {
        await pool.query("ROLLBACK");
        throw error;
      }

    } catch (error) {
      next(error);
    }
  }
);
router.get(
  "/getallblogswithlikestatus",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const user_id = req.user.user_id;

      const [rows] = await pool.query(
        `SELECT 
          b.blog_id, 
          b.title, 
          b.description, 
          b.likes, 
          b.images, 
          b.created_at, 
          b.user_id,
          b.approval_status,
          b.author_name,
          u.full_name as author_full_name,
          CASE WHEN bl.user_id IS NOT NULL THEN 1 ELSE 0 END as user_liked
        FROM blogs b 
        LEFT JOIN user u ON b.user_id = u.user_id 
        LEFT JOIN blog_likes bl ON b.blog_id = bl.blog_id AND bl.user_id = ?
        WHERE b.approval_status = 'approved'
        ORDER BY b.created_at DESC`,
        [user_id]
      );

      const blogs = rows.map((blog) => ({
        ...blog,
        images: blog.images ? JSON.parse(blog.images) : null,
        author_name: blog.author_name || blog.author_full_name || 'Anonymous',
        user_liked: Boolean(blog.user_liked)
      }));

      sendResponse(res, 200, true, "All blogs with like status fetched successfully", blogs);
    } catch (error) {
      next(error);
    }
  }
);
// router.post(
//   "/unlikeblog/:id",
//   Authorization,
//   fetchUser,
//   async (req, res, next) => {
//     try {
//       const { id } = req.params;

//       const [rows] = await pool.query(
//         "SELECT * FROM blogs WHERE blog_id = ?",
//         [id]
//       );
//       if (rows.length === 0) {
//         return sendResponse(res, 404, false, "Blog not found");
//       }

//       const newLikes = rows[0].likes > 0 ? rows[0].likes - 1 : 0;
//       await pool.query(
//         "UPDATE blogs SET likes = ? WHERE blog_id = ?",
//         [newLikes, id]
//       );

//       const updatedBlog = { ...rows[0], likes: newLikes };

//       sendResponse(res, 200, true, "Blog unliked successfully", updatedBlog);
//     } catch (error) {
//       next(error);
//     }
//   });

// Comment on a blog post
router.post(
  "/commentblog/:id",
  Authorization,
  fetchUser,
  validateRequiredFields(["comment"]),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { comment } = req.body;
      const user_id = req.user.user_id;

      const [rows] = await pool.query(
        "SELECT * FROM blogs WHERE blog_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Blog not found");
      }

      const [insertResult] = await pool.query(
        "INSERT INTO blog_comments (blog_id, user_id, comment) VALUES (?, ?, ?)",
        [id, user_id, comment]
      );

      const newComment = {
        comment_id: insertResult.insertId,
        blog_id: id,
        user_id,
        comment,
      };

      // Create notification for blog comment
      await createBlogCommentNotification(id, user_id, comment);

      sendResponse(res, 201, true, "Comment added successfully", newComment);
    } catch (error) {
      next(error);
    }
  }
);

// Update a comment
router.put(
  "/updatecomment/:id",
  Authorization,
  fetchUser,
  validateRequiredFields(["comment"]),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { comment } = req.body;
      const user_id = req.user.user_id;

      const [rows] = await pool.query(
        "SELECT * FROM blog_comments WHERE comment_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Comment not found");
      }

      if (rows[0].user_id !== user_id) {
        return sendResponse(res, 403, false, "Unauthorized to edit this comment");
      }

      await pool.query(
        "UPDATE blog_comments SET comment = ? WHERE comment_id = ?",
        [comment, id]
      );

      const updatedComment = { ...rows[0], comment };

      sendResponse(res, 200, true, "Comment updated successfully", updatedComment);
    } catch (error) {
      next(error);
    }
  }
);

// Get a single comment by ID
router.get("/getcomment/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;

      const [rows] = await pool.query(
        `SELECT c.comment_id, c.comment, c.created_at, c.user_id, c.blog_id, u.full_name 
       FROM blog_comments c 
       JOIN user u ON c.user_id = u.user_id 
       WHERE c.comment_id = ?`,
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Comment not found");
      }

      sendResponse(res, 200, true, "Comment fetched successfully", rows[0]);
    } catch (error) {
      next(error);
    }
  });

// Get all comments for a blog post
router.get(
  "/getallcomments/:blog_id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { blog_id } = req.params;
      const currentUserId = req.user.user_id;

      const [rows] = await pool.query(
        `SELECT c.comment_id, c.comment, c.created_at, c.user_id, c.blog_id, u.full_name 
         FROM blog_comments c 
         JOIN user u ON c.user_id = u.user_id 
         WHERE c.blog_id = ? 
         ORDER BY 
           CASE WHEN c.user_id = ? THEN 0 ELSE 1 END,
           c.created_at DESC`,
        [blog_id, currentUserId]
      );

      sendResponse(res, 200, true, "All comments fetched successfully", rows);
    } catch (error) {
      next(error);
    }
  }
);

// Delete a comment
router.delete(
  "/deletecomment/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const user_id = req.user.user_id;

      const [rows] = await pool.query(
        "SELECT * FROM blog_comments WHERE comment_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Comment not found");
      }

      if (rows[0].user_id !== user_id) {
        return sendResponse(res, 403, false, "Unauthorized to delete this comment");
      }

      await pool.query("DELETE FROM blog_comments WHERE comment_id = ?", [id]);

      sendResponse(res, 200, true, "Comment deleted successfully", rows[0]);
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;
