const express = require("express");
const router = express.Router();
const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const validateRequiredFields = require("../../../middleware/validateRequiredFields");
const sendResponse = require("../../../utils/response");

const validateCalendarEvent = validateRequiredFields(["title", "date"]);

let calendarColumnsCache = null;

const getCalendarColumns = async () => {
  if (calendarColumnsCache) {
    return calendarColumnsCache;
  }
  const [rows] = await pool.query("SHOW COLUMNS FROM calendar_events");
  calendarColumnsCache = rows.map((column) => column.Field);
  return calendarColumnsCache;
};

const hasColumn = (columns, name) => Array.isArray(columns) && columns.includes(name);

const getAdminIdentifier = (admin = {}) =>
  admin.admin_id || admin.adminId || admin.id || admin.adminID || null;

const CALENDAR_ADMIN_FALLBACK = "ADMIN";

// add calendar event
router.post(
  "/addevent",
  AdminAuthorization,
  fetchAdmin,
  validateCalendarEvent,
  async (req, res, next) => {
    try {
      const { title, date, description = null } = req.body;
      const availableColumns = await getCalendarColumns();

      const adminId =
        hasColumn(availableColumns, "admin_id")
          ? getAdminIdentifier(req.admin) || CALENDAR_ADMIN_FALLBACK
          : null;

      const insertColumns = [];
      const placeholders = [];
      const values = [];

      if (hasColumn(availableColumns, "admin_id")) {
        insertColumns.push("admin_id");
        placeholders.push("?");
        values.push(adminId);
      }

      if (hasColumn(availableColumns, "title")) {
        insertColumns.push("title");
        placeholders.push("?");
        values.push(title);
      }

      if (hasColumn(availableColumns, "date")) {
        insertColumns.push("date");
        placeholders.push("?");
        values.push(date);
      }

      if (hasColumn(availableColumns, "description")) {
        insertColumns.push("description");
        placeholders.push("?");
        values.push(description);
      }

      if (insertColumns.length === 0) {
        return sendResponse(res, 500, false, "Calendar table columns not available");
      }

      const sql = `INSERT INTO calendar_events (${insertColumns.join(
        ", "
      )}) VALUES (${placeholders.join(", ")})`;

      const [result] = await pool.query(sql, values);

      if (result.affectedRows === 0) {
        return sendResponse(res, 500, false, "Failed to add calendar event");
      }

      return sendResponse(res, 201, true, "Calendar event added successfully", {
        eventId: result.insertId,
      });
    } catch (error) {
      next(error);
    }
  }
);

// update event
router.put(
  "/update/:eventId",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { eventId } = req.params;
      const { title, date, description } = req.body;
      const availableColumns = await getCalendarColumns();
      const adminId =
        hasColumn(availableColumns, "admin_id")
          ? getAdminIdentifier(req.admin) || CALENDAR_ADMIN_FALLBACK
          : null;

      // Check event 
      const [rows] = await pool.query(
        "SELECT * FROM calendar_events WHERE event_id = ?",
        [eventId]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Event not found");
      }

      // Build dynamic update fields
      let updateFields = [];
      let values = [];

      if (title) {
        updateFields.push("title = ?");
        values.push(title);
      }
      if (date) {
        updateFields.push("date = ?");
        values.push(date);
      }
      if (description !== undefined && hasColumn(availableColumns, "description")) {
        updateFields.push("description = ?");
        values.push(description || null);
      }

      if (updateFields.length === 0) {
        return sendResponse(res, 400, false, "No fields provided to update");
      }

      values.push(eventId, adminId);

      const query = `
        UPDATE calendar_events
        SET ${updateFields.join(", ")}
        WHERE event_id = ? AND admin_id = ?
      `;

      const [result] = await pool.query(query, values);

      if (result.affectedRows === 0) {
        return sendResponse(res, 400, false, "No changes made");
      }

      return sendResponse(res, 200, true, "Event updated successfully");
    } catch (error) {
      next(error);
    }
  }
);

// Delete event 
router.delete(
  "/delete/:eventId",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { eventId } = req.params;

      const [result] = await pool.query(
        "DELETE FROM calendar_events WHERE event_id = ?",
        [eventId]
      );

      if (result.affectedRows === 0) {
        return sendResponse(res, 404, false, "Event not found or already deleted");
      }

      return sendResponse(res, 200, true, "Event deleted successfully");
    } catch (error) {
      next(error);
    }
  }
);

// Get all events
router.get(
  "/listall",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {

      const [events] = await pool.query(
        "SELECT * FROM calendar_events ORDER BY date ASC"
      );

      return sendResponse(res, 200, true, "Events fetched successfully", events);
    } catch (error) {
      next(error);
    }
  }
); 

// Get single event
router.get(
  "/:eventId",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { eventId } = req.params;
      const adminId = req.admin.admin_id;

      const [rows] = await pool.query(
        "SELECT * FROM calendar_events WHERE event_id = ? AND admin_id = ?",
        [eventId, adminId]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Event not found");
      }

      return sendResponse(res, 200, true, "Event fetched successfully", rows[0]);
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;