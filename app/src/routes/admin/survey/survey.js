const express = require("express");
const router = express.Router();
const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const validateRequiredFields = require("../../../middleware/validateRequiredFields");
const sendResponse = require("../../../utils/response");

const validateSurveyFields = validateRequiredFields(['title', 'description', 'survey_link']);

// Create a new survey
router.post(
  "/create",
  AdminAuthorization,
  fetchAdmin,
  validateSurveyFields,
  async (req, res) => {
    try {
      const { title, description, survey_link } = req.body;
      const created_by = req.admin.admin_id;

      const [result] = await pool.query(
        'INSERT INTO surveys (title, description, survey_link, created_by) VALUES (?, ?, ?, ?)',
        [title, description, survey_link, created_by]
      );

      const survey_id = result.insertId;
      const [survey] = await pool.query('SELECT * FROM surveys WHERE survey_id = ?', [survey_id]);

      sendResponse(res, 201, true, 'Survey created successfully', survey[0]);
    } catch (error) {
      console.error('Error creating survey:', error);
      sendResponse(res, 500, false, 'Error creating survey');
    }
  }
);

// Read all surveys with pagination and search
router.get("/getallsurveys", async (req, res) => {
  try {
    let { page = 1, search = "", sortBy = "newest" } = req.query;
    
    const limitNum = 20;
    let pageNum = Number(page) || 1;
    search = search.trim();

    // Search filter
    let searchQuery = "";
    let queryParams = [];

    if (search !== "") {
      searchQuery = `WHERE survey_id LIKE ? OR title LIKE ? OR description LIKE ?`;
      const likeSearch = `%${search}%`;
      queryParams.push(likeSearch, likeSearch, likeSearch);
    }

    // Count total surveys
    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM surveys ${searchQuery}`,
      queryParams
    );

    const totalSurveys = countRows[0].total;
    const totalPages = Math.ceil(totalSurveys / limitNum) || 1;

    if (totalSurveys === 0) {
      return sendResponse(res, 200, true, 'No surveys found', {
        surveys: [],
        pagination: {
          totalSurveys: 0,
          totalPages: 1,
          currentPage: 1,
          limit: limitNum,
          search,
          sortBy,
        },
      });
    }

    if (pageNum > totalPages) pageNum = totalPages;
    const newOffset = (pageNum - 1) * limitNum;

    // Determine sort order
    const orderBy = sortBy === "oldest" ? "survey_id ASC" : "survey_id DESC";

    // Fetch paginated surveys
    const [surveys] = await pool.query(
      `SELECT * FROM surveys ${searchQuery} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      [...queryParams, limitNum, newOffset]
    );

    sendResponse(res, 200, true, 'Surveys fetched successfully', {
      surveys,
      pagination: {
        totalSurveys,
        totalPages,
        currentPage: pageNum,
        limit: limitNum,
        search,
        sortBy,
      },
    });
  } catch (error) {
    console.error('Error fetching surveys:', error);
    sendResponse(res, 500, false, 'Error fetching surveys');
  }
});

// Read survey by ID
router.get("/getasurvey/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const [surveys] = await pool.query('SELECT * FROM surveys WHERE survey_id = ?', [id]);

    if (surveys.length === 0) {
      return sendResponse(res, 404, false, 'Survey not found');
    }

    sendResponse(res, 200, true, 'Survey fetched successfully', surveys[0]);
  } catch (error) {
    console.error('Error fetching survey:', error);
    sendResponse(res, 500, false, 'Error fetching survey');
  }
});

// Update survey by ID
router.put(
  "/updateasurvey/:id",
  AdminAuthorization,
  fetchAdmin,
  validateSurveyFields,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { title, description, survey_link } = req.body;
      const created_by = req.admin.admin_id;

      // Check if survey exists and belongs to the admin
      const [existing] = await pool.query(
        'SELECT * FROM surveys WHERE survey_id = ? AND created_by = ?',
        [id, created_by]
      );

      if (existing.length === 0) {
        return sendResponse(res, 403, false, 'Access denied or survey not found');
      }

      await pool.query(
        'UPDATE surveys SET title = ?, description = ?, survey_link = ? WHERE survey_id = ?',
        [title, description, survey_link, id]
      );

      const [updated] = await pool.query('SELECT * FROM surveys WHERE survey_id = ?', [id]);
      sendResponse(res, 200, true, 'Survey updated successfully', updated[0]);
    } catch (error) {
      console.error('Error updating survey:', error);
      sendResponse(res, 500, false, 'Error updating survey');
    }
  }
);

// Delete survey by ID
router.delete(
  "/deleteasurvey/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    try {
      const { id } = req.params;
      const created_by = req.admin.admin_id;

      // Check if survey exists and belongs to the admin
      const [existing] = await pool.query(
        'SELECT * FROM surveys WHERE survey_id = ? AND created_by = ?',
        [id, created_by]
      );

      if (existing.length === 0) {
        return sendResponse(res, 403, false, 'Access denied or survey not found');
      }

      await pool.query('DELETE FROM surveys WHERE survey_id = ?', [id]);
      sendResponse(res, 200, true, 'Survey deleted successfully');
    } catch (error) {
      console.error('Error deleting survey:', error);
      sendResponse(res, 500, false, 'Error deleting survey');
    }
  }
);

module.exports = router;