const express = require("express");
const router = express.Router();
const pool = require("../../config/db");
const authorization = require("../../middleware/authorization");

// Helper function to get user ID from request
const getUserIdFromReq = (user) => {
    if (!user) return null;
    return user.user_id ?? user.userId ?? user.id ?? null;
};

// Get all notifications for the authenticated user
router.get("/", authorization, async (req, res) => {
    try {
        console.log("🔍 Debug - Full req.user object:", JSON.stringify(req.user, null, 2));
        
        const userId = getUserIdFromReq(req.user);

        console.log("🔍 Debug - Extracted userId:", userId);
        console.log("🔍 Debug - userId type:", typeof userId);

        if (!userId) {
            console.log("❌ Error - No userId found in token");
            return res.status(400).json({
                success: false,
                message: "User ID not found in request",
                debug: {
                    tokenData: req.user,
                    availableKeys: Object.keys(req.user || {})
                }
            });
        }

        const query = `
            SELECT 
                n.id,
                n.type,
                n.message,
                n.content,
                n.is_read,
                n.created_at,
                n.actor_id,
                u.full_name as actor_name,
                u.profile_picture as actor_profile_picture,
                p.title as post_title,
                b.title as blog_title
            FROM notifications n
            LEFT JOIN user u ON n.actor_id = u.user_id
            LEFT JOIN posts p ON n.post_id = p.post_id
            LEFT JOIN blogs b ON n.blog_id = b.blog_id
            WHERE n.user_id = ?
            ORDER BY n.created_at DESC
        `;

        const [notifications] = await pool.execute(query, [userId]);

        res.json({
            success: true,
            message: "Notifications fetched successfully",
            data: notifications
        });
    } catch (error) {
        console.error("Error fetching notifications:", error);
        
        // Check if it's a table doesn't exist error
        if (error.code === 'ER_NO_SUCH_TABLE') {
            return res.status(500).json({
                success: false,
                message: "Notifications table doesn't exist. Please create it first.",
                error: error.message,
                solution: "Run the SQL migration to create the notifications table"
            });
        }
        
        res.status(500).json({
            success: false,
            message: "Failed to fetch notifications",
            error: error.message
        });
    }
});

// Mark notification as read
router.put("/:id/read", authorization, async (req, res) => {
    try {
        const notificationId = req.params.id;
        const userId = getUserIdFromReq(req.user);

        const query = `
            UPDATE notifications 
            SET is_read = 1 
            WHERE id = ? AND user_id = ?
        `;

        const [result] = await pool.execute(query, [notificationId, userId]);

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Notification not found"
            });
        }

        res.json({
            success: true,
            message: "Notification marked as read"
        });
    } catch (error) {
        console.error("Error marking notification as read:", error);
        res.status(500).json({
            success: false,
            message: "Failed to mark notification as read",
            error: error.message
        });
    }
});

// Delete notification
router.delete("/:id", authorization, async (req, res) => {
    try {
        const notificationId = req.params.id;
        const userId = getUserIdFromReq(req.user);

        const query = `
            DELETE FROM notifications 
            WHERE id = ? AND user_id = ?
        `;

        const [result] = await pool.execute(query, [notificationId, userId]);

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Notification not found"
            });
        }

        res.json({
            success: true,
            message: "Notification deleted successfully"
        });
    } catch (error) {
        console.error("Error deleting notification:", error);
        res.status(500).json({
            success: false,
            message: "Failed to delete notification",
            error: error.message
        });
    }
});

// Mark all notifications as read
router.put("/read-all", authorization, async (req, res) => {
    try {
        const userId = getUserIdFromReq(req.user);

        const query = `
            UPDATE notifications 
            SET is_read = 1 
            WHERE user_id = ? AND is_read = 0
        `;

        const [result] = await pool.execute(query, [userId]);

        res.json({
            success: true,
            message: `${result.affectedRows} notifications marked as read`
        });
    } catch (error) {
        console.error("Error marking all notifications as read:", error);
        res.status(500).json({
            success: false,
            message: "Failed to mark all notifications as read",
            error: error.message
        });
    }
});

