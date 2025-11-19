-- Fix admin and admin_tokens table structure
USE cyclist;

-- First, fix the admin table to use VARCHAR admin_id instead of BIGINT
-- Drop foreign key constraints first
SET FOREIGN_KEY_CHECKS = 0;

-- Drop the admin_tokens table if it exists
DROP TABLE IF EXISTS admin_tokens;

-- Drop the admin table if it exists
DROP TABLE IF EXISTS admin;

-- Recreate admin table with VARCHAR admin_id (for A1, A2, etc.)
CREATE TABLE admin (
  admin_id VARCHAR(50) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password VARCHAR(255) NOT NULL,
  cpassword VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Create the admin_tokens table with correct structure
CREATE TABLE admin_tokens (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  admin_id VARCHAR(50) NOT NULL,
  refresh_token VARCHAR(512) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (admin_id) REFERENCES admin(admin_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Re-enable foreign key checks
SET FOREIGN_KEY_CHECKS = 1;

-- Add indexes for faster lookups
CREATE INDEX idx_admin_email ON admin (email);
CREATE INDEX idx_admin_tokens_admin_id ON admin_tokens (admin_id);
CREATE INDEX idx_admin_tokens_refresh_token ON admin_tokens (refresh_token);
