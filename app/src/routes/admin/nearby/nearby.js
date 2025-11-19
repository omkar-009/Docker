const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const multer = require("multer");

const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const validateRequiredFields = require("../../../middleware/validateRequiredFields");
const sendResponse = require("../../../utils/response");

const ALLOWED_CATEGORIES = ['hospital', 'medical_shop', 'cycle_repairing_shop', 'hotel', 'cycle_shop'];

// Middleware to validate the category input
const validateCategory = (req, res, next) => {
    const category = req.body.category;
    if (category && !ALLOWED_CATEGORIES.includes(category)) {
        return sendResponse(res, 400, false, `Invalid category. Must be one of: ${ALLOWED_CATEGORIES.join(', ')}`, null);
    }
    next();
};

// --- Multer Configuration for Image Upload ---

// Define upload directory
const uploadDir = path.join(__dirname, '../../../../uploads/nearby');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Configure multer storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const timestamp = Date.now();
    const extension = path.extname(file.originalname);
    const filename = `nearby_${timestamp}_${Math.random().toString(36).substring(2)}${extension}`;
    cb(null, filename);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit per file
    files: 1 
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'), false);
    }
  }
});

// --- Custom Middleware ---
const validateImages = (req, res, next) => {
  if (!req.file) { 
    return res.status(400).json({ error: "Missing required file: image" });
  }
  next();
};

// Required fields for POST (creation)
const validateCreateFields = validateRequiredFields([
  "shop_name",
  "lat",
  "longitude",
  "category",
  "address",
  "whatsapp_no",
  "contact_no"
]);

// Required fields for PUT (update)
const validateUpdateFields = validateRequiredFields([
    "nearby_id"
]);

// --- Utility to remove files on error ---
const removeUploadedFiles = (fileOrFilename, callback) => {
    let filePath;
    if (typeof fileOrFilename === 'string') {
        filePath = path.join(uploadDir, fileOrFilename);
    } else {
        filePath = fileOrFilename?.path;
    }
    if (filePath && fs.existsSync(filePath)) {
        fs.unlink(filePath, callback);
    } else {
        callback();
    }
};

