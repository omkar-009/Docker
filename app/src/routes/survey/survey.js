const express = require("express");
const router = express.Router();
const pool = require("../../config/db");
const Authorization = require("../../middleware/authorization");
const fetchUser = require("../../middleware/fetchUser");
const validateRequiredFields = require("../../middleware/validateRequiredFields");
const sendResponse = require("../../utils/response");

const validateSurveyFields = validateRequiredFields(["title", "questions"]);

// Create Survey
router.post(
  "/createsurvey",
  Authorization,
  fetchUser,
  validateSurveyFields,
  async (req, res) => {
    const conn = await pool.getConnection();
    try {
      const user_id = req.user.user_id;
      const { title, description, questions } = req.body;

      if (!Array.isArray(questions) || questions.length === 0) {
        return sendResponse(res, 400, false, "At least one question is required");
      }

      await conn.beginTransaction();

      const [surveyResult] = await conn.query(
        "INSERT INTO surveys (title, description, created_by) VALUES (?, ?, ?)",
        [title, description || null, req.user.user_id]
      );
      const surveyId = surveyResult.insertId;

      for (let q of questions) {
        const [questionResult] = await conn.query(
          "INSERT INTO survey_questions (survey_id, question_text, question_type) VALUES (?, ?, ?)",
          [surveyId, q.question_text, q.question_type]
        );
        const questionId = questionResult.insertId;

        if (q.question_type !== "text" && q.options && Array.isArray(q.options)) {
          for (let option of q.options) {
            await conn.query(
              "INSERT INTO survey_options (question_id, option_text) VALUES (?, ?)",
              [questionId, option]
            );
          }
        }
      }

      await conn.commit();
      sendResponse(res, 201, true, "Survey created successfully", { survey_id: surveyId, user_id, title, description, questions });
    } catch (err) {
      await conn.rollback();
      console.error(err);
      sendResponse(res, 500, false, "Server error while creating survey", err.message);
    } finally {
      conn.release();
    }
  }
);

// Get All Surveys
router.get(
  "/allsurveys",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const [surveys] = await pool.query("SELECT * FROM surveys");

      for (let survey of surveys) {
        const [questions] = await pool.query(
          "SELECT * FROM survey_questions WHERE survey_id = ?",
          [survey.survey_id]
        );

        for (let question of questions) {
          if (question.question_type !== "text") {
            const [options] = await pool.query(
              "SELECT * FROM survey_options WHERE question_id = ?",
              [question.question_id]
            );
            question.options = options;
          } else {
            question.options = [];
          }
        }
        survey.questions = questions;
      }

      sendResponse(res, 200, true, "All surveys fetched successfully", surveys);
    } catch (error) {
      console.error(error);
      sendResponse(res, 500, false, "Server error while fetching surveys", { error: error.message });
    }
  }
);


// Edit Survey
router.put(
  "/surveys/:survey_id",
  Authorization,
  fetchUser,
  async (req, res) => {
    const conn = await pool.getConnection();
    try {
      const { survey_id } = req.params;
      const { title, description, questions } = req.body;

      const [survey] = await conn.query(
        "SELECT * FROM surveys WHERE survey_id = ? AND created_by = ?",
        [survey_id, req.user.user_id]
      );
      if (survey.length === 0) {
        return sendResponse(res, 404, false, "Survey not found or unauthorized");
      }

      await conn.beginTransaction();

      if (title || description) {
        await conn.query(
          "UPDATE surveys SET title = ?, description = ? WHERE survey_id = ?",
          [title || survey[0].title, description || survey[0].description, survey_id]
        );
      }

      if (questions && Array.isArray(questions)) {
        await conn.query("DELETE FROM survey_questions WHERE survey_id = ?", [survey_id]);

        for (let q of questions) {
          const [questionResult] = await conn.query(
            "INSERT INTO survey_questions (survey_id, question_text, question_type) VALUES (?, ?, ?)",
            [survey_id, q.question_text, q.question_type]
          );
          const questionId = questionResult.insertId;

          if (q.question_type !== "text" && q.options && Array.isArray(q.options)) {
            for (let option of q.options) {
              await conn.query(
                "INSERT INTO survey_options (question_id, option_text) VALUES (?, ?)",
                [questionId, option]
              );
            }
          }
        }
      }

      await conn.commit();
      sendResponse(res, 200, true, "Survey updated successfully", { survey_id, title, description, questions });
    } catch (err) {
      await conn.rollback();
      console.error(err);
      sendResponse(res, 500, false, "Server error while updating survey", err.message);
    } finally {
      conn.release();
    }
  }
);

