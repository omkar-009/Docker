// const express = require("express");
// const router = express.Router();
// const pool = require("../../config/db");
// const Authorization = require("../../middleware/authorization");
// const fetchUser = require("../../middleware/fetchUser");
// const validateRequiredFields = require("../../middleware/validateRequiredFields");
// const sendResponse = require("../../utils/response");
// const { createPostLikeNotification, removePostLikeNotification, createPostCommentNotification } = require("../../utils/notificationHelper");
// const multer = require('multer');
// const path = require('path');
// const fs = require('fs');

// const validatePostFields = validateRequiredFields(["description"]);

// // Ensure upload directory exists
// const uploadDir = path.join(__dirname, '../../../uploads/posts');
// if (!fs.existsSync(uploadDir)) {
//   fs.mkdirSync(uploadDir, { recursive: true });
// }

// // Configure multer for file uploads
// const storage = multer.diskStorage({
//   destination: (req, file, cb) => {
//     cb(null, uploadDir);
//   },
//   filename: (req, file, cb) => {
//     const timestamp = Date.now();
//     const extension = path.extname(file.originalname);
//     const filename = `post_${timestamp}_${Math.random().toString(36).substring(2)}${extension}`;
//     cb(null, filename);
//   }
// });

// const upload = multer({
//   storage: storage,
//   limits: {
//     fileSize: 5 * 1024 * 1024, // 5MB limit per file
//     files: 5 // Maximum 5 files
//   },
//   fileFilter: (req, file, cb) => {
//     // Check file type
//     if (file.mimetype.startsWith('image/')) {
//       cb(null, true);
//     } else {
//       cb(new Error('Only image files are allowed'), false);
//     }
//   }
// });

// // New middleware for images
// const validateImages = (req, res, next) => {
//   if (!req.files || req.files.length === 0) {
//     return res.status(400).json({ error: "Missing required field: images" });
//   }
//   next();
// };

// // Create a new post
// router.post(
//   "/create",
//   Authorization,
//   fetchUser,
//   upload.any(),
//   validatePostFields,
//   validateImages,
//   async (req, res, next) => {
//     try {
//       let { description } = req.body; // use let if you want to modify
//       const user_id = req.user.user_id;

//       // Handle uploaded files
//       let images = null;
//       if (req.files && req.files.length > 0) {
//         const imageFilenames = req.files.map(file => file.filename);
//         images = JSON.stringify(imageFilenames);
//         console.log("Uploaded images:", imageFilenames);
//       }

//       // Get user's full name
//       const [userResult] = await pool.query(
//         "SELECT full_name FROM user WHERE user_id = ?",
//         [user_id]
//       );
//       const author_name = userResult[0]?.full_name || "Anonymous";

//       // Insert post
//       const [result] = await pool.query(
//         "INSERT INTO posts (description, images, user_id, author_name) VALUES (?, ?, ?, ?)",
//         [description, images, user_id, author_name]
//       );

//       // Fetch created post
//       const [createdPost] = await pool.query(
//         "SELECT post_id, description, likes, images, created_at, user_id, author_name FROM posts WHERE post_id = ?",
//         [result.insertId]
//       );

//       if (createdPost.length === 0) {
//         return res.status(500).json({ error: "Failed to fetch created post" });
//       }

//       const post = createdPost[0];

//       // Parse images back into array
//       if (post.images) {
//         try {
//           post.images = JSON.parse(post.images);
//         } catch (error) {
//           console.error("Error parsing images:", error);
//           post.images = null;
//         }
//       }

//       sendResponse(res, 201, true, "Post created successfully", post);
//     } catch (error) {
//       console.error("Create post error:", error);

//       // Clean up uploaded files on error
//       if (req.files) {
//         req.files.forEach(file => {
//           fs.unlink(file.path, err => {
//             if (err) console.error("Error deleting file:", err);
//           });
//         });
//       }
//       next(error);
//     }
//   }
// );

// // Get all posts
// router.get(
//   "/getallposts", 
//   Authorization, 
//   async (req, res, next) => {
//   try {
//     const [rows] = await pool.query(
//       "SELECT post_id, description, likes, images, created_at, user_id, author_name FROM posts ORDER BY created_at DESC"
//     );

//     if(rows.length === 0) {
//       return sendResponse(res, 404, false, "No posts found");
//     }

