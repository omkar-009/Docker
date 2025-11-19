const express = require("express");
const router = express.Router();
const pool = require("../../config/db");
const Authorization = require("../../middleware/authorization");
const fetchUser = require("../../middleware/fetchUser");
const validateRequiredFields = require("../../middleware/validateRequiredFields");
const sendResponse = require("../../utils/response");

const validateEventFields = validateRequiredFields(["event_name", "description", "event_date_time", "distance", "location"]);

// Create a new event
router.post(
  "/create",
  Authorization,
  fetchUser,
  validateEventFields,
  async (req, res, next) => {
    try {
      const { event_name, description, event_date_time, distance, location, fees, images, event_type, ispayment } = req.body;
      const user_id = req.user.user_id;

      // Validate event_type
      const validEventTypes = ['Cyclathon', 'Marathon', 'Tree Plantation', 'Blood Donation'];
      if (!validEventTypes.includes(event_type)) {
        throw new Error('Invalid event type');
      }

      const [result] = await pool.query(
        "INSERT INTO events (event_name, description, event_date_time, distance, location, fees, images, event_type, user_id, ispayment) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          event_name,
          description,
          event_date_time,
          distance,
          location,
          fees,
          images ? JSON.stringify(images) : null,
          event_type,
          user_id,
          ispayment || 'no'
        ]
      );

      const newEvent = {
        event_id: result.insertId,
        event_name,
        description,
        event_date_time,
        distance,
        location,
        fees,
        images: images || null,
        event_type,
        user_id,
        ispayment: ispayment || 'no',
      };

      sendResponse(res, 201, true, "Event created successfully", newEvent);
    } catch (error) {
      next(error);
    }
  }
);

// Update an event 
router.put(
  "/event/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { event_name, description, event_date_time, distance, location, fees, images, event_type, ispayment } = req.body;
      const user_id = req.user.user_id;

      const [existingEvent] = await pool.query(
        "SELECT * FROM events WHERE event_id = ? AND user_id = ?",
        [id, user_id]
      );

      if (existingEvent.length === 0) {
        return sendResponse(res, 404, false, "Event not found or unauthorized");
      }

      // Validate event_type if provided
      if (event_type !== undefined) {
        const validEventTypes = ['Cyclathon', 'Marathon', 'Tree Plantation', 'Blood Donation'];
        if (!validEventTypes.includes(event_type)) {
          return sendResponse(res, 400, false, "Invalid event type");
        }
      }

      const fields = [];
      const values = [];

      if (event_name !== undefined) { fields.push("event_name = ?"); values.push(event_name); }
      if (description !== undefined) { fields.push("description = ?"); values.push(description); }
      if (event_date_time !== undefined) { fields.push("event_date_time = ?"); values.push(event_date_time); }
      if (distance !== undefined) { fields.push("distance = ?"); values.push(distance); }
      if (location !== undefined) { fields.push("location = ?"); values.push(location); }
      if (fees !== undefined) { fields.push("fees = ?"); values.push(fees); }
      if (images !== undefined) { fields.push("images = ?"); values.push(JSON.stringify(images)); }
      if (event_type !== undefined) { fields.push("event_type = ?"); values.push(event_type); }
      if (ispayment !== undefined) { fields.push("ispayment = ?"); values.push(ispayment); }

      if (fields.length === 0) {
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
        fees: fees || existingEvent[0].fees,
        images: images || (existingEvent[0].images ? JSON.parse(existingEvent[0].images) : null),
        event_type: event_type || existingEvent[0].event_type,
        user_id,
        ispayment: ispayment !== undefined ? ispayment : existingEvent[0].ispayment,
      };

      sendResponse(res, 200, true, "Event updated successfully", updatedEvent);
    } catch (error) {
      next(error);
    }
  }
);


// router.get(
//   "/event/:id",
//   Authorization,
//   fetchUser,
//   async (req, res, next) => {
//     try {
//       const { id } = req.params;

//       const [rows] = await pool.query(
//         "SELECT * FROM events WHERE event_id = ?",
//         [id]
//       );

//       if (rows.length === 0) {
//         return sendResponse(res, 404, false, "Event not found");
//       }

//       const event = {
//         ...rows[0],
//         images: rows[0].images ? JSON.parse(rows[0].images) : null,
//       };

//       sendResponse(res, 200, true, "Event fetched successfully", event);
//     } catch (error) {
//       next(error);
//     }
//   }
// );

// Get all events
// router.get(
//   "/getallevents",
//   Authorization,
//   fetchUser,
//   async (req, res, next) => {
//     try {
//       const [rows] = await pool.query(
//         "SELECT * FROM events ORDER BY created_at DESC"
//       );

//       const events = rows.map((event) => ({
//         ...event,
//         images: event.images ? JSON.parse(event.images) : null,
//       }));

//       sendResponse(res, 200, true, "All events fetched successfully", events);
//     } catch (error) {
//       next(error);
//     }
//   }
// );