// Delete Survey
router.delete(
  "/surveys/:survey_id",
  Authorization,
  fetchUser,
  async (req, res) => {
    try {
      const { survey_id } = req.params;

      const [survey] = await pool.query(
        "SELECT * FROM surveys WHERE survey_id = ? AND created_by = ?",
        [survey_id, req.user.user_id]
      );
      if (survey.length === 0) {
        return sendResponse(res, 404, false, "Survey not found or unauthorized");
      }

      await pool.query("DELETE FROM surveys WHERE survey_id = ?", [survey_id]);
      sendResponse(res, 200, true, "Survey deleted successfully", { survey_id });
    } catch (err) {
      console.error(err);
      sendResponse(res, 500, false, "Server error while deleting survey", err.message);
    }
  }
);

// Get All Questions (for polls)
router.get(
  "/allquestions",
  async (req, res) => {
    try {
      const [questions] = await pool.query(
        "SELECT q.*, COUNT(p.poll_id) as poll_count FROM questions q LEFT JOIN polls p ON q.question_id = p.question_id GROUP BY q.question_id ORDER BY q.created_at DESC"
      );

      sendResponse(res, 200, true, "All questions fetched successfully", questions);
    } catch (error) {
      console.error(error);
      sendResponse(res, 500, false, "Server error while fetching questions", { error: error.message });
    }
  }
);

// Get Polls under a Question
router.get(
  "/questions/:question_id/polls",
  async (req, res) => {
    try {
      const { question_id } = req.params;
      const questionId = parseInt(question_id);
      if (isNaN(questionId)) {
        return sendResponse(res, 400, false, "Invalid question ID");
      }

      const [polls] = await pool.query(
        "SELECT * FROM polls WHERE question_id = ? ORDER BY created_at DESC",
        [questionId]
      );

      for (let poll of polls) {
        const [options] = await pool.query(
          "SELECT option_id, option_text, votes FROM poll_options WHERE poll_id = ?",
          [poll.poll_id]
        );
        poll.options = options;
      }

      sendResponse(res, 200, true, "Polls fetched successfully", polls);
    } catch (error) {
      console.error(error);
      sendResponse(res, 500, false, "Server error while fetching polls", { error: error.message });
    }
  }
);

// Vote in Poll (Public endpoint - requires user authentication)
router.post(
  "/polls/:poll_id/vote", 
  Authorization,
  fetchUser,
  async (req, res) => {
  try {
    const { poll_id } = req.params;
    const { option_id } = req.body;
    const pollId = parseInt(poll_id);
    if (isNaN(pollId)) {
      return sendResponse(res, 400, false, "Invalid poll ID");
    }
    const user_id = req.user.user_id;

    if (!option_id) {
      return sendResponse(res, 400, false, "Option ID is required");
    }

    // Validate option belongs to poll
    const [option] = await pool.query(
      "SELECT * FROM poll_options WHERE option_id = ? AND poll_id = ?",
      [option_id, pollId]
    );
    if (option.length === 0) {
      return sendResponse(res, 400, false, "Invalid option for this poll");
    }

    const [existingVote] = await pool.query(
      "SELECT * FROM poll_responses WHERE poll_id = ? AND user_id = ?",
      [pollId, user_id]
    );

    if (existingVote.length > 0) {
      return sendResponse(res, 400, false, "You have already voted in this poll");
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      await connection.query(
        "INSERT INTO poll_responses (poll_id, option_id, user_id) VALUES (?, ?, ?)",
        [pollId, option_id, user_id]
      );

      await connection.query(
        "UPDATE poll_options SET votes = votes + 1 WHERE option_id = ?",
        [option_id]
      );

      await connection.commit();
    } catch (txErr) {
      await connection.rollback();
      throw txErr;
    } finally {
      connection.release();
    }

    const [updatedPoll] = await pool.query("SELECT * FROM polls WHERE poll_id = ?", [pollId]);
    const [pollOptions] = await pool.query(
      "SELECT option_id, option_text, votes FROM poll_options WHERE poll_id = ?",
      [pollId]
    );

    sendResponse(res, 200, true, "Vote submitted successfully", {
      ...updatedPoll[0],
      options: pollOptions,
    });
  } catch (err) {
    console.error(err);
    sendResponse(res, 500, false, "Server error while voting", { error: err.message });
  }
});

module.exports = router;