// Create a new nearby entry
router.post(
  "/create",
  AdminAuthorization,
  (req, res, next) => {
    upload.single('image')(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        return sendResponse(res, 400, false, `Upload error: ${err.message}`, null);
      } else if (err) {
        return sendResponse(res, 400, false, err.message, null);
      }
      next();
    });
  },
  validateImages, // Check if the file was successfully uploaded
  validateCreateFields, // Check req.body fields
  validateCategory, // Validate category value
  async (req, res) => {
    let connection;
    let fileUploaded = false;
    try {
      const { 
        shop_name,
        lat,
        longitude, 
        category, 
        buisness_description,
        address, 
        geolocation_link, 
        contact_no, 
        whatsapp_no, 
        time, 
        working_days
      } = req.body;
      const parsedContactNo = parseInt(contact_no, 10);
      const parsedWhatsappNo = parseInt(whatsapp_no, 10);

      if (isNaN(parsedContactNo) || isNaN(parsedWhatsappNo)) {
        fileUploaded = !!req.file;
        if (fileUploaded) {
          removeUploadedFiles(req.file, (err) => {
            if (err) console.error("Error deleting file:", err);
          });
        }
        return sendResponse(res, 400, false, "Invalid phone numbers", null);
      }

      const url = req.protocol + "://" + req.get("host");
      const imagePath = `${req.file.filename}`;
      fileUploaded = true;

      console.log("Uploaded image:", imagePath);

      connection = await pool.getConnection();
      await connection.beginTransaction();

      // Check if contact_no already exists
      const [contactCheck] = await connection.query(
        "SELECT COUNT(*) as count FROM nearby WHERE contact_no = ?",
        [parsedContactNo]
      );
      if (contactCheck[0].count > 0) {
        await connection.rollback();
        connection.release();
        if (fileUploaded) {
          removeUploadedFiles(req.file, (err) => {
            if (err) console.error("Error deleting file:", err);
          });
        }
        return sendResponse(res, 400, false, "Contact number already exists", null);
      }

      // Check if whatsapp_no already exists
      const [whatsappCheck] = await connection.query(
        "SELECT COUNT(*) as count FROM nearby WHERE whatsapp_no = ?",
        [parsedWhatsappNo]
      );
      if (whatsappCheck[0].count > 0) {
        await connection.rollback();
        connection.release();
        if (fileUploaded) {
          removeUploadedFiles(req.file, (err) => {
            if (err) console.error("Error deleting file:", err);
          });
        }
        return sendResponse(res, 400, false, "WhatsApp number already exists", null);
      }

      const [result] = await connection.query(
        `INSERT INTO nearby (image, shop_name, lat, longitude, buisness_description, time, working_days, category, address, geolocation_link, contact_no, whatsapp_no) 
         VALUES ( ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [ 
          imagePath, 
          shop_name, 
          lat,
          longitude,
          buisness_description,
          time || null, 
          working_days || null, 
          category, 
          address, 
          geolocation_link || null, 
          parsedContactNo, 
          parsedWhatsappNo 
        ]
      );

      await connection.commit();
      connection.release();

      // On success, the image is kept as part of the entry

      sendResponse(res, 201, true, "Nearby entry created successfully", {
        nearby_id: result.insertId,
        image: imagePath,
        shop_name,
        lat,
        longitude,
        time: time || null,
        working_days: working_days || null,
        category,
        buisness_description,
        address,
        geolocation_link: geolocation_link || null,
        rating: 0.0,
        contact_no: parsedContactNo,
        whatsapp_no: parsedWhatsappNo
      });
    } catch (error) {
      if (connection) {
        await connection.rollback();
        connection.release();
      }
      console.error("Error creating nearby entry:", error);
      if (fileUploaded) {
        removeUploadedFiles(req.file, (err) => {
          if (err) console.error("Error deleting file:", err);
        });
      }
      sendResponse(res, 500, false, "Internal server error", null);
    }
  }
);

// Update nearby entry  
router.patch(
  "/update/:nearby_id",
  AdminAuthorization,
  fetchAdmin,
  (req, res, next) => {
    // Multer processes the multipart form data, populating req.body with text fields
    upload.single('image')(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        return sendResponse(res, 400, false, `Upload error: ${err.message}`, null);
      } else if (err) {
        return sendResponse(res, 400, false, err.message, null);
      }
      next();
    });
  },
  validateCategory,
  async (req, res) => {
    let oldImagePath = null;
    try {
      // Extract and validate nearby_id
      const nearby_id = parseInt(req.params.nearby_id, 10);
      if (isNaN(nearby_id)) {
        return sendResponse(res, 400, false, "Invalid nearby_id", null);
      }

      const { 
        shop_name, 
        lat,
        longitude,
        time, 
        working_days, 
        category, 
        buisness_description,
        address, 
        geolocation_link, 
        contact_no, 
        whatsapp_no, 
        rating 
      } = req.body;
      const newImageFilename = req.file ? req.file.filename : null;

      if (!shop_name && !time && !working_days && !category && !address && !geolocation_link && lat === undefined && longitude === undefined && buisness_description === undefined && contact_no === undefined && whatsapp_no === undefined && rating === undefined && !newImageFilename) {
        if (req.file) {
          removeUploadedFiles(req.file, (err) => {
            if (err) console.error("Error deleting file:", err);
          });
        }
        return sendResponse(res, 400, false, "No fields provided to update", null);
      }

      // Get the current entry and old image path using nearby_id
      const [currentRows] = await pool.query(
        "SELECT image FROM nearby WHERE nearby_id = ?",
        [nearby_id]
      );

      if (currentRows.length === 0) {
        // If a file was uploaded but the ID is invalid, remove the file
        if (req.file) {
          removeUploadedFiles(req.file, (err) => {
            if (err) console.error("Error deleting file:", err);
          });
        }
        return sendResponse(res, 404, false, "Nearby entry not found", null);
      }
      
      oldImagePath = currentRows[0].image;

      let newImagePath = oldImagePath;
      if (newImageFilename) {
        newImagePath = `${newImageFilename}`;
        console.log("Updated image:", newImagePath);

        // Delete old image file
        if (oldImagePath) {
          const oldFilename = path.basename(oldImagePath);
          const oldFilePath = path.join(uploadDir, oldFilename);
          fs.unlink(oldFilePath, (err) => {
            if (err) console.error("Error deleting old file:", err);
          });
        }
      }

      // Build the dynamic update query
      const fields = [];
      const values = [];

      if (newImagePath !== oldImagePath) {
        fields.push("image = ?");
        values.push(newImagePath);
      }
      if (shop_name !== undefined) {
        fields.push("shop_name = ?");
        values.push(shop_name);
      }
      if (lat !== undefined) {
        fields.push("lat = ?");
        values.push(lat);
      }
      if (longitude !== undefined) {
        fields.push("longitude = ?");
        values.push(longitude);
      }
      if (time !== undefined) {
        fields.push("time = ?");
        values.push(time || null);
      }
      if (working_days !== undefined) {
        fields.push("working_days = ?");
        values.push(working_days || null);
      }
      if (category !== undefined) {
        fields.push("category = ?");
        values.push(category);
      }
      if (buisness_description !== undefined) {
        fields.push("buisness_description = ?");
        values.push(buisness_description);
      }
      if (address !== undefined) {
        fields.push("address = ?");
        values.push(address);
      }
      if (geolocation_link !== undefined) {
        fields.push("geolocation_link = ?");
        values.push(geolocation_link || null);
      }
      if (contact_no !== undefined) {
        const parsedContactNo = parseInt(contact_no, 10);
        if (!isNaN(parsedContactNo)) {
          fields.push("contact_no = ?");
          values.push(parsedContactNo);
        }
      }
      if (whatsapp_no !== undefined) {
        const parsedWhatsappNo = parseInt(whatsapp_no, 10);
        if (!isNaN(parsedWhatsappNo)) {
          fields.push("whatsapp_no = ?");
          values.push(parsedWhatsappNo);
        }
      }
      if (rating !== undefined) {
        const parsedRating = parseFloat(rating);
        if (!isNaN(parsedRating)) {
          fields.push("rating = ?");
          values.push(parsedRating);
        }
      }

      if (fields.length === 0) {
        return sendResponse(res, 400, false, "No valid fields provided to update", null);
      }

      // Since we already checked that fields.length > 0, we can proceed
      const updateQuery = `UPDATE nearby SET ${fields.join(", ")} WHERE nearby_id = ?`;
      values.push(nearby_id);

      // Execute update
      const [updateResult] = await pool.query(updateQuery, values);

      if (updateResult.affectedRows === 0) {
        // Should only happen if nearby_id was valid but no change was made
        return sendResponse(res, 200, true, "Nearby entry found, but no changes applied", { nearby_id });
      }

      // Fetch the updated entry
      const [updatedRows] = await pool.query(
        "SELECT nearby_id, image, shop_name, lat, longitude, buisness_description, time, working_days, category, address, geolocation_link, rating, contact_no, whatsapp_no FROM nearby WHERE nearby_id = ?",
        [nearby_id]
      );

      const updatedEntry = updatedRows[0];

      sendResponse(res, 200, true, "Nearby entry updated successfully", updatedEntry);

    } catch (error) {
      console.error("Error updating nearby entry:", error);
      if (req.file) {
        removeUploadedFiles(req.file, (err) => {
          if (err) console.error("Error deleting file:", err);
        });
      }
      sendResponse(res, 500, false, "Internal server error", null);
    }
  }
);

// Get all nearby entries with pagination and search
router.get(
  "/getallnearby", 
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    try {
      let { page = 1, search = "", sortBy = "newest" } = req.query;
      
      const limitNum = 20;
      let pageNum = Number(page) || 1;
      search = search.trim();

      // Search filter
      let searchQuery = "";
      let queryParams = [];

      if (search !== "") {
        searchQuery = `WHERE nearby_id LIKE ? OR shop_name LIKE ? OR category LIKE ? OR address LIKE ?`;
        const likeSearch = `%${search}%`;
        queryParams.push(likeSearch, likeSearch, likeSearch, likeSearch);
      }

      // Count total nearby entries
      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM nearby ${searchQuery}`,
        queryParams
      );

      const totalNearby = countRows[0].total;
      const totalPages = Math.ceil(totalNearby / limitNum);

      if (totalNearby === 0) {
        return sendResponse(res, 404, false, "No nearby entries found", null);
      }

      if (pageNum > totalPages) pageNum = totalPages;
      const newOffset = (pageNum - 1) * limitNum;

      // Determine sort order
      const orderBy = sortBy === "oldest" ? "nearby_id ASC" : "nearby_id DESC";

      // Fetch paginated nearby entries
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
          (SELECT COUNT(*) FROM nearby_feedback nf WHERE nf.nearby_id = nearby.nearby_id) AS feedback_count
        FROM nearby ${searchQuery} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
        [...queryParams, limitNum, newOffset]
      );

      sendResponse(res, 200, true, "Nearby entries fetched successfully", {
        nearby: rows,
        pagination: {
          totalNearby,
          totalPages,
          currentPage: pageNum,
          limit: limitNum,
          search,
          sortBy,
        },
      });
    } catch (error) {
      console.error("Error fetching nearby entries:", error);
      sendResponse(res, 500, false, "Internal server error", null);
    }
  }
);