// Delete an event
router.delete(
  "/event/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const user_id = req.user.user_id;

      const [existingEvent] = await pool.query(
        "SELECT * FROM events WHERE event_id = ? AND user_id = ?",
        [id, user_id]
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

// Join an event
// router.post(
//   "/event/:id/join",
//   Authorization,
//   fetchUser,
//   async (req, res, next) => {
//     try {
//       const { id } = req.params;
//       const user_id = req.user.user_id;

//       const [existingEvent] = await pool.query(
//         "SELECT * FROM events WHERE event_id = ?",
//         [id]
//       );

//       if (existingEvent.length === 0) {
//         return sendResponse(res, 404, false, "Event not found");
//       }

//       const [existingJoin] = await pool.query(
//         "SELECT * FROM event_participants WHERE event_id = ? AND user_id = ?",
//         [id, user_id]
//       );

//       if (existingJoin.length > 0) {
//         return sendResponse(res, 400, false, "User has already joined this event");
//       }

//       await pool.query(
//         "INSERT INTO event_participants (event_id, user_id) VALUES (?, ?)",
//         [id, user_id]
//       );

//       const joinData = {
//         event_id: id,
//         user_id,
//       };

//       sendResponse(res, 200, true, "Successfully joined the event", joinData);
//     } catch (error) {
//       next(error);
//     }
//   }
// );


// Join an event
router.post(
  "/event/join/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { user_id, full_name } = req.user;
      const { participant_full_name, age, gender, contact_number, has_cycling_gear, needs_tshirt, pay_now, payment_option } = req.body || {};

      const [existingEvent] = await pool.query(
        "SELECT * FROM events WHERE event_id = ?",
        [id]
      );

      if (existingEvent.length === 0) {
        return sendResponse(res, 404, false, "Event not found");
      }

      const event = existingEvent[0];

      const [existingJoin] = await pool.query(
        "SELECT * FROM event_participants WHERE event_id = ? AND user_id = ?",
        [id, user_id]
      );

      if (existingJoin.length > 0) {
        return sendResponse(res, 400, false, "User has already joined this event");
      }

      await pool.query(
        "INSERT INTO event_participants (event_id, user_id, full_name, age, gender, contact_number, has_cycling_gear, needs_tshirt, payment_status, payment_option) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          id,
          user_id,
          participant_full_name || full_name || null,
          age || null,
          gender || null,
          contact_number || null,
          has_cycling_gear || null,
          needs_tshirt || null,
          (event.ispayment === 'yes' && pay_now === 'yes') ? 'paid' : 'pending',
          payment_option || null
        ]
      );

      const joinData = {
        event_id: id,
        user_id,
        full_name: participant_full_name || full_name || null,
        age,
        gender,
        contact_number,
        has_cycling_gear,
        needs_tshirt,
        payment_option,
        payment_status: (event.ispayment === 'yes' && pay_now === 'yes') ? 'paid' : 'pending'
      };

      sendResponse(res, 200, true, "Successfully joined the event", joinData);
    } catch (error) {
      next(error);
    }
  }
);

// Get an event
// router.get(
//   "/event/:id",
//   Authorization,
//   fetchUser,
//   async (req, res, next) => {
//     try {
//       const { id } = req.params;

//       const [rows] = await pool.query(
//         "SELECT e.*, u.full_name FROM events e JOIN user u ON e.user_id = u.user_id WHERE e.event_id = ?",
//         [id]
//       );

//       if (rows.length === 0) {
//         return sendResponse(res, 404, false, "Event not found");
//       }

//       const event = {
//         ...rows[0],
//         images: rows[0].images ? JSON.parse(rows[0].images) : null,
//       };

//       sendResponse(res, 200, true, "Event fetched successfully", event);
//     } catch (error) {
//       next(error);
//     }
//   }
// );

router.get(
  "/event/:id", 
  Authorization, 
  fetchUser, 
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
router.get(
  "/getallevents",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      // Get all events
      const [eventRows] = await pool.query(`
        SELECT e.*
        FROM events e
        ORDER BY e.created_at DESC
      `);

      // Get all participants with their full names
      const [participantRows] = await pool.query(`
        SELECT ep.event_id,
               ep.user_id,
               ep.full_name,
               ep.joined_at,
               ep.payment_status
        FROM event_participants ep
      `);

      // Group participants by event_id
      const participantsByEvent = participantRows.reduce((acc, p) => {
        if (!acc[p.event_id]) acc[p.event_id] = [];
        acc[p.event_id].push({
          user_id: p.user_id,
          full_name: p.full_name,
          joined_at: p.joined_at,
          payment_status: p.payment_status,
        });
        return acc;
      }, {});

      // Attach participants and count to each event
      const events = eventRows.map((e) => ({
        ...e,
        images: e.images ? JSON.parse(e.images) : null,
        participants: participantsByEvent[e.event_id] || [],
        participants_count: (participantsByEvent[e.event_id] || []).length
      }));

      sendResponse(res, 200, true, "All events fetched successfully", events);
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;
