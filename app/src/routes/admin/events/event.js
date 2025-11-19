const express = require("express");
const router = express.Router();
const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const validateRequiredFields = require("../../../middleware/validateRequiredFields");
const sendResponse = require("../../../utils/response");
const multer = require("multer");
const path = require('path');
const fs = require('fs');
const validateEventFields = validateRequiredFields(["event_name", "description", "event_date_time", "distance", "location"]);

const uploadDir = path.join(__dirname, '../../../../uploads/events');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir); // folder where files will be saved
  },
  filename: function (req, file, cb) {
    const timestamp = Date.now();
    const extension = path.extname(file.originalname);
    const filename = `event_${timestamp}_${Math.random().toString(36).substring(2)}${extension}`;
    cb(null, filename);
  },
});

const upload = multer({ storage: storage });

// Create a new event
router.post(
  "/create",
  AdminAuthorization,
  fetchAdmin,
  upload.array("images", 5), // max 5 images
  validateEventFields,
  async (req, res, next) => {
    try {
      const { event_name, description, event_date_time, distance, location, fees, event_type,ispayment } = req.body;
      const admin_id = req.admin.admin_id;

      // Validate event_type exists (no longer restricted to specific types)
      if (!event_type || event_type.trim() === "") {
        throw new Error("Event type is required");
      }

      let images = null;

      // Handle uploaded files
      if (req.files && req.files.length > 0) {
        const url = req.protocol + "://" + req.get("host");
        const imageUrls = req.files.map((file) => `${file.filename}`);
        images = imageUrls;
        console.log("Uploaded images:", imageUrls);
      }

      const [result] = await pool.query(
        "INSERT INTO events (event_name, description, event_date_time, distance, location, fees, images, event_type, admin_id,ispayment) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?,?)",
        [event_name, description, event_date_time, distance, location, fees || null, JSON.stringify(images), event_type, admin_id,ispayment || 'no']
      );

      const newEvent = {
        event_id: result.insertId,
        event_name,
        description,
        event_date_time,
        distance,
        location,
        fees: fees || null,
        images,
        event_type,
        admin_id,
        ispayment: ispayment || 'no',
      };

      sendResponse(res, 201, true, "Event created successfully", newEvent);
    } catch (error) {
      console.error("Create event error:", error);

      // Clean up uploaded files if error
      if (req.files) {
        req.files.forEach((file) => {
          fs.unlink(file.path, (err) => {
            if (err) console.error("Error deleting file:", err);
          });
        });
      }

      next(error);
    }
  }
);

// Update event
router.put(
  "/event/:id",
  AdminAuthorization,
  fetchAdmin,
  upload.array("images", 5),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { event_name, description, event_date_time, distance, location, fees, event_type,ispayment } = req.body;
      const admin_id = req.admin.admin_id;

      const [existingEvent] = await pool.query(
        "SELECT * FROM events WHERE event_id = ?",
        [id]
      );

      if (existingEvent.length === 0) {
        // Clean up uploaded files if event not found
        if (req.files && req.files.length > 0) {
          req.files.forEach((file) => {
            fs.unlink(file.path, (err) => {
              if (err) console.error("Error deleting file:", err);
            });
          });
        }
        return sendResponse(res, 404, false, "Event not found or unauthorized");
      }

      const existingImages = existingEvent[0].images ? JSON.parse(existingEvent[0].images) : [];

      // Validate event_type if provided (no longer restricted to specific types)
      if (event_type !== undefined && (event_type === "" || event_type.trim() === "")) {
        return sendResponse(res, 400, false, "Event type cannot be empty");
      }

      const fields = [];
      const values = [];

      if (event_name !== undefined) { fields.push("event_name = ?"); values.push(event_name); }
      if (description !== undefined) { fields.push("description = ?"); values.push(description); }
      if (event_date_time !== undefined) { fields.push("event_date_time = ?"); values.push(event_date_time); }
      if (distance !== undefined) { fields.push("distance = ?"); values.push(distance); }
      if (location !== undefined) { fields.push("location = ?"); values.push(location); }
      if (fees !== undefined) { fields.push("fees = ?"); values.push(fees); }
      if (event_type !== undefined) { fields.push("event_type = ?"); values.push(event_type); }
      if (ispayment !== undefined) { fields.push("ispayment = ?"); values.push(ispayment); }

      let updateImages = existingImages;
      if (req.files && req.files.length > 0) {
        const url = req.protocol + "://" + req.get("host");
        const newImageUrls = req.files.map((file) => `${file.filename}`);
        updateImages = newImageUrls;
        console.log("Updated images:", newImageUrls);

        // Clean up old image files
        existingImages.forEach((imgUrl) => {
          const filename = path.basename(imgUrl);
          const oldFilePath = path.join(uploadDir, filename);
          fs.unlink(oldFilePath, (err) => {
            if (err) console.error("Error deleting old file:", err);
          });
        });

        fields.push("images = ?");
        values.push(JSON.stringify(updateImages));
      }

      if (fields.length === 0) {
        // Clean up uploaded files if no fields to update
        if (req.files && req.files.length > 0) {
          req.files.forEach((file) => {
            fs.unlink(file.path, (err) => {
              if (err) console.error("Error deleting file:", err);
            });
          });
        }
        return sendResponse(res, 400, false, "No fields provided to update");
      }

      values.push(id);
      const query = `UPDATE events SET ${fields.join(", ")} WHERE event_id = ?`;
      await pool.query(query, values);

      const updatedEvent = {
        event_id: id,
        event_name: event_name || existingEvent[0].event_name,
        description: description || existingEvent[0].description,
        event_date_time: event_date_time || existingEvent[0].event_date_time,
        distance: distance || existingEvent[0].distance,
        location: location || existingEvent[0].location,
        fees: fees !== undefined ? fees : (existingEvent[0].fees || null),
        images: updateImages,
        event_type: event_type || existingEvent[0].event_type,
        admin_id,
        ispayment: ispayment !== undefined ? ispayment : existingEvent[0].ispayment,
      };

      sendResponse(res, 200, true, "Event updated successfully", updatedEvent);
    } catch (error) {
      console.error("Update event error:", error);

      // Clean up uploaded files if error
      if (req.files) {
        req.files.forEach((file) => {
          fs.unlink(file.path, (err) => {
            if (err) console.error("Error deleting file:", err);
          });
        });
      }

      next(error);
    }
  }
);

