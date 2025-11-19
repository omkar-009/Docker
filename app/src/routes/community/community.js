const express = require("express");
const router = express.Router();
const pool = require("../../config/db");
const Authorization = require("../../middleware/authorization");
const fetchUser = require("../../middleware/fetchUser");
const validateRequiredFields = require("../../middleware/validateRequiredFields");
const sendResponse = require("../../utils/response");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const validatePostFields = validateRequiredFields(["description"]);

// Ensure upload directory exists for community pictures
const communityUploadDir = path.join(__dirname, '../../../uploads/communities');
if (!fs.existsSync(communityUploadDir)) {
  fs.mkdirSync(communityUploadDir, { recursive: true });
}

// Ensure upload directory exists for posts
const postUploadDir = path.join(__dirname, '../../../uploads/posts');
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
    fileSize: 5 * 1024 * 1024,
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
    fileSize: 5 * 1024 * 1024,
    files: 3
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

// New middleware for post images (if you want to enforce at least one image)
const validateImages = (req, res, next) => {
  if (!req.files || req.files.length === 0) {
    return res.status(400).json({ error: "Missing required field: images" });
  }
  next();
};

// Helpers
const getUserIdFromReq = (user) => {
  if (!user) return null;
  return user.user_id ?? user.userId ?? user.id ?? null;
};

const getUserNameFromReq = (user) => {
  if (!user) return null;
  return user.name ?? user.full_name ?? user.fullName ?? user.username ?? null;
};

const getUserEmailFromReq = (user) => {
  if (!user) return null;
  return user.email ?? user.user_email ?? null;
};

const getUserContactFromReq = (user) => {
  if (!user) return null;
  return user.contact_no ?? user.contact ?? user.contactNo ?? null;
};

const safeParseImages = (images) => {
  try {
    return images ? JSON.parse(images) : [];
  } catch (e) {
    // gracefully degrade to empty array if DB has invalid JSON
    return [];
  }
};

