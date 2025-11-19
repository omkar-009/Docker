const express = require("express");
const router = express.Router();
const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const sendResponse = require("../../../utils/response");
const fs = require("fs");
const path = require("path");

const uploadDir = path.join(__dirname, "../../../../uploads/trivia");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const saveBase64Image = (base64String, prefix = "trivia") => {
  if (!base64String) return null;
  try {
    let data = base64String;
    let extension = "png";

    const matches = base64String.match(/^data:(.+);base64,(.+)$/);
    if (matches) {
      const mime = matches[1];
      data = matches[2];
      extension = mime.split("/")[1] || "png";
    }

    const buffer = Buffer.from(data, "base64");
    const filename = `${prefix}_${Date.now()}_${Math.random()
      .toString(36)
      .substring(2, 8)}.${extension}`;
    const filepath = path.join(uploadDir, filename);
    fs.writeFileSync(filepath, buffer);
    return `trivia/${filename}`;
  } catch (error) {
    console.error("saveBase64Image error:", error);
    return null;
  }
};

const deleteImageIfExists = (relativePath) => {
  if (!relativePath) return;
  const filepath = path.join(__dirname, "../../../../uploads", relativePath);
  fs.unlink(filepath, (err) => {
    if (err) {
      console.warn("Failed to delete trivia image:", relativePath, err.message);
    }
  });
};

// CATEGORY ROUTES
router.get(
  "/categories",
  AdminAuthorization,
  fetchAdmin,
  async (_req, res) => {
    try {
      const [rows] = await pool.query(
        `SELECT 
          category_id,
          title,
          description,
          image_url,
          is_active,
          created_at,
          updated_at
        FROM trivia_category
        ORDER BY created_at DESC`
      );
      return sendResponse(res, 200, true, "Categories fetched", rows);
    } catch (error) {
      console.error("Admin trivia categories error:", error);
      return sendResponse(res, 500, false, "Failed to load categories", {
        error: error.message,
      });
    }
  }
);

router.post(
  "/categories",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    try {
      const { title, description, image } = req.body;

      if (!title) {
        return sendResponse(res, 400, false, "Title is required");
      }

      const storedPath = saveBase64Image(image, "category");

      const [result] = await pool.query(
        `INSERT INTO trivia_category (title, description, image_url) VALUES (?, ?, ?)`,
        [title, description || "", storedPath]
      );

      const [[created]] = await pool.query(
        `SELECT category_id, title, description, image_url, is_active, created_at 
         FROM trivia_category WHERE category_id = ?`,
        [result.insertId]
      );

      return sendResponse(res, 201, true, "Category created", created);
    } catch (error) {
      console.error("Admin create category error:", error);
      return sendResponse(res, 500, false, "Failed to create category", {
        error: error.message,
      });
    }
  }
);

router.put(
  "/categories/:categoryId",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    try {
      const { categoryId } = req.params;
      const { title, description, image, is_active } = req.body;

      const [[existing]] = await pool.query(
        `SELECT category_id, image_url FROM trivia_category WHERE category_id = ?`,
        [categoryId]
      );

      if (!existing) {
        return sendResponse(res, 404, false, "Category not found");
      }

      let imagePath = existing.image_url;
      if (image && image.startsWith("data:")) {
        deleteImageIfExists(existing.image_url);
        imagePath = saveBase64Image(image, "category");
      }

      await pool.query(
        `UPDATE trivia_category 
         SET title = COALESCE(?, title),
             description = COALESCE(?, description),
             image_url = ?,
             is_active = COALESCE(?, is_active),
             updated_at = CURRENT_TIMESTAMP
         WHERE category_id = ?`,
        [title, description, imagePath, is_active, categoryId]
      );

      const [[updated]] = await pool.query(
        `SELECT category_id, title, description, image_url, is_active, updated_at 
         FROM trivia_category WHERE category_id = ?`,
        [categoryId]
      );

      return sendResponse(res, 200, true, "Category updated", updated);
    } catch (error) {
      console.error("Admin update category error:", error);
      return sendResponse(res, 500, false, "Failed to update category", {
        error: error.message,
      });
    }
  }
);