//  Get specific event by id
router.get(
  "/event/:id", 
  AdminAuthorization, 
  fetchAdmin, 
   async (req, res, next) => {
  try {
    const { id } = req.params;

    // Fetch the event
    const [eventRows] = await pool.query(`
      SELECT e.* 
      FROM events e 
      WHERE e.event_id = ?
    `, [id]);

    if (!eventRows.length) {
      return sendResponse(res, 404, false, "Event not found");
    }

    const eventData = eventRows[0];

    // Fetch all participants' data directly from event_participants
    const [participantRows] = await pool.query(`
      SELECT ep.user_id,
             ep.full_name,
             ep.joined_at,
             ep.payment_status
      FROM event_participants ep
      WHERE ep.event_id = ?
    `, [id]);

    // Format participants
    const participants = participantRows.map(p => ({
      user_id: p.user_id,
      full_name: p.full_name,
      joined_at: p.joined_at,
      payment_status: p.payment_status,
    }));

    // Combine event data, parse images, and attach participants and count
    const event = {
      ...eventData,
      // Parse images safely
      images: eventData.images ? JSON.parse(eventData.images) : null,
      // Attach the participants array
      participants: participants,
      // Calculate the count
      participants_count: participants.length
    };

    return sendResponse(res, 200, true, "Event fetched successfully", event);
  } catch (error) {
    next(error);
  }
});

// Get all events
// router.get(
//   "/getallevents",
//   AdminAuthorization,
//   fetchAdmin,
//   async (req, res, next) => {
//     try {
//       // Get all events
//       const [eventRows] = await pool.query(`
//         SELECT e.*
//         FROM events e
//         ORDER BY e.created_at DESC
//       `);

//       // Get all participants with their full names
//       const [participantRows] = await pool.query(`
//         SELECT ep.event_id,
//                ep.user_id,
//                ep.full_name,
//                ep.joined_at,
//                ep.payment_status
//         FROM event_participants ep
//       `);

//       // Group participants by event_id
//       const participantsByEvent = participantRows.reduce((acc, p) => {
//         if (!acc[p.event_id]) acc[p.event_id] = [];
//         acc[p.event_id].push({
//           user_id: p.user_id,
//           full_name: p.full_name,
//           joined_at: p.joined_at,
//           payment_status: p.payment_status,
//         });
//         return acc;
//       }, {});

//       // Attach participants and count to each event
//       const events = eventRows.map((e) => ({
//         ...e,
//         images: e.images ? JSON.parse(e.images) : null,
//         participants: participantsByEvent[e.event_id] || [],
//         participants_count: (participantsByEvent[e.event_id] || []).length
//       }));

