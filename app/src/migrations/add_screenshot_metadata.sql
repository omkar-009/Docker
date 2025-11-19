-- Add screenshot metadata columns to rides table
ALTER TABLE rides 
ADD COLUMN screenshot_type VARCHAR(50) DEFAULT 'route' COMMENT 'Type of screenshot (route, top_angle_route, etc.)',
ADD COLUMN screenshot_captured_at TIMESTAMP NULL COMMENT 'When the screenshot was captured';

-- Add index for better query performance
CREATE INDEX idx_rides_screenshot_type ON rides(screenshot_type);
CREATE INDEX idx_rides_screenshot_captured ON rides(screenshot_captured_at);