//     const posts = rows.map((post) => ({
//       ...post,
//       images: post.images ? JSON.parse(post.images) : null,
//     }));

//     sendResponse(res, 200, true, "All posts fetched successfully", posts);
//   } catch (error) {
//     next(error);
//   }
// });

// // Get all posts of specific user
// router.get(
//   "/myposts/:user_id", 
//   Authorization,
//   fetchUser, 
//   async (req, res, next) => {
//     try {
//       const userId = parseInt(req.params.user_id, 10);

//       // Check if the logged-in user matches the requested user_id
//       if (req.user.user_id !== userId) {
//         return sendResponse(res, 403, false, "Access denied. You can only access your own posts.");
//       }

//       const [rows] = await pool.query(
//         "SELECT post_id, description, likes, images, created_at, user_id,author_name FROM posts WHERE user_id = ? ORDER BY created_at DESC",
//         [userId]
//       );

//       if(rows.length === 0) {
//         return sendResponse(res, 404, false, "No posts found for this user");
//       }

//       const posts = rows.map((post) => ({
//         ...post,
//         images: post.images ? JSON.parse(post.images) : null,
//       }));

//       sendResponse(res, 200, true, "User's posts fetched successfully", posts);
//     } catch (error) {
//       next(error);
//     }
//   }
// );

// // Get a single post by ID
// router.get(
//   "/getapost/:id", 
//   Authorization, 
//   async (req, res, next) => {
//   try {
//     const { id } = req.params;

//     const [rows] = await pool.query(
//       "SELECT post_id, description, author_name, likes, images, created_at, user_id FROM posts WHERE post_id = ?",
//       [id]
//     );

//     if (rows.length === 0) {
//       return sendResponse(res, 404, false, "Post not found");
//     }

//     const post = {
//       ...rows[0],
//       images: rows[0].images ? JSON.parse(rows[0].images) : null,
//     };

//     sendResponse(res, 200, true, "Post fetched successfully", post);
//   } catch (error) {
//     next(error);
//   }
// });

// // update post
// router.put(
//   "/updateapost/:id",
//   Authorization,
//   fetchUser,
//   async (req, res, next) => {
//     try {
//       const id = parseInt(req.params.id, 10);
//       if (isNaN(id)) {
//         return sendResponse(res, 400, false, "Invalid post ID");
//       }

//       const { description, images } = req.body;
//       const user_id = req.user.user_id;

//       // Check if the post exists and belongs to the user
//       const [rows] = await pool.query(
//         "SELECT user_id FROM posts WHERE post_id = ?",
//         [id]
//       );

//       if (rows.length === 0) {
//         return sendResponse(res, 404, false, "Post not found");
//       }

//       if (rows[0].user_id !== user_id) {
//         return sendResponse(res, 403, false, "Unauthorized to edit this post");
//       }

//       // Build dynamic query for partial updates
//       const updates = [];
//       const values = [];

//       if (description !== undefined) {
//         if (typeof description !== 'string') {
//           return sendResponse(res, 400, false, "Invalid description");
//         }
//         updates.push("description = ?");
//         values.push(description);
//       }

//       if (images !== undefined) {
//         // Validate as array for consistency (optional: add more checks like URL format)
//         if (!Array.isArray(images)) {
//           return sendResponse(res, 400, false, "Images must be an array");
//         }
//         updates.push("images = ?");
//         values.push(images.length > 0 ? JSON.stringify(images) : null);
//       }

//       if (updates.length === 0) {
//         return sendResponse(res, 400, false, "No fields provided to update");
//       }

//       // Add approval_status reset only if updates are being made
//       updates.push("approval_status = 'pending'");

//       // Add post_id to values for the WHERE clause
//       values.push(id);

//       // Construct and execute the update query
//       const query = `UPDATE posts SET ${updates.join(", ")} WHERE post_id = ?`;
//       await pool.query(query, values);

//       // Fetch the updated post (include approval_status)
//       const [updatedPost] = await pool.query(
//         "SELECT post_id, author_name, description, likes, images, created_at, user_id, approval_status FROM posts WHERE post_id = ?",
//         [id]
//       );

//       sendResponse(res, 200, true, "Post updated successfully", {
//         ...updatedPost[0],
//         images: updatedPost[0].images
//           ? JSON.parse(updatedPost[0].images)
//           : null,
//       });
//     } catch (error) {
//       next(error);
//     }
//   }
// );

