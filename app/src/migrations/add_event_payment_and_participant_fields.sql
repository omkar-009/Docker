-- Add ispayment flag to events table
ALTER TABLE events
ADD COLUMN IF NOT EXISTS ispayment ENUM('yes','no') NOT NULL DEFAULT 'no' AFTER event_type;

-- Extend event_participants table to store full registration details
ALTER TABLE event_participants
ADD COLUMN IF NOT EXISTS age INT NULL AFTER full_name,
ADD COLUMN IF NOT EXISTS gender VARCHAR(20) NULL AFTER age,
ADD COLUMN IF NOT EXISTS contact_number VARCHAR(30) NULL AFTER gender,
ADD COLUMN IF NOT EXISTS has_cycling_gear ENUM('yes','no') NULL AFTER contact_number,
ADD COLUMN IF NOT EXISTS needs_tshirt ENUM('yes','no') NULL AFTER has_cycling_gear,
ADD COLUMN IF NOT EXISTS payment_option VARCHAR(20) NULL AFTER needs_tshirt;

