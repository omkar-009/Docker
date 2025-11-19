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

const uploadDir = path.join(__dirname, '../../../../uploads/blogs');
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

// create a blog
router.post(
  "/create",
  AdminAuthorization,
  fetchAdmin,
  upload.any(),
  validateBlogFields,
  async (req, res, next) => {
    try {
      const { title, description } = req.body;
      const admin_id = req.admin.admin_id;
      
      console.log('Create blog request:', {
        title: title?.substring(0, 50),
        description: description?.substring(0, 50),
        filesCount: req.files?.length || 0,
        admin_id
      });

      let images = null;
      
      // Handle uploaded files → generate full URLs
      if (req.files && req.files.length > 0) {
        const imageUrls = req.files.map(file => `${file.filename}`);
        images = JSON.stringify(imageUrls);
        console.log('Uploaded images:', imageUrls);
      }

      // Get admin's full name for author_name
      const [userResult] = await pool.query(
        "SELECT name FROM admin WHERE admin_id = ?",
        [admin_id]
      );
      
      const author_name = userResult[0]?.name || 'Anonymous';

      // Insert the blog (user_id = 0 for admin-created blogs)
      const [result] = await pool.query(
        "INSERT INTO blogs (title, description, images, user_id, author_name) VALUES (?, ?, ?, ?, ?)",
        [title, description, images, 0, author_name]
      );

      // Fetch the inserted blog
      const [rows] = await pool.query(
        "SELECT blog_id, title, description, images, author_name, created_at, approval_status FROM blogs WHERE blog_id = ?",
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

      sendResponse(res, 201, true, "Blog created successfully", blog);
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

//update blog
router.patch(
  "/update/:blog_id",
  AdminAuthorization,
  fetchAdmin,
  upload.any(),
  async (req, res, next) => {
    try {
      const blog_id = req.params.blog_id;
      const { title, description } = req.body;

      // Fetch current blog
      const [rows] = await pool.query(
        "SELECT * FROM blogs WHERE blog_id = ?",
        [blog_id]
      );

      if (rows.length === 0) {
        // Clean up any uploaded files if blog not found
        if (req.files && req.files.length > 0) {
          req.files.forEach(file => {
            fs.unlink(file.path, (err) => {
              if (err) console.error('Error deleting file:', err);
            });
          });
        }
        return res.status(404).json({ error: "Blog not found" });
      }

      const currentBlog = rows[0];

      // Prepare update fields
      const updates = [];
      const values = [];

      if (title !== undefined && title !== currentBlog.title) {
        updates.push("title = ?");
        values.push(title);
      }

      if (description !== undefined && description !== currentBlog.description) {
        updates.push("description = ?");
        values.push(description);
      }

      let images = currentBlog.images;
      let existingImages = [];
      if (currentBlog.images) {
        try {
          existingImages = JSON.parse(currentBlog.images);
        } catch (error) {
          console.error('Error parsing current images:', error);
        }
      }

      // Handle image updates only if new files are uploaded
      if (req.files && req.files.length > 0) {
        const url = req.protocol + "://" + req.get("host");
        const newImageUrls = req.files.map(file => `${file.filename}`);
        images = JSON.stringify(newImageUrls);
        updates.push("images = ?");
        values.push(images);
        console.log('Updated images:', newImageUrls);

        // Clean up old image files
        existingImages.forEach(imgUrl => {
          const filename = path.basename(imgUrl);
          const oldFilePath = path.join(uploadDir, filename);
          fs.unlink(oldFilePath, (err) => {
            if (err) console.error('Error deleting old file:', err);
          });
        });
      }

      // If no updates, return early
      if (updates.length === 0) {
        // Clean up any uploaded files if no update
        if (req.files && req.files.length > 0) {
          req.files.forEach(file => {
            fs.unlink(file.path, (err) => {
              if (err) console.error('Error deleting file:', err);
            });
          });
        }
        return sendResponse(res, 200, true, "No changes to update", currentBlog);
      }

      // Add blog_id to values for WHERE clause
      values.push(blog_id);

      // Build and execute update query
      const updateQuery = `UPDATE blogs SET ${updates.join(", ")} WHERE blog_id = ?`;
      await pool.query(updateQuery, values);

      // Fetch the updated blog
      const [updatedRows] = await pool.query(
        "SELECT blog_id, title, description, images, author_name, created_at, approval_status FROM blogs WHERE blog_id = ?",
        [blog_id]
      );

      if (updatedRows.length === 0) {
        return res.status(500).json({ error: "Failed to fetch updated blog" });
      }

      const updatedBlog = updatedRows[0];
      if (updatedBlog.images) {
        try {
          updatedBlog.images = JSON.parse(updatedBlog.images);
        } catch (error) {
          console.error('Error parsing images:', error);
          updatedBlog.images = null;
        }
      }

      sendResponse(res, 200, true, "Blog updated successfully", updatedBlog);
    } catch (error) {
      console.error("Update blog error:", error);

      // Clean up uploaded files if there was an error
      if (req.files && req.files.length > 0) {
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

// delete blog
router.delete(
  "/delete/:blog_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const blog_id = req.params.blog_id;

      // Fetch blog to get images for deletion
      const [rows] = await pool.query(
        "SELECT images FROM blogs WHERE blog_id = ?",
        [blog_id]
      );

      if (rows.length === 0) {
        return res.status(404).json({ error: "Blog not found" });
      }

      const blog = rows[0];
      let imagesToDelete = [];
      if (blog.images) {
        try {
          imagesToDelete = JSON.parse(blog.images);
        } catch (error) {
          console.error('Error parsing images for deletion:', error);
        }
      }

      // Delete the blog from the database
      await pool.query(
        "DELETE FROM blogs WHERE blog_id = ?",
        [blog_id]
      );

      // Delete associated image files
      imagesToDelete.forEach(filename => {
        const filePath = `./uploads/${filename}`; // Adjust path based on your upload configuration
        fs.unlink(filePath, (err) => {
          if (err) console.error('Error deleting file:', err);
        });
      });

      sendResponse(res, 200, true, "Blog deleted successfully");
    } catch (error) {
      console.error("Delete blog error:", error);
      next(error);
    }
  }
);

// get all blogs created by admin only
router.get(
  "/getadminblogs",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        "SELECT b.*, (SELECT COUNT(*) FROM blog_comments bc WHERE bc.blog_id = b.blog_id) as comment_count FROM blogs b WHERE b.user_id = 0 ORDER BY b.created_at DESC");

      if(rows.length === 0) {
        sendResponse(res, 400, false, "Blogs not fetched");
      }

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

// get all blogs created by users only
router.get(
  "/getuserblogs",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        "SELECT b.*, (SELECT COUNT(*) FROM blog_comments bc WHERE bc.blog_id = b.blog_id) as comment_count FROM blogs b WHERE b.user_id > 0 ORDER BY b.created_at DESC");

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

// get all blogs with pagination and search
router.get(
  "/getallblogs",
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
        searchQuery = `WHERE b.blog_id LIKE ? OR b.title LIKE ? OR b.author_name LIKE ?`;
        const likeSearch = `%${search}%`;
        queryParams.push(likeSearch, likeSearch, likeSearch);
      }

      // Count total blogs
      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM blogs b ${searchQuery}`,
        queryParams
      );

      const totalBlogs = countRows[0].total;
      const totalPages = Math.ceil(totalBlogs / limitNum) || 1;

      if (totalBlogs === 0) {
        return sendResponse(res, 200, true, "No blogs found", {
          blogs: [],
          pagination: {
            totalBlogs: 0,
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
      const orderBy = sortBy === "oldest" ? "b.blog_id ASC" : "b.blog_id DESC";

      // Fetch paginated blogs
      const [rows] = await pool.query(
        `SELECT b.*, (SELECT COUNT(*) FROM blog_comments bc WHERE bc.blog_id = b.blog_id) as comment_count 
         FROM blogs b ${searchQuery} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
        [...queryParams, limitNum, newOffset]
      );

      const blogs = rows.map((blog) => ({
        ...blog,
        images: blog.images ? JSON.parse(blog.images) : null,
      }));

      sendResponse(res, 200, true, "Blogs fetched successfully", {
        blogs,
        pagination: {
          totalBlogs,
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

// Get a single blog post by ID
router.get(
  "/getablog/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { id } = req.params;

      const [rows] = await pool.query(
        "SELECT b.blog_id, b.title, b.author_name, b.description, b.likes, b.images, b.created_at, b.user_id, (SELECT COUNT(*) FROM blog_comments bc WHERE bc.blog_id = b.blog_id) as comment_count FROM blogs b WHERE b.blog_id = ?",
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

// Get all blogs of user by ID
router.get(
  "/getallblogs/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { id } = req.params;

      const [rows] = await pool.query(
        "SELECT b.blog_id, b.title, b.author_name, b.description, b.likes, b.images, b.created_at, b.user_id, (SELECT COUNT(*) FROM blog_comments bc WHERE bc.blog_id = b.blog_id) as comment_count FROM blogs b WHERE b.user_id = ? ORDER BY b.created_at DESC",
        [id]
      );

      // Map over all rows and parse images for each
      const blogs = rows.map(row => ({
        ...row,
        images: row.images ? JSON.parse(row.images) : null,
      }));

      // If no blogs, return empty array with success (or customize message)
      if (blogs.length === 0) {
        return sendResponse(res, 200, true, "No blogs found for this user", []);
      }

      sendResponse(res, 200, true, "Blogs fetched successfully", blogs);
    } catch (error) {
      next(error);
    }
  }
);

// Approve a blog
router.post(
  "/approve/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const blog_id = req.params.id;

      // Check if blog exists
      const [blog] = await pool.query(
        "SELECT blog_id, approval_status FROM blogs WHERE blog_id = ?",
        [blog_id]
      );

      if (blog.length === 0) {
        return sendResponse(res, 404, false, "Blog not found");
      }

      if (blog[0].approval_status === 'approved') {
        return sendResponse(res, 400, false, "Blog is already approved");
      }

      // Update status to approved
      const [result] = await pool.query(
        "UPDATE blogs SET approval_status = 'approved' WHERE blog_id = ?",
        [blog_id]
      );

      if (result.affectedRows === 0) {
        return sendResponse(res, 500, false, "Failed to approve blog");
      }

      sendResponse(res, 200, true, "Blog approved successfully");
    } catch (error) {
      next(error);
    }
  }
);

// Reject a blog
router.post(
  "/reject/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const blog_id = req.params.id;

      // Check if blog exists
      const [blog] = await pool.query(
        "SELECT blog_id, approval_status FROM blogs WHERE blog_id = ?",
        [blog_id]
      );

      if (blog.length === 0) {
        return sendResponse(res, 404, false, "Blog not found");
      }

      if (blog[0].approval_status === 'rejected') {
        return sendResponse(res, 400, false, "Blog is already rejected");
      }

      // Update status to rejected
      const [result] = await pool.query(
        "UPDATE blogs SET approval_status = 'rejected' WHERE blog_id = ?",
        [blog_id]
      );

      if (result.affectedRows === 0) {
        return sendResponse(res, 500, false, "Failed to reject blog");
      }

      sendResponse(res, 200, true, "Blog rejected successfully");
    } catch (error) {
      next(error);
    }
  }
);

// Get blog likes
router.get(
  "/getbloglikes/:blog_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { blog_id } = req.params;

      const [rows] = await pool.query(
        `SELECT bl.like_id, bl.blog_id, bl.user_id, bl.created_at, u.full_name, u.email 
         FROM blog_likes bl
         LEFT JOIN user u ON bl.user_id = u.user_id
         WHERE bl.blog_id = ?
         ORDER BY bl.created_at DESC`,
        [blog_id]
      );

      sendResponse(res, 200, true, "Blog likes fetched successfully", {
        likes: rows,
      });
    } catch (error) {
      console.error("Error fetching blog likes:", error);
      next(error);
    }
  }
);

// Get blog comments
router.get(
  "/getblogcomments/:blog_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { blog_id } = req.params;

      const [rows] = await pool.query(
        `SELECT bc.comment_id, bc.comment, bc.created_at, bc.updated_at, bc.user_id, bc.blog_id, 
                u.full_name, u.email
         FROM blog_comments bc
         LEFT JOIN user u ON bc.user_id = u.user_id
         WHERE bc.blog_id = ?
         ORDER BY bc.created_at DESC`,
        [blog_id]
      );

      sendResponse(res, 200, true, "Blog comments fetched successfully", {
        comments: rows,
      });
    } catch (error) {
      console.error("Error fetching blog comments:", error);
      next(error);
    }
  }
);

// Delete a blog comment
router.delete(
  "/deletecomment/:comment_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { comment_id } = req.params;

      // Check if comment exists
      const [comment] = await pool.query(
        "SELECT comment_id FROM blog_comments WHERE comment_id = ?",
        [comment_id]
      );

      if (comment.length === 0) {
        return sendResponse(res, 404, false, "Comment not found");
      }

      // Delete the comment
      await pool.query("DELETE FROM blog_comments WHERE comment_id = ?", [
        comment_id,
      ]);

      sendResponse(res, 200, true, "Comment deleted successfully");
    } catch (error) {
      console.error("Error deleting comment:", error);
      next(error);
    }
  }
);

module.exports = router;