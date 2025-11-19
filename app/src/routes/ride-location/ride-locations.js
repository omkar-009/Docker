// const express = require("express");
// const router = express.Router();
// const pool = require("../../config/db");
// const Authorization = require("../../middleware/authorization");
// const fetchUser = require("../../middleware/fetchUser");
// const validateRequiredFields = require("../../middleware/validateRequiredFields");
// const sendResponse = require("../../utils/response");

// // Store ride location data
// router.post(
//   "/",
//   Authorization,
//   fetchUser,
//   validateRequiredFields(["ride_id", "lat", "long"]),
//   async (req, res) => {
//     try {
//       const { ride_id, lat, long, accuracy, altitude, speed, heading } = req.body;
//       const user_id = req.user.user_id;

//       // Verify the ride belongs to the user and is active
//       const [ride] = await pool.query(
//         "SELECT status FROM rides WHERE ride_id = ? AND user_id = ?",
//         [ride_id, user_id]
//       );

//       if (!ride.length || ride[0].status !== "ACTIVE") {
//         return sendResponse(res, 400, false, "Invalid or inactive ride");
//       }

//       // Insert location data
//       await pool.query(
//         `INSERT INTO ride_locations 
//          (ride_id, user_id, lat, long, accuracy, altitude, speed, heading) 
//          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
//         [ride_id, user_id, lat, long, accuracy, altitude, speed, heading]
//       );

//       sendResponse(res, 201, true, "Location data stored successfully");
//     } catch (err) {
//       console.error("Error storing location data:", err.message);
//       sendResponse(res, 500, false, "Internal server error", { error: err.message });
//     }
//   }
// );

// module.exports = router;
const express = require('express');
const router = express.Router();
const pool = require('../../config/db');
const Authorization = require('../../middleware/authorization');
const fetchUser = require('../../middleware/fetchUser');
const validateRequiredFields = require('../../middleware/validateRequiredFields');
const sendResponse = require('../../utils/response');

// Haversine distance in KM
function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // km
    const toRad = (deg) => deg * (Math.PI / 180);
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

// Store ride location data with enhanced validation
router.post('/', Authorization, fetchUser, validateRequiredFields(['ride_id', 'lat', 'long']), async (req, res) => {
    try {
        const { ride_id, lat, long, accuracy, altitude, speed, heading } = req.body;
        const user_id = req.user.user_id;

        // Validate coordinates
        if (typeof lat !== 'number' || typeof long !== 'number' || 
            lat < -90 || lat > 90 || long < -180 || long > 180) {
            return sendResponse(res, 400, false, 'Invalid coordinates');
        }

        // Verify the ride belongs to the user and is active
        const [rideRows] = await pool.execute(
            'SELECT status FROM rides WHERE ride_id = ? AND user_id = ?',
            [ride_id, user_id]
        );

        if (!rideRows.length) {
            return sendResponse(res, 404, false, 'Ride not found or not authorized');
        }

        const ride = rideRows[0];
        if (ride.status !== 'ACTIVE') {
            return sendResponse(res, 400, false, 'Cannot add location to inactive ride');
        }

        // Check for duplicate locations (avoid spam)
        const [recentLocationRows] = await pool.execute(`
            SELECT lat, \`long\` FROM ride_locations 
            WHERE ride_id = ? AND user_id = ? AND captured_at > DATE_SUB(NOW(), INTERVAL 5 SECOND)
            ORDER BY captured_at DESC LIMIT 1
        `, [ride_id, user_id]);

        if (recentLocationRows.length > 0) {
            const recentLocation = recentLocationRows[0];
            const distance = calculateDistance(
                recentLocation.lat,
                recentLocation.long,
                lat, 
                long
            );
            
            // Skip if moved less than 2 meters in 5 seconds (likely GPS noise)
            if (distance < 0.002) {
                return sendResponse(res, 200, true, 'Location too similar to recent entry, skipped');
            }
        }

        // Get previous location for this ride to compute incremental distance
        const [prevRows] = await pool.execute(
            `SELECT lat, \`long\`, captured_at FROM ride_locations 
             WHERE ride_id = ? AND user_id = ? 
             ORDER BY captured_at DESC LIMIT 1`,
            [ride_id, user_id]
        );

        let segmentKm = 0;
        if (prevRows.length > 0) {
            const prev = prevRows[0];
            segmentKm = calculateDistance(prev.lat, prev.long, lat, long);
        }

        // Fetch current ride cumulative to compute distance_from_start and update totals
        const [rideAggRows] = await pool.execute(
            'SELECT distance, COALESCE(max_speed, 0) AS max_speed FROM rides WHERE ride_id = ? AND user_id = ?',
            [ride_id, user_id]
        );

        const currentTotalKm = rideAggRows.length ? Number(rideAggRows[0].distance || 0) : 0;
        const newTotalKm = currentTotalKm + segmentKm;

        // Insert location with distance_from_start
        await pool.execute(`
            INSERT INTO ride_locations 
            (ride_id, user_id, lat, \`long\`, accuracy, altitude, speed, heading, captured_at, distance_from_start) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)
        `, [ride_id, user_id, lat, long, accuracy, altitude, speed, heading, Number(newTotalKm.toFixed(3))]);

        // Update ride: distance, current_speed, max_speed
        const currentSpeedKmh = Number((speed ?? 0).toFixed(2));
        const newMaxSpeed = Math.max(Number(rideAggRows[0]?.max_speed || 0), currentSpeedKmh);
        await pool.execute(
            'UPDATE rides SET distance = ?, current_speed = ?, max_speed = ? WHERE ride_id = ? AND user_id = ?',
            [Number(newTotalKm.toFixed(3)), currentSpeedKmh, Number(newMaxSpeed.toFixed(2)), ride_id, user_id]
        );

        // Respond with updated aggregates (two decimals where needed)
        return sendResponse(res, 201, true, 'Location data stored successfully', {
            distance: Number(newTotalKm.toFixed(2)),
            current_speed: Number(currentSpeedKmh.toFixed(2)),
            max_speed: Number(newMaxSpeed.toFixed(2))
        });

    } catch (err) {
        console.error('Error storing location data:', err.message);
        sendResponse(res, 500, false, 'Internal server error', { error: err.message });
    }
});

// Get locations for a specific ride
router.get('/:ride_id', Authorization, fetchUser, async (req, res) => {
    try {
        const { ride_id } = req.params;
        const user_id = req.user.user_id;

        // Verify ride ownership
        const [rideRows] = await pool.execute(
            'SELECT status FROM rides WHERE ride_id = ? AND user_id = ?',
            [ride_id, user_id]
        );

        if (!rideRows.length) {
            return sendResponse(res, 404, false, 'Ride not found or not authorized');
        }

        // Get locations
        const [locations] = await pool.execute(`
            SELECT 
                lat, \`long\`, accuracy, altitude, speed, heading, captured_at
            FROM ride_locations 
            WHERE ride_id = ? AND user_id = ? 
            ORDER BY captured_at ASC
        `, [ride_id, user_id]);

        sendResponse(res, 200, true, 'Ride locations fetched successfully', { 
            locations,
            count: locations.length 
        });

    } catch (err) {
        console.error('Error fetching ride locations:', err.message);
        sendResponse(res, 500, false, 'Internal server error', { error: err.message });
    }
});

// Helper function for distance calculation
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
    return R * c;
}

module.exports = router;
