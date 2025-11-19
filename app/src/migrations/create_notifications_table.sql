-- Create notifications table
CREATE TABLE IF NOT EXISTS notifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL COMMENT 'User who receives the notification',
    actor_id INT NOT NULL COMMENT 'User who performed the action',
    type ENUM('post_like', 'blog_like', 'post_comment', 'blog_comment', 'event_join', 'community_join', 'general') NOT NULL COMMENT 'Type of notification',
    message VARCHAR(500) NOT NULL COMMENT 'Notification message',
    content TEXT COMMENT 'Additional content like comment text',
    post_id INT NULL COMMENT 'Related post ID',
    blog_id INT NULL COMMENT 'Related blog ID',
    event_id INT NULL COMMENT 'Related event ID',
    community_id INT NULL COMMENT 'Related community ID',
    is_read TINYINT(1) DEFAULT 0 COMMENT 'Whether notification is read',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP COMMENT 'When notification was created',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT 'When notification was last updated',
    
    -- Foreign key constraints
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (actor_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (post_id) REFERENCES posts(post_id) ON DELETE CASCADE,
    FOREIGN KEY (blog_id) REFERENCES blogs(blog_id) ON DELETE CASCADE,
    
    -- Indexes for better performance
    INDEX idx_user_id (user_id),
    INDEX idx_actor_id (actor_id),
    INDEX idx_type (type),
    INDEX idx_created_at (created_at),
    INDEX idx_is_read (is_read),
    INDEX idx_user_created (user_id, created_at),
    INDEX idx_user_read (user_id, is_read)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='User notifications table';