// // Delete a post
// router.delete(
//   "/deleteapost/:id",
//   Authorization,
//   fetchUser,
//   async (req, res, next) => {
//     try {
//       const { id } = req.params;
//       const user_id = req.user.user_id;

//       const [rows] = await pool.query(
//         "SELECT user_id FROM posts WHERE post_id = ?",
//         [id]
//       );

//       if (rows.length === 0) {
//         return sendResponse(res, 404, false, "Post not found");
//       }

//       if (rows[0].user_id !== user_id) {
//         return sendResponse(
//           res,
//           403,
//           false,
//           "Unauthorized to delete this post"
//         );
//       }

//       await pool.query("DELETE FROM posts WHERE post_id = ?", [id]);

//       sendResponse(res, 200, true, "Post deleted successfully", {
//         post_id: id,
//       });
//     } catch (error) {
//       next(error);
//     }
//   }
// );

// router.get(
//   "/getallpostswithlikestatus",
//   Authorization,
//   fetchUser,
//   async (req, res, next) => {
//     try {
//       const user_id = req.user.user_id;

//       const [rows] = await pool.query(
//         `SELECT 
//             p.post_id,
//             p.user_id,
//             p.description,
//             p.likes,
//             p.images,
//             p.created_at,
//             u.full_name AS author_full_name,
//             CASE WHEN pl.user_id IS NOT NULL THEN 1 ELSE 0 END AS user_liked
//          FROM posts p
//          LEFT JOIN user u ON p.user_id = u.user_id
//          LEFT JOIN post_likes pl 
//            ON p.post_id = pl.post_id AND pl.user_id = ?
//          ORDER BY p.created_at DESC`,
//         [user_id]
//       );

//       const posts = rows.map(post => ({
//         ...post,
//         images: post.images ? JSON.parse(post.images) : null,
//         author_name: post.author_full_name || "Anonymous",
//         user_liked: Boolean(post.user_liked)
//       }));

//       sendResponse(res, 200, true,
//         "All posts with like status fetched successfully",
//         posts
//       );
//     } catch (error) {
//       next(error);
//     }
//   }
// );

// // Like/unlike a post
// router.post(
//   "/postlike/:id",
//   Authorization,
//   fetchUser,
//   async (req, res, next) => {
//     const connection = await pool.getConnection(); // Get a connection for transaction
//     try {
//       await connection.beginTransaction(); // Start transaction

//       const { id } = req.params;
//       const user_id = req.user.user_id;

//       // Check if the post exists
//       const [postRows] = await connection.query(
//         "SELECT likes FROM posts WHERE post_id = ? FOR UPDATE", // Lock row for update
//         [id]
//       );

//       if (postRows.length === 0) {
//         await connection.rollback();
//         return sendResponse(res, 404, false, "Post not found");
//       }

//       // Check if the user has already liked the post
//       const [likeRows] = await connection.query(
//         "SELECT * FROM post_likes WHERE post_id = ? AND user_id = ?",
//         [id, user_id]
//       );

//       let action;
//       if (likeRows.length > 0) {
//         // Unlike: Delete record and decrement likes
//         await connection.query(
//           "DELETE FROM post_likes WHERE post_id = ? AND user_id = ?",
//           [id, user_id]
//         );
//         await connection.query(
//           "UPDATE posts SET likes = GREATEST(likes - 1, 0) WHERE post_id = ?",
//           [id]
//         );
//         action = "unlike";
//       } else {
//         // Like: Insert record and increment likes
//         await connection.query(
//           "INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)",
//           [id, user_id]
//         );
//         await connection.query(
//           "UPDATE posts SET likes = likes + 1 WHERE post_id = ?",
//           [id]
//         );
//         action = "like";
//       }

//       await connection.commit();
//       sendResponse(res, 200, true, `Post ${action}d successfully`, {
//         user_id,
//         post_id: id,
//         action,
//       });
//     } catch (error) {
//       await connection.rollback(); // Rollback on error
//       next(error);
//     } finally {
//       connection.release();
//     }
//   }
// );

