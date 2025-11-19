-- Create donations table
CREATE TABLE IF NOT EXISTS donations (
    donation_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    donation_type ENUM('money', 'cycle', 'food', 'other') NOT NULL,
    amount DECIMAL(10,2) NULL, -- For money donations
    description TEXT NULL, -- For other donations
    item_name VARCHAR(255) NULL, -- For cycle, food, other donations
    quantity INT NULL, -- For cycle, food, other donations
    condition_status VARCHAR(100) NULL, -- For cycle donations (good, fair, needs_repair)
    expiry_date DATE NULL, -- For food donations
    pickup_address TEXT NULL, -- For physical items
    contact_phone VARCHAR(15) NULL,
    payment_method ENUM('phonepe', 'google_pay', 'paytm', 'upi', 'cash') NULL, -- For money donations
    payment_status ENUM('pending', 'completed', 'failed') DEFAULT 'pending',
    donation_status ENUM('pending', 'approved', 'collected', 'completed', 'cancelled') DEFAULT 'pending',
    admin_notes TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    FOREIGN KEY (user_id) REFERENCES user(user_id) ON DELETE CASCADE,
    INDEX idx_user_id (user_id),
    INDEX idx_donation_type (donation_type),
    INDEX idx_donation_status (donation_status),
    INDEX idx_created_at (created_at)
);