// Get notification count (unread)
router.get("/count", authorization, async (req, res) => {
    try {
        console.log("🔍 Debug Count - Full req.user object:", JSON.stringify(req.user, null, 2));
        
        const userId = getUserIdFromReq(req.user);

        console.log("🔍 Debug Count - Extracted userId:", userId);

        if (!userId) {
            console.log("❌ Error Count - No userId found in token");
            return res.status(400).json({
                success: false,
                message: "User ID not found in request",
                debug: {
                    tokenData: req.user,
                    availableKeys: Object.keys(req.user || {})
                }
            });
        }

        const query = `
            SELECT COUNT(*) as unread_count
            FROM notifications 
            WHERE user_id = ? AND is_read = 0
        `;

        const [result] = await pool.execute(query, [userId]);

        res.json({
            success: true,
            data: {
                unread_count: result[0].unread_count
            }
        });
    } catch (error) {
        console.error("Error getting notification count:", error);
        res.status(500).json({
            success: false,
            message: "Failed to get notification count",
            error: error.message
        });
    }
});

// Test route to create sample notifications (remove in production)
router.post("/test", authorization, async (req, res) => {
    try {
        const userId = getUserIdFromReq(req.user);
        
        if (!userId) {
            return res.status(400).json({
                success: false,
                message: "User ID not found in request"
            });
        }

        // Create comprehensive test notifications
        const testNotifications = [
            // Post Like Notifications
            {
                user_id: userId,
                actor_id: 2,
                type: 'post_like',
                message: 'Sarah liked your post',
                content: null,
                post_id: 1,
                blog_id: null,
                is_read: 0,
                created_at: new Date(Date.now() - 1 * 60 * 60 * 1000) // 1 hour ago
            },
            {
                user_id: userId,
                actor_id: 3,
                type: 'post_like',
                message: 'John liked your post',
                content: null,
                post_id: 1,
                blog_id: null,
                is_read: 0,
                created_at: new Date(Date.now() - 2 * 60 * 60 * 1000) // 2 hours ago
            },
            
            // Blog Like Notifications
            {
                user_id: userId,
                actor_id: 2,
                type: 'blog_like',
                message: 'Sarah liked your blog',
                content: null,
                post_id: null,
                blog_id: 1,
                is_read: 0,
                created_at: new Date(Date.now() - 45 * 60 * 1000) // 45 minutes ago
            },
            {
                user_id: userId,
                actor_id: 4,
                type: 'blog_like',
                message: 'Emma liked your blog',
                content: null,
                post_id: null,
                blog_id: 1,
                is_read: 0,
                created_at: new Date(Date.now() - 1 * 60 * 60 * 1000) // 1 hour ago
            },
            
            // Post Comment Notifications
            {
                user_id: userId,
                actor_id: 2,
                type: 'post_comment',
                message: 'Sarah commented on your post',
                content: 'Amazing cycling route! I tried it last weekend and loved it! 🚴‍♀️',
                post_id: 1,
                blog_id: null,
                is_read: 0,
                created_at: new Date(Date.now() - 20 * 60 * 1000) // 20 minutes ago
            },
            {
                user_id: userId,
                actor_id: 3,
                type: 'post_comment',
                message: 'John commented on your post',
                content: 'Great tips for beginners! Thanks for sharing.',
                post_id: 1,
                blog_id: null,
                is_read: 0,
                created_at: new Date(Date.now() - 1 * 60 * 60 * 1000) // 1 hour ago
            },
            
            // Blog Comment Notifications
            {
                user_id: userId,
                actor_id: 3,
                type: 'blog_comment',
                message: 'John commented on your blog',
                content: 'Excellent article! Really helped me understand the benefits of cycling. Keep up the great work!',
                post_id: null,
                blog_id: 1,
                is_read: 0,
                created_at: new Date(Date.now() - 25 * 60 * 1000) // 25 minutes ago
            },
            {
                user_id: userId,
                actor_id: 4,
                type: 'blog_comment',
                message: 'Emma commented on your blog',
                content: 'I shared this with my cycling group. Everyone found it very informative!',
                post_id: null,
                blog_id: 1,
                is_read: 0,
                created_at: new Date(Date.now() - 2 * 60 * 60 * 1000) // 2 hours ago
            },
            
            // Recent unread notifications (last 7 days)
            {
                user_id: userId,
                actor_id: 2,
                type: 'post_like',
                message: 'Sarah liked your post',
                content: null,
                post_id: 5,
                blog_id: null,
                is_read: 0,
                created_at: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000) // 1 day ago
            },
            {
                user_id: userId,
                actor_id: 3,
                type: 'blog_like',
                message: 'John liked your blog',
                content: null,
                post_id: null,
                blog_id: 2,
                is_read: 0,
                created_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) // 2 days ago
            },
            {
                user_id: userId,
                actor_id: 4,
                type: 'post_comment',
                message: 'Emma commented on your post',
                content: 'This is exactly what I needed! Thanks for the detailed explanation.',
                post_id: 6,
                blog_id: null,
                is_read: 0,
                created_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) // 3 days ago
            },
            
            // Older read notifications (last 30 days)
            {
                user_id: userId,
                actor_id: 2,
                type: 'post_like',
                message: 'Sarah liked your post',
                content: null,
                post_id: 7,
                blog_id: null,
                is_read: 1,
                created_at: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000) // 10 days ago
            },
            {
                user_id: userId,
                actor_id: 3,
                type: 'blog_comment',
                message: 'John commented on your blog',
                content: 'Great insights! Looking forward to more posts like this.',
                post_id: null,
                blog_id: 4,
                is_read: 1,
                created_at: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000) // 15 days ago
            },
            
            // Multiple notifications from same user
            {
                user_id: userId,
                actor_id: 5,
                type: 'post_like',
                message: 'Alex liked your post',
                content: null,
                post_id: 11,
                blog_id: null,
                is_read: 0,
                created_at: new Date(Date.now() - 5 * 60 * 1000) // 5 minutes ago
            },
            {
                user_id: userId,
                actor_id: 5,
                type: 'blog_like',
                message: 'Alex liked your blog',
                content: null,
                post_id: null,
                blog_id: 6,
                is_read: 0,
                created_at: new Date(Date.now() - 10 * 60 * 1000) // 10 minutes ago
            },
            {
                user_id: userId,
                actor_id: 5,
                type: 'post_comment',
                message: 'Alex commented on your post',
                content: 'Fantastic work! I\'ve been following your posts for a while now.',
                post_id: 12,
                blog_id: null,
                is_read: 0,
                created_at: new Date(Date.now() - 15 * 60 * 1000) // 15 minutes ago
            },
            
            // Long comments to test text truncation
            {
                user_id: userId,
                actor_id: 6,
                type: 'post_comment',
                message: 'Lisa commented on your post',
                content: 'This is such a comprehensive guide! I\'ve been cycling for years but still learned so many new things from your post. The section about bike maintenance was particularly helpful. I\'ve already shared this with my cycling club and everyone is raving about it. Keep up the amazing work! 🚴‍♀️✨',
                post_id: 13,
                blog_id: null,
                is_read: 0,
                created_at: new Date(Date.now() - 30 * 60 * 1000) // 30 minutes ago
            },
            {
                user_id: userId,
                actor_id: 7,
                type: 'blog_comment',
                message: 'David commented on your blog',
                content: 'Wow, this blog post really opened my eyes to the environmental benefits of cycling. I never realized how much of an impact switching from driving to cycling could have. Your statistics and research are impressive. I\'m definitely going to try to cycle more often now. Thank you for this eye-opening article!',
                post_id: null,
                blog_id: 7,
                is_read: 0,
                created_at: new Date(Date.now() - 1 * 60 * 60 * 1000) // 1 hour ago
            }
        ];

        let insertedCount = 0;
        for (const notification of testNotifications) {
            try {
                const query = `
                    INSERT INTO notifications (user_id, actor_id, type, message, content, post_id, blog_id, is_read, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                `;
                
                await pool.execute(query, [
                    notification.user_id,
                    notification.actor_id,
                    notification.type,
                    notification.message,
                    notification.content,
                    notification.post_id,
                    notification.blog_id,
                    notification.is_read,
                    notification.created_at
                ]);
                
                insertedCount++;
            } catch (error) {
                console.error(`Error inserting notification: ${notification.message}`, error.message);
            }
        }

        res.json({
            success: true,
            message: `${insertedCount} test notifications created successfully`,
            data: { inserted_count: insertedCount }
        });
    } catch (error) {
        console.error("Error creating test notifications:", error);
        res.status(500).json({
            success: false,
            message: "Failed to create test notifications",
            error: error.message
        });
    }
});

// Test route to check if notifications table exists
router.get("/test-table", authorization, async (req, res) => {
    try {
        const userId = getUserIdFromReq(req.user);
        
        if (!userId) {
            return res.status(400).json({
                success: false,
                message: "User ID not found in request"
            });
        }

        // Test if table exists by trying to select from it
        const [result] = await pool.execute("SELECT COUNT(*) as count FROM notifications WHERE user_id = ?", [userId]);
        
        res.json({
            success: true,
            message: "Table exists and is accessible",
            data: {
                user_id: userId,
                notification_count: result[0].count
            }
        });
    } catch (error) {
        console.error("Error testing table:", error);
        res.status(500).json({
            success: false,
            message: "Error accessing notifications table",
            error: error.message,
            sqlState: error.sqlState,
            errno: error.errno
        });
    }
});

module.exports = router;