// // Add a comment on a post
// router.post(
//   "/commentpost/:id",
//   Authorization,
//   fetchUser,
//   validateRequiredFields(["comment"]),
//   async (req, res, next) => {
//     try {
//       const { id } = req.params;
//       const { comment } = req.body;
//       const user_id = req.user.user_id;

//       const [rows] = await pool.query(
//         "SELECT post_id FROM posts WHERE post_id = ?",
//         [id]
//       );

//       if (rows.length === 0) {
//         return sendResponse(res, 404, false, "Post not found");
//       }

//       const [result] = await pool.query(
//         "INSERT INTO posts_comments (post_id, user_id, comment) VALUES (?, ?, ?)",
//         [id, user_id, comment]
//       );

//       const [createdComment] = await pool.query(
//         `SELECT c.comment_id, c.comment, c.created_at, c.user_id, c.post_id, u.full_name
//          FROM posts_comments c
//          JOIN user u ON c.user_id = u.user_id
//          WHERE c.comment_id = ?`,
//         [result.insertId]
//       );

//       sendResponse(
//         res,
//         201,
//         true,
//         "Comment added successfully",
//         createdComment[0]
//       );
//     } catch (error) {
//       next(error);
//     }
//   }
// );

// // Update a post comment
// router.put(
//   "/updatepostcomment/:id",
//   Authorization,
//   fetchUser,
//   validateRequiredFields(["comment"]),
//   async (req, res, next) => {
//     try {
//       const { id } = req.params;
//       const { comment } = req.body;
//       const user_id = req.user.user_id;

//       const [rows] = await pool.query(
//         "SELECT user_id FROM posts_comments WHERE comment_id = ?",
//         [id]
//       );

//       if (rows.length === 0) {
//         return sendResponse(res, 404, false, "Comment not found");
//       }
//       if (rows[0].user_id !== user_id) {
//         return sendResponse(
//           res,
//           403,
//           false,
//           "Unauthorized to edit this comment"
//         );
//       }

//       await pool.query(
//         "UPDATE posts_comments SET comment = ? WHERE comment_id = ?",
//         [comment, id]
//       );

//       const [updatedComment] = await pool.query(
//         `SELECT c.comment_id, c.comment, c.created_at, c.user_id, c.post_id, u.full_name
//          FROM posts_comments c
//          JOIN user u ON c.user_id = u.user_id
//          WHERE c.comment_id = ?`,
//         [id]
//       );

//       sendResponse(
//         res,
//         200,
//         true,
//         "Post comment updated successfully",
//         updatedComment[0]
//       );
//     } catch (error) {
//       next(error);
//     }
//   }
// );

// // Get single post comment
// router.get(
//   "/getpostcomment/:id",
//   Authorization,
//   fetchUser,
//   async (req, res, next) => {
//     try {
//       const { id } = req.params;

//       const [rows] = await pool.query(
//         `SELECT c.comment_id, c.comment, c.created_at, c.user_id, c.post_id, u.full_name
//        FROM posts_comments c
//        JOIN user u ON c.user_id = u.user_id
//        WHERE c.comment_id = ?`,
//         [id]
//       );

//       if (rows.length === 0) {
//         return sendResponse(res, 404, false, "Comment not found");
//       }

//       sendResponse(res, 200, true, "Comment fetched successfully", rows[0]);
//     } catch (error) {
//       next(error);
//     }
//   }
// );

// // Get all comments on a post
// router.get(
//   "/getallpostcomments/:post_id",
//   Authorization,
//   fetchUser,
//   async (req, res, next) => {
//     try {
//       const { post_id } = req.params;
//       const currentUserId = req.user.user_id;

//       const [rows] = await pool.query(
//         `SELECT c.comment_id, c.comment, c.created_at, c.user_id, c.post_id, u.full_name
//        FROM posts_comments c
//        JOIN user u ON c.user_id = u.user_id
//        WHERE c.post_id = ?
//        ORDER BY CASE WHEN c.user_id = ? THEN 0 ELSE 1 END, c.created_at DESC`,
//         [post_id, currentUserId]
//       );

//       sendResponse(
//         res,
//         200,
//         true,
//         "All comments fetched successfully",
//         rows.length ? rows : []
//       );
//     } catch (error) {
//       next(error);
//     }
//   }
// );

// // Delete a post comment
// router.delete(
//   "/deletepostcomment/:id",
//   Authorization,
//   fetchUser,
//   async (req, res, next) => {
//     try {
//       const { id } = req.params;
//       const user_id = req.user.user_id;

