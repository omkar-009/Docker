const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const pool = require('../config/db');
const sendResponse = require('../utils/response');
const router = express.Router();

const uploadsDir = path.join(__dirname, '../../../uploads/posts');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname || '') || '.jpg';
    cb(null, `post-${uniqueSuffix}${ext}`);
  },
});

const upload = multer({ storage });

let postsTableColumnsCache = null;

const getPostsTableColumns = async () => {
  if (postsTableColumnsCache) {
    return postsTableColumnsCache;
  }
  try {
    const [rows] = await pool.execute('SHOW COLUMNS FROM posts');
    postsTableColumnsCache = rows.map((col) => col.Field);
    return postsTableColumnsCache;
  } catch (error) {
    console.error('Failed to read posts table schema:', error);
    throw error;
  }
};

const parseImages = (images) => {
  if (!images) return [];
  if (Array.isArray(images)) return images;
  try {
    const parsed = JSON.parse(images);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
};

// Create a new post (with multiple images and map image)
router.post('/create', upload.array('images', 10), async (req, res) => {
  try {
    const { user_id, admin_id, author_name, description, title, location, ride_id, route_image_url } = req.body;

    const availableColumns = await getPostsTableColumns();

    if (!availableColumns.includes('user_id')) {
      throw new Error('posts table is missing required column `user_id`');
    }

    let images = [];
    if (route_image_url) {
      images.push(route_image_url);
    }
    if (req.files && req.files.length) {
      images = images.concat(req.files.map((f) => f.filename));
    }

    const insertColumns = [];
    const placeholders = [];
    const values = [];

    const addColumn = (columnName, value) => {
      if (availableColumns.includes(columnName)) {
        insertColumns.push(columnName);
        placeholders.push('?');
        values.push(value);
      }
    };

    addColumn('user_id', user_id || null);
    if (availableColumns.includes('admin_id')) {
      const normalizedAdminId =
        admin_id !== undefined && admin_id !== null && String(admin_id).trim() !== ''
          ? String(admin_id).trim()
          : 'USER_POST';
      insertColumns.push('admin_id');
      placeholders.push('?');
      values.push(normalizedAdminId);
    }
    addColumn('author_name', author_name || null);
    addColumn('description', description || null);
    addColumn('title', title || null);
    addColumn('location', location || null);
    addColumn('ride_id', ride_id || null);
    addColumn('images', JSON.stringify(images));

    if (!insertColumns.length) {
      throw new Error('No valid columns available for posts insert');
    }

    const hasLikesColumn = availableColumns.includes('likes');
    const hasCreatedAtColumn = availableColumns.includes('created_at');

    const columnsSqlParts = [...insertColumns];
    const valuesSqlParts = [...placeholders];

    if (hasLikesColumn) {
      columnsSqlParts.push('likes');
      valuesSqlParts.push('?');
      values.push(0);
    }

    const sql = `INSERT INTO posts (${columnsSqlParts.join(', ')}` +
      (hasCreatedAtColumn ? ', created_at' : '') +
      `) VALUES (${valuesSqlParts.join(', ')}` +
      (hasCreatedAtColumn ? ', NOW()' : '') +
      `)`;

    await pool.execute(sql, values);
    sendResponse(res, 201, true, 'Post created successfully');
  } catch (err) {
    console.error('POST /posts/create error:', err);
    sendResponse(res, 500, false, err.message || 'Failed to create post');
  }
});

// Fetch all posts for explore page
router.get('/list', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT p.*, u.full_name AS author_full_name, u.profile_picture
       FROM posts p
       LEFT JOIN user u ON u.user_id = p.user_id
       ORDER BY p.created_at DESC`
    );

    const formatted = rows.map((row) => ({
      ...row,
      author_name: row.author_name || row.author_full_name || 'Anonymous',
      author_profile_pic: row.profile_picture || null,
      images: parseImages(row.images),
    }));

    sendResponse(res, 200, true, 'Posts fetched successfully', formatted);
  } catch (err) {
    console.error('GET /posts/list error:', err);
    sendResponse(res, 500, false, err.message || 'Failed to fetch posts');
  }
});

// Fetch posts for a specific user
router.get('/user/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const [rows] = await pool.execute(
      `SELECT p.*, u.full_name AS author_full_name, u.profile_picture
       FROM posts p
       LEFT JOIN user u ON u.user_id = p.user_id
       WHERE p.user_id = ?
       ORDER BY p.created_at DESC`,
      [userId]
    );

    const formatted = rows.map((row) => ({
      ...row,
      author_name: row.author_name || row.author_full_name || 'Anonymous',
      author_profile_pic: row.profile_picture || null,
      images: parseImages(row.images),
    }));

    sendResponse(res, 200, true, 'User posts fetched successfully', formatted);
  } catch (err) {
    console.error('GET /posts/user/:userId error:', err);
    sendResponse(res, 500, false, err.message || 'Failed to fetch user posts');
  }
});

module.exports = router;
