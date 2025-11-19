-- Create nearby_ratings table for storing user ratings
CREATE TABLE IF NOT EXISTS nearby_ratings (
    rating_id INT AUTO_INCREMENT PRIMARY KEY,
    nearby_id INT NOT NULL,
    user_id INT NOT NULL,
    rating DECIMAL(2,1) NOT NULL CHECK (rating >= 0 AND rating <= 5),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (nearby_id) REFERENCES nearby(nearby_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES user(user_id) ON DELETE CASCADE,
    UNIQUE KEY unique_user_rating (nearby_id, user_id)
);

-- Create nearby_feedback table for storing user feedbacks
CREATE TABLE IF NOT EXISTS nearby_feedback (
    feedback_id INT AUTO_INCREMENT PRIMARY KEY,
    nearby_id INT NOT NULL,
    user_id INT NOT NULL,
    feedback TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (nearby_id) REFERENCES nearby(nearby_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES user(user_id) ON DELETE CASCADE
);

-- Add indexes for better performance
CREATE INDEX idx_nearby_ratings_nearby_id ON nearby_ratings(nearby_id);
CREATE INDEX idx_nearby_ratings_user_id ON nearby_ratings(user_id);
CREATE INDEX idx_nearby_feedback_nearby_id ON nearby_feedback(nearby_id);
CREATE INDEX idx_nearby_feedback_user_id ON nearby_feedback(user_id);

-- Update nearby table to include contact information if not exists
ALTER TABLE nearby 
ADD COLUMN IF NOT EXISTS contact_no VARCHAR(20),
ADD COLUMN IF NOT EXISTS whatsapp_no VARCHAR(20),
ADD COLUMN IF NOT EXISTS time VARCHAR(100),
ADD COLUMN IF NOT EXISTS working_days VARCHAR(100),
ADD COLUMN IF NOT EXISTS address TEXT;

-- Update sample data to include contact information
UPDATE nearby SET 
    contact_no = '+91 9876543210',
    whatsapp_no = '+91 9876543210',
    time = '9:00 AM - 9:00 PM',
    working_days = 'Monday to Sunday',
    address = location
WHERE nearby_id = 1;

UPDATE nearby SET 
    contact_no = '+91 9876543211',
    whatsapp_no = '+91 9876543211',
    time = '8:00 AM - 10:00 PM',
    working_days = 'Monday to Sunday',
    address = location
WHERE nearby_id = 2;

UPDATE nearby SET 
    contact_no = '+91 9876543212',
    whatsapp_no = '+91 9876543212',
    time = '7:00 AM - 8:00 PM',
    working_days = 'Monday to Saturday',
    address = location
WHERE nearby_id = 3;

UPDATE nearby SET 
    contact_no = '+91 9876543213',
    whatsapp_no = '+91 9876543213',
    time = '24/7',
    working_days = 'Monday to Sunday',
    address = location
WHERE nearby_id = 4;

UPDATE nearby SET 
    contact_no = '+91 9876543214',
    whatsapp_no = '+91 9876543214',
    time = '8:00 AM - 11:00 PM',
    working_days = 'Monday to Sunday',
    address = location
WHERE nearby_id = 5;

UPDATE nearby SET 
    contact_no = '+91 9876543215',
    whatsapp_no = '+91 9876543215',
    time = '8:00 AM - 7:00 PM',
    working_days = 'Monday to Saturday',
    address = location
WHERE nearby_id = 6;