//       const [rows] = await pool.query(
//         "SELECT user_id FROM posts_comments WHERE comment_id = ?",
//         [id]
//       );

//       if (rows.length === 0) {
//         return sendResponse(res, 404, false, "Comment not found");
//       }
//       if (rows[0].user_id !== user_id) {
//         return sendResponse(
//           res,
//           403,
//           false,
//           "Unauthorized to delete this comment"
//         );
//       }

//       await pool.query("DELETE FROM posts_comments WHERE comment_id = ?", [id]);

//       sendResponse(res, 200, true, "Post comment deleted successfully", {
//         comment_id: id,
//       });
//     } catch (error) {
//       next(error);
//     }
//   }
// );

// module.exports = router;
const express = require("express");
const router = express.Router();
const pool = require("../../config/db");
const Authorization = require("../../middleware/authorization");
const fetchUser = require("../../middleware/fetchUser");
const validateRequiredFields = require("../../middleware/validateRequiredFields");
const sendResponse = require("../../utils/response");
const { createPostLikeNotification, removePostLikeNotification, createPostCommentNotification } = require("../../utils/notificationHelper");
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const validatePostFields = validateRequiredFields(["description"]);

// Ensure upload directory exists
const uploadDir = path.join(__dirname, '../../../uploads/posts');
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
    fileSize: 10 * 1024 * 1024, // 10MB limit per file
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

// REMOVED validateImages middleware - now images are optional

// Create a new post (FIXED - Images now optional)
router.post(
  "/create",
  Authorization,
  fetchUser,
  upload.any(), // Handle any number of files (including 0)
  validatePostFields,
  async (req, res, next) => {
    try {
      let { description, title, location } = req.body;
      const user_id = req.user.user_id;

      // Handle uploaded files (optional)
      let images = null;
      if (req.files && req.files.length > 0) {
        const imageFilenames = req.files.map(file => file.filename);
        images = JSON.stringify(imageFilenames);
        console.log("Uploaded images:", imageFilenames);
      }

      // Get user's full name
      const [userResult] = await pool.query(
        "SELECT full_name FROM user WHERE user_id = ?",
        [user_id]
      );
      const author_name = userResult[0]?.full_name || "Anonymous";

      // Insert post with optional fields
      const [result] = await pool.query(
        "INSERT INTO posts (description, title, location, images, user_id, author_name) VALUES (?, ?, ?, ?, ?, ?)",
        [description, title || null, location || null, images, user_id, author_name]
      );

      // Fetch created post
      const [createdPost] = await pool.query(
        "SELECT post_id, description, title, location, likes, images, created_at, user_id, author_name FROM posts WHERE post_id = ?",
        [result.insertId]
      );

      if (createdPost.length === 0) {
        return res.status(500).json({ error: "Failed to fetch created post" });
      }

      const post = createdPost[0];

      // Parse images back into array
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

      // Clean up uploaded files on error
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

// Get all posts
router.get(
  "/getallposts", 
  Authorization, 
  async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      "SELECT post_id, description, title, location, likes, images, created_at, user_id, author_name FROM posts ORDER BY created_at DESC"
    );

    if(rows.length === 0) {
      return sendResponse(res, 404, false, "No posts found");
    }

    const posts = rows.map((post) => ({
      ...post,
      images: post.images ? JSON.parse(post.images) : null,
    }));

    sendResponse(res, 200, true, "All posts fetched successfully", posts);
  } catch (error) {
    next(error);
  }
});