router.delete(
  "/categories/:categoryId",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    try {
      const { categoryId } = req.params;

      const [[existing]] = await pool.query(
        `SELECT category_id, image_url FROM trivia_category WHERE category_id = ?`,
        [categoryId]
      );

      if (!existing) {
        return sendResponse(res, 404, false, "Category not found");
      }

      // Soft delete
      await pool.query(
        `UPDATE trivia_category 
         SET is_active = 0,
             updated_at = CURRENT_TIMESTAMP
         WHERE category_id = ?`,
        [categoryId]
      );

      return sendResponse(res, 200, true, "Category disabled");
    } catch (error) {
      console.error("Admin delete category error:", error);
      return sendResponse(res, 500, false, "Failed to delete category", {
        error: error.message,
      });
    }
  }
);

// QUIZ ROUTES
router.get(
  "/quizzes",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    try {
      const { category_id } = req.query;
      const params = [];
      let whereClause = "";

      if (category_id) {
        whereClause = "WHERE q.category_id = ?";
        params.push(category_id);
      }

      const [rows] = await pool.query(
        `SELECT 
          q.quiz_id,
          q.category_id,
          c.title AS category_title,
          q.title,
          q.description,
          q.banner_image,
          q.time_per_question_seconds,
          q.total_points,
          q.is_active,
          q.created_at,
          IFNULL(qq.question_count, 0) AS question_count
        FROM trivia_quiz q
        JOIN trivia_category c ON q.category_id = c.category_id
        LEFT JOIN (
          SELECT quiz_id, COUNT(*) AS question_count
          FROM trivia_question
          GROUP BY quiz_id
        ) qq ON qq.quiz_id = q.quiz_id
        ${whereClause}
        ORDER BY q.created_at DESC`,
        params
      );

      return sendResponse(res, 200, true, "Quizzes fetched", rows);
    } catch (error) {
      console.error("Admin trivia quizzes error:", error);
      return sendResponse(res, 500, false, "Failed to load quizzes", {
        error: error.message,
      });
    }
  }
);