// Get feedback (comments) for a nearby entry
router.get(
  "/getfeedback/:nearby_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    try {
      const nearbyId = parseInt(req.params.nearby_id, 10);
      if (isNaN(nearbyId)) {
        return sendResponse(res, 400, false, "Invalid nearby_id", null);
      }

      // Ensure nearby_feedback table exists; if not, return empty set to avoid 500s
      const [tableCheck] = await pool.query(
        `SELECT COUNT(*) AS cnt FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'nearby_feedback'`
      );
      if (!tableCheck[0] || tableCheck[0].cnt === 0) {
        return sendResponse(res, 200, true, "Nearby feedback fetched successfully", {
          feedback: [],
          count: 0,
          note: "nearby_feedback table not found - please run migration",
        });
      }

      let rows = [];
      try {
        const [result] = await pool.query(
          `SELECT 
             nf.feedback_id,
             nf.nearby_id,
             nf.user_id,
             u.full_name,
             u.email,
             nf.comment,
             nf.created_at
           FROM nearby_feedback nf
           LEFT JOIN user u ON u.user_id = nf.user_id
           WHERE nf.nearby_id = ?
           ORDER BY nf.created_at DESC`,
          [nearbyId]
        );
        rows = result;
      } catch (err) {
        // If table doesn't exist, return empty list gracefully
        if (err && (err.code === 'ER_NO_SUCH_TABLE' || err.errno === 1146)) {
          return sendResponse(res, 200, true, "Nearby feedback fetched successfully", { feedback: [], count: 0 });
        }
        throw err;
      }

      return sendResponse(res, 200, true, "Nearby feedback fetched successfully", {
        feedback: rows,
        count: rows.length,
      });
    } catch (error) {
      console.error("Error fetching nearby feedback:", error);
      return sendResponse(res, 500, false, "Internal server error", null);
    }
  }
);

