-- Create nearby table for storing nearby places data
CREATE TABLE IF NOT EXISTS nearby (
    nearby_id INT AUTO_INCREMENT PRIMARY KEY,
    image VARCHAR(500),
    shop_name VARCHAR(255) NOT NULL,
    category ENUM('hospital', 'medical_shop', 'cycle_repairing_shop', 'hotel') NOT NULL,
    location TEXT NOT NULL,
    location_link VARCHAR(500),
    rating DECIMAL(2,1) DEFAULT 0.0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Insert sample data
INSERT IGNORE INTO nearby (shop_name, category, location, location_link, rating, image) VALUES 
('City General Hospital', 'hospital', '123 Main Street, Downtown', 'https://maps.google.com/?q=123+Main+Street+Downtown', 4.5, 'https://via.placeholder.com/300x200/4CAF50/FFFFFF?text=Hospital'),
('Health Plus Pharmacy', 'medical_shop', '456 Health Avenue, Medical District', 'https://maps.google.com/?q=456+Health+Avenue+Medical+District', 4.2, 'https://via.placeholder.com/300x200/2196F3/FFFFFF?text=Medical+Shop'),
('Bike Repair Center', 'cycle_repairing_shop', '789 Cycle Lane, Sports Area', 'https://maps.google.com/?q=789+Cycle+Lane+Sports+Area', 4.8, 'https://via.placeholder.com/300x200/FF9800/FFFFFF?text=Cycle+Repair'),
('Grand Hotel', 'hotel', '321 Luxury Boulevard, Hotel District', 'https://maps.google.com/?q=321+Luxury+Boulevard+Hotel+District', 4.6, 'https://via.placeholder.com/300x200/9C27B0/FFFFFF?text=Hotel'),
('Community Medical Center', 'hospital', '555 Health Plaza, West District', 'https://maps.google.com/?q=555+Health+Plaza+West+District', 4.3, 'https://via.placeholder.com/300x200/4CAF50/FFFFFF?text=Medical+Center'),
('Speed Cycle Service', 'cycle_repairing_shop', '200 Bike Street, Sports Zone', 'https://maps.google.com/?q=200+Bike+Street+Sports+Zone', 4.7, 'https://via.placeholder.com/300x200/FF9800/FFFFFF?text=Bike+Service');
