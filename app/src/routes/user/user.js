const express = require("express");
const bcrypt = require("bcryptjs");
const pool = require("../../config/db");
const validateRequiredFields = require("../../middleware/validateRequiredFields");
const Authorization = require("../../middleware/authorization");
const fetchUser = require("../../middleware/fetchUser");
const handleLogin = require("../../middleware/handleLogin");
const refreshToken = require("../../middleware/refreshToken");
const multer = require('multer');
const path = require('path');
const router = express.Router();

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, 'uploads/profiles/') // Make sure this directory exists
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'profile-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB limit
  },
  fileFilter: function (req, file, cb) {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

// Register user
router.post(
  "/register", 
  upload.single('profile_picture'), // Handle single file upload
  async (req, res, next) => {
    try {
      const {
        full_name,
        email,
        contact_no,
        alternate_contact_no,
        password,
        gender,
        age,
        blood_group,
        address,
        state,
        city,
        pincode,
        bio,
      } = req.body;

      // Validation
      if (!full_name || !password || (!email && !contact_no)) {
        return res.status(400).json({
          status: 400,
          error: "Full name, password, and either email or phone number are required",
        });
      }

      // Check password length
      if (password.length < 6) {
        return res.status(400).json({
          status: 400,
          error: "Password must be at least 6 characters long",
        });
      }

      // Check for existing email
      if (email) {
        const [existingEmail] = await pool.query(
          "SELECT email FROM user WHERE email = ?",
          [email]
        );
        if (existingEmail.length > 0) {
          return res.status(409).json({ 
            status: 409, 
            error: "Email already exists" 
          });
        }
      }

      // Check for existing phone
      if (contact_no) {
        const [existingPhone] = await pool.query(
          "SELECT contact_no FROM user WHERE contact_no = ?",
          [contact_no]
        );
        if (existingPhone.length > 0) {
          return res.status(409).json({ 
            status: 409, 
            error: "Phone number already exists" 
          });
        }
      }

      // Hash password
      const hashedPassword = await bcrypt.hash(password, 12);

      // Handle profile picture path
      let profilePicturePath = null;
      if (req.file) {
        profilePicturePath = req.file.filename; // Store just the filename
      }

      // Insert user into database
      const [result] = await pool.query(
  `INSERT INTO user 
    (full_name, email, contact_no, alternate_contact_no, password, cpassword,
     gender, age, blood_group, address, state, city, pincode, profile_picture, 
     bio, created_at) 
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
  [
    full_name.trim(),
    email ? email.trim() : null,
    contact_no ? contact_no.trim() : null,
    alternate_contact_no ? alternate_contact_no.trim() : null,
    hashedPassword,          // password
    password || null,        // cpassword
    gender || null,
    age ? parseInt(age) : null,
    blood_group || null,
    address ? address.trim() : null,
    state ? state.trim() : null,
    city ? city.trim() : null,
    pincode ? pincode.trim() : null,
    profilePicturePath,
    bio ? bio.trim() : null,
  ]
);

    const userId = result.insertId;

    const adminName = process.env.DEFAULT_ADMIN_NAME || "Admin";
    const adminPhone = process.env.DEFAULT_ADMIN_PHONE || "7058254848";

    // Insert default admin as emergency contact
    await pool.query(
      `INSERT INTO sos_alert_members (user_id, names, contact_no, relation)
       VALUES (?, ?, ?, ?)`,
      [userId, adminName, adminPhone, 'admin']
    );

      // Success response
      res.status(201).json({
        status: 201,
        message: "User registered successfully",
        userId: result.insertId,
        data: {
          full_name,
          email: email || null,
          contact_no: contact_no || null,
          gender: gender || null,
          age: age ? parseInt(age) : null,
          state: state || null,
          city: city || null,
          blood_group: blood_group || null,
          bio: bio || null,
          profile_picture: profilePicturePath
        }
      });

    } catch (error) {
      console.error("Registration error:", error);
      
      // Handle multer errors
      if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            status: 400,
            error: "File size too large. Maximum allowed size is 5MB."
          });
        }
        return res.status(400).json({
          status: 400,
          error: "File upload error: " + error.message
        });
      }

      next(error);
    }
  }
);

// Update user profile (partial update)
router.put(
  "/update/:id",
  Authorization,
  fetchUser,
  // Accept optional profile picture upload
  upload.single('profile_picture'),
  async (req, res, next) => {
    try {
      const userId = req.params.id;
      const authenticatedUserId = req.user.user_id; // Use user_id from fetchUser (merged from DB)

      // Ensure the authenticated user is updating their own profile
      if (userId !== authenticatedUserId.toString()) {
        return res.status(403).json({ status: 403, error: "Unauthorized to update this profile" });
      }

      const {
        full_name,
        email,
        contact_no,
        alternate_contact_no,
        password,
        cpassword,
        gender,
        age,
        blood_group,
        address,
        state,
        city,
        pincode,
        profile_picture,
        bio,
      } = req.body;

      // Check if user exists (already verified by fetchUser, but kept for consistency)
      const [existingUser] = await pool.query(
        "SELECT user_id, email, contact_no FROM user WHERE user_id = ?",
        [userId]
      );
      if (existingUser.length === 0) {
        return res.status(404).json({ status: 404, error: "User not found" });
      }

      // Validate password and cpassword if provided
      if (password && cpassword && password !== cpassword) {
        return res.status(400).json({ status: 400, error: "Passwords do not match" });
      }

      // Check for duplicate email if provided and changed
      if (email !== undefined && email !== existingUser[0].email) {
        const [existingEmail] = await pool.query(
          "SELECT email FROM user WHERE email = ? AND user_id != ?",
          [email, userId]
        );
        if (existingEmail.length > 0) {
          return res.status(409).json({ status: 409, error: "Email already exists" });
        }
      }

      // Check for duplicate contact_no if provided and changed
      if (contact_no !== undefined && contact_no !== existingUser[0].contact_no) {
        const [existingPhone] = await pool.query(
          "SELECT contact_no FROM user WHERE contact_no = ? AND user_id != ?",
          [contact_no, userId]
        );
        if (existingPhone.length > 0) {
          return res.status(409).json({ status: 409, error: "Phone number already exists" });
        }
      }

      // Build dynamic UPDATE query
      let setClause = [];
      let updateValues = [];

      // Handle each field if provided
      if (full_name !== undefined) {
        setClause.push("full_name = ?");
        updateValues.push(full_name);
      }
      if (email !== undefined) {
        setClause.push("email = ?");
        updateValues.push(email || null);
      }
      if (contact_no !== undefined) {
        setClause.push("contact_no = ?");
        updateValues.push(contact_no || null);
      }
      if (alternate_contact_no !== undefined) {
        setClause.push("alternate_contact_no = ?");
        updateValues.push(alternate_contact_no || null);
      }
      if (password !== undefined) {
        // Hash password and store plain password in cpassword
        const hashedPassword = await bcrypt.hash(password, 10);
        setClause.push("password = ?");
        updateValues.push(hashedPassword);
        setClause.push("cpassword = ?");
        updateValues.push(password); // Store plain password for testing
      }
      if (gender !== undefined) {
        setClause.push("gender = ?");
        updateValues.push(gender || null);
      }
      if (age !== undefined) {
        const parsedAge = parseInt(age);
        if (isNaN(parsedAge)) {
          return res.status(400).json({ status: 400, error: "Age must be a valid number" });
        }
        setClause.push("age = ?");
        updateValues.push(parsedAge);
      }
      if (blood_group !== undefined) {
        setClause.push("blood_group = ?");
        updateValues.push(blood_group || null);
      }
      if (address !== undefined) {
        setClause.push("address = ?");
        updateValues.push(address || null);
      }
      if (state !== undefined) {
        setClause.push("state = ?");
        updateValues.push(state || null);
      }
      if (city !== undefined) {
        setClause.push("city = ?");
        updateValues.push(city || null);
      }
      if (pincode !== undefined) {
        setClause.push("pincode = ?");
        updateValues.push(pincode || null);
      }
      // If file was uploaded, prefer that over body field
      if (req.file && req.file.filename) {
        setClause.push("profile_picture = ?");
        updateValues.push(req.file.filename);
      } else if (profile_picture !== undefined) {
        setClause.push("profile_picture = ?");
        updateValues.push(profile_picture || null);
      }
      if (bio !== undefined) {
        setClause.push("bio = ?");
        updateValues.push(bio || null);
      }

      // If no fields to update, return early
      if (setClause.length === 0) {
        return res.status(200).json({
          status: 200,
          message: "No changes provided",
          userId: userId,
          data: {}
        });
      }

      // Execute UPDATE query
      const query = `UPDATE user SET ${setClause.join(", ")} WHERE user_id = ?`;
      updateValues.push(userId); // Add userId for WHERE clause
      const [result] = await pool.query(query, updateValues);

      if (result.affectedRows === 0) {
        return res.status(404).json({ status: 404, error: "User not found or no changes made" });
      }

      // Fetch updated user data (excluding password and cpassword for security)
      const [updatedUser] = await pool.query(
        `SELECT user_id, full_name, email, contact_no, alternate_contact_no, 
                gender, age, blood_group, address, state, city, pincode, 
                profile_picture, bio, created_at 
         FROM user WHERE user_id = ?`,
        [userId]
      );

      res.status(200).json({
        status: 200,
        message: "User profile updated successfully",
        userId: userId,
        data: updatedUser[0]
      });
    } catch (error) {
      console.error("Error updating user profile:", error);
      next(error);
    }
  }
);

// Fetch current authenticated user data
router.get(
  "/me",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const id = req.user.userId;

      // Fetch all user details
      const [userRows] = await pool.query(
        `SELECT 
            user_id,
            full_name,
            email,
            contact_no,
            alternate_contact_no,
            gender,
            state,
            city,
            pincode,
            bio,
            profile_picture,
            blood_group,
            address,
            age,
            created_at,
            updated_at
         FROM user 
         WHERE user_id = ?`,
        [id]
      );

      if (userRows.length === 0) {
        return res.status(404).json({ status: 404, error: "User not found" });
      }

      const user = userRows[0];

      // Fetch ride stats
      const [statsRows] = await pool.query(
        `SELECT 
            COUNT(*) AS total_rides,
            COALESCE(SUM(distance), 0) AS total_distance,
            COALESCE(SUM(ride_duration), 0) AS total_duration,
            COALESCE(SUM(carbon_saved), 0) AS total_carbon_saved
         FROM rides
         WHERE user_id = ?`,
        [id]
      );

      const stats = statsRows[0];

      let formattedDuration = "0h 0m";
      if (stats.total_duration && stats.total_duration > 0) {
        const hours = Math.floor(stats.total_duration / 3600);
        const minutes = Math.floor((stats.total_duration % 3600) / 60);
        formattedDuration = `${hours}h ${minutes}m`;
      }

      // Send combined response
      res.status(200).json({
        status: 200,
        data: {
          ...user,
          ride_stats: {
            total_rides: stats.total_rides,
            total_distance: stats.total_distance,
            total_carbon_saved: stats.total_carbon_saved,
            total_duration: formattedDuration
          }
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// Fetch user data
router.get(
  "/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;

      if (!id) {
        return res.status(400).json({ status: 400, error: "User ID missing" });
      }

      // Ensure user can only fetch their own data (unless admin)
      if (parseInt(id) !== req.user.userId && req.user.role !== "admin") {
        return res.status(403).json({ status: 403, error: "Forbidden" });
      }

      // Fetch all user details
      const [userRows] = await pool.query(
        `SELECT 
            user_id,
            full_name,
            email,
            contact_no,
            alternate_contact_no,
            gender,
            state,
            city,
            pincode,
            bio,
            profile_picture,
            blood_group,
            address,
            age,
            created_at,
            updated_at
         FROM user 
         WHERE user_id = ?`,
        [id]
      );

      if (userRows.length === 0) {
        return res.status(404).json({ status: 404, error: "User not found" });
      }

      const user = userRows[0];

      // Fetch ride stats
      const [statsRows] = await pool.query(
        `SELECT 
            COUNT(*) AS total_rides,
            COALESCE(SUM(distance), 0) AS total_distance,
            COALESCE(SUM(ride_duration), 0) AS total_duration,
            COALESCE(SUM(carbon_saved), 0) AS total_carbon_saved
         FROM rides
         WHERE user_id = ?`,
        [id]
      );

      const stats = statsRows[0];

      let formattedDuration = "0h 0m";
      if (stats.total_duration && stats.total_duration > 0) {
        const hours = Math.floor(stats.total_duration / 3600);
        const minutes = Math.floor((stats.total_duration % 3600) / 60);
        formattedDuration = `${hours}h ${minutes}m`;
      }

      // Send combined response
      res.status(200).json({
        status: 200,
        data: {
          ...user,
          ride_stats: {
            total_rides: stats.total_rides,
            total_distance: stats.total_distance,
            total_carbon_saved: stats.total_carbon_saved,
            total_duration: formattedDuration
          }
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// Login route
router.post(
  "/login",
  validateRequiredFields([["contact_no", "email"], "password"]),
  handleLogin
);

// Logout route
router.post(
  "/logout", 
  Authorization, 
  async (req, res, next) => {
  try {
    const refreshToken =
      req.body.refreshToken || req.cookies?.refreshToken || null;

    if (!refreshToken) {
      return res
        .status(400)
        .json({ status: 400, error: "Refresh token required" });
    }

    const [result] = await pool.query(
      "DELETE FROM tokens WHERE refresh_token = ? AND user_id = ?",
      [refreshToken, req.user.userId]
    );

    res.clearCookie("Authorization");
    res.clearCookie("refreshToken");

    if (result.affectedRows === 0) {
      return res.status(200).json({ status: 200, message: "Already logged out" });
    }

    return res
      .status(200)
      .json({ status: 200, message: "Logged out successfully" });
  } catch (error) {
    next(error);
  }
});

// Refresh token route
router.post("/refresh-token", refreshToken);

// Search users by ID or name
router.get(
  "/search",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { q } = req.query;
      console.log('User search request - Query:', q);
      console.log('User search request - User:', req.user);
      console.log('User search request - Headers:', req.headers.authorization);
      
      if (!q || q.length < 2) {
        return res.status(400).json({ 
          status: 400, 
          error: "Search query must be at least 2 characters long" 
        });
      }

      // Search by user ID (if query is numeric) or by name/email
      let query, params;
      if (/^\d+$/.test(q)) {
        // Search by user ID
        query = `
          SELECT user_id, name, full_name, email 
          FROM user 
          WHERE user_id = ?
          LIMIT 10
        `;
        params = [parseInt(q)];
      } else {
        // Search by name or email
        query = `
          SELECT user_id, name, full_name, email 
          FROM user 
          WHERE name LIKE ? OR full_name LIKE ? OR email LIKE ?
          LIMIT 10
        `;
        params = [`%${q}%`, `%${q}%`, `%${q}%`];
      }

      const [results] = await pool.query(query, params);

      res.status(200).json({
        status: 200,
        success: true,
        message: "Users found successfully",
        data: results
      });
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;