// Get all posts of specific user
router.get(
  "/myposts/:user_id", 
  Authorization,
  fetchUser, 
  async (req, res, next) => {
    try {
      const userId = parseInt(req.params.user_id, 10);

      // Check if the logged-in user matches the requested user_id
      if (req.user.user_id !== userId) {
        return sendResponse(res, 403, false, "Access denied. You can only access your own posts.");
      }

      const [rows] = await pool.query(
        `SELECT 
            p.post_id, 
            p.description, 
            p.title, 
            p.location, 
            p.likes, 
            p.images, 
            p.created_at, 
            p.user_id, 
            p.author_name,
            u.profile_picture AS author_profile_pic
         FROM posts p
         LEFT JOIN user u ON p.user_id = u.user_id
         WHERE p.user_id = ? 
         ORDER BY p.created_at DESC`,
        [userId]
      );

      if(rows.length === 0) {
        return sendResponse(res, 404, false, "No posts found for this user");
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

// Get a single post by ID
router.get(
  "/getapost/:id", 
  Authorization, 
  async (req, res, next) => {
  try {
    const { id } = req.params;

    const [rows] = await pool.query(
      "SELECT post_id, description, title, location, author_name, likes, images, created_at, user_id FROM posts WHERE post_id = ?",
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

// Get posts with like status (UPDATED to include title and location)
router.get(
  "/getallpostswithlikestatus",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const user_id = req.user.user_id;

      const [rows] = await pool.query(
        `SELECT 
            p.post_id,
            p.user_id,
            p.description,
            p.title,
            p.location,
            p.likes,
            p.images,
            p.created_at,
            u.full_name AS author_full_name,
            u.profile_picture AS author_profile_pic,
            CASE WHEN pl.user_id IS NOT NULL THEN 1 ELSE 0 END AS user_liked
         FROM posts p
         LEFT JOIN user u ON p.user_id = u.user_id
         LEFT JOIN post_likes pl 
           ON p.post_id = pl.post_id AND pl.user_id = ?
         ORDER BY p.created_at DESC`,
        [user_id]
      );

      const posts = rows.map(post => ({
        ...post,
        images: post.images ? JSON.parse(post.images) : null,
        author_name: post.author_full_name || "Anonymous",
        user_liked: Boolean(post.user_liked)
      }));

      sendResponse(res, 200, true,
        "All posts with like status fetched successfully",
        posts
      );
    } catch (error) {
      next(error);
    }
  }
);

// Update a post (description/title/location only)
router.put(
  "/updateapost/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) {
        return sendResponse(res, 400, false, "Invalid post ID");
      }

      const { description, title, location } = req.body;
      const user_id = req.user.user_id;

      // Ensure the post exists and belongs to the requesting user
      const [rows] = await pool.query(
        "SELECT user_id FROM posts WHERE post_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Post not found");
      }

      if (rows[0].user_id !== user_id) {
        return sendResponse(res, 403, false, "Unauthorized to edit this post");
      }

      // Build dynamic updates
      const updates = [];
      const values = [];

      if (description !== undefined) {
        if (typeof description !== 'string') {
          return sendResponse(res, 400, false, "Invalid description");
        }
        updates.push("description = ?");
        values.push(description);
      }

      if (title !== undefined) {
        if (title !== null && typeof title !== 'string') {
          return sendResponse(res, 400, false, "Invalid title");
        }
        updates.push("title = ?");
        values.push(title && title.trim() ? title.trim() : null);
      }

      if (location !== undefined) {
        if (location !== null && typeof location !== 'string') {
          return sendResponse(res, 400, false, "Invalid location");
        }
        updates.push("location = ?");
        values.push(location && location.trim() ? location.trim() : null);
      }

      if (updates.length === 0) {
        return sendResponse(res, 400, false, "No fields provided to update");
      }

      // Reset approval_status on update
      updates.push("approval_status = 'pending'");

      values.push(id);
      const query = `UPDATE posts SET ${updates.join(", ")} WHERE post_id = ?`;
      await pool.query(query, values);

      // Fetch updated post
      const [updatedPost] = await pool.query(
        "SELECT post_id, description, title, location, likes, images, created_at, user_id, author_name, approval_status FROM posts WHERE post_id = ?",
        [id]
      );

      return sendResponse(res, 200, true, "Post updated successfully", {
        ...updatedPost[0],
        images: updatedPost[0].images ? JSON.parse(updatedPost[0].images) : null,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Delete a post
router.delete(
  "/deleteapost/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const user_id = req.user.user_id;

      const [rows] = await pool.query(
        "SELECT user_id, images FROM posts WHERE post_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Post not found");
      }

      if (rows[0].user_id !== user_id) {
        return sendResponse(res, 403, false, "Unauthorized to delete this post");
      }

      // Attempt to remove stored images (best effort)
      try {
        if (rows[0].images) {
          const imageFiles = JSON.parse(rows[0].images);
          if (Array.isArray(imageFiles)) {
            imageFiles.forEach(filename => {
              const filePath = path.join(uploadDir, filename);
              fs.unlink(filePath, () => {});
            });
          }
        }
      } catch (_) {}

      await pool.query("DELETE FROM posts WHERE post_id = ?", [id]);

      return sendResponse(res, 200, true, "Post deleted successfully", { post_id: id });
    } catch (error) {
      next(error);
    }
  }
);

// Generate shareable link for a post
router.get(
  "/share/:id",
  Authorization,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      
      // Check if post exists
      const [rows] = await pool.query(
        "SELECT post_id, description, author_name FROM posts WHERE post_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Post not found");
      }

      const post = rows[0];
      
      // Generate share URL (you can customize this based on your app's deep linking)
      const shareUrl = `https://yourapp.com/post/${id}`;
      
      // You can also create a short URL here using a service like bit.ly
      
      sendResponse(res, 200, true, "Share link generated successfully", {
        post_id: id,
        share_url: shareUrl,
        description: post.description,
        author_name: post.author_name
      });
    } catch (error) {
      next(error);
    }
  }
);

// Rest of your existing routes remain the same...
// (update post, delete post, like/unlike, comments, etc.)

// Like/unlike a post
router.post(
  "/postlike/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      
      const { id } = req.params;
      const user_id = req.user.user_id;

      const [postRows] = await connection.query(
        "SELECT likes FROM posts WHERE post_id = ? FOR UPDATE",
        [id]
      );

      if (postRows.length === 0) {
        await connection.rollback();
        return sendResponse(res, 404, false, "Post not found");
      }

      const [likeRows] = await connection.query(
        "SELECT * FROM post_likes WHERE post_id = ? AND user_id = ?",
        [id, user_id]
      );

      let action;
      if (likeRows.length > 0) {
        await connection.query(
          "DELETE FROM post_likes WHERE post_id = ? AND user_id = ?",
          [id, user_id]
        );
        await connection.query(
          "UPDATE posts SET likes = GREATEST(likes - 1, 0) WHERE post_id = ?",
          [id]
        );
        action = "unlike";
        
        // Remove notification when unlike
        await removePostLikeNotification(id, user_id);
      } else {
        await connection.query(
          "INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)",
          [id, user_id]
        );
        await connection.query(
          "UPDATE posts SET likes = likes + 1 WHERE post_id = ?",
          [id]
        );
        action = "like";
        
        // Create notification when like
        await createPostLikeNotification(id, user_id);
      }

      await connection.commit();
      sendResponse(res, 200, true, `Post ${action}d successfully`, {
        user_id,
        post_id: id,
        action,
      });
    } catch (error) {
      await connection.rollback();
      next(error);
    } finally {
      connection.release();
    }
  }
);

