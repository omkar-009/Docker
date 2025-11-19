const express = require("express");
const router = express.Router();
const pool = require("../config/db");
const sendResponse = require("../utils/response");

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

const buildSelectColumns = (columns) => {
  const baseColumns = ["event_id", "title", "date"];
  if (hasColumn(columns, "description")) {
    baseColumns.push("description");
  }
  return baseColumns;
};

router.get("/", async (req, res, next) => {
  try {
    const availableColumns = await getCalendarColumns();
    const selectColumns = buildSelectColumns(availableColumns);
    const [events] = await pool.query(
      `SELECT ${selectColumns.join(", ")} FROM calendar_events ORDER BY date ASC`
    );
    return sendResponse(res, 200, true, "Calendar events fetched successfully", events);
  } catch (error) {
    return next(error);
  }
});

router.get("/:date", async (req, res, next) => {
  try {
    const { date } = req.params;
    const availableColumns = await getCalendarColumns();
    const selectColumns = buildSelectColumns(availableColumns);
    const [events] = await pool.query(
      `SELECT ${selectColumns.join(", ")} FROM calendar_events WHERE date = ? ORDER BY date ASC`,
      [date]
    );
    return sendResponse(res, 200, true, "Calendar events fetched successfully", events);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;