// Get all communities
router.get(
  "/getall",
  Authorization,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT 
          c.community_id, 
          c.name, 
          c.picture, 
          c.description, 
          c.created_at,
          (SELECT COUNT(*) FROM community_members cm WHERE cm.community_id = c.community_id) AS member_count,
          (SELECT COUNT(*) FROM community_posts cp WHERE cp.community_id = c.community_id) AS post_count
        FROM communities c
        ORDER BY c.created_at DESC
      `);

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "No communities found");
      }

      // Generate full URLs for community pictures
      const url = req.protocol + "://" + req.get("host");
      const communitiesWithUrls = rows.map(community => ({
        ...community,
        picture: community.picture ? `${url}/uploads/communities/${community.picture}` : null
      }));

      sendResponse(res, 200, true, "All communities fetched successfully", communitiesWithUrls);
    } catch (error) {
      next(error);
    }
  }
);

// Join a community
router.post(
  "/join/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const user = req.user;

      console.log('Join - Community ID:', id);
      console.log('Join - User from token:', user);

      const user_id = getUserIdFromReq(user);
      let name = getUserNameFromReq(user);
      let email = getUserEmailFromReq(user);
      let contact_no = getUserContactFromReq(user);

      console.log('Join - Extracted user data:', { user_id, name, email, contact_no });
      console.log('Join - Full user object:', user);

      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      // Validate required fields
      if (!name) {
        console.log('Join - Warning: name is null/undefined, using fallback');
        name = 'Anonymous User';
      }
      if (!email) {
        console.log('Join - Warning: email is null/undefined, using fallback');
        email = 'no-email@example.com';
      }
      if (!contact_no) {
        console.log('Join - Warning: contact_no is null/undefined, using fallback');
        contact_no = '0000000000';
      }

      // Check if community exists
      const [communityRows] = await pool.query(
        "SELECT * FROM communities WHERE community_id = ?", 
        [id]
      );
      console.log('Join - Community exists:', communityRows.length > 0);
      if (communityRows.length === 0)
        return sendResponse(res, 404, false, "Community not found");

      // Check if already a member
      const [existing] = await pool.query(
        "SELECT * FROM community_members WHERE community_id = ? AND user_id = ?",
        [id, user_id]
      );
      console.log('Join - Already a member:', existing.length > 0);
      if (existing.length > 0)
        return sendResponse(res, 400, false, "Already a member of this community");

      // Insert member record with all user info
      console.log('Join - Inserting member record...');
      await pool.query(
        `INSERT INTO community_members 
         (community_id, user_id, user_name, user_email, contact_no, joined_at)
         VALUES (?, ?, ?, ?, ?, NOW())`,
        [id, user_id, name, email, contact_no]
      );

      // Increment community member count safely
      console.log('Join - Updating community member count...');
      await pool.query(
        `UPDATE communities 
         SET community_members = community_members + 1 
         WHERE community_id = ?`,
        [id]
      );

      console.log('Join - Success! User joined community');
      sendResponse(res, 200, true, "Joined community successfully", {
        community_id: id,
        user_id,
        name,
        email,
        contact_no
      });
    } catch (error) {
      console.error('Join - Error:', error);
      next(error);
    }
  }
);

// Request to join a community (instead of direct join)
router.post(
  "/request/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const user = req.user;

      console.log('Join Request - Community ID:', id);
      console.log('Join Request - User from token:', user);

      const user_id = getUserIdFromReq(user);
      let name = getUserNameFromReq(user);
      let email = getUserEmailFromReq(user);
      let contact_no = getUserContactFromReq(user);

      console.log('Join Request - Extracted user data:', { user_id, name, email, contact_no });

      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      // Validate required fields
      if (!name) {
        console.log('Join Request - Warning: name is null/undefined, using fallback');
        name = 'Anonymous User';
      }
      if (!email) {
        console.log('Join Request - Warning: email is null/undefined, using fallback');
        email = 'no-email@example.com';
      }
      if (!contact_no) {
        console.log('Join Request - Warning: contact_no is null/undefined, using fallback');
        contact_no = '0000000000';
      }

      // Check if community exists
      const [communityRows] = await pool.query(
        "SELECT * FROM communities WHERE community_id = ?", 
        [id]
      );
      console.log('Join Request - Community exists:', communityRows.length > 0);
      if (communityRows.length === 0)
        return sendResponse(res, 404, false, "Community not found");

      // Check if already a member
      const [existing] = await pool.query(
        "SELECT * FROM community_members WHERE community_id = ? AND user_id = ?",
        [id, user_id]
      );
      console.log('Join Request - Already a member:', existing.length > 0);
      if (existing.length > 0)
        return sendResponse(res, 400, false, "Already a member of this community");

      // Check if already has a pending request
      const [existingRequest] = await pool.query(
        "SELECT * FROM community_join_requests WHERE community_id = ? AND user_id = ? AND status = 'pending'",
        [id, user_id]
      );
      console.log('Join Request - Already has pending request:', existingRequest.length > 0);
      if (existingRequest.length > 0)
        return sendResponse(res, 400, false, "You already have a pending request for this community");

      // Insert join request
      console.log('Join Request - Inserting request record...');
      await pool.query(
        `INSERT INTO community_join_requests 
         (community_id, user_id, user_name, user_email, contact_no, status)
         VALUES (?, ?, ?, ?, ?, 'pending')`,
        [id, user_id, name, email, contact_no]
      );

      console.log('Join Request - Success! Request submitted');
      sendResponse(res, 200, true, "Join request submitted successfully. Admin will review your request.", {
        community_id: id,
        user_id,
        name,
        email,
        contact_no,
        status: 'pending'
      });
    } catch (error) {
      console.error('Join Request - Error:', error);
      next(error);
    }
  }
);

// Get user's join requests
router.get(
  "/myrequests",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const user_id = getUserIdFromReq(req.user);
      
      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      const [rows] = await pool.query(
        `SELECT 
          cjr.request_id,
          cjr.community_id,
          cjr.status,
          cjr.requested_at,
          cjr.processed_at,
          cjr.notes,
          c.name as community_name,
          c.picture as community_picture,
          c.description as community_description
         FROM community_join_requests cjr
         JOIN communities c ON cjr.community_id = c.community_id
         WHERE cjr.user_id = ?
         ORDER BY cjr.requested_at DESC`,
        [user_id]
      );

      sendResponse(res, 200, true, "Join requests fetched successfully", rows);
    } catch (error) {
      console.error('My Requests - Error:', error);
      next(error);
    }
  }
);

// Leave a community
router.post(
  "/leave/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const user_id = getUserIdFromReq(req.user);

      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      // Check if user is actually a member of the community
      const [member] = await pool.query(
        "SELECT * FROM community_members WHERE community_id = ? AND user_id = ?",
        [id, user_id]
      );

      if (member.length === 0) {
        return sendResponse(res, 400, false, "You are not a member of this community");
      }

      // Remove user from community
      await pool.query(
        "DELETE FROM community_members WHERE community_id = ? AND user_id = ?",
        [id, user_id]
      );

      // Decrease member count safely (not going below 0)
      await pool.query(
        "UPDATE communities SET community_members = GREATEST(community_members - 1, 0) WHERE community_id = ?",
        [id]
      );

      sendResponse(res, 200, true, "Left community successfully", {
        community_id: id,
        user_id,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get all members of a community
router.get(
  "/members/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;

      const [rows] = await pool.query(
        `SELECT 
          cm.community_id,
          cm.member_id,
          cm.joined_at,
          cm.user_id,
          cm.user_name,
          cm.user_email,
          cm.contact_no,
          cm.role
         FROM community_members cm
         WHERE cm.community_id = ?
         ORDER BY cm.joined_at ASC`,
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "No members found in this community");
      }

      sendResponse(res, 200, true, "Members fetched successfully", rows);
    } catch (error) {
      next(error);
    }
  }
);

// Get user joined communities
router.get(
  "/mycommunities",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const user_id = getUserIdFromReq(req.user);
      console.log('MyCommunities - User from token:', req.user);
      console.log('MyCommunities - Extracted user_id:', user_id);
      
      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      // Debug: Check if user exists in user table
      const [userCheck] = await pool.query("SELECT user_id FROM user WHERE user_id = ?", [user_id]);
      console.log('MyCommunities - User exists in user table:', userCheck.length > 0);

      // Debug: Check what communities user is member of
      const [memberCheck] = await pool.query("SELECT community_id FROM community_members WHERE user_id = ?", [user_id]);
      console.log('MyCommunities - User is member of communities:', memberCheck.map(m => m.community_id));

      // First, get communities where user is a direct member
      const [memberRows] = await pool.query(
        `SELECT 
          c.community_id, 
          c.name, 
          c.picture, 
          c.description,
          c.guidlines, 
          c.created_at,
          (SELECT COUNT(*) FROM community_members cm2 WHERE cm2.community_id = c.community_id) AS member_count,
          (SELECT COUNT(*) FROM community_posts cp WHERE cp.community_id = c.community_id) AS post_count
         FROM communities c
         JOIN community_members cm ON c.community_id = cm.community_id
         WHERE cm.user_id = ?`,
        [user_id]
      );

      // Then, get communities where user has approved join requests but isn't in members table yet
      const [approvedRows] = await pool.query(
        `SELECT 
          c.community_id, 
          c.name, 
          c.picture, 
          c.description,
          c.guidlines, 
          c.created_at,
          (SELECT COUNT(*) FROM community_members cm2 WHERE cm2.community_id = c.community_id) AS member_count,
          (SELECT COUNT(*) FROM community_posts cp WHERE cp.community_id = c.community_id) AS post_count
         FROM communities c
         JOIN community_join_requests cjr ON c.community_id = cjr.community_id
         WHERE cjr.user_id = ? AND cjr.status = 'approved'
         AND c.community_id NOT IN (SELECT community_id FROM community_members WHERE user_id = ?)`,
        [user_id, user_id]
      );

      // Combine both results
      const rows = [...memberRows, ...approvedRows];

      console.log('MyCommunities - Query result:', rows.length, 'communities found');

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "You haven't joined any communities yet");
      }

      // Generate full URLs for community pictures
      const url = req.protocol + "://" + req.get("host");
      const communitiesWithUrls = rows.map(community => ({
        ...community,
        picture: community.picture ? `${url}/uploads/communities/${community.picture}` : null
      }));

      sendResponse(res, 200, true, "User's communities fetched successfully", communitiesWithUrls);
    } catch (error) {
      console.error('MyCommunities - Error:', error);
      next(error);
    }
  }
);

// Debug endpoint to check user and community data
router.get(
  "/debug",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const user_id = getUserIdFromReq(req.user);
      
      // Get all users
      const [users] = await pool.query("SELECT user_id, name, email FROM user LIMIT 10");
      
      // Get all communities
      const [communities] = await pool.query("SELECT community_id, name FROM communities");
      
      // Get all community members
      const [members] = await pool.query("SELECT community_id, user_id, user_name FROM community_members");
      
      res.json({
        success: true,
        data: {
          current_user_id: user_id,
          users: users,
          communities: communities,
          members: members
        }
      });
    } catch (error) {
      next(error);
    }
  }
);

// Fix membership issue - migrate approved requests to actual membership
router.post(
  "/fix-membership",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      
      const user_id = getUserIdFromReq(req.user);
      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      // Find approved join requests that haven't been migrated to membership
      const [approvedRequests] = await connection.query(
        `SELECT * FROM community_join_requests 
         WHERE user_id = ? AND status = 'approved'
         AND community_id NOT IN (
           SELECT community_id FROM community_members WHERE user_id = ?
         )`,
        [user_id, user_id]
      );

      if (approvedRequests.length === 0) {
        await connection.rollback();
        return sendResponse(res, 200, true, "No membership issues found", []);
      }

      const migratedCommunities = [];

      // Migrate each approved request to actual membership
      for (const request of approvedRequests) {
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

        // Update community member count
        await connection.query(
          `UPDATE communities 
           SET community_members = (
             SELECT COUNT(*) FROM community_members WHERE community_id = ?
           )
           WHERE community_id = ?`,
          [request.community_id, request.community_id]
        );

        migratedCommunities.push({
          community_id: request.community_id,
          community_name: request.community_name || 'Unknown'
        });
      }

      await connection.commit();

      sendResponse(res, 200, true, 
        `Successfully migrated ${migratedCommunities.length} approved requests to membership`, 
        migratedCommunities
      );
    } catch (error) {
      await connection.rollback();
      next(error);
    } finally {
      connection.release();
    }
  }
);

// Create a new community post
router.post(
  "/post/create/:community_id",
  Authorization,
  fetchUser,
  postUpload.array('images', 3),
 // Accept any files
  // validateImages, // Uncomment to enforce at least one image
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const { description, images: bodyImages } = req.body; // Rename to avoid conflict
      const { community_id } = req.params;
      const user_id = getUserIdFromReq(req.user);
      const author_name = getUserNameFromReq(req.user) || "Anonymous";

      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");
      if (!description || !community_id)
        return sendResponse(res, 400, false, "Description and community_id are required");

      // Check if community exists
      const [communityRows] = await pool.query(
        "SELECT * FROM communities WHERE community_id = ?",
        [community_id]
      );
      if (communityRows.length === 0)
        return sendResponse(res, 404, false, "Community not found");

      // Check membership
      const [membershipRows] = await pool.query(
        "SELECT * FROM community_members WHERE community_id = ? AND user_id = ?",
        [community_id, user_id]
      );
      if (membershipRows.length === 0)
        return sendResponse(res, 403, false, "You must be a member to post");

      let imageData = null;
      
      console.log('Create post request:', {
        description: description?.substring(0, 50),
        filesCount: req.files?.length || 0,
        bodyImages: bodyImages ? (Array.isArray(bodyImages) ? bodyImages.length : 1) : 0,
        user_id
      });

      // Handle uploaded files → generate full URLs (primary, like blog)
      if (req.files && req.files.length > 0) {
        const url = req.protocol + "://" + req.get("host");
        const imageUrls = req.files.map(file => `${url}/uploads/posts/${file.filename}`);
        imageData = JSON.stringify(imageUrls);
        console.log('Uploaded images:', imageUrls);
      } else if (bodyImages) {
        // Fallback: Handle body-provided images (URLs array/string)
        if (typeof bodyImages === "string") {
          try {
            const parsed = JSON.parse(bodyImages);
            if (Array.isArray(parsed)) imageData = JSON.stringify(parsed);
            else imageData = JSON.stringify([bodyImages]);
          } catch {
            imageData = JSON.stringify(bodyImages.split(",").map((img) => img.trim()));
          }
        } else if (Array.isArray(bodyImages)) {
          imageData = JSON.stringify(bodyImages);
        }
      }

      await connection.beginTransaction();

      // Insert the post
      const [result] = await connection.query(
        `INSERT INTO community_posts 
         (community_id, user_id, author_name, description, images)
         VALUES (?, ?, ?, ?, ?)`,
        [community_id, user_id, author_name, description, imageData]
      );

      // Increment community post count
      await connection.query(
        "UPDATE communities SET post_count = post_count + 1 WHERE community_id = ?",
        [community_id]
      );

      await connection.commit();

      const [createdPost] = await pool.query(
        `SELECT * FROM community_posts WHERE post_id = ?`,
        [result.insertId]
      );

      if (createdPost.length === 0) {
        return sendResponse(res, 500, false, "Failed to fetch created post");
      }

      const post = createdPost[0];
      post.images = safeParseImages(post.images); // Already safe, but ensures array

      sendResponse(res, 201, true, "Post created successfully", post);
    } catch (error) {
      try { await connection.rollback(); } catch (e) { /* ignore */ }
      
      // Clean up uploaded files if there was an error (like blog)
      if (req.files) {
        req.files.forEach(file => {
          fs.unlink(file.path, (err) => {
            if (err) console.error('Error deleting file:', err);
          });
        });
      }
      
      console.error("Create post error:", error);
      next(error);
    } finally {
      connection.release();
    }
  }
);
// Get all community posts where user is member
router.get(
  "/posts/:community_id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const user_id = getUserIdFromReq(req.user);
      const { community_id } = req.params;

      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      // Base query and params
      let query = `
        SELECT 
          p.*, 
          u.profile_picture as author_profile_pic,
          (SELECT COUNT(*) FROM community_posts_comments c WHERE c.post_id = p.post_id) AS comment_count,
          (SELECT COUNT(*) FROM community_post_likes l WHERE l.post_id = p.post_id) AS like_count,
          (SELECT COUNT(*) > 0 FROM community_post_likes l WHERE l.post_id = p.post_id AND l.user_id = ?) AS user_liked,
          com.name AS community_name,
          com.picture AS community_picture
        FROM community_posts p
        INNER JOIN community_members m ON p.community_id = m.community_id
        INNER JOIN communities com ON p.community_id = com.community_id
        LEFT JOIN user u ON p.user_id = u.user_id
        WHERE m.user_id = ?
      `;
      const params = [user_id, user_id];

      // If community_id param is provided
      if (community_id) {
        query += ` AND p.community_id = ?`;
        params.push(community_id);

        // Check membership before fetching posts
        const [membership] = await pool.query(
          `SELECT * FROM community_members WHERE community_id = ? AND user_id = ?`,
          [community_id, user_id]
        );
        if (membership.length === 0)
          return sendResponse(res, 403, false, "You are not a member of this community");
      }

      query += ` ORDER BY p.created_at DESC`;

      const [rows] = await pool.query(query, params);

      if (rows.length === 0)
        return sendResponse(res, 404, false, "No posts found for this community");

      // Format and parse images safely
      const formattedPosts = rows.map((post) => ({
        ...post,
        images: safeParseImages(post.images),
      }));

      sendResponse(
        res,
        200,
        true,
        community_id
          ? "Community posts fetched successfully"
          : "All community posts fetched successfully",
        formattedPosts
      );
    } catch (error) {
      next(error);
    }
  }
);

// Get all posts of a specific user
router.get(
  "/myposts/:id", 
  Authorization, 
  async (req, res, next) => {
    try {
      const { id } = req.params;

      const [rows] = await pool.query(
        `SELECT 
          p.*,
          (SELECT COUNT(*) FROM community_posts_comments c WHERE c.post_id = p.post_id) AS comment_count
        FROM community_posts p WHERE p.user_id = ?
        ORDER BY p.created_at DESC`,
        [id]
      );

      if (rows.length === 0)
        return sendResponse(res, 404, false, "No posts found for this user");

      const posts = rows.map((p) => ({ ...p, images: safeParseImages(p.images) }));

      sendResponse(res, 200, true, "User's community posts fetched successfully", posts);
    } catch (error) {
      next(error);
    }
  }
);

// Get a single community post by ID
router.get(
  "/getpost/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const user_id = getUserIdFromReq(req.user);

      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      // Fetch post with community info
      const [rows] = await pool.query(
        `SELECT 
          p.*, 
          com.name AS community_name,
          com.picture AS community_picture,
          (SELECT COUNT(*) FROM community_posts_comments c WHERE c.post_id = p.post_id) AS comment_count,
          (SELECT COUNT(*) FROM community_post_likes l WHERE l.post_id = p.post_id) AS like_count
        FROM community_posts p
        INNER JOIN communities com ON p.community_id = com.community_id
        WHERE p.post_id = ?`,
        [id]
      );

      if (rows.length === 0)
        return sendResponse(res, 404, false, "Post not found");

      const post = rows[0];

      // Check if the user is a member of that community
      const [membership] = await pool.query(
        `SELECT * FROM community_members WHERE community_id = ? AND user_id = ?`,
        [post.community_id, user_id]
      );

      if (membership.length === 0)
        return sendResponse(res, 403, false, "You are not a member of this community");

      // Parse images safely
      post.images = safeParseImages(post.images);

      sendResponse(res, 200, true, "Post fetched successfully", post);
    } catch (error) {
      next(error);
    }
  }
);

// Like or Unlike a Post
router.post(
  "/post/like/:id", 
  Authorization, 
  fetchUser, 
  async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const { id } = req.params;
      const user_id = getUserIdFromReq(req.user);
      const author_name = getUserNameFromReq(req.user) || "Anonymous";
      if (!user_id) {
        return sendResponse(res, 401, false, "Unauthorized");
      }

      await connection.beginTransaction();

      const [postRows] = await connection.query(
        "SELECT likes FROM community_posts WHERE post_id = ? FOR UPDATE",
        [id]
      );
      if (postRows.length === 0) {
        await connection.rollback();
        return sendResponse(res, 404, false, "Post not found");
      }

      const [likeRows] = await connection.query(
        "SELECT * FROM community_post_likes WHERE post_id = ? AND user_id = ?",
        [id, user_id]
      );

      let action;
      if (likeRows.length > 0) {
        await connection.query(
          "DELETE FROM community_post_likes WHERE post_id = ? AND user_id = ?",
          [id, user_id]
        );
        await connection.query(
          "UPDATE community_posts SET likes = GREATEST(likes - 1, 0) WHERE post_id = ?",
          [id]
        );
        action = "unliked";
      } else {
        await connection.query(
          "INSERT INTO community_post_likes (post_id, user_id) VALUES (?, ?)",
          [id, user_id]
        );
        await connection.query(
          "UPDATE community_posts SET likes = likes + 1 WHERE post_id = ?",
          [id]
        );
        action = "liked";
      }

      await connection.commit();
      sendResponse(res, 200, true, `Post ${action} successfully`, { post_id: id, user_id, action });
    } catch (error) {
      try { await connection.rollback(); } catch (e) { /* ignore */ }
      next(error);
    } finally {
      connection.release();
    }
  }
);

// Add a Comment on a Post
router.post(
  "/comment/:id",
  Authorization,
  fetchUser,
  validateRequiredFields(["comment"]),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { comment } = req.body;
      const user_id = getUserIdFromReq(req.user);
      const user_name = getUserNameFromReq(req.user);

      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      // Ensure post exists
      const [postRows] = await pool.query(
        "SELECT post_id FROM community_posts WHERE post_id = ?",
        [id]
      );
      if (postRows.length === 0)
        return sendResponse(res, 404, false, "Post not found");

      // Insert comment into DB
      const [result] = await pool.query(
        `INSERT INTO community_posts_comments 
         (post_id, user_id, user_name, comment) 
         VALUES (?, ?, ?, ?)`,
        [id, user_id, user_name, comment]
      );

      const [createdComment] = await pool.query(
        `SELECT 
           c.*
         FROM community_posts_comments c
         
         WHERE c.comment_id = ?`,
        [result.insertId]
      );

      sendResponse(res, 201, true, "Comment added successfully", createdComment[0]);
    } catch (error) {
      next(error);
    }
  }
);

// Update a Comment
router.put(
  "/comment/:id",
  Authorization,
  fetchUser,
  validateRequiredFields(["comment"]),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { comment } = req.body;
      const user_id = getUserIdFromReq(req.user);

      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      // Check if comment exists and belongs to user
      const [commentRows] = await pool.query(
        "SELECT * FROM community_posts_comments WHERE comment_id = ? AND user_id = ?",
        [id, user_id]
      );

      if (commentRows.length === 0)
        return sendResponse(res, 403, false, "You are not authorized to edit this comment");

      // Update the comment
      await pool.query(
        "UPDATE community_posts_comments SET comment = ?, updated_at = CURRENT_TIMESTAMP WHERE comment_id = ?",
        [comment, id]
      );

      // Fetch updated comment with author name
      const [updatedComment] = await pool.query(
        `SELECT c.*, u.name AS author_name 
         FROM community_posts_comments c
         LEFT JOIN user u ON c.user_id = u.user_id
         WHERE c.comment_id = ?`,
        [id]
      );

      sendResponse(res, 200, true, "Comment updated successfully", updatedComment[0]);
    } catch (error) {
      next(error);
    }
  }
);

// Delete a Comment
router.delete(
  "/comment/:id", 
  Authorization, 
  fetchUser, 
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const user_id = getUserIdFromReq(req.user);

      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      // Check if comment exists and belongs to user
      const [commentRows] = await pool.query(
        "SELECT * FROM community_posts_comments WHERE comment_id = ? AND user_id = ?",
        [id, user_id]
      );

      if (commentRows.length === 0)
        return sendResponse(res, 403, false, "You are not authorized to delete this comment");

      // Delete the comment
      await pool.query("DELETE FROM community_posts_comments WHERE comment_id = ?", [id]);

      sendResponse(res, 200, true, "Comment deleted successfully", { comment_id: id });
    } catch (error) {
      next(error);
    }
  }
);

// Get all comments for a post
router.get(
  "/comments/:post_id", 
  Authorization, 
  async (req, res, next) => {
    try {
      const { post_id } = req.params;

      const [rows] = await pool.query(
        `SELECT c.*, u.full_name AS user_name, u.profile_picture AS user_profile_pic 
        FROM community_posts_comments c
        LEFT JOIN user u ON c.user_id = u.user_id
        WHERE c.post_id = ?
        ORDER BY c.created_at DESC`,
        [post_id]
      );

      sendResponse(res, 200, true, "All comments fetched successfully", rows);
    } catch (error) {
      next(error);
    }
  }
);

// Delete a Post
router.delete(
  "/delete/:id", 
  Authorization, 
  fetchUser, 
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const { id } = req.params;
      const user_id = getUserIdFromReq(req.user);
      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      await connection.beginTransaction();

      const [rows] = await connection.query(
        "SELECT community_id, user_id FROM community_posts WHERE post_id = ? FOR UPDATE",
        [id]
      );
      if (rows.length === 0) {
        await connection.rollback();
        return sendResponse(res, 404, false, "Post not found");
      }

      if (rows[0].user_id !== user_id) {
        await connection.rollback();
        return sendResponse(res, 403, false, "Unauthorized to delete this post");
      }

      await connection.query("DELETE FROM community_posts WHERE post_id = ?", [id]);
      await connection.query(
        "UPDATE communities SET post_count = GREATEST(post_count - 1, 0) WHERE community_id = ?",
        [rows[0].community_id]
      );

      await connection.commit();

      sendResponse(res, 200, true, "Post deleted successfully");
    } catch (error) {
      try { await connection.rollback(); } catch (e) { /* ignore */ }
      next(error);
    } finally {
      connection.release();
    }
  }
);

// Get join requests for a community (Admin only)
router.get(
  "/requests/:communityId",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const { communityId } = req.params;
      const user_id = getUserIdFromReq(req.user);
      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      // Check if user is admin of this community
      const [adminCheck] = await connection.query(
        `SELECT role FROM community_members 
         WHERE community_id = ? AND user_id = ? AND role = 'admin'`,
        [communityId, user_id]
      );

      if (adminCheck.length === 0) {
        return sendResponse(res, 403, false, "Admin access required");
      }

      // Get pending join requests
      const [requests] = await connection.query(
        `SELECT request_id, user_id, user_name, user_email, contact_no, requested_at
         FROM community_join_requests 
         WHERE community_id = ? AND status = 'pending'
         ORDER BY requested_at DESC`,
        [communityId]
      );

      sendResponse(res, 200, true, "Join requests fetched successfully", requests);
    } catch (error) {
      next(error);
    } finally {
      connection.release();
    }
  }
);

// Approve join request
router.put(
  "/requests/:requestId/approve",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      
      const { requestId } = req.params;
      const user_id = getUserIdFromReq(req.user);
      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      // Get request details
      const [requestRows] = await connection.query(
        `SELECT cjr.*, c.name AS community_name 
         FROM community_join_requests cjr
         JOIN communities c ON cjr.community_id = c.community_id
         WHERE cjr.request_id = ?`,
        [requestId]
      );

      if (requestRows.length === 0) {
        await connection.rollback();
        return sendResponse(res, 404, false, "Request not found");
      }

      const request = requestRows[0];

      // Check if user is admin of this community
      const [adminCheck] = await connection.query(
        `SELECT role FROM community_members 
         WHERE community_id = ? AND user_id = ? AND role = 'admin'`,
        [request.community_id, user_id]
      );

      if (adminCheck.length === 0) {
        await connection.rollback();
        return sendResponse(res, 403, false, "Admin access required");
      }

      // Add user to community members
      await connection.query(
        `INSERT INTO community_members 
         (community_id, user_id, user_name, user_email, contact_no, role)
         VALUES (?, ?, ?, ?, ?, 'user')
         ON DUPLICATE KEY UPDATE 
         user_name = VALUES(user_name),
         user_email = VALUES(user_email),
         contact_no = VALUES(contact_no)`,
        [
          request.community_id,
          request.user_id,
          request.user_name,
          request.user_email,
          request.contact_no || "0000000000"
        ]
      );

      // Update request status
      await connection.query(
        `UPDATE community_join_requests 
         SET status = 'approved', processed_at = NOW(), processed_by = NULL 
         WHERE request_id = ?`,
        [requestId]
      );

      // Update community member count
      await connection.query(
        `UPDATE communities 
         SET community_members = (
           SELECT COUNT(*) FROM community_members WHERE community_id = ?
         )
         WHERE community_id = ?`,
        [request.community_id, request.community_id]
      );

      await connection.commit();
      sendResponse(res, 200, true, "Request approved successfully");
    } catch (error) {
      await connection.rollback();
      next(error);
    } finally {
      connection.release();
    }
  }
);

// Reject join request
router.put(
  "/requests/:requestId/reject",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const { requestId } = req.params;
      const user_id = getUserIdFromReq(req.user);
      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      // Get request details
      const [requestRows] = await connection.query(
        `SELECT * FROM community_join_requests WHERE request_id = ?`,
        [requestId]
      );

      if (requestRows.length === 0) {
        return sendResponse(res, 404, false, "Request not found");
      }

      const request = requestRows[0];

      // Check if user is admin of this community
      const [adminCheck] = await connection.query(
        `SELECT role FROM community_members 
         WHERE community_id = ? AND user_id = ? AND role = 'admin'`,
        [request.community_id, user_id]
      );

      if (adminCheck.length === 0) {
        return sendResponse(res, 403, false, "Admin access required");
      }

      // Update request status
      await connection.query(
        `UPDATE community_join_requests 
         SET status = 'rejected', processed_at = NOW(), processed_by = NULL 
         WHERE request_id = ?`,
        [requestId]
      );

      sendResponse(res, 200, true, "Request rejected successfully");
    } catch (error) {
      next(error);
    } finally {
      connection.release();
    }
  }
);

// Remove member from community
router.delete(
  "/members/:communityId/:memberId",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const { communityId, memberId } = req.params;
      const user_id = getUserIdFromReq(req.user);
      if (!user_id) return sendResponse(res, 401, false, "Unauthorized");

      // Check if user is admin of this community
      const [adminCheck] = await connection.query(
        `SELECT role FROM community_members 
         WHERE community_id = ? AND user_id = ? AND role = 'admin'`,
        [communityId, user_id]
      );

      if (adminCheck.length === 0) {
        return sendResponse(res, 403, false, "Admin access required");
      }

      // Check if member exists
      const [memberCheck] = await connection.query(
        `SELECT * FROM community_members 
         WHERE community_id = ? AND user_id = ?`,
        [communityId, memberId]
      );

      if (memberCheck.length === 0) {
        return sendResponse(res, 404, false, "Member not found");
      }

      // Don't allow removing other admins
      if (memberCheck[0].role === 'admin' && memberCheck[0].user_id !== user_id) {
        return sendResponse(res, 403, false, "Cannot remove other admins");
      }

      // Remove member
      await connection.query(
        `DELETE FROM community_members 
         WHERE community_id = ? AND user_id = ?`,
        [communityId, memberId]
      );

      // Update community member count
      await connection.query(
        `UPDATE communities 
         SET community_members = (
           SELECT COUNT(*) FROM community_members WHERE community_id = ?
         )
         WHERE community_id = ?`,
        [communityId, communityId]
      );

      sendResponse(res, 200, true, "Member removed successfully");
    } catch (error) {
      next(error);
    } finally {
      connection.release();
    }
  }
);

// Add member manually
router.post(
  "/members/:communityId",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const { communityId } = req.params;
      const { user_id: newMemberId } = req.body;
      const admin_user_id = getUserIdFromReq(req.user);
      if (!admin_user_id) return sendResponse(res, 401, false, "Unauthorized");

      if (!newMemberId) {
        return sendResponse(res, 400, false, "User ID is required");
      }

      // Check if user is admin of this community
      const [adminCheck] = await connection.query(
        `SELECT role FROM community_members 
         WHERE community_id = ? AND user_id = ? AND role = 'admin'`,
        [communityId, admin_user_id]
      );

      if (adminCheck.length === 0) {
        return sendResponse(res, 403, false, "Admin access required");
      }

      // Check if user exists
      const [userCheck] = await connection.query(
        `SELECT user_id, name, email FROM users WHERE user_id = ?`,
        [newMemberId]
      );

      if (userCheck.length === 0) {
        return sendResponse(res, 404, false, "User not found");
      }

      const user = userCheck[0];

      // Check if user is already a member
      const [memberCheck] = await connection.query(
        `SELECT * FROM community_members 
         WHERE community_id = ? AND user_id = ?`,
        [communityId, newMemberId]
      );

      if (memberCheck.length > 0) {
        return sendResponse(res, 400, false, "User is already a member");
      }

      // Add member
      await connection.query(
        `INSERT INTO community_members 
         (community_id, user_id, user_name, user_email, contact_no, role)
         VALUES (?, ?, ?, ?, ?, 'user')`,
        [
          communityId,
          newMemberId,
          user.name || user.email.split('@')[0],
          user.email,
          "0000000000"
        ]
      );

      // Update community member count
      await connection.query(
        `UPDATE communities 
         SET community_members = (
           SELECT COUNT(*) FROM community_members WHERE community_id = ?
         )
         WHERE community_id = ?`,
        [communityId, communityId]
      );

      sendResponse(res, 200, true, "Member added successfully");
    } catch (error) {
      next(error);
    } finally {
      connection.release();
    }
  }
);

// Search blood group
router.post(
  "/search/:bloodgroup", 
  Authorization, 
  async (req, res) => {
  try {
    let { page = 1 } = req.query;
    const { bloodgroup } = req.params;

    if (!bloodgroup) {
      return res.status(400).json({ message: "Blood group is required" });
    }

    const limitNum = 10;
    let pageNum = Number(page) || 1;
    const offset = (pageNum - 1) * limitNum;

    // Get total count
    const [countResult] = await pool.query(
      `SELECT COUNT(*) AS total FROM user WHERE blood_group LIKE ?`,
      [`%${bloodgroup}%`]
    );
    const totalCount = countResult[0].total;
    const totalPages = Math.ceil(totalCount / limitNum) || 1;

    if (pageNum > totalPages) pageNum = totalPages;

    // Fetch paginated results
    const [rows] = await pool.query(
      `SELECT user_id, full_name, contact_no, address, blood_group
       FROM user
       WHERE blood_group LIKE ?
       LIMIT ? OFFSET ?`,
      [`%${bloodgroup}%`, limitNum, offset]
    );

    sendResponse(res, 200, true, "Blood group fetched successfully", {
      currentPage: pageNum,
      totalPages,
      totalCount,
      results: rows,
    });
  } catch (err) {
    console.error("Error searching blood group:", err);
    res.status(500).json({ message: "Internal server error" });
  }
});


module.exports = router;