// Add a comment on a post
router.post(
  "/commentpost/:id",
  Authorization,
  fetchUser,
  validateRequiredFields(["comment"]),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { comment } = req.body;
      const user_id = req.user.user_id;

      const [rows] = await pool.query(
        "SELECT post_id FROM posts WHERE post_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Post not found");
      }

      const [result] = await pool.query(
        "INSERT INTO posts_comments (post_id, user_id, comment) VALUES (?, ?, ?)",
        [id, user_id, comment]
      );

      const [createdComment] = await pool.query(
        `SELECT c.comment_id, c.comment, c.created_at, c.user_id, c.post_id, u.full_name
         FROM posts_comments c
         JOIN user u ON c.user_id = u.user_id
         WHERE c.comment_id = ?`,
        [result.insertId]
      );

      // Create notification for post comment
      await createPostCommentNotification(id, user_id, comment);

      sendResponse(
        res,
        201,
        true,
        "Comment added successfully",
        createdComment[0]
      );
    } catch (error) {
      next(error);
    }
  }
);

// Get all comments on a post
router.get(
  "/getallpostcomments/:post_id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { post_id } = req.params;
      const currentUserId = req.user.user_id;

      const [rows] = await pool.query(
        `SELECT c.comment_id, c.comment, c.created_at, c.user_id, c.post_id, u.full_name
       FROM posts_comments c
       JOIN user u ON c.user_id = u.user_id
       WHERE c.post_id = ?
       ORDER BY CASE WHEN c.user_id = ? THEN 0 ELSE 1 END, c.created_at DESC`,
        [post_id, currentUserId]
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

module.exports = router;