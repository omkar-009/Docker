-- Safety migration to ensure ride tracking tables have required columns
-- This uses MySQL 8+ IF NOT EXISTS guards to avoid failures on re-run

-- Ensure rides table exists with core columns
CREATE TABLE IF NOT EXISTS rides (
  ride_id INT AUTO_INCREMENT PRIMARY KEY,
  ride_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- rides: required columns used by API
ALTER TABLE rides
  ADD COLUMN IF NOT EXISTS user_id INT NULL AFTER ride_id,
  ADD COLUMN IF NOT EXISTS distance FLOAT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS carbon_saved FLOAT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ride_duration INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status ENUM('ACTIVE','PAUSED','STOPPED') NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS mode ENUM('RUNNING','CYCLING') NOT NULL DEFAULT 'RUNNING',
  ADD COLUMN IF NOT EXISTS start_lat DECIMAL(9,6) NULL,
  ADD COLUMN IF NOT EXISTS start_long DECIMAL(9,6) NULL,
  ADD COLUMN IF NOT EXISTS end_lat DECIMAL(9,6) NULL,
  ADD COLUMN IF NOT EXISTS end_long DECIMAL(9,6) NULL,
  ADD COLUMN IF NOT EXISTS route_image VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS screenshot_type VARCHAR(50) NULL DEFAULT 'route' COMMENT 'Type of screenshot (route, top_angle_route, etc.)',
  ADD COLUMN IF NOT EXISTS screenshot_captured_at TIMESTAMP NULL COMMENT 'When the screenshot was captured',
  ADD COLUMN IF NOT EXISTS current_speed FLOAT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_speed FLOAT NOT NULL DEFAULT 0;

-- Helpful indexes
CREATE INDEX IF NOT EXISTS idx_rides_user_status ON rides (user_id, status);

-- Ensure ride_events table exists and has required columns
CREATE TABLE IF NOT EXISTS ride_events (
  event_id INT AUTO_INCREMENT PRIMARY KEY,
  ride_id INT NOT NULL,
  event_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

ALTER TABLE ride_events
  ADD COLUMN IF NOT EXISTS user_id INT NULL AFTER ride_id,
  ADD COLUMN IF NOT EXISTS event_type ENUM('START','PAUSE','RESUME','STOP') NOT NULL DEFAULT 'START';

CREATE INDEX IF NOT EXISTS idx_ride_events_ride_time ON ride_events (ride_id, event_time);

-- Ensure ride_locations table exists and has required columns
CREATE TABLE IF NOT EXISTS ride_locations (
  location_id INT AUTO_INCREMENT PRIMARY KEY,
  ride_id INT NOT NULL,
  captured_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

ALTER TABLE ride_locations
  ADD COLUMN IF NOT EXISTS user_id INT NULL AFTER ride_id,
  ADD COLUMN IF NOT EXISTS lat DECIMAL(9,6) NULL,
  ADD COLUMN IF NOT EXISTS `long` DECIMAL(9,6) NULL,
  ADD COLUMN IF NOT EXISTS accuracy FLOAT NULL,
  ADD COLUMN IF NOT EXISTS altitude FLOAT NULL,
  ADD COLUMN IF NOT EXISTS speed FLOAT NULL,
  ADD COLUMN IF NOT EXISTS heading FLOAT NULL,
  ADD COLUMN IF NOT EXISTS distance_from_start FLOAT NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_ride_locations_ride_id ON ride_locations (ride_id);
CREATE INDEX IF NOT EXISTS idx_ride_locations_user_id ON ride_locations (user_id);
CREATE INDEX IF NOT EXISTS idx_ride_locations_captured_at ON ride_locations (captured_at);

-- Note: Foreign keys intentionally omitted to avoid migration failures on existing data.
--       Application-level checks already ensure ownership by user.


