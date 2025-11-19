-- Migration to add route_image and mode columns to rides table
-- Run this script to add the route_image column for storing route screenshots and mode column

USE cyclist;

-- Add mode column to rides table (if not exists)
ALTER TABLE rides 
ADD COLUMN mode ENUM('RUNNING', 'CYCLING') NOT NULL DEFAULT 'RUNNING' 
COMMENT 'Type of activity (running or cycling)' 
AFTER status;

-- Add route_image column to rides table
ALTER TABLE rides 
ADD COLUMN route_image VARCHAR(255) NULL 
COMMENT 'Path to the route screenshot image' 
AFTER end_long;

-- Add index for better query performance
CREATE INDEX idx_rides_route_image ON rides(route_image);

-- Update existing rides to have NULL route_image (optional)
-- UPDATE rides SET route_image = NULL WHERE route_image IS NULL;
