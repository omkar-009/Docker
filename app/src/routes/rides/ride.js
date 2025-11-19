const express = require('express');
const router = express.Router();
const pool = require('../../config/db');
const Authorization = require('../../middleware/authorization');
const fetchUser = require('../../middleware/fetchUser');
const validateRequiredFields = require('../../middleware/validateRequiredFields');
const sendResponse = require('../../utils/response');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadPath = path.join(__dirname, '../../../uploads/routes');
    if (!fs.existsSync(uploadPath)) {
      fs.mkdirSync(uploadPath, { recursive: true });
    }
    cb(null, uploadPath);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'route-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB limit
  },
  fileFilter: function (req, file, cb) {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'), false);
    }
  }
});

// Formula for distance calculation
function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Earth's radius in km
    const toRad = (degrees) => degrees * (Math.PI / 180);
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const lat1Rad = toRad(lat1);
    const lat2Rad = toRad(lat2);
    
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(lat1Rad) * Math.cos(lat2Rad) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distance = R * c;
    return Number(distance.toFixed(3));
}

// Helper function to validate coordinates
function isValidCoordinate(lat, lon) {
    return typeof lat === 'number' && typeof lon === 'number' &&
           lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

// 🔥 FIXED: Check for active rides endpoint
router.get('/active-ride', Authorization, fetchUser, async (req, res) => {
    try {
        const userId = req.user.user_id;
        
        const [rows] = await pool.execute(
            `SELECT 
                r.*,
                COALESCE(r.distance, 0) as distance,
                COALESCE(TIMESTAMPDIFF(SECOND, r.ride_date, NOW()), 0) as ride_duration
             FROM rides r
             WHERE r.user_id = ? AND r.status IN ('ACTIVE', 'PAUSED') 
             ORDER BY r.ride_date DESC LIMIT 1`,
            [userId]
        );
        
        if (rows.length > 0) {
            const activeRide = rows[0];
            sendResponse(res, 200, true, 'Active ride found', activeRide);
        } else {
            sendResponse(res, 200, true, 'No active rides', null);
        }
    } catch (error) {
        console.error('Error checking active rides:', error);
        sendResponse(res, 500, false, 'Server error', { error: error.message });
    }
});

// 🔥 FIXED: Start a ride with proper validation
router.post('/rides', Authorization, fetchUser, validateRequiredFields(['start_lat', 'start_long']), async (req, res) => {
    let conn;
    try {
        const { start_lat, start_long, mode = 'RUNNING' } = req.body;
        const user_id = req.user.user_id;

        // Validate coordinates
        if (!isValidCoordinate(start_lat, start_long)) {
            return sendResponse(res, 400, false, 'Invalid start coordinates');
        }

        // Validate mode
        if (!['RUNNING', 'CYCLING'].includes(mode)) {
            return sendResponse(res, 400, false, 'Invalid mode. Must be RUNNING or CYCLING');
        }

        // Transaction to avoid partial inserts
        conn = await pool.getConnection();
        await conn.beginTransaction();

        // Create new ride
        const [result] = await conn.execute(
            'INSERT INTO rides (user_id, start_lat, start_long, mode, ride_date, status) VALUES (?, ?, ?, ?, NOW(), ?)',
            [user_id, start_lat, start_long, mode, 'ACTIVE']
        );

        const ride_id = result.insertId;

        // Log ride start event
        await conn.execute(
            'INSERT INTO ride_events (ride_id, user_id, event_type, event_time) VALUES (?, ?, ?, NOW())',
            [ride_id, user_id, 'START']
        );

        // Add initial location to ride_locations
        await conn.execute(
            'INSERT INTO ride_locations (ride_id, user_id, lat, `long`, captured_at, distance_from_start) VALUES (?, ?, ?, ?, NOW(), 0)',
            [ride_id, user_id, start_lat, start_long]
        );

        await conn.commit();
        conn.release();

        sendResponse(res, 201, true, 'Ride started successfully', {
            ride_id,
            user_id,
            start_lat,
            start_long,
            mode,
            status: 'ACTIVE'
        });

    } catch (err) {
        if (conn) {
            try { await conn.rollback(); } catch (_) {}
            try { conn.release(); } catch (_) {}
        }
        console.error('Error in POST /rides:', err.message);
        sendResponse(res, 500, false, 'Internal server error', { error: err.message });
    }
});

// 🔥 FIXED: Pause a ride
router.post('/rides/:ride_id/pause', Authorization, fetchUser, async (req, res) => {
    try {
        const { ride_id } = req.params;
        const user_id = req.user.user_id;
        
        console.log('Pause ride request:', { ride_id, user_id, body: req.body });

        // Check if ride exists and belongs to user
        const [rideRows] = await pool.execute(
            'SELECT status FROM rides WHERE ride_id = ? AND user_id = ?',
            [ride_id, user_id]
        );

        if (!rideRows.length) {
            return sendResponse(res, 404, false, 'Ride not found or not authorized');
        }

        const ride = rideRows[0];
        if (ride.status !== 'ACTIVE') {
            return sendResponse(res, 400, false, 'Cannot pause ride. Ride is not active.');
        }

        // Update ride status
        await pool.execute(
            'UPDATE rides SET status = ? WHERE ride_id = ?',
            ['PAUSED', ride_id]
        );

        // Log pause event
        await pool.execute(
            'INSERT INTO ride_events (ride_id, user_id, event_type, event_time) VALUES (?, ?, ?, NOW())',
            [ride_id, user_id, 'PAUSE']
        );

        sendResponse(res, 200, true, 'Ride paused successfully');

    } catch (err) {
        console.error('Error in POST /rides/:ride_id/pause:', err.message);
        sendResponse(res, 500, false, 'Internal server error', { error: err.message });
    }
});

// 🔥 FIXED: Resume a ride
router.post('/rides/:ride_id/resume', Authorization, fetchUser, async (req, res) => {
    try {
        const { ride_id } = req.params;
        const user_id = req.user.user_id;
        
        console.log('Resume ride request:', { ride_id, user_id, body: req.body });

        // Check if ride exists and belongs to user
        const [rideRows] = await pool.execute(
            'SELECT status FROM rides WHERE ride_id = ? AND user_id = ?',
            [ride_id, user_id]
        );

        if (!rideRows.length) {
            return sendResponse(res, 404, false, 'Ride not found or not authorized');
        }

        const ride = rideRows[0];
        if (ride.status !== 'PAUSED') {
            return sendResponse(res, 400, false, 'Cannot resume ride. Ride is not paused.');
        }

        // Update ride status
        await pool.execute(
            'UPDATE rides SET status = ? WHERE ride_id = ?',
            ['ACTIVE', ride_id]
        );

        // Log resume event
        await pool.execute(
            'INSERT INTO ride_events (ride_id, user_id, event_type, event_time) VALUES (?, ?, ?, NOW())',
            [ride_id, user_id, 'RESUME']
        );

        sendResponse(res, 200, true, 'Ride resumed successfully');

    } catch (err) {
        console.error('Error in POST /rides/:ride_id/resume:', err.message);
        sendResponse(res, 500, false, 'Internal server error', { error: err.message });
    }
});

// 🔥 FIXED: Stop a ride with enhanced calculations
router.post('/rides/:ride_id/stop', Authorization, fetchUser, validateRequiredFields(['end_lat', 'end_long']), async (req, res) => {
    try {
        const { ride_id } = req.params;
        const { end_lat, end_long, distance: providedDistance, ride_duration: providedDuration } = req.body;
        const user_id = req.user.user_id;

        // Validate end coordinates
        if (!isValidCoordinate(end_lat, end_long)) {
            return sendResponse(res, 400, false, 'Invalid end coordinates');
        }

        // Get ride details
        const [rideRows] = await pool.execute(
            'SELECT status, start_lat, start_long, mode FROM rides WHERE ride_id = ? AND user_id = ?',
            [ride_id, user_id]
        );

        if (!rideRows.length) {
            return sendResponse(res, 404, false, 'Ride not found or not authorized');
        }

        const rideData = rideRows[0];
        if (rideData.status === 'STOPPED') {
            return sendResponse(res, 400, false, 'Ride is already stopped');
        }

        // Use provided distance or calculate from locations
        let totalDistance = providedDistance || 0;
        
        if (!providedDistance) {
            // Calculate distance from route points
            const [locations] = await pool.execute(
                'SELECT lat, `long` FROM ride_locations WHERE ride_id = ? AND user_id = ? ORDER BY captured_at ASC',
                [ride_id, user_id]
            );

            if (locations.length > 1) {
                for (let i = 1; i < locations.length; i++) {
                    const prev = locations[i - 1];
                    const curr = locations[i];
                    totalDistance += calculateDistance(prev.lat, prev.long, curr.lat, curr.long);
                }
                // Add distance from last tracked point to end point
                const lastLocation = locations[locations.length - 1];
                totalDistance += calculateDistance(lastLocation.lat, lastLocation.long, end_lat, end_long);
            } else {
                // Fallback: direct distance from start to end
                totalDistance = calculateDistance(rideData.start_lat, rideData.start_long, end_lat, end_long);
            }
        }

        // Calculate carbon savings
        const carbonSavedPerKm = rideData.mode === 'CYCLING' ? 0.042 : 0.089;
        const carbonSaved = totalDistance * carbonSavedPerKm;

        // Use provided duration or calculate from events
        let totalTime = providedDuration || 0;
        
        if (!providedDuration) {
            // Calculate ride duration from events
            const [events] = await pool.execute(
                'SELECT event_type, event_time FROM ride_events WHERE ride_id = ? AND user_id = ? ORDER BY event_time ASC',
                [ride_id, user_id]
            );

            let lastStart = null;
            let isPaused = false;

            events.forEach(event => {
                const eventTime = new Date(event.event_time);
                
                if (event.event_type === 'START' || event.event_type === 'RESUME') {
                    lastStart = eventTime;
                    isPaused = false;
                } else if (event.event_type === 'PAUSE' && lastStart) {
                    totalTime += (eventTime - lastStart) / 1000;
                    isPaused = true;
                }
            });

            // Add time from last start to now if not paused
            if (lastStart && !isPaused) {
                totalTime += (new Date() - lastStart) / 1000;
            }
        }

        // Log stop event
        await pool.execute(
            'INSERT INTO ride_events (ride_id, user_id, event_type, event_time) VALUES (?, ?, ?, NOW())',
            [ride_id, user_id, 'STOP']
        );

        // Add final location
        await pool.execute(
            'INSERT INTO ride_locations (ride_id, user_id, lat, `long`, captured_at) VALUES (?, ?, ?, ?, NOW())',
            [ride_id, user_id, end_lat, end_long]
        );

        // Update ride with final data
        await pool.execute(
            'UPDATE rides SET distance = ?, carbon_saved = ?, ride_duration = ?, status = ?, end_lat = ?, end_long = ? WHERE ride_id = ?',
            [Number(totalDistance.toFixed(3)), Number(carbonSaved.toFixed(2)), Math.floor(totalTime), 'STOPPED', end_lat, end_long, ride_id]
        );

        sendResponse(res, 200, true, 'Ride stopped successfully', {
            ride_duration: Math.floor(totalTime),
            distance: Number(totalDistance.toFixed(2)),
            carbon_saved: Number(carbonSaved.toFixed(2))
        });

    } catch (err) {
        console.error('Error in POST /rides/:ride_id/stop:', err.message);
        sendResponse(res, 500, false, 'Internal server error', { error: err.message });
    }
});

// Note: /ride-location endpoint is now handled by separate ride-locations.js router
// This duplicate has been removed to avoid conflicts

// Get all rides count
router.get('/getallrides', Authorization, fetchUser, async (req, res) => {
    try {
        const user_id = req.user.user_id;

        const [rows] = await pool.execute(
            'SELECT COUNT(*) AS total_rides FROM rides WHERE user_id = ?',
            [user_id]
        );

        sendResponse(res, 200, true, 'All rides fetched successfully', {
            total_rides: rows[0].total_rides,
        });
    } catch (err) {
        console.error('Error in GET /getallrides:', err.message);
        sendResponse(res, 500, false, 'Internal server error', { error: err.message });
    }
});

// Get total distance
router.get('/getalldistance', Authorization, fetchUser, async (req, res) => {
    try {
        const user_id = req.user.user_id;
        
        const [rows] = await pool.execute(
            'SELECT COALESCE(SUM(distance), 0) AS total_distance FROM rides WHERE user_id = ?',
            [user_id]
        );

        sendResponse(res, 200, true, 'Total distance fetched successfully', {
            total_distance: Number(rows[0].total_distance.toFixed(2)),
        });
    } catch (err) {
        console.error('Error in GET /getalldistance:', err.message);
        sendResponse(res, 500, false, 'Internal server error', { error: err.message });
    }
});

// Get total carbon saved
router.get('/carbonsaved', Authorization, fetchUser, async (req, res) => {
    try {
        const user_id = req.user.user_id;

        const [rows] = await pool.execute(
            'SELECT COALESCE(SUM(carbon_saved), 0) AS total_carbon_saved FROM rides WHERE user_id = ?',
            [user_id]
        );

        sendResponse(res, 200, true, 'Total carbon saved fetched successfully', {
            total_carbon_saved: Number(rows[0].total_carbon_saved.toFixed(2)),
        });
    } catch (err) {
        console.error('Error in GET /carbonsaved:', err.message);
        sendResponse(res, 500, false, 'Internal server error', { error: err.message });
    }
});

// Upload route image - handles both file uploads and base64 images
router.post('/upload-route-image', Authorization, fetchUser, async (req, res) => {
    try {
        console.log('═══════════════════════════════════════════════════════');
        console.log('📸 UPLOAD ROUTE IMAGE REQUEST RECEIVED');
        console.log('═══════════════════════════════════════════════════════');
        console.log('Request method:', req.method);
        console.log('Request URL:', req.url);
        console.log('Request headers content-type:', req.headers['content-type']);
        console.log('Request headers content-length:', req.headers['content-length']);
        console.log('Request body is object:', typeof req.body === 'object');
        console.log('Request body keys:', req.body ? Object.keys(req.body) : 'null/undefined');
        console.log('Request body ride_id:', req.body?.ride_id, 'Type:', typeof req.body?.ride_id);
        console.log('Request body route_image exists:', !!req.body?.route_image);
        console.log('Request body route_image type:', typeof req.body?.route_image);
        if (req.body?.route_image) {
            console.log('Request body route_image length:', req.body.route_image.length);
            console.log('Request body route_image starts with data:image:', req.body.route_image.startsWith('data:image'));
            console.log('Request body route_image first 100 chars:', req.body.route_image.substring(0, 100));
        } else {
            console.log('❌ route_image is missing from request body');
        }
        console.log('═══════════════════════════════════════════════════════');
        
        const { ride_id: rideIdRaw, route_image } = req.body;
        const user_id = req.user.user_id;

        // Convert ride_id to number if it's a string
        const ride_id = typeof rideIdRaw === 'string' ? parseInt(rideIdRaw, 10) : rideIdRaw;

        console.log('User ID:', user_id);
        console.log('Ride ID (raw):', rideIdRaw, 'Type:', typeof rideIdRaw);
        console.log('Ride ID (converted):', ride_id, 'Type:', typeof ride_id);

        if (!ride_id || isNaN(ride_id)) {
            console.error('❌ Ride ID is missing or invalid');
            return sendResponse(res, 400, false, 'Ride ID is required and must be a valid number');
        }

        // Check if ride exists and belongs to user
        const [rideRows] = await pool.execute(
            'SELECT ride_id, route_image FROM rides WHERE ride_id = ? AND user_id = ?',
            [ride_id, user_id]
        );

        console.log('Ride check result:', rideRows.length, 'rows found');
        if (rideRows.length > 0) {
            console.log('Current route_image in DB:', rideRows[0].route_image);
        }

        if (!rideRows.length) {
            console.error('❌ Ride not found or not authorized');
            return sendResponse(res, 404, false, 'Ride not found or not authorized');
        }

        let imagePath = null;

        // Handle base64 image (from react-native-view-shot)
        if (route_image && typeof route_image === 'string' && route_image.startsWith('data:image')) {
            console.log('📷 Processing base64 image...');
            try {
                // Extract base64 data
                const base64Data = route_image.replace(/^data:image\/\w+;base64,/, '');
                console.log('Base64 data length:', base64Data.length);
                
                if (!base64Data || base64Data.length === 0) {
                    console.error('❌ Base64 data is empty');
                    return sendResponse(res, 400, false, 'Base64 image data is empty');
                }
                
                const buffer = Buffer.from(base64Data, 'base64');
                console.log('Buffer size:', buffer.length, 'bytes');
                
                // Generate filename - detect image type from data URI
                const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
                const imageType = route_image.includes('data:image/png') ? 'png' : 'jpg';
                const filename = `route-${ride_id}-${uniqueSuffix}.${imageType}`;
                const uploadPath = path.join(__dirname, '../../../uploads/routes');
                
                console.log('Upload path:', uploadPath);
                
                // Ensure directory exists
                if (!fs.existsSync(uploadPath)) {
                    console.log('Creating upload directory:', uploadPath);
                    fs.mkdirSync(uploadPath, { recursive: true });
                }
                
                // Save file
                const filePath = path.join(uploadPath, filename);
                console.log('Saving file to:', filePath);
                fs.writeFileSync(filePath, buffer);
                
                // Verify file was saved
                if (fs.existsSync(filePath)) {
                    const stats = fs.statSync(filePath);
                    console.log('✅ File saved successfully, size:', stats.size, 'bytes');
                } else {
                    console.error('❌ File was not saved');
                    return sendResponse(res, 500, false, 'Failed to save image file');
                }
                
                imagePath = `/uploads/routes/${filename}`;
                console.log(`✅ Base64 image saved: ${imagePath}`);
            } catch (base64Error) {
                console.error('❌ Error saving base64 image:', base64Error);
                console.error('Error details:', base64Error.message);
                console.error('Error stack:', base64Error.stack);
                return sendResponse(res, 500, false, 'Failed to save base64 image', { error: base64Error.message });
            }
        } 
        // Handle file upload (multer)
        else if (req.file) {
            imagePath = `/uploads/routes/${req.file.filename}`;
            console.log(`✅ File upload saved: ${imagePath}`);
        } else {
            console.error('❌ No image data provided');
            console.log('route_image value:', route_image ? route_image.substring(0, 100) + '...' : 'null/undefined');
            return sendResponse(res, 400, false, 'No image file or base64 data provided');
        }

        if (!imagePath) {
            console.error('❌ imagePath is null');
            return sendResponse(res, 400, false, 'Failed to process image');
        }

        console.log('📝 Updating database with image path:', imagePath);
        console.log('📝 Image path length:', imagePath.length);
        console.log('📝 Ride ID for update:', ride_id, 'Type:', typeof ride_id);
        
        // Double-check ride exists before update
        const [preUpdateCheck] = await pool.execute(
            'SELECT ride_id, user_id, route_image FROM rides WHERE ride_id = ? AND user_id = ?',
            [ride_id, user_id]
        );
        
        if (preUpdateCheck.length === 0) {
            console.error('❌ Ride not found before UPDATE - cannot proceed');
            return sendResponse(res, 404, false, 'Ride not found or not authorized');
        }
        
        console.log('✅ Ride found before UPDATE. Current route_image:', preUpdateCheck[0].route_image);
        
        // Update route_image in database
        try {
            const [updateResult] = await pool.execute(
                'UPDATE rides SET route_image = ? WHERE ride_id = ? AND user_id = ?',
                [imagePath, ride_id, user_id]
            );

            console.log('Update result:', JSON.stringify(updateResult, null, 2));
            console.log('Rows affected:', updateResult.affectedRows);
            console.log('Changed rows:', updateResult.changedRows);
            
            if (updateResult.affectedRows === 0) {
                console.error('❌ UPDATE query affected 0 rows - update failed!');
                console.error('This might mean:');
                console.error('  - Ride ID does not match');
                console.error('  - User ID does not match');
                console.error('  - Ride does not exist');
                return sendResponse(res, 500, false, 'Failed to update database - no rows affected');
            }
            
            console.log(`✅ Route screenshot saved for ride ${ride_id}: ${imagePath}`);
        } catch (updateError) {
            console.error('❌ Database UPDATE error:', updateError.message);
            console.error('Error code:', updateError.code);
            console.error('Error SQL state:', updateError.sqlState);
            console.error('Error stack:', updateError.stack);
            return sendResponse(res, 500, false, 'Database update failed', { error: updateError.message });
        }
        
        // Verify the update
        const [verifyRows] = await pool.execute(
            'SELECT route_image FROM rides WHERE ride_id = ? AND user_id = ?',
            [ride_id, user_id]
        );
        
        if (verifyRows.length > 0) {
            const actualRouteImage = verifyRows[0].route_image;
            console.log(`✅ Verified route_image in DB:`, actualRouteImage);
            console.log(`✅ Verification - Image path length in DB:`, actualRouteImage ? actualRouteImage.length : 'NULL');
            
            if (actualRouteImage !== imagePath) {
                console.error('❌ WARNING: Route image mismatch!');
                console.error('Expected:', imagePath, '(length:', imagePath.length, ')');
                console.error('Actual:', actualRouteImage, '(length:', actualRouteImage ? actualRouteImage.length : 'NULL', ')');
            } else {
                console.log('✅ Route image matches perfectly in database');
            }
        } else {
            console.error('❌ Could not verify route_image - ride not found after update');
        }

        sendResponse(res, 200, true, 'Route image uploaded successfully', {
            image_path: imagePath,
            route_image: imagePath,
            verified: verifyRows[0]?.route_image === imagePath
        });

    } catch (err) {
        console.error('❌ Error in POST /upload-route-image:', err.message);
        console.error('Error stack:', err.stack);
        sendResponse(res, 500, false, 'Internal server error', { error: err.message });
    }
});

// Get ride history - MUST be before /rides/:ride_id to avoid route conflict
router.get('/rides/history', Authorization, fetchUser, async (req, res) => {
    try {
        const user_id = req.user.user_id;
        const { page = 1, limit = 20, status = 'all' } = req.query;
        const offset = (page - 1) * limit;

        let whereClause = 'WHERE user_id = ?';
        let queryParams = [user_id];

        if (status !== 'all') {
            whereClause += ' AND status = ?';
            queryParams.push(status);
        }

        const [rides] = await pool.execute(`
            SELECT 
                ride_id,
                mode,
                distance,
                carbon_saved,
                ride_date,
                ride_duration,
                status,
                start_lat,
                start_long,
                end_lat,
                end_long,
                route_image
            FROM rides 
            ${whereClause}
            ORDER BY ride_date DESC 
            LIMIT ? OFFSET ?
        `, [...queryParams, parseInt(limit), offset]);

        // Get total count
        const [totalResult] = await pool.execute(`
            SELECT COUNT(*) as total FROM rides ${whereClause}
        `, queryParams);

        const total = totalResult[0].total;

        // Log route_image for debugging
        console.log('GET /rides/history - Rides returned:', rides.length);
        rides.forEach((ride, index) => {
            console.log(`Ride ${index + 1} (ID: ${ride.ride_id}): route_image =`, ride.route_image || 'NULL');
        });

        sendResponse(res, 200, true, 'Ride history fetched successfully', {
            rides,
            pagination: {
                current_page: parseInt(page),
                per_page: parseInt(limit),
                total_rides: total,
                total_pages: Math.ceil(total / limit)
            }
        });

    } catch (err) {
        console.error('Error in GET /rides/history:', err.message);
        sendResponse(res, 500, false, 'Internal server error', { error: err.message });
    }
});

// Get single ride by ID - MUST be after /rides/history to avoid route conflict
router.get('/rides/:ride_id', Authorization, fetchUser, async (req, res) => {
    try {
      const { ride_id } = req.params;
      const user_id = req.user.user_id;
      console.log('GET /rides/:ride_id - Request:', { ride_id, user_id, ride_id_type: typeof ride_id });
      
      // Try both string and number comparison
      const [rows] = await pool.execute(
        `SELECT 
          ride_id,
          user_id,
          ride_date,
          distance,
          carbon_saved,
          ride_duration,
          status,
          mode,
          start_lat,
          start_long,
          end_lat,
          end_long,
          route_image,
          current_speed,
          max_speed
        FROM rides 
        WHERE (ride_id = ? OR ride_id = ?) AND user_id = ?`,
        [ride_id, parseInt(ride_id), user_id]
      );
      
      console.log('GET /rides/:ride_id - Query result:', rows.length, 'rows found');
      
      if (!rows.length) {
        console.log('GET /rides/:ride_id - Ride not found for ride_id:', ride_id, 'user_id:', user_id);
        return sendResponse(res, 404, false, 'Ride not found');
      }
      
      const rideData = rows[0];
      
      // Calculate pace (min/km) from duration (seconds) and distance (km)
      let pace = null;
      if (rideData.distance && rideData.distance > 0 && rideData.ride_duration && rideData.ride_duration > 0) {
        // Pace = duration in minutes / distance in km
        const paceMinutes = (rideData.ride_duration / 60) / rideData.distance;
        const minutes = Math.floor(paceMinutes);
        const seconds = Math.floor((paceMinutes - minutes) * 60);
        pace = `${minutes}:${seconds.toString().padStart(2, '0')}`;
      }
      
      // Add pace to response
      const responseData = {
        ...rideData,
        pace: pace
      };
      
      console.log('GET /rides/:ride_id - Route image in response:', rideData.route_image);
      console.log('GET /rides/:ride_id - Calculated pace:', pace);
      console.log('GET /rides/:ride_id - Full ride data:', JSON.stringify(responseData, null, 2));
      
      sendResponse(res, 200, true, 'Ride fetched', responseData);
    } catch (err) {
      console.error('Error in GET /rides/:ride_id:', err.message);
      sendResponse(res, 500, false, 'Internal server error', { error: err.message });
    }
  });

module.exports = router;