router.post(
  "/quizzes",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    try {
      const {
        category_id,
        title,
        description,
        banner_image,
        time_per_question_seconds,
        total_points,
      } = req.body;

      if (!category_id || !title) {
        return sendResponse(res, 400, false, "Category and title are required");
      }

      const [[category]] = await pool.query(
        `SELECT category_id FROM trivia_category WHERE category_id = ?`,
        [category_id]
      );

      if (!category) {
        return sendResponse(res, 404, false, "Category not found");
      }

      const storedBanner = banner_image?.startsWith("data:")
        ? saveBase64Image(banner_image, "quiz")
        : banner_image || null;

      const [result] = await pool.query(
        `INSERT INTO trivia_quiz (
          category_id,
          title,
          description,
          banner_image,
          time_per_question_seconds,
          total_points
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        [
          category_id,
          title,
          description || "",
          storedBanner,
          time_per_question_seconds || 30,
          total_points || 0,
        ]
      );

      const [[created]] = await pool.query(
        `SELECT quiz_id, category_id, title, description, banner_image, time_per_question_seconds, total_points, is_active 
         FROM trivia_quiz WHERE quiz_id = ?`,
        [result.insertId]
      );

      return sendResponse(res, 201, true, "Quiz created", created);
    } catch (error) {
      console.error("Admin create quiz error:", error);
      return sendResponse(res, 500, false, "Failed to create quiz", {
        error: error.message,
      });
    }
  }
);

router.put(
  "/quizzes/:quizId",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    try {
      const { quizId } = req.params;
      const {
        category_id,
        title,
        description,
        banner_image,
        time_per_question_seconds,
        total_points,
        is_active,
      } = req.body;

      const [[existing]] = await pool.query(
        `SELECT quiz_id, banner_image FROM trivia_quiz WHERE quiz_id = ?`,
        [quizId]
      );

      if (!existing) {
        return sendResponse(res, 404, false, "Quiz not found");
      }

      let storedBanner = existing.banner_image;
      if (banner_image && banner_image.startsWith("data:")) {
        deleteImageIfExists(existing.banner_image);
        storedBanner = saveBase64Image(banner_image, "quiz");
      } else if (banner_image === null) {
        deleteImageIfExists(existing.banner_image);
        storedBanner = null;
      }

      await pool.query(
        `UPDATE trivia_quiz
         SET category_id = COALESCE(?, category_id),
             title = COALESCE(?, title),
             description = COALESCE(?, description),
             banner_image = ?,
             time_per_question_seconds = COALESCE(?, time_per_question_seconds),
             total_points = COALESCE(?, total_points),
             is_active = COALESCE(?, is_active),
             updated_at = CURRENT_TIMESTAMP
         WHERE quiz_id = ?`,
        [
          category_id,
          title,
          description,
          storedBanner,
          time_per_question_seconds,
          total_points,
          is_active,
          quizId,
        ]
      );

      const [[updated]] = await pool.query(
        `SELECT quiz_id, category_id, title, description, banner_image, time_per_question_seconds, total_points, is_active, updated_at 
         FROM trivia_quiz WHERE quiz_id = ?`,
        [quizId]
      );

      return sendResponse(res, 200, true, "Quiz updated", updated);
    } catch (error) {
      console.error("Admin update quiz error:", error);
      return sendResponse(res, 500, false, "Failed to update quiz", {
        error: error.message,
      });
    }
  }
);

router.delete(
  "/quizzes/:quizId",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    try {
      const { quizId } = req.params;

      const [[existing]] = await pool.query(
        `SELECT quiz_id FROM trivia_quiz WHERE quiz_id = ?`,
        [quizId]
      );

      if (!existing) {
        return sendResponse(res, 404, false, "Quiz not found");
      }

      await pool.query(
        `UPDATE trivia_quiz 
         SET is_active = 0,
             updated_at = CURRENT_TIMESTAMP
         WHERE quiz_id = ?`,
        [quizId]
      );

      return sendResponse(res, 200, true, "Quiz disabled");
    } catch (error) {
      console.error("Admin delete quiz error:", error);
      return sendResponse(res, 500, false, "Failed to delete quiz", {
        error: error.message,
      });
    }
  }
);

// QUESTION ROUTES
router.get(
  "/quizzes/:quizId/questions",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    try {
      const { quizId } = req.params;

      const [[quiz]] = await pool.query(
        `SELECT quiz_id FROM trivia_quiz WHERE quiz_id = ?`,
        [quizId]
      );

      if (!quiz) {
        return sendResponse(res, 404, false, "Quiz not found");
      }

      const [questions] = await pool.query(
        `SELECT 
          question_id,
          question_text,
          explanation,
          image_url,
          order_index,
          points,
          created_at
        FROM trivia_question
        WHERE quiz_id = ?
        ORDER BY order_index ASC, created_at ASC`,
        [quizId]
      );

      if (questions.length === 0) {
        return sendResponse(res, 200, true, "No questions", []);
      }

      const ids = questions.map((q) => q.question_id);
      const [options] = await pool.query(
        `SELECT 
          option_id,
          question_id,
          option_text,
          is_correct
        FROM trivia_option
        WHERE question_id IN (?)
        ORDER BY option_id ASC`,
        [ids]
      );

      const payload = questions.map((question) => ({
        ...question,
        points: Number(question.points ?? 0),
        options: options
          .filter((opt) => opt.question_id === question.question_id)
          .map((opt) => ({
            option_id: opt.option_id,
            option_text: opt.option_text,
            is_correct: !!opt.is_correct,
          })),
      }));

      return sendResponse(res, 200, true, "Questions fetched", payload);
    } catch (error) {
      console.error("Admin list questions error:", error);
      return sendResponse(res, 500, false, "Failed to load questions", {
        error: error.message,
      });
    }
  }
);

router.post(
  "/quizzes/:quizId/questions",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    const connection = await pool.getConnection();
    try {
      const { quizId } = req.params;
      const { question_text, explanation, options, order_index, points } =
        req.body;

      if (!question_text || !Array.isArray(options) || options.length < 2) {
        connection.release();
        return sendResponse(
          res,
          400,
          false,
          "Question text and at least two options are required"
        );
      }

      const correctOptions = options.filter((opt) => opt.is_correct);
      if (correctOptions.length !== 1) {
        connection.release();
        return sendResponse(
          res,
          400,
          false,
          "Exactly one option must be marked as correct"
        );
      }

      const [[quiz]] = await connection.query(
        `SELECT quiz_id FROM trivia_quiz WHERE quiz_id = ?`,
        [quizId]
      );

      if (!quiz) {
        connection.release();
        return sendResponse(res, 404, false, "Quiz not found");
      }

      await connection.query("START TRANSACTION");

      const [result] = await connection.query(
        `INSERT INTO trivia_question (
          quiz_id,
          question_text,
          explanation,
          image_url,
          order_index,
          points
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        [
          quizId,
          question_text,
          explanation || "",
          null,
          order_index || 0,
          Number.isFinite(Number(points)) ? Number(points) : 10,
        ]
      );

      const questionId = result.insertId;

      const optionInserts = options.map((opt) => [
        questionId,
        opt.option_text,
        opt.is_correct ? 1 : 0,
      ]);

      await connection.query(
        `INSERT INTO trivia_option (question_id, option_text, is_correct)
         VALUES ?`,
        [optionInserts]
      );

      await connection.query("COMMIT");
      connection.release();

      const [[created]] = await pool.query(
        `SELECT 
          question_id,
          question_text,
          explanation,
          image_url,
          order_index,
          points
        FROM trivia_question
        WHERE question_id = ?`,
        [questionId]
      );

      const [createdOptions] = await pool.query(
        `SELECT option_id, option_text, is_correct 
         FROM trivia_option WHERE question_id = ?`,
        [questionId]
      );

      return sendResponse(res, 201, true, "Question created", {
        ...created,
        options: createdOptions,
      });
    } catch (error) {
      await connection.query("ROLLBACK").catch(() => {});
      connection.release();
      console.error("Admin create question error:", error);
      return sendResponse(res, 500, false, "Failed to create question", {
        error: error.message,
      });

router.put(
  "/quizzes/:quizId/questions/:questionId",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    const connection = await pool.getConnection();
    try {
      const { quizId, questionId } = req.params;
      const { question_text, explanation, options, order_index, points } = req.body;

      if (!question_text || !Array.isArray(options) || options.length < 2) {
        connection.release();
        return sendResponse(
          res,
          400,
          false,
          "Question text and at least two options are required"
        );
      }

      const correctOptions = options.filter((opt) => opt.is_correct);
      if (correctOptions.length !== 1) {
        connection.release();
        return sendResponse(
          res,
          400,
          false,
          "Exactly one option must be marked as correct"
        );
      }

      const [[existing]] = await connection.query(
        `SELECT question_id FROM trivia_question WHERE quiz_id = ? AND question_id = ?`,
        [quizId, questionId]
      );

      if (!existing) {
        connection.release();
        return sendResponse(res, 404, false, "Question not found");
      }

      await connection.query("START TRANSACTION");

      await connection.query(
        `UPDATE trivia_question
         SET question_text = ?,
             explanation = ?,
             order_index = ?,
             points = ?
         WHERE question_id = ?`,
        [
          question_text,
          explanation || "",
          Number.isFinite(Number(order_index)) ? Number(order_index) : 0,
          Number.isFinite(Number(points)) ? Number(points) : 10,
          questionId,
        ]
      );

      await connection.query(
        `DELETE FROM trivia_option WHERE question_id = ?`,
        [questionId]
      );

      const optionInserts = options.map((opt) => [
        questionId,
        opt.option_text,
        opt.is_correct ? 1 : 0,
      ]);

      await connection.query(
        `INSERT INTO trivia_option (question_id, option_text, is_correct) VALUES ?`,
        [optionInserts]
      );

      await connection.query("COMMIT");
      connection.release();

      const [[updated]] = await pool.query(
        `SELECT 
          question_id,
          question_text,
          explanation,
          image_url,
          order_index,
          points
         FROM trivia_question
         WHERE question_id = ?`,
        [questionId]
      );

      const [updatedOptions] = await pool.query(
        `SELECT option_id, option_text, is_correct 
         FROM trivia_option WHERE question_id = ?`,
        [questionId]
      );

      return sendResponse(res, 200, true, "Question updated", {
        ...updated,
        options: updatedOptions,
      });
    } catch (error) {
      await connection.query("ROLLBACK").catch(() => {});
      connection.release();
      console.error("Admin update question error:", error);
      return sendResponse(res, 500, false, "Failed to update question", {
        error: error.message,
      });
    }
  }
);

router.delete(
  "/quizzes/:quizId/questions/:questionId",
  AdminAuthorization,
  fetchAdmin,
  async (req, res) => {
    try {
      const { quizId, questionId } = req.params;

      const [[existing]] = await pool.query(
        `SELECT question_id FROM trivia_question WHERE quiz_id = ? AND question_id = ?`,
        [quizId, questionId]
      );

      if (!existing) {
        return sendResponse(res, 404, false, "Question not found");
      }

      await pool.query(
        `DELETE FROM trivia_question WHERE question_id = ?`,
        [questionId]
      );

      return sendResponse(res, 200, true, "Question deleted");
    } catch (error) {
      console.error("Admin delete question error:", error);
      return sendResponse(res, 500, false, "Failed to delete question", {
        error: error.message,
      });
    }
  }
);
    }
  }
);

module.exports = router;

