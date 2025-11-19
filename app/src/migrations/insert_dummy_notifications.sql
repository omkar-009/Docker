-- Insert dummy notifications for testing
-- Make sure the notifications table exists first by running create_notifications_table.sql

-- Sample users (you can adjust these user_ids based on your actual users)
-- Assuming you have users with IDs 1, 2, 3, etc.

-- Post Like Notifications
INSERT INTO notifications (user_id, actor_id, type, message, content, post_id, blog_id, is_read, created_at) VALUES
(1, 2, 'post_like', 'Sarah liked your post', NULL, 1, NULL, 0, NOW() - INTERVAL 1 HOUR),
(1, 3, 'post_like', 'John liked your post', NULL, 1, NULL, 0, NOW() - INTERVAL 2 HOUR),
(2, 1, 'post_like', 'Mike liked your post', NULL, 2, NULL, 1, NOW() - INTERVAL 3 HOUR),
(2, 4, 'post_like', 'Emma liked your post', NULL, 3, NULL, 0, NOW() - INTERVAL 30 MINUTE),
(3, 1, 'post_like', 'Mike liked your post', NULL, 4, NULL, 1, NOW() - INTERVAL 1 DAY);

-- Blog Like Notifications
INSERT INTO notifications (user_id, actor_id, type, message, content, post_id, blog_id, is_read, created_at) VALUES
(1, 2, 'blog_like', 'Sarah liked your blog', NULL, NULL, 1, 0, NOW() - INTERVAL 45 MINUTE),
(1, 4, 'blog_like', 'Emma liked your blog', NULL, NULL, 1, 0, NOW() - INTERVAL 1 HOUR),
(2, 3, 'blog_like', 'John liked your blog', NULL, NULL, 2, 1, NOW() - INTERVAL 2 HOUR),
(3, 1, 'blog_like', 'Mike liked your blog', NULL, NULL, 3, 0, NOW() - INTERVAL 15 MINUTE);

-- Post Comment Notifications
INSERT INTO notifications (user_id, actor_id, type, message, content, post_id, blog_id, is_read, created_at) VALUES
(1, 2, 'post_comment', 'Sarah commented on your post', 'Amazing cycling route! I tried it last weekend and loved it! 🚴‍♀️', 1, NULL, 0, NOW() - INTERVAL 20 MINUTE),
(1, 3, 'post_comment', 'John commented on your post', 'Great tips for beginners! Thanks for sharing.', 1, NULL, 0, NOW() - INTERVAL 1 HOUR),
(2, 1, 'post_comment', 'Mike commented on your post', 'I agree with your safety recommendations. Very important for cyclists!', 2, NULL, 1, NOW() - INTERVAL 3 HOUR),
(2, 4, 'post_comment', 'Emma commented on your post', 'This route looks perfect for my morning commute. Will try it tomorrow!', 3, NULL, 0, NOW() - INTERVAL 5 MINUTE),
(3, 2, 'post_comment', 'Sarah commented on your post', 'Love the photos! The sunset view is incredible.', 4, NULL, 0, NOW() - INTERVAL 10 MINUTE);

-- Blog Comment Notifications
INSERT INTO notifications (user_id, actor_id, type, message, content, post_id, blog_id, is_read, created_at) VALUES
(1, 3, 'blog_comment', 'John commented on your blog', 'Excellent article! Really helped me understand the benefits of cycling. Keep up the great work!', NULL, 1, 0, NOW() - INTERVAL 25 MINUTE),
(1, 4, 'blog_comment', 'Emma commented on your blog', 'I shared this with my cycling group. Everyone found it very informative!', NULL, 1, 0, NOW() - INTERVAL 2 HOUR),
(2, 1, 'blog_comment', 'Mike commented on your blog', 'Thanks for the detailed guide. The maintenance tips were especially helpful.', NULL, 2, 1, NOW() - INTERVAL 1 DAY),
(3, 2, 'blog_comment', 'Sarah commented on your blog', 'Your story inspired me to start cycling again. Thank you for sharing!', NULL, 3, 0, NOW() - INTERVAL 8 HOUR),
(3, 4, 'blog_comment', 'Emma commented on your blog', 'Beautiful writing! I felt like I was cycling alongside you.', NULL, 3, 0, NOW() - INTERVAL 12 HOUR);

-- Mixed notifications with different read states and timestamps
INSERT INTO notifications (user_id, actor_id, type, message, content, post_id, blog_id, is_read, created_at) VALUES
-- Recent unread notifications (last 7 days)
(1, 2, 'post_like', 'Sarah liked your post', NULL, 5, NULL, 0, NOW() - INTERVAL 1 DAY),
(1, 3, 'blog_like', 'John liked your blog', NULL, NULL, 2, 0, NOW() - INTERVAL 2 DAY),
(1, 4, 'post_comment', 'Emma commented on your post', 'This is exactly what I needed! Thanks for the detailed explanation.', 6, NULL, 0, NOW() - INTERVAL 3 DAY),

-- Older read notifications (last 30 days)
(1, 2, 'post_like', 'Sarah liked your post', NULL, 7, NULL, 1, NOW() - INTERVAL 10 DAY),
(1, 3, 'blog_comment', 'John commented on your blog', 'Great insights! Looking forward to more posts like this.', NULL, 4, 1, NOW() - INTERVAL 15 DAY),
(1, 4, 'post_like', 'Emma liked your post', NULL, 8, NULL, 1, NOW() - INTERVAL 20 DAY),

-- Very old notifications (more than 30 days)
(1, 2, 'post_like', 'Sarah liked your post', NULL, 9, NULL, 1, NOW() - INTERVAL 35 DAY),
(1, 3, 'blog_like', 'John liked your blog', NULL, NULL, 5, 1, NOW() - INTERVAL 40 DAY),
(1, 4, 'post_comment', 'Emma commented on your post', 'Amazing content as always!', 10, NULL, 1, NOW() - INTERVAL 45 DAY);

-- Multiple notifications from same user (to test grouping/display)
INSERT INTO notifications (user_id, actor_id, type, message, content, post_id, blog_id, is_read, created_at) VALUES
(1, 5, 'post_like', 'Alex liked your post', NULL, 11, NULL, 0, NOW() - INTERVAL 5 MINUTE),
(1, 5, 'blog_like', 'Alex liked your blog', NULL, NULL, 6, 0, NOW() - INTERVAL 10 MINUTE),
(1, 5, 'post_comment', 'Alex commented on your post', 'Fantastic work! I''ve been following your posts for a while now.', 12, NULL, 0, NOW() - INTERVAL 15 MINUTE);

-- Comments with longer text to test text truncation
INSERT INTO notifications (user_id, actor_id, type, message, content, post_id, blog_id, is_read, created_at) VALUES
(1, 6, 'post_comment', 'Lisa commented on your post', 'This is such a comprehensive guide! I''ve been cycling for years but still learned so many new things from your post. The section about bike maintenance was particularly helpful. I''ve already shared this with my cycling club and everyone is raving about it. Keep up the amazing work! 🚴‍♀️✨', 13, NULL, 0, NOW() - INTERVAL 30 MINUTE),
(1, 7, 'blog_comment', 'David commented on your blog', 'Wow, this blog post really opened my eyes to the environmental benefits of cycling. I never realized how much of an impact switching from driving to cycling could have. Your statistics and research are impressive. I''m definitely going to try to cycle more often now. Thank you for this eye-opening article!', NULL, 7, 0, NOW() - INTERVAL 1 HOUR);