//       sendResponse(res, 200, true, "All events fetched successfully", events);
//     } catch (error) {
//       next(error);
//     }
//   }
// );

router.get("/getallevents", AdminAuthorization, fetchAdmin, async (req, res, next) => {
  try {
    let { page = 1, search = "", sortBy = "newest" } = req.query;
    
    const limitNum = 20;
    let pageNum = Number(page) || 1;
    search = search.trim();

    // Search filter
    let searchQuery = "";
    let queryParams = [];

    if (search !== "") {
      searchQuery = `WHERE event_id LIKE ? OR event_name LIKE ? OR location LIKE ? OR event_type LIKE ?`;
      const likeSearch = `%${search}%`;
      queryParams.push(likeSearch, likeSearch, likeSearch, likeSearch);
    }

    // Count total events
    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM events ${searchQuery}`,
      queryParams
    );

    const totalEvents = countRows[0].total;
    const totalPages = Math.ceil(totalEvents / limitNum);

    if (totalEvents === 0) {
      return sendResponse(res, 404, false, "No events found");
    }

    if (pageNum > totalPages) pageNum = totalPages;
    const newOffset = (pageNum - 1) * limitNum;

    // Determine sort order
    const orderBy = sortBy === "oldest" ? "event_id ASC" : "event_id DESC";

    // Fetch paginated events
    const [eventRows] = await pool.query(
      `SELECT * FROM events ${searchQuery} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      [...queryParams, limitNum, newOffset]
    );

    // Fetch participants for these events only
    const eventIds = eventRows.map(e => e.event_id);
    let participantsByEvent = {};
    
    if (eventIds.length > 0) {
      const [participantRows] = await pool.query(`
        SELECT event_id, user_id, joined_at, payment_status
        FROM event_participants
        WHERE event_id IN (?)
      `, [eventIds]);

      participantsByEvent = participantRows.reduce((acc, p) => {
        if (!acc[p.event_id]) acc[p.event_id] = [];
        acc[p.event_id].push({
          user_id: p.user_id,
          joined_at: p.joined_at,
          payment_status: p.payment_status,
        });
        return acc;
      }, {});
    }

    // Attach participants and parse images safely
    const events = eventRows.map((e) => {
      let imagesParsed = null;
      try {
        imagesParsed = e.images && e.images.length > 0 ? JSON.parse(e.images) : [];
      } catch (err) {
        console.error("Failed to parse images for event_id:", e.event_id, err);
        imagesParsed = [];
      }

      return {
        ...e,
        images: imagesParsed,
        participants: participantsByEvent[e.event_id] || [],
        participants_count: (participantsByEvent[e.event_id] || []).length,
      };
    });

    sendResponse(res, 200, true, "Events fetched successfully", {
      events,
      pagination: {
        totalEvents,
        totalPages,
        currentPage: pageNum,
        limit: limitNum,
        search,
        sortBy,
      },
    });
  } catch (error) {
    console.error("Error fetching events:", error);
    res.status(500).json({ success: false, message: error.message });
  }
});


// get all events created by admin only
router.get(
  "/getadminevents",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        "SELECT * FROM events WHERE user_id IS NULL ORDER BY created_at DESC");

      const events = rows.map((event) => ({
        ...event,
        images: event.images ? JSON.parse(event.images) : null,
      }));

      sendResponse(res, 200, true, "All events fetched successfully", events);
    } catch (error) {
      next(error);
    }
  }
);

// get all events created by users only
router.get(
  "/getuserevents",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        "SELECT * FROM events WHERE admin_id IS NULL ORDER BY created_at DESC");

      const events = rows.map((event) => ({
        ...event,
        images: event.images ? JSON.parse(event.images) : null,
      }));

      sendResponse(res, 200, true, "All events fetched successfully", events);
    } catch (error) {
      next(error);
    }
  }
);

// Get all events of specific user
router.get(
  "/getallevents/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { id } = req.params;

      const [rows] = await pool.query(
        "SELECT * FROM events WHERE user_id = ? ORDER BY created_at DESC",
        [id]
      );

      // Map over all rows and parse images for each
      const events = rows.map(row => ({
        ...row,
        images: row.images ? JSON.parse(row.images) : null,
      }));

      // If no blogs, return empty array with success (or customize message)
      if (events.length === 0) {
        return sendResponse(res, 200, true, "No events found for this user", []);
      }

      sendResponse(res, 200, true, "events fetched successfully", events);
    } catch (error) {
      next(error);
    }
  }
);

