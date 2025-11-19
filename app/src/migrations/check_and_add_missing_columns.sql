-- Safe migration - adds only missing columns (ignores errors if column exists)
-- Run each statement separately in phpMyAdmin

-- For ride_events table - add only if not exists
-- If you get "Duplicate column" error, skip that statement

-- Add event_type to ride_events (if missing)
ALTER TABLE `ride_events` 
ADD COLUMN `event_type` ENUM('START','PAUSE','RESUME','STOP') NOT NULL DEFAULT 'START';

-- For ride_locations table - add columns one by one
-- Skip any that give "Duplicate column" error

ALTER TABLE `ride_locations`
ADD COLUMN `lat` DECIMAL(9,6) NULL;

ALTER TABLE `ride_locations`
ADD COLUMN `long` DECIMAL(9,6) NULL;

ALTER TABLE `ride_locations`
ADD COLUMN `accuracy` FLOAT NULL;

ALTER TABLE `ride_locations`
ADD COLUMN `altitude` FLOAT NULL;

ALTER TABLE `ride_locations`
ADD COLUMN `speed` FLOAT NULL;

ALTER TABLE `ride_locations`
ADD COLUMN `heading` FLOAT NULL;

ALTER TABLE `ride_locations`
ADD COLUMN `distance_from_start` FLOAT NOT NULL DEFAULT 0;

-- Add indexes (safe - will ignore if exists)
CREATE INDEX IF NOT EXISTS idx_ride_events_ride_time ON ride_events (ride_id, event_time);
CREATE INDEX IF NOT EXISTS idx_ride_locations_ride_id ON ride_locations (ride_id);
CREATE INDEX IF NOT EXISTS idx_ride_locations_user_id ON ride_locations (user_id);
CREATE INDEX IF NOT EXISTS idx_ride_locations_captured_at ON ride_locations (captured_at);

