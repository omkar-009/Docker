const express = require("express");
const router = express.Router();
const pool = require("../../config/db");
const Authorization = require("../../middleware/authorization");
const sendResponse = require("../../utils/response");

// Helper to normalise DB rows for categories
const mapCategoryRow = (row) => ({
  category_id: row.category_id,
  title: row.title,
  description: row.description || "",
  image_url: row.image_url || null,
  quiz_count: Number(row.quiz_count || 0),
});

// GET /api/trivia/categories
router.get("/categories", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT 
        c.category_id,
        c.title,
        c.description,
        c.image_url,
        c.is_active,
        COUNT(q.quiz_id) AS quiz_count
      FROM trivia_category c
      LEFT JOIN trivia_quiz q 
        ON q.category_id = c.category_id 
        AND q.is_active = 1
      WHERE c.is_active = 1
      GROUP BY c.category_id
      ORDER BY c.title ASC`
    );

    const categories = rows.map(mapCategoryRow);
    return sendResponse(res, 200, true, "Categories fetched", categories);
  } catch (error) {
    console.error("Trivia categories error:", error);
    return sendResponse(res, 500, false, "Failed to load trivia categories", {
      error: error.message,
    });
  }
});

// GET /api/trivia/categories/:categoryId/quizzes
router.get("/categories/:categoryId/quizzes", async (req, res) => {
  try {
    const { categoryId } = req.params;

    const [[categoryExists]] = await pool.query(
      `SELECT category_id, title, image_url FROM trivia_category 
       WHERE category_id = ? AND is_active = 1`,
      [categoryId]
    );

    if (!categoryExists) {
      return sendResponse(res, 404, false, "Category not found");
    }

    const [rows] = await pool.query(
      `SELECT 
        quiz_id,
        category_id,
        title,
        description,
        banner_image,
        time_per_question_seconds,
        total_points
      FROM trivia_quiz
      WHERE category_id = ? AND is_active = 1
      ORDER BY created_at DESC`,
      [categoryId]
    );

    const quizzes = rows.map((row) => ({
      quiz_id: row.quiz_id,
      category_id: row.category_id,
      title: row.title,
      description: row.description || "",
      banner_image: row.banner_image || categoryExists?.image_url || null,
      time_per_question_seconds: Number(row.time_per_question_seconds || 30),
      total_points: Number(row.total_points || 0),
    }));

    return sendResponse(res, 200, true, "Quizzes fetched", {
      category: {
        category_id: categoryExists.category_id,
        title: categoryExists.title,
        image_url: categoryExists.image_url,
      },
      quizzes,
    });
  } catch (error) {
    console.error("Trivia quizzes error:", error);
    return sendResponse(res, 500, false, "Failed to load trivia quizzes", {
      error: error.message,
    });
  }
});

// GET /api/trivia/quizzes/:quizId
router.get("/quizzes/:quizId", async (req, res) => {
  try {
    const { quizId } = req.params;

    const [[quiz]] = await pool.query(
      `SELECT 
        q.quiz_id,
        q.category_id,
        q.title,
        q.description,
        q.banner_image,
        q.time_per_question_seconds,
        q.total_points,
        c.title AS category_title
      FROM trivia_quiz q
      JOIN trivia_category c ON q.category_id = c.category_id
      WHERE q.quiz_id = ? AND q.is_active = 1 AND c.is_active = 1`,
      [quizId]
    );

    if (!quiz) {
      return sendResponse(res, 404, false, "Quiz not found");
    }

    const [questions] = await pool.query(
      `SELECT 
        question_id,
        quiz_id,
        question_text,
        explanation,
        image_url,
        order_index,
        points
      FROM trivia_question
      WHERE quiz_id = ?
      ORDER BY order_index ASC, created_at ASC`,
      [quizId]
    );

    const questionIds = questions.map((q) => q.question_id);
    let options = [];
    if (questionIds.length > 0) {
      const [optionRows] = await pool.query(
        `SELECT 
          option_id,
          question_id,
          option_text
        FROM trivia_option
        WHERE question_id IN (?)
        ORDER BY option_id ASC`,
        [questionIds]
      );
      options = optionRows;
    }

    const questionWithOptions = questions.map((question) => ({
      question_id: question.question_id,
      quiz_id: question.quiz_id,
      question_text: question.question_text,
      explanation: question.explanation,
      image_url: question.image_url,
      order_index: question.order_index,
      points: Number(question.points ?? 0),
      options: options
        .filter((opt) => opt.question_id === question.question_id)
        .map((opt) => ({
          option_id: opt.option_id,
          option_text: opt.option_text,
        })),
    }));

    return sendResponse(res, 200, true, "Quiz loaded", {
      quiz_id: quiz.quiz_id,
      category_id: quiz.category_id,
      category_title: quiz.category_title,
      title: quiz.title,
      description: quiz.description || "",
      banner_image: quiz.banner_image || null,
      time_per_question_seconds: Number(
        quiz.time_per_question_seconds || 30
      ),
      total_points: Number(quiz.total_points || questionWithOptions.length),
      questions: questionWithOptions,
    });
  } catch (error) {
    console.error("Trivia quiz detail error:", error);
    return sendResponse(res, 500, false, "Failed to load quiz detail", {
      error: error.message,
    });
  }
});

// POST /api/trivia/quizzes/:quizId/submit
router.post("/quizzes/:quizId/submit", Authorization, async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { quizId } = req.params;
    const userId = req.user?.user_id || req.user?.userId || req.user?.id;
    const { answers } = req.body;

    if (!Array.isArray(answers) || answers.length === 0) {
      connection.release();
      return sendResponse(res, 400, false, "Answers are required");
    }

    const [[quiz]] = await connection.query(
      `SELECT quiz_id, time_per_question_seconds 
       FROM trivia_quiz WHERE quiz_id = ? AND is_active = 1`,
      [quizId]
    );

    if (!quiz) {
      connection.release();
      return sendResponse(res, 404, false, "Quiz not found or inactive");
    }

    const questionIds = answers.map((a) => a.question_id);
    if (questionIds.length === 0) {
      connection.release();
      return sendResponse(res, 400, false, "Invalid payload");
    }

    const [questionRows] = await connection.query(
      `SELECT 
        q.question_id,
        q.points,
        o.option_id AS correct_option_id
      FROM trivia_question q
      LEFT JOIN trivia_option o 
        ON o.question_id = q.question_id 
        AND o.is_correct = 1
      WHERE q.question_id IN (?)`,
      [questionIds]
    );

    const correctMap = new Map();
    let maxScore = 0;
    questionRows.forEach((row) => {
      const points = Number(row.points ?? 0);
      maxScore += points;
      correctMap.set(row.question_id, {
        option_id: row.correct_option_id,
        points,
      });
    });

    let score = 0;
    answers.forEach((answer) => {
      const correct = correctMap.get(answer.question_id);
      if (
        correct &&
        correct.option_id &&
        Number(correct.option_id) === Number(answer.option_id)
      ) {
        score += correct.points;
      }
    });

    await connection.query("START TRANSACTION");

    await connection.query(
      `INSERT INTO trivia_attempt (
        quiz_id,
        user_id,
        score,
        max_score,
        started_at,
        completed_at
      ) VALUES (?, ?, ?, ?, NOW(), NOW())`,
      [quizId, userId, score, maxScore]
    );

    await connection.query("COMMIT");
    connection.release();

    return sendResponse(res, 200, true, "Quiz submitted", {
      score,
      max_score: maxScore,
      percentage: maxScore === 0 ? 0 : Number(((score / maxScore) * 100).toFixed(2)),
    });
  } catch (error) {
    await connection.query("ROLLBACK").catch(() => {});
    connection.release();
    console.error("Trivia submit error:", error);
    return sendResponse(res, 500, false, "Failed to submit quiz answers", {
      error: error.message,
    });
  }
});

// GET /api/trivia/me/summary
router.get("/me/summary", Authorization, async (req, res) => {
  try {
    const userId = req.user?.user_id || req.user?.userId || req.user?.id;

    const [[scoreRow]] = await pool.query(
      `SELECT 
        SUM(score) AS total_points,
        COUNT(DISTINCT quiz_id) AS quizzes_played
      FROM trivia_attempt
      WHERE user_id = ?`,
      [userId]
    );

    const [[rankRow]] = await pool.query(
      `SELECT rank FROM (
        SELECT 
          user_id,
          SUM(score) AS total_points,
          DENSE_RANK() OVER (ORDER BY SUM(score) DESC) AS rank
        FROM trivia_attempt
        GROUP BY user_id
      ) ranked
      WHERE user_id = ?`,
      [userId]
    );

    return sendResponse(res, 200, true, "Summary fetched", {
      total_points: Number(scoreRow?.total_points || 0),
      quizzes_played: Number(scoreRow?.quizzes_played || 0),
      rank: Number(rankRow?.rank || 0),
    });
  } catch (error) {
    console.error("Trivia summary error:", error);
    return sendResponse(res, 500, false, "Failed to load summary", {
      error: error.message,
    });
  }
});

module.exports = router;