// Delete an event
router.delete(
  "/event/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const admin_id = req.admin.admin_id;

      const [existingEvent] = await pool.query(
        "SELECT * FROM events WHERE event_id = ? ",
        [id]
      );

      if (existingEvent.length === 0) {
        return sendResponse(res, 404, false, "Event not found or unauthorized");
      }

      await pool.query("DELETE FROM events WHERE event_id = ?", [id]);

      const deletedEvent = {
        ...existingEvent[0],
        images: existingEvent[0].images ? JSON.parse(existingEvent[0].images) : null,
      };

      sendResponse(res, 200, true, "Event deleted successfully", deletedEvent);
    } catch (error) {
      next(error);
    }
  }
);

// Approve an event
router.post(
  "/approve/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const event_id = req.params.id;
      const admin_id = req.admin.admin_id;

      // Check if event exists
      const [event] = await pool.query(
        "SELECT event_id, status FROM events WHERE event_id = ?",
        [event_id]
      );

      if (event.length === 0) {
        return sendResponse(res, 404, false, "Event not found");
      }

      if (event[0].status === 'approved') {
        return sendResponse(res, 400, false, "Event is already approved");
      }

      // Update status to approved
      const [result] = await pool.query(
        "UPDATE events SET status = 'approved' WHERE event_id = ?",
        [event_id]
      );

      if (result.affectedRows === 0) {
        return sendResponse(res, 500, false, "Failed to approve event");
      }

      sendResponse(res, 200, true, "Event approved successfully");
    } catch (error) {
      next(error);
    }
  }
);

// Reject an event
router.post(
  "/reject/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const event_id = req.params.id;

      // Check if event exists
      const [event] = await pool.query(
        "SELECT event_id, status FROM events WHERE event_id = ?",
        [event_id]
      );

      if (event.length === 0) {
        return sendResponse(res, 404, false, "Event not found");
      }

      if (event[0].status === 'rejected') {
        return sendResponse(res, 400, false, "Event is already rejected");
      }

      // Update status to rejected
      const [result] = await pool.query(
        "UPDATE events SET status = 'rejected' WHERE event_id = ?",
        [event_id]
      );

      if (result.affectedRows === 0) {
        return sendResponse(res, 500, false, "Failed to reject event");
      }

      sendResponse(res, 200, true, "Event rejected successfully");
    } catch (error) {
      next(error);
    }
  }
);

// Get all participants of a specific event
router.get(
  "/event/participants/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { id } = req.params;

      // First, check if the event exists
      const [eventRows] = await pool.query(
        "SELECT event_id FROM events WHERE event_id = ?",
        [id]
      );

      if (!eventRows.length) {
        return sendResponse(res, 404, false, "Event not found");
      }

      // Fetch all participants for the event
      const [participantRows] = await pool.query(`
        SELECT *
        FROM event_participants
        WHERE event_id = ?
        ORDER BY joined_at DESC
      `, [id]);

      // Format participants if needed (already includes all fields)
      const participants = participantRows.map(p => ({
        participant_id: p.participant_id,
        event_id: p.event_id,
        user_id: p.user_id,
        joined_at: p.joined_at,
        payment_status: p.payment_status,
        full_name: p.full_name,
        age: p.age,
        gender: p.gender,
        contact_number: p.contact_number,
        has_cycling_gear: p.has_cycling_gear,
        needs_tshirt: p.needs_tshirt,
        payment_option: p.payment_option,
      }));

      sendResponse(res, 200, true, "Participants fetched successfully", {
        event_id: parseInt(id),
        participants,
        participants_count: participants.length
      });
    } catch (error) {
      console.error("Error fetching participants:", error);
      next(error);
    }
  }
);

// Delete a participant from an event
router.delete(
  "/event/participant/:participant_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { participant_id } = req.params;

      // Check if participant exists
      const [participantRows] = await pool.query(
        "SELECT * FROM event_participants WHERE participant_id = ?",
        [participant_id]
      );

      if (!participantRows.length) {
        return sendResponse(res, 404, false, "Participant not found");
      }

      // Delete the participant
      await pool.query(
        "DELETE FROM event_participants WHERE participant_id = ?",
        [participant_id]
      );

      sendResponse(res, 200, true, "Participant deleted successfully");
    } catch (error) {
      console.error("Error deleting participant:", error);
      next(error);
    }
  }
);

module.exports = router;