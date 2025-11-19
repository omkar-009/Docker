const express = require("express");
const router = express.Router();
const pool = require("../../config/db");
const Authorization = require("../../middleware/authorization");
const fetchUser = require("../../middleware/fetchUser");
const sendResponse = require("../../utils/response");


// Get all nearby entries
router.get(
  "/getall", 
  Authorization,
  fetchUser,
  async (req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT 
            nearby_id, 
            image, 
            shop_name, 
            lat,
            longitude,
            category, 
            buisness_description,
            time, 
            working_days, 
            address, 
            geolocation_link, 
            rating, 
            contact_no,
            whatsapp_no,
            created_at, 
            updated_at 
            FROM nearby ORDER BY created_at DESC`
        );

        sendResponse(res, 200, true, "Nearby entries fetched successfully", rows);

    } catch (error) {
        console.error("Error fetching nearby entries:", error);
        sendResponse(res, 500, false, "Internal server error", null);
    }
  }
);

// Get nearby places within radius (5km default)
router.get(
  "/getnearby",
  Authorization,
  fetchUser,
  async (req, res) => {
    try {
      const { lat, longitude, radius = 5, category, sortBy = "distance" } = req.query;

      // Validate required parameters
      if (!lat || !longitude) {
        return sendResponse(res, 400, false, "Latitude and longitude are required", null);
      }

      const userLat = parseFloat(lat);
      const userLng = parseFloat(longitude);
      const radiusKm = parseFloat(radius) || 5;

      if (isNaN(userLat) || isNaN(userLng) || isNaN(radiusKm)) {
        return sendResponse(res, 400, false, "Invalid coordinates or radius", null);
      }

      // Build category filter
      let categoryFilter = "";
      const queryParams = [userLat, userLng, userLat, radiusKm];
      
      if (category && category !== "all") {
        categoryFilter = "AND category = ?";
        queryParams.push(category);
      }

      // Calculate distance using Haversine formula
      // Distance in kilometers
      const distanceQuery = `(
        6371 * acos(
          cos(radians(?)) * 
          cos(radians(lat)) * 
          cos(radians(longitude) - radians(?)) + 
          sin(radians(?)) * 
          sin(radians(lat))
        )
      ) AS distance`;

      // Build sort order
      let orderBy = "distance ASC"; // Default: nearest first
      if (sortBy === "rating") {
        orderBy = "rating DESC, distance ASC";
      } else if (sortBy === "name") {
        orderBy = "shop_name ASC, distance ASC";
      }

      const [rows] = await pool.query(
        `SELECT 
          nearby_id, 
          image, 
          shop_name,
          lat,
          longitude,
          category, 
          buisness_description,
          time, 
          working_days, 
          address, 
          geolocation_link, 
          rating, 
          contact_no,
          whatsapp_no,
          created_at, 
          updated_at,
          ${distanceQuery}
        FROM nearby
        WHERE lat IS NOT NULL 
          AND longitude IS NOT NULL
          ${categoryFilter}
        HAVING distance <= ?
        ORDER BY ${orderBy}`,
        queryParams
      );

      sendResponse(res, 200, true, "Nearby places fetched successfully", rows);

    } catch (error) {
      console.error("Error fetching nearby places:", error);
      sendResponse(res, 500, false, "Internal server error", null);
    }
  }
);



router.post(
  "/rating/:nearby_id",
  Authorization,
  fetchUser,
  async (req, res) => {
    const connection = await pool.getConnection();
    try {
      const { nearby_id } = req.params;
      const { rating } = req.body;
      const user_id = req.user.user_id;

      const nearbyId = parseInt(nearby_id, 10);
      if (isNaN(nearbyId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid nearby_id",
        });
      }

      if (typeof rating !== "number" || rating < 0 || rating > 5) {
        return res.status(400).json({
          success: false,
          message: "Rating must be a number between 0 and 5",
        });
      }

      await connection.beginTransaction();

      // ✅ Check if nearby exists
      const [exists] = await connection.query(
        "SELECT 1 FROM nearby WHERE nearby_id = ?",
        [nearbyId]
      );
      if (exists.length === 0) {
        await connection.rollback();
        return res.status(404).json({
          success: false,
          message: "Nearby shop not found",
        });
      }

      // ✅ Check if user already rated
      const [existing] = await connection.query(
        "SELECT rating_id, rating FROM nearby_ratings WHERE nearby_id = ? AND user_id = ?",
        [nearbyId, user_id]
      );

      let action = "";

      if (existing.length > 0) {
        // 🔁 If already rated → update rating
        await connection.query(
          "UPDATE nearby_ratings SET rating = ? WHERE nearby_id = ? AND user_id = ?",
          [rating, nearbyId, user_id]
        );
        action = "updated";
      } else {
        // ➕ Else → add new rating
        await connection.query(
          "INSERT INTO nearby_ratings (nearby_id, user_id, rating) VALUES (?, ?, ?)",
          [nearbyId, user_id, rating]
        );
        action = "added";
      }

      // ✅ Recalculate average
      const [avgResult] = await connection.query(
        "SELECT IFNULL(AVG(rating), 0) AS avg_rating FROM nearby_ratings WHERE nearby_id = ?",
        [nearbyId]
      );
      const avgRating = parseFloat(avgResult[0].avg_rating.toFixed(1));

      // ✅ Update main table
      await connection.query(
        "UPDATE nearby SET rating = ? WHERE nearby_id = ?",
        [avgRating, nearbyId]
      );

      await connection.commit();

      res.json({
        success: true,
        message:
          action === "added"
            ? "Rating added successfully"
            : action === "updated"
            ? "Rating updated successfully"
            : "Rating removed successfully",
        average_rating: avgRating,
        action,
        user_rating: rating,
      });
    } catch (error) {
      await connection.rollback();
      console.error("Rating API Error:", error);
      res
        .status(500)
        .json({ success: false, message: "Internal server error" });
    } finally {
      connection.release();
    }
  }
);

// Toggle Rating 
// router.post(
//   "/rating/:nearby_id",
//   Authorization,
//   fetchUser,
//   async (req, res) => {
//     const connection = await pool.getConnection();
//     try {
//       const { nearby_id } = req.params;
//       const { rating } = req.body;
//       const user_id = req.user.user_id;

//       const nearbyId = parseInt(nearby_id, 10);
//       if (isNaN(nearbyId)) {
//         return res.status(400).json({
//           success: false,
//           message: "Invalid nearby_id",
//         });
//       }

//       if (typeof rating !== "number" || rating < 0 || rating > 5) {
//         return res.status(400).json({
//           success: false,
//           message: "Rating must be a number between 0 and 5",
//         });
//       }

//       await connection.beginTransaction();

//       const [existsResult] = await connection.query(
//         "SELECT COUNT(*) as count FROM nearby WHERE nearby_id = ?",
//         [nearbyId]
//       );
//       if (existsResult[0].count === 0) {
//         await connection.rollback();
//         return res.status(404).json({
//           success: false,
//           message: "Nearby item not found",
//         });
//       }

//       // Check if user already rated
//       const [existing] = await connection.query(
//         "SELECT rating_id FROM nearby_ratings WHERE nearby_id = ? AND user_id = ?",
//         [nearbyId, user_id]
//       );

//       let action = "";
//       if (existing.length > 0) {
//         // Update existing rating instead of deleting
//         await connection.query(
//           "UPDATE nearby_ratings SET rating = ? WHERE nearby_id = ? AND user_id = ?",
//           [rating, nearbyId, user_id]
//         );
//         action = "updated";
//       } else {
//         // Insert new rating
//         await connection.query(
//           "INSERT INTO nearby_ratings (nearby_id, user_id, rating) VALUES (?, ?, ?)",
//           [nearbyId, user_id, rating]
//         );
//         action = "added";
//       }

//       // Calculate average = total sum / total users who rated
//       const [avgResult] = await connection.query(
//         "SELECT IFNULL(AVG(rating), 0) AS avg_rating FROM nearby_ratings WHERE nearby_id = ?",
//         [nearbyId]
//       );
//       const avgRating = parseFloat(avgResult[0].avg_rating.toFixed(1));

//       // Update main table
//       await connection.query(
//         "UPDATE nearby SET rating = ? WHERE nearby_id = ?",
//         [avgRating, nearbyId]
//       );

//       await connection.commit();

//       res.json({
//         success: true,
//         message:
//           action === "added"
//             ? "Rating added successfully"
//             : "Rating updated successfully",
//         average_rating: avgRating,
//       });
//     } catch (error) {
//       await connection.rollback();
//       console.error("Rating API Error:", error);
//       res
//         .status(500)
//         .json({ success: false, message: "Internal server error" });
//     } finally {
//       connection.release();
//     }
//   }
// );


// Get user's rating for a specific nearby place
router.get(
  "/rating/:nearby_id/user",
  Authorization,
  fetchUser,
  async (req, res) => {
    try {
      const { nearby_id } = req.params;
      const user_id = req.user.user_id;

      const nearbyId = parseInt(nearby_id, 10);
      if (isNaN(nearbyId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid nearby_id",
        });
      }

      const [rows] = await pool.query(
        "SELECT rating FROM nearby_ratings WHERE nearby_id = ? AND user_id = ?",
        [nearbyId, user_id]
      );

      res.json({
        success: true,
        message: "User rating fetched successfully",
        data: rows.length > 0 ? rows[0] : null,
      });
    } catch (error) {
      console.error("Error fetching user rating:", error);
      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }
);

// Get feedbacks for a specific nearby place
router.get(
  "/feedback/:nearby_id",
  async (req, res) => {
    try {
      const { nearby_id } = req.params;

      const nearbyId = parseInt(nearby_id, 10);
      if (isNaN(nearbyId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid nearby_id",
        });
      }

      const [rows] = await pool.query(
        `SELECT 
          nf.feedback_id,
          nf.user_id,
          nf.feedback,
          nf.created_at,
          u.full_name as user_name,
          u.profile_picture
        FROM nearby_feedback nf
        LEFT JOIN user u ON nf.user_id = u.user_id
        WHERE nf.nearby_id = ? 
        ORDER BY nf.created_at DESC 
        LIMIT 10`,
        [nearbyId]
      );

      res.json({
        success: true,
        message: "Feedbacks fetched successfully",
        data: rows,
      });
    } catch (error) {
      console.error("Error fetching feedbacks:", error);
      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }
);

// Submit feedback for a specific nearby place
router.post(
  "/feedback/:nearby_id",
  Authorization,
  fetchUser,
  async (req, res) => {
    try {
      const { nearby_id } = req.params;
      const { feedback } = req.body;
      const user_id = req.user.user_id;

      const nearbyId = parseInt(nearby_id, 10);
      if (isNaN(nearbyId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid nearby_id",
        });
      }

      if (!feedback || feedback.trim().length === 0) {
        return res.status(400).json({
          success: false,
          message: "Feedback is required",
        });
      }

      if (feedback.trim().length > 500) {
        return res.status(400).json({
          success: false,
          message: "Feedback must be less than 500 characters",
        });
      }

      // Check if nearby place exists
      const [exists] = await pool.query(
        "SELECT 1 FROM nearby WHERE nearby_id = ?",
        [nearbyId]
      );
      if (exists.length === 0) {
        return res.status(404).json({
          success: false,
          message: "Nearby place not found",
        });
      }

      // Check if user already gave feedback
      const [existingFeedback] = await pool.query(
        "SELECT feedback_id FROM nearby_feedback WHERE nearby_id = ? AND user_id = ?",
        [nearbyId, user_id]
      );
      if (existingFeedback.length > 0) {
        return res.status(400).json({
          success: false,
          message: "You have already given feedback for this place",
        });
      }

      // Insert feedback
      const [result] = await pool.query(
        "INSERT INTO nearby_feedback (nearby_id, user_id, feedback) VALUES (?, ?, ?)",
        [nearbyId, user_id, feedback.trim()]
      );

      res.json({
        success: true,
        message: "Feedback submitted successfully",
        data: {
          feedback_id: result.insertId,
          feedback: feedback.trim(),
        },
      });
    } catch (error) {
      console.error("Error submitting feedback:", error);
      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }
);

module.exports = router;