const pool = require("../config/db");

/**
 * Create a notification for a user
 * @param {number} userId - The user who will receive the notification
 * @param {number} actorId - The user who performed the action
 * @param {string} type - Type of notification (post_like, blog_like, post_comment, blog_comment)
 * @param {string} message - Custom message
 * @param {number} postId - Post ID (optional)
 * @param {number} blogId - Blog ID (optional)
 * @param {string} content - Comment content (for comments)
 */
const createNotification = async (userId, actorId, type, message, postId = null, blogId = null, content = null) => {
    try {
        // Don't create notification if user is acting on their own content
        if (userId === actorId) {
            return;
        }

        // Ensure we have valid values
        if (!userId || !actorId || !type || !message) {
            console.error("Missing required parameters for notification:", { userId, actorId, type, message });
            return;
        }

        const query = `
            INSERT INTO notifications (user_id, actor_id, type, message, content, post_id, blog_id, is_read, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 0, NOW())
        `;

        await pool.execute(query, [userId, actorId, type, message, content || null, postId || null, blogId || null]);
        console.log(`Notification created for user ${userId} by user ${actorId} for ${type}`);
    } catch (error) {
        console.error("Error creating notification:", error);
    }
};

/**
 * Create notification when someone likes a post
 */
const createPostLikeNotification = async (postId, actorId) => {
    try {
        // Get post owner
        const [postResult] = await pool.execute(
            "SELECT user_id FROM posts WHERE post_id = ?",
            [postId]
        );

        if (postResult.length === 0) return;

        const postOwnerId = postResult[0].user_id;

        // Get actor name
        const [actorResult] = await pool.execute(
            "SELECT name FROM users WHERE user_id = ?",
            [actorId]
        );

        if (actorResult.length === 0) return;

        const actorName = actorResult[0].name;
        const message = `${actorName} liked your post`;

        await createNotification(postOwnerId, actorId, 'post_like', message, postId);
    } catch (error) {
        console.error("Error creating post like notification:", error);
    }
};

/**
 * Create notification when someone likes a blog
 */
const createBlogLikeNotification = async (blogId, actorId) => {
    try {
        // Get blog owner
        const [blogResult] = await pool.execute(
            "SELECT user_id FROM blogs WHERE blog_id = ?",
            [blogId]
        );

        if (blogResult.length === 0) return;

        const blogOwnerId = blogResult[0].user_id;

        // Get actor name
        const [actorResult] = await pool.execute(
            "SELECT name FROM users WHERE user_id = ?",
            [actorId]
        );

        if (actorResult.length === 0) return;

        const actorName = actorResult[0].name;
        const message = `${actorName} liked your blog`;

        await createNotification(blogOwnerId, actorId, 'blog_like', message, null, blogId);
    } catch (error) {
        console.error("Error creating blog like notification:", error);
    }
};

/**
 * Create notification when someone comments on a post
 */
const createPostCommentNotification = async (postId, actorId, commentContent) => {
    try {
        // Get post owner
        const [postResult] = await pool.execute(
            "SELECT user_id FROM posts WHERE post_id = ?",
            [postId]
        );

        if (postResult.length === 0) return;

        const postOwnerId = postResult[0].user_id;

        // Get actor name
        const [actorResult] = await pool.execute(
            "SELECT name FROM users WHERE user_id = ?",
            [actorId]
        );

        if (actorResult.length === 0) return;

        const actorName = actorResult[0].name;
        const message = `${actorName} commented on your post`;

        await createNotification(postOwnerId, actorId, 'post_comment', message, postId, null, commentContent);
    } catch (error) {
        console.error("Error creating post comment notification:", error);
    }
};

/**
 * Create notification when someone comments on a blog
 */
const createBlogCommentNotification = async (blogId, actorId, commentContent) => {
    try {
        // Get blog owner
        const [blogResult] = await pool.execute(
            "SELECT user_id FROM blogs WHERE blog_id = ?",
            [blogId]
        );

        if (blogResult.length === 0) return;

        const blogOwnerId = blogResult[0].user_id;

        // Get actor name
        const [actorResult] = await pool.execute(
            "SELECT name FROM users WHERE user_id = ?",
            [actorId]
        );

        if (actorResult.length === 0) return;

        const actorName = actorResult[0].name;
        const message = `${actorName} commented on your blog`;

        await createNotification(blogOwnerId, actorId, 'blog_comment', message, null, blogId, commentContent);
    } catch (error) {
        console.error("Error creating blog comment notification:", error);
    }
};

/**
 * Remove notification when someone unlikes a post
 */
const removePostLikeNotification = async (postId, actorId) => {
    try {
        // Get post owner
        const [postResult] = await pool.execute(
            "SELECT user_id FROM posts WHERE post_id = ?",
            [postId]
        );

        if (postResult.length === 0) return;

        const postOwnerId = postResult[0].user_id;

        const query = `
            DELETE FROM notifications 
            WHERE user_id = ? AND actor_id = ? AND type = 'post_like' AND post_id = ?
        `;

        await pool.execute(query, [postOwnerId, actorId, postId]);
    } catch (error) {
        console.error("Error removing post like notification:", error);
    }
};

/**
 * Remove notification when someone unlikes a blog
 */
const removeBlogLikeNotification = async (blogId, actorId) => {
    try {
        // Get blog owner
        const [blogResult] = await pool.execute(
            "SELECT user_id FROM blogs WHERE blog_id = ?",
            [blogId]
        );

        if (blogResult.length === 0) return;

        const blogOwnerId = blogResult[0].user_id;

        const query = `
            DELETE FROM notifications 
            WHERE user_id = ? AND actor_id = ? AND type = 'blog_like' AND blog_id = ?
        `;

        await pool.execute(query, [blogOwnerId, actorId, blogId]);
    } catch (error) {
        console.error("Error removing blog like notification:", error);
    }
};

module.exports = {
    createNotification,
    createPostLikeNotification,
    createBlogLikeNotification,
    createPostCommentNotification,
    createBlogCommentNotification,
    removePostLikeNotification,
    removeBlogLikeNotification
};
