-- Create community join requests table
CREATE TABLE IF NOT EXISTS community_join_requests (
    request_id INT AUTO_INCREMENT PRIMARY KEY,
    community_id INT NOT NULL,
    user_id INT NOT NULL,
    user_name VARCHAR(100),
    user_email VARCHAR(150),
    contact_no BIGINT,
    status ENUM('pending', 'approved', 'rejected') DEFAULT 'pending',
    requested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    processed_at TIMESTAMP NULL,
    processed_by VARCHAR(10) NULL, -- admin_id who processed the request (varchar(10) to match admin table)
    notes TEXT NULL, -- admin notes for approval/rejection
    FOREIGN KEY (community_id) REFERENCES communities(community_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES user(user_id) ON DELETE CASCADE,
    FOREIGN KEY (processed_by) REFERENCES admin(admin_id) ON DELETE SET NULL,
    UNIQUE KEY unique_request (community_id, user_id) -- Prevent duplicate requests
);
