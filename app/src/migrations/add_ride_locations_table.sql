-- Add ride_locations table for storing GPS tracking data
CREATE TABLE ride_locations (
    location_id INT AUTO_INCREMENT PRIMARY KEY,
    ride_id INT NOT NULL,
    user_id INT NOT NULL,
    lat DECIMAL(9,6) NOT NULL,
    `long` DECIMAL(9,6) NOT NULL,
    accuracy FLOAT DEFAULT NULL,
    altitude FLOAT DEFAULT NULL,
    speed FLOAT DEFAULT NULL COMMENT 'Speed in km/h',
    heading FLOAT DEFAULT NULL COMMENT 'Direction in degrees',
    captured_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    distance_from_start FLOAT DEFAULT 0 COMMENT 'Cumulative distance from start in km',
    FOREIGN KEY (ride_id) REFERENCES rides(ride_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES user(user_id) ON DELETE CASCADE,
    INDEX idx_ride_locations_ride_id (ride_id),
    INDEX idx_ride_locations_user_id (user_id),
    INDEX idx_ride_locations_captured_at (captured_at)
);

-- Add additional columns to rides table for enhanced tracking
ALTER TABLE rides 
ADD COLUMN current_speed FLOAT DEFAULT 0 COMMENT 'Current speed in km/h',
ADD COLUMN max_speed FLOAT DEFAULT 0 COMMENT 'Maximum speed reached in km/h';
