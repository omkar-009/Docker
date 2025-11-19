const express = require("express");
const router = express.Router();
const pool = require("../../config/db");
const Authorization = require("../../middleware/authorization");
const fetchUser = require("../../middleware/fetchUser");
const validateRequiredFields = require("../../middleware/validateRequiredFields");
const sendResponse = require("../../utils/response");

const validateTalkFields = validateRequiredFields(["title", "description"]);

// Create a new talk
router.post(
  "/create",
  Authorization,
  fetchUser,
  validateTalkFields,
  async (req, res, next) => {
    try {
      const { title, description, video } = req.body;
      const user_id = req.user.user_id;

      const [result] = await pool.query(
        "INSERT INTO talks (title, description, video, user_id) VALUES (?, ?, ?, ?)",
        [title, description, video || null, user_id]
      );

      sendResponse(res, 201, true, "Talk created successfully", {
        talk_id: result.insertId,
        title,
        description,
        video: video || null,
        user_id,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get all talk posts
router.get(
  "/getalltalks",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        "SELECT talk_id, title, description, likes, video_link as video, cover_photo, created_at, user_id, author_name, approval_status, category FROM talks ORDER BY created_at DESC"
      );

      sendResponse(res, 200, true, "All talks fetched successfully", rows);
    } catch (error) {
      next(error);
    }
  }
);

// Get a single talk post by ID
router.get(
  "/getatalk/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const [rows] = await pool.query(
        "SELECT talk_id, title, description, likes, video, created_at, author_name, user_id FROM talks WHERE talk_id = ?",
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


// Update a talk post
router.put(
  "/updateatalk/:id",
  Authorization,
  fetchUser,
  validateTalkFields,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { title, description, video } = req.body;
      const user_id = req.user.user_id;

      const [rows] = await pool.query("SELECT user_id FROM talks WHERE talk_id = ?", [id]);

      if (!rows.length) {
        return sendResponse(res, 404, false, "Talk not found");
      }

      if (rows[0].user_id !== user_id) {
        return sendResponse(res, 403, false, "Unauthorized to edit this talk");
      }

      await pool.query(
        "UPDATE talks SET title = ?, description = ?, video = ? WHERE talk_id = ?",
        [title, description, video || null, id]
      );

      sendResponse(res, 200, true, "Talk updated successfully", {
        talk_id: id,
        title,
        description,
        video: video || null,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Delete a talk post
router.delete(
  "/deleteatalk/:id", 
  Authorization, 
  fetchUser, 
  async (req, res, next) => {
  try {
    const { id } = req.params;
    const user_id = req.user.user_id;

    const [rows] = await pool.query("SELECT user_id FROM talks WHERE talk_id = ?", [id]);

    if (!rows.length) {
      return sendResponse(res, 404, false, "Talk not found");
    }

    if (rows[0].user_id !== user_id) {
      return sendResponse(res, 403, false, "Unauthorized to delete this talk");
    }

    await pool.query("DELETE FROM talks WHERE talk_id = ?", [id]);

    sendResponse(res, 200, true, "Talk deleted successfully");
  } catch (error) {
    next(error);
  }
});

// Like a talk post
router.get(
  "/getalltalksWithlikestatus",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const user_id = req.user.user_id;
      
      const [rows] = await pool.query(`
        SELECT 
          t.talk_id, 
          t.title, 
          t.description, 
          t.likes, 
          t.video_link as video,
          t.cover_photo,
          t.created_at, 
          t.user_id,
          t.author_name,
          t.approval_status,
          t.category,
          CASE WHEN tl.user_id IS NOT NULL THEN 1 ELSE 0 END as user_liked
        FROM talks t
        LEFT JOIN talk_likes tl ON t.talk_id = tl.talk_id AND tl.user_id = ?
        ORDER BY t.created_at DESC
      `, [user_id]);

      sendResponse(res, 200, true, "All talks with like status fetched successfully", rows);
    } catch (error) {
      next(error);
    }
  }
);

// Updated like/unlike endpoints to properly track user likes
router.post(
  "/liketalk/:id", 
  Authorization, 
  fetchUser, 
  async (req, res, next) => {
  try {
    const { id } = req.params;
    const user_id = req.user.user_id;

    // Check if talk exists
    const [talkRows] = await pool.query("SELECT talk_id FROM talks WHERE talk_id = ?", [id]);
    if (!talkRows.length) {
      return sendResponse(res, 404, false, "Talk not found");
    }

    // Check if user already liked this talk
    const [existingLike] = await pool.query(
      "SELECT * FROM talk_likes WHERE talk_id = ? AND user_id = ?", 
      [id, user_id]
    );

    if (existingLike.length > 0) {
      return sendResponse(res, 400, false, "You have already liked this talk");
    }

    // Add like record
    await pool.query(
      "INSERT INTO talk_likes (talk_id, user_id) VALUES (?, ?)", 
      [id, user_id]
    );

    // Update likes count
    await pool.query("UPDATE talks SET likes = likes + 1 WHERE talk_id = ?", [id]);

    // Get updated likes count
    const [updatedTalk] = await pool.query("SELECT likes FROM talks WHERE talk_id = ?", [id]);

    sendResponse(res, 200, true, "Talk liked successfully", {
      likes: updatedTalk[0].likes,
      user_liked: true
    });
  } catch (error) {
    next(error);
  }
});

router.post(
  "/unliketalk/:id", 
  Authorization, 
  fetchUser, 
  async (req, res, next) => {
  try {
    const { id } = req.params;
    const user_id = req.user.user_id;

    // Check if user has liked this talk
    const [existingLike] = await pool.query(
      "SELECT * FROM talk_likes WHERE talk_id = ? AND user_id = ?", 
      [id, user_id]
    );

    if (existingLike.length === 0) {
      return sendResponse(res, 400, false, "You haven't liked this talk yet");
    }

    // Remove like record
    await pool.query(
      "DELETE FROM talk_likes WHERE talk_id = ? AND user_id = ?", 
      [id, user_id]
    );

    // IMPORTANT: Decrease likes count but don't let it go below 0
    await pool.query(
      "UPDATE talks SET likes = CASE WHEN likes > 0 THEN likes - 1 ELSE 0 END WHERE talk_id = ?",
      [id]
    );

    // Get updated likes count
    const [updatedTalk] = await pool.query("SELECT likes FROM talks WHERE talk_id = ?", [id]);

    sendResponse(res, 200, true, "Talk unliked successfully", {
      likes: updatedTalk[0].likes,
      user_liked: false
    });
  } catch (error) {
    next(error);
  }
});


// Add a comment on a talk
router.post(
  "/commenttalk/:id",
  Authorization,
  fetchUser,
  validateRequiredFields(["comment"]),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { comment } = req.body;
      const user_id = req.user.user_id;

      const [rows] = await pool.query("SELECT talk_id FROM talks WHERE talk_id = ?", [id]);

      if (!rows.length) {
        return sendResponse(res, 404, false, "Talk not found");
      }

      const [result] = await pool.query(
        "INSERT INTO talks_comments (talk_id, user_id, comment) VALUES (?, ?, ?)",
        [id, user_id, comment]
      );

      sendResponse(res, 201, true, "Comment added successfully", {
        comment_id: result.insertId,
        talk_id: id,
        user_id,
        comment,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Update a talk comment
router.put(
  "/updatetalkcomment/:id",
  Authorization,
  fetchUser,
  validateRequiredFields(["comment"]),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { comment } = req.body;
      const user_id = req.user.user_id;

      const [rows] = await pool.query("SELECT user_id FROM talks_comments WHERE comment_id = ?", [id]);

      if (!rows.length) {
        return sendResponse(res, 404, false, "Comment not found");
      }

      if (rows[0].user_id !== user_id) {
        return sendResponse(res, 403, false, "Unauthorized to edit this comment");
      }

      await pool.query("UPDATE talks_comments SET comment = ? WHERE comment_id = ?", [comment, id]);

      sendResponse(res, 200, true, "Talk comment updated successfully", {
        comment_id: id,
        comment,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get single talk comment
router.get(
  "/gettalkcomment/:id", 
  Authorization, 
  fetchUser, 
  async (req, res, next) => {
  try {
    const { id } = req.params;

    const [rows] = await pool.query(
      `SELECT c.comment_id, c.comment, c.created_at, c.user_id, c.talk_id, u.full_name 
       FROM talks_comments c 
       JOIN user u ON c.user_id = u.user_id 
       WHERE c.comment_id = ?`,
      [id]
    );

    if (!rows.length) {
      return sendResponse(res, 404, false, "Comment not found");
    }

    sendResponse(res, 200, true, "Comment fetched successfully", rows[0]);
  } catch (error) {
    next(error);
  }
});

// Get all comments on a talk
router.get(
  "/getalltalkcomments/:talk_id", 
  Authorization, 
  fetchUser, 
  async (req, res, next) => {
  try {
    const { talk_id } = req.params;
    const currentUserId = req.user.user_id;

    const [rows] = await pool.query(
      `SELECT c.comment_id, c.comment, c.created_at, c.user_id, c.talk_id, u.full_name 
       FROM talks_comments c 
       JOIN user u ON c.user_id = u.user_id 
       WHERE c.talk_id = ? 
       ORDER BY CASE WHEN c.user_id = ? THEN 0 ELSE 1 END, c.created_at DESC`,
      [talk_id, currentUserId]
    );

    sendResponse(res, 200, true, "All comments fetched successfully", rows);
  } catch (error) {
    next(error);
  }
});

// Delete a talk comment
router.delete(
  "/deletetalkcomment/:id", 
  Authorization, 
  fetchUser, 
  async (req, res, next) => {
  try {
    const { id } = req.params;
    const user_id = req.user.user_id;

    const [rows] = await pool.query("SELECT user_id FROM talks_comments WHERE comment_id = ?", [id]);

    if (!rows.length) {
      return sendResponse(res, 404, false, "Comment not found");
    }

    if (rows[0].user_id !== user_id) {
      return sendResponse(res, 403, false, "Unauthorized to delete this comment");
    }

    await pool.query("DELETE FROM talks_comments WHERE comment_id = ?", [id]);

    sendResponse(res, 200, true, "Talk comment deleted successfully");
  } catch (error) {
    next(error);
  }
});

module.exports = router;