// Delete a feedback entry
router.delete(
  "/deletefeedback/:feedback_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    try {
      const feedbackId = parseInt(req.params.feedback_id, 10);
      if (isNaN(feedbackId)) {
        return sendResponse(res, 400, false, "Invalid feedback_id", null);
      }

      const [result] = await pool.query(
        `DELETE FROM nearby_feedback WHERE feedback_id = ?`,
        [feedbackId]
      );

      if (!result.affectedRows) {
        return sendResponse(res, 404, false, "Feedback not found", null);
      }

      return sendResponse(res, 200, true, "Feedback deleted successfully", { feedback_id: feedbackId });
    } catch (error) {
      console.error("Error deleting nearby feedback:", error);
      return sendResponse(res, 500, false, "Internal server error", null);
    }
  }
);

// Delete entry
router.delete(
  "/delete/:nearby_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    let nearbyId;
    try {
      // Extract and validate nearby_id
      nearbyId = parseInt(req.params.nearby_id, 10);
      if (isNaN(nearbyId)) {
        return sendResponse(res, 400, false, "Invalid nearby_id", null);
      }
      
      // Find the entry and get the image filename
      const [rows] = await pool.query(
        "SELECT image FROM nearby WHERE nearby_id = ?",
        [nearbyId]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Nearby entry not found", null);
      }

      const imageFilename = rows[0].image;

      // Delete the associated ratings (handled via ON DELETE CASCADE, but explicit for clarity)
      await pool.query(
        "DELETE FROM nearby_ratings WHERE nearby_id = ?",
        [nearbyId]
      );

      // Delete the entry from the database (cascade will also handle ratings if not explicit)
      const [deleteResult] = await pool.query(
        "DELETE FROM nearby WHERE nearby_id = ?",
        [nearbyId]
      );

      if (deleteResult.affectedRows === 0) {
        return sendResponse(res, 404, false, "Nearby entry not found or already deleted", null);
      }

      // Delete the associated image file from the server
      if (imageFilename) {
        removeUploadedFiles(imageFilename);
      }

      sendResponse(res, 200, true, "Nearby entry and associated ratings deleted successfully", { nearby_id: nearbyId });

    } catch (error) {
      console.error("Error deleting nearby entry:", error);
      sendResponse(res, 500, false, "Internal server error", null);
    }
  }
);

// Delete entry
// router.delete(
//   "/delete/:nearby_id",
//   AdminAuthorization,
//   fetchAdmin,
//   async (req, res) => {
//     const nearbyId = req.params.nearby_id;
    
//     try {
//       // 1. Find the entry and get the image filename
//       const [rows] = await pool.query(
//         "SELECT image FROM nearby WHERE nearby_id = ?",
//         [nearbyId]
//       );

//       if (rows.length === 0) {
//         return sendResponse(res, 404, false, "Nearby entry not found", null);
//       }

//       const imageFilename = rows[0].image;

//       // 2. Delete the entry from the database
//       const [deleteResult] = await pool.query(
//         "DELETE FROM nearby WHERE nearby_id = ?",
//         [nearbyId]
//       );

//       if (deleteResult.affectedRows === 0) {
//         // This case should be rare if the SELECT succeeded, but good for robustness
//         return sendResponse(res, 404, false, "Nearby entry not found or already deleted", null);
//       }

//       // 3. Delete the associated image file from the server
//       if (imageFilename) {
//         removeUploadedFiles(imageFilename);
//       }

//       sendResponse(res, 200, true, "Nearby entry deleted successfully", { nearby_id: nearbyId });

//     } catch (error) {
//       console.error("Error deleting nearby entry:", error);
//       sendResponse(res, 500, false, "Internal server error", null);
//     }
//   }
// );

module.exports = router;