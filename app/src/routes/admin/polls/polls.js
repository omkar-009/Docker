const express = require("express");
const router = express.Router();
const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const validateRequiredFields = require("../../../middleware/validateRequiredFields");
const sendResponse = require("../../../utils/response");

const validateQuestionFields = validateRequiredFields(["question_text"]);
const validatePollFields = validateRequiredFields(["poll_question", "options"]);

// Create Question
router.post(
  "/createquestion",
  AdminAuthorization,
  fetchAdmin,
  validateQuestionFields,
  async (req, res) => {
    try {
      const { question_text } = req.body;

      const [questionResult] = await pool.query(
        "INSERT INTO questions (question_text, created_by) VALUES (?, ?)",
        [question_text, req.admin.admin_id]
      );
      const questionId = questionResult.insertId;

      const [createdQuestion] = await pool.query("SELECT * FROM questions WHERE question_id = ?", [questionId]);

      sendResponse(res, 201, true, "Question created successfully", createdQuestion[0]);
    } catch (err) {
      console.error(err);
      sendResponse(res, 500, false, "Server error while creating question", { error: err.message });
    }
  }
);

// Create Poll under a Question
router.post(
  "/questions/:question_id/createpoll",
  AdminAuthorization,
  fetchAdmin,
  validatePollFields,
  async (req, res) => {
    try {
      const { question_id } = req.params;
      const { poll_question, options } = req.body;
      const questionId = parseInt(question_id);
      if (isNaN(questionId)) {
        return sendResponse(res, 400, false, "Invalid question ID");
      }

      if (!Array.isArray(options) || options.length < 2) {
        return sendResponse(res, 400, false, "At least 2 options are required");
      }

      // Check if question exists and user owns it
      const [question] = await pool.query(
        "SELECT * FROM questions WHERE question_id = ? AND created_by = ?",
        [questionId, req.admin.admin_id]
      );
      if (question.length === 0) {
        return sendResponse(res, 404, false, "Question not found or unauthorized");
      }

      const [pollResult] = await pool.query(
        "INSERT INTO polls (question_id, poll_question, created_by) VALUES (?, ?, ?)",
        [questionId, poll_question, req.admin.admin_id]
      );
      const pollId = pollResult.insertId;

      for (let option of options) {
        await pool.query(
          "INSERT INTO poll_options (poll_id, option_text) VALUES (?, ?)",
          [pollId, option]
        );
      }

      const [createdPoll] = await pool.query("SELECT * FROM polls WHERE poll_id = ?", [pollId]);
      const [pollOptions] = await pool.query(
        "SELECT option_id, option_text, votes FROM poll_options WHERE poll_id = ?",
        [pollId]
      );

      sendResponse(res, 201, true, "Poll created successfully", {
        ...createdPoll[0],
        options: pollOptions,
      });
    } catch (err) {
      console.error(err);
      sendResponse(res, 500, false, "Server error while creating poll", { error: err.message });
    }
  }
);

// Edit a Poll
router.put(
  "/polls/:poll_id", 
  AdminAuthorization, 
  fetchAdmin, 
  async (req, res) => {
    try {
      const { poll_id } = req.params;
      const { poll_question, options } = req.body;
      const pollId = parseInt(poll_id);
      if (isNaN(pollId)) {
        return sendResponse(res, 400, false, "Invalid poll ID");
      }

      const [poll] = await pool.query(
        "SELECT * FROM polls p JOIN questions q ON p.question_id = q.question_id WHERE p.poll_id = ? AND q.created_by = ?",
        [pollId, req.admin.admin_id]
      );

      if (poll.length === 0) {
        return sendResponse(res, 404, false, "Poll not found or unauthorized");
      }

      if (poll_question) {
        await pool.query("UPDATE polls SET poll_question = ? WHERE poll_id = ?", [poll_question, pollId]);
      }

      if (options && Array.isArray(options)) {
        await pool.query("DELETE FROM poll_options WHERE poll_id = ?", [pollId]);
        for (const optionText of options) {
          await pool.query(
            "INSERT INTO poll_options (poll_id, option_text) VALUES (?, ?)",
            [pollId, optionText]
          );
        }
      }

      const [updatedPoll] = await pool.query("SELECT * FROM polls WHERE poll_id = ?", [pollId]);
      const [pollOptions] = await pool.query(
        "SELECT option_id, option_text, votes FROM poll_options WHERE poll_id = ?",
        [pollId]
      );

      sendResponse(res, 200, true, "Poll updated successfully", {
        ...updatedPoll[0],
        options: pollOptions,
      });
    } catch (error) {
      console.error(error);
      sendResponse(res, 500, false, "Server error while updating poll", { error: error.message });
    }
  }
);

// Get All Questions (public)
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

// Vote in Poll
router.post(
  "/polls/:poll_id/vote", 
  AdminAuthorization, 
  fetchAdmin, 
  async (req, res) => {
  try {
    const { poll_id } = req.params;
    const { option_id } = req.body;
    const pollId = parseInt(poll_id);
    if (isNaN(pollId)) {
      return sendResponse(res, 400, false, "Invalid poll ID");
    }
    const user_id = req.admin.admin_id;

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

// Delete a Poll
router.delete(
  "/polls/:poll_id", 
  AdminAuthorization, 
  fetchAdmin, 
  async (req, res) => {
  try {
    const { poll_id } = req.params;
    const pollId = parseInt(poll_id);
    if (isNaN(pollId)) {
      return sendResponse(res, 400, false, "Invalid poll ID");
    }

    const [poll] = await pool.query(
      "SELECT * FROM polls p JOIN questions q ON p.question_id = q.question_id WHERE p.poll_id = ? AND q.created_by = ?",
      [pollId, req.admin.admin_id]
    );

    if (poll.length === 0) {
      return sendResponse(res, 404, false, "Poll not found or unauthorized");
    }

    await pool.query("DELETE FROM polls WHERE poll_id = ?", [pollId]);

    sendResponse(res, 200, true, "Poll deleted successfully", { poll_id: pollId });
  } catch (error) {
    console.error(error);
    sendResponse(res, 500, false, "Server error while deleting poll", { error: error.message });
  }
});

// Delete a Question (cascades to polls, options, responses)
router.delete(
  "/questions/:question_id", 
  AdminAuthorization, 
  fetchAdmin, 
  async (req, res) => {
  try {
    const { question_id } = req.params;
    const questionId = parseInt(question_id);
    if (isNaN(questionId)) {
      return sendResponse(res, 400, false, "Invalid question ID");
    }

    const [question] = await pool.query(
      "SELECT * FROM questions WHERE question_id = ? AND created_by = ?",
      [questionId, req.admin.admin_id]
    );

    if (question.length === 0) {
      return sendResponse(res, 404, false, "Question not found or unauthorized");
    }

    await pool.query("DELETE FROM questions WHERE question_id = ?", [questionId]);

    sendResponse(res, 200, true, "Question deleted successfully", { question_id: questionId });
  } catch (error) {
    console.error(error);
    sendResponse(res, 500, false, "Server error while deleting question", { error: error.message });
  }
});

module.exports = router;