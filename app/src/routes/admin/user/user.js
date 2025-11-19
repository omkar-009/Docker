const express = require("express");
const router = express.Router();
const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const sendResponse = require("../../../utils/response");
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

const uploadDir = path.join(__dirname, '../../../../uploads/profiles');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Configure multer for profile picture uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const timestamp = Date.now();
    const extension = path.extname(file.originalname);
    const filename = `profile_${timestamp}_${Math.random().toString(36).substring(2)}${extension}`;
    cb(null, filename);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB limit
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only images are allowed'), false);
    }
  }
});

// Register new user
router.post(
  "/register",
  AdminAuthorization,
  upload.single("profile_picture"),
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
          error:
            "Full name, password, and either email or phone number are required",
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
            error: "Email already exists",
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
            error: "Phone number already exists",
          });
        }
      }

      // Hash password
      const hashedPassword = await bcrypt.hash(password, 12);

      // Handle profile picture path
      let profilePicturePath = null;
      if (req.file) {
        const url = req.protocol + "://" + req.get("host");
        profilePicturePath = `${req.file.filename}`;
        console.log("Uploaded profile picture:", profilePicturePath);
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
          hashedPassword, // password
          password || null, // cpassword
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
          profile_picture: profilePicturePath,
        },
      });
    } catch (error) {
      console.error("Registration error:", error);

      // Handle multer errors
      if (error instanceof multer.MulterError) {
        if (error.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({
            status: 400,
            error: "File size too large. Maximum allowed size is 5MB.",
          });
        }
        return res.status(400).json({
          status: 400,
          error: "File upload error: " + error.message,
        });
      }

      // Clean up uploaded file if error
      if (req.file) {
        fs.unlink(req.file.path, err => {
          if (err) console.error("Error deleting file:", err);
        });
      }

      next(error);
    }
  }
);

// Update user profile
router.put(
  "/update/:id", 
  AdminAuthorization, 
  fetchAdmin, 
  upload.single("profile_picture"),
  async (req, res, next) => {
  try {
    const userId = req.params.id;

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
      bio
    } = req.body;

    let profile_picture = undefined;
    if (req.file) {
      const url = req.protocol + "://" + req.get("host");
      profile_picture = `${req.file.filename}`;
      console.log("Updated profile picture:", profile_picture);
    }

    // Fetch existing user
    const [existingUser] = await pool.query(
      "SELECT * FROM user WHERE user_id = ?",
      [userId]
    );
    if (existingUser.length === 0) {
      // Cleanup uploaded file if any
      if (req.file) {
        fs.unlink(req.file.path, err => {
          if (err) console.error(`Failed to delete ${req.file.path}:`, err);
        });
      }
      return sendResponse(res, 404, false, "User not found");
    }

    const oldUser = existingUser[0];

    // Validate password and cpassword if provided
    if (password && cpassword && password !== cpassword) {
      // Cleanup
      if (req.file) {
        fs.unlink(req.file.path, err => {
          if (err) console.error(`Failed to delete ${req.file.path}:`, err);
        });
      }
      return sendResponse(res, 400, false, "Passwords do not match");
    }

    // Check for duplicate email if changed
    if (email !== undefined && email !== oldUser.email) {
      if (email !== null) {
        const [dup] = await pool.query(
          "SELECT 1 FROM user WHERE email = ? AND user_id != ?",
          [email, userId]
        );
        if (dup.length > 0) {
          // Cleanup
          if (req.file) {
            fs.unlink(req.file.path, err => {
              if (err) console.error(`Failed to delete ${req.file.path}:`, err);
            });
          }
          return sendResponse(res, 409, false, "Email already exists");
        }
      }
    }

    // Check for duplicate contact_no if changed
    if (contact_no !== undefined && contact_no !== oldUser.contact_no) {
      if (contact_no !== null) {
        const [dup] = await pool.query(
          "SELECT 1 FROM user WHERE contact_no = ? AND user_id != ?",
          [contact_no, userId]
        );
        if (dup.length > 0) {
          // Cleanup
          if (req.file) {
            fs.unlink(req.file.path, err => {
              if (err) console.error(`Failed to delete ${req.file.path}:`, err);
            });
          }
          return sendResponse(res, 409, false, "Phone number already exists");
        }
      }
    }

    // Check for duplicate alternate_contact_no if changed
    if (alternate_contact_no !== undefined && alternate_contact_no !== oldUser.alternate_contact_no) {
      if (alternate_contact_no !== null) {
        const [dup] = await pool.query(
          "SELECT 1 FROM user WHERE alternate_contact_no = ? AND user_id != ?",
          [alternate_contact_no, userId]
        );
        if (dup.length > 0) {
          // Cleanup
          if (req.file) {
            fs.unlink(req.file.path, err => {
              if (err) console.error(`Failed to delete ${req.file.path}:`, err);
            });
          }
          return sendResponse(res, 409, false, "Alternate phone number already exists");
        }
      }
    }

    // Build dynamic UPDATE query
    let setClause = [];
    let updateValues = [];

    if (full_name !== undefined) {
      setClause.push("full_name = ?");
      updateValues.push(full_name || null);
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
      const hashedPassword = await bcrypt.hash(password, 10);
      setClause.push("password = ?");
      updateValues.push(hashedPassword);
      setClause.push("cpassword = ?");
      updateValues.push(password);
    }
    if (gender !== undefined) {
      setClause.push("gender = ?");
      updateValues.push(gender || null);
    }
    if (age !== undefined) {
      const parsedAge = parseInt(age, 10);
      if (isNaN(parsedAge)) {
        // Cleanup
        if (req.file) {
          fs.unlink(req.file.path, err => {
            if (err) console.error(`Failed to delete ${req.file.path}:`, err);
          });
        }
        return sendResponse(res, 400, false, "Age must be a valid number");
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
      const parsedPincode = parseInt(pincode, 10);
      if (isNaN(parsedPincode) && pincode !== null && pincode !== "") {
        // Cleanup
        if (req.file) {
          fs.unlink(req.file.path, err => {
            if (err) console.error(`Failed to delete ${req.file.path}:`, err);
          });
        }
        return sendResponse(res, 400, false, "Pincode must be a valid number");
      }
      setClause.push("pincode = ?");
      updateValues.push(parsedPincode || null);
    }
    if (profile_picture !== undefined) {
      setClause.push("profile_picture = ?");
      updateValues.push(profile_picture || null);
    }
    if (bio !== undefined) {
      setClause.push("bio = ?");
      updateValues.push(bio || null);
    }
    // if (height !== undefined) {
    //   const parsedHeight = parseFloat(height);
    //   if (isNaN(parsedHeight)) {
    //     // Cleanup
    //     if (req.file) {
    //       fs.unlink(req.file.path, err => {
    //         if (err) console.error(`Failed to delete ${req.file.path}:`, err);
    //       });
    //     }
    //     return sendResponse(res, 400, false, "Height must be a valid number");
    //   }
    //   setClause.push("height = ?");
    //   updateValues.push(parsedHeight);
    // }
    // if (weight !== undefined) {
    //   const parsedWeight = parseFloat(weight);
    //   if (isNaN(parsedWeight)) {
    //     // Cleanup
    //     if (req.file) {
    //       fs.unlink(req.file.path, err => {
    //         if (err) console.error(`Failed to delete ${req.file.path}:`, err);
    //       });
    //     }
    //     return sendResponse(res, 400, false, "Weight must be a valid number");
    //   }
    //   setClause.push("weight = ?");
    //   updateValues.push(parsedWeight);
    // }

    // If no fields to update, return early
    if (setClause.length === 0) {
      // Cleanup if file uploaded but no other changes (optional, but to avoid orphan files)
      if (req.file) {
        fs.unlink(req.file.path, err => {
          if (err) console.error(`Failed to delete ${req.file.path}:`, err);
        });
      }
      return sendResponse(res, 200, true, "No changes provided");
    }

    // Execute UPDATE query
    const query = `UPDATE user SET ${setClause.join(", ")} WHERE user_id = ?`;
    updateValues.push(userId);
    const [result] = await pool.query(query, updateValues);

    if (result.affectedRows === 0) {
      // Cleanup
      if (req.file) {
        fs.unlink(req.file.path, err => {
          if (err) console.error(`Failed to delete ${req.file.path}:`, err);
        });
      }
      return sendResponse(res, 404, false, "User not found or no changes made");
    }

    // If new profile picture was uploaded, delete the old one
    if (profile_picture && oldUser.profile_picture) {
      const oldFileName = path.basename(oldUser.profile_picture);
      const oldFilePath = path.join(uploadDir, oldFileName);
      if (fs.existsSync(oldFilePath)) {
        fs.unlink(oldFilePath, err => {
          if (err) console.error(`Failed to delete old profile picture ${oldFilePath}:`, err);
        });
      }
    }

    // Fetch updated user data (excluding password and cpassword)
    const [updatedUser] = await pool.query(
      `SELECT user_id, full_name, email, contact_no, alternate_contact_no, 
              gender, age, blood_group, address, state, city, pincode, 
              profile_picture, bio, created_at 
       FROM user WHERE user_id = ?`,
      [userId]
    );

    sendResponse(res, 200, true, "User profile updated successfully", updatedUser[0]);
  } catch (error) {
    console.error("Error updating user profile:", error);
    // Cleanup uploaded file on error
    if (req.file) {
      fs.unlink(req.file.path, err => {
        if (err) console.error(`Failed to delete ${req.file.path}:`, err);
      });
    }
    next(error);
  }
});

// Fetch all users data
// router.get(
//   "/allusers",
//   AdminAuthorization,
//   fetchAdmin,
//   async (req, res, next) => {
//     try {
//       const { page = 1, limit = 20, search = "" } = req.query;

//       const offset = (page - 1) * limit;

//       // search filter
//       let searchQuery = "";
//       let queryParams = [];

//       if (search) {
//         searchQuery = `WHERE user_id LIKE ? OR full_name LIKE ? OR email LIKE ?`;
//         const likeSearch = `%${search}%`;
//         queryParams.push(likeSearch, likeSearch, likeSearch);
//       }

//       // Count total users (for pagination metadata)
//       const [countRows] = await pool.query(
//         `SELECT COUNT(*) AS total FROM user ${searchQuery}`,
//         queryParams
//       );

//       const totalUsers = countRows[0].total;
//       const totalPages = Math.ceil(totalUsers / limit);

//       // Fetch paginated + filtered users
//       const [userRows] = await pool.query(
//         `SELECT user_id, full_name, email, contact_no, created_at
//          FROM user
//          ${searchQuery}
//          ORDER BY user_id DESC
//          LIMIT ? OFFSET ?`,
//         [...queryParams, Number(limit), Number(offset)]
//       );

//       if (userRows.length === 0) {
//         return sendResponse(res, 404, false, "No users found");
//       }

//       // Send response with pagination info
//       return sendResponse(res, 200, true, "Users fetched successfully", {
//         users: userRows,
//         pagination: {
//           totalUsers,
//           totalPages,
//           currentPage: Number(page),
//           limit: Number(limit),
//         },
//       });
//     } catch (error) {
//       console.error("Error fetching users:", error);
//       next(error);
//     }
//   }
// );
router.get(
  "/allusers",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      // Get page, search, and sortBy from query parameters
      let { page = 1, search = "", sortBy = "newest" } = req.query;

      const limitNum = 20; // Fixed limit
      let pageNum = Number(page) || 1;

      // Trim and clean search text
      search = search.trim();

      const offset = (pageNum - 1) * limitNum;

      // Search filter - searches across ALL data
      let searchQuery = "";
      let queryParams = [];

      if (search !== "") {
        searchQuery = `WHERE user_id LIKE ? OR full_name LIKE ? OR email LIKE ? OR contact_no LIKE ?`;
        const likeSearch = `%${search}%`;
        queryParams.push(likeSearch, likeSearch, likeSearch, likeSearch);
      }

      // Count total users (after search filter)
      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM user ${searchQuery}`,
        queryParams
      );

      const totalUsers = countRows[0].total;
      const totalPages = Math.ceil(totalUsers / limitNum);

      // Count male and female users (after search filter)
      const [genderCountRows] = await pool.query(
        `SELECT 
          SUM(CASE WHEN gender = 'Male' THEN 1 ELSE 0 END) AS totalMale,
          SUM(CASE WHEN gender = 'Female' THEN 1 ELSE 0 END) AS totalFemale
         FROM user ${searchQuery}`,
        queryParams
      );

      const totalMale = genderCountRows[0].totalMale || 0;
      const totalFemale = genderCountRows[0].totalFemale || 0;

      // If no users found at all
      if (totalUsers === 0) {
        return sendResponse(res, 404, false, "No users found");
      }

      // Adjust if page > total pages (for safety)
      if (pageNum > totalPages) pageNum = totalPages;

      const newOffset = (pageNum - 1) * limitNum;

      // Determine sort order
      const orderBy = sortBy === "oldest" ? "user_id ASC" : "user_id DESC";

      // Fetch paginated filtered users
      const [userRows] = await pool.query(
        `SELECT user_id, full_name, email, contact_no, alternate_contact_no, address, state, city, 
         pincode, gender, age, bio, blood_group, profile_picture, is_blocked, created_at
         FROM user
         ${searchQuery}
         ORDER BY ${orderBy}
         LIMIT ? OFFSET ?`,
        [...queryParams, limitNum, newOffset]
      );

      return sendResponse(res, 200, true, "Users fetched successfully", {
        users: userRows,
        pagination: {
          totalUsers,
          totalMale,
          totalFemale,
          totalPages,
          currentPage: pageNum,
          limit: limitNum,
          search,
          sortBy,
        },
      });
    } catch (error) {
      console.error("Error fetching users:", error);
      next(error);
    }
  }
);


// Fetch single user profile
// Fetch current authenticated user data
router.get(
  "/me",
  AdminAuthorization,
  fetchAdmin,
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
            height,
            weight,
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
// Delete user profile 
router.delete(
    "/delete/:id",
    AdminAuthorization,
    fetchAdmin,
    async (req, res, next) => {
      try {
        const id = req.params.id;

        // Fetch user to get profile_picture
        const [users] = await pool.query(
          "SELECT profile_picture FROM user WHERE user_id = ?",
          [id]
        );

        if (users.length === 0) {
          return sendResponse(res, 404, false, "User not found");
        }

        const { profile_picture } = users[0];

        // Delete profile picture if exists
        if (profile_picture) {
          const fileName = path.basename(profile_picture);
          const filePath = path.join(uploadDir, fileName);
          if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
          }
        }

        // Delete user (cascades to related tables)
        await pool.query("DELETE FROM user WHERE user_id = ?", [id]);

        sendResponse(res, 200, true, "User deleted successfully");
      } catch (error) {
        next(error);
      }
    }
);



// Block user
router.post(
  "/block/:user_id",
  AdminAuthorization,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const { user_id } = req.params;

      // Check user exists
      const [user] = await connection.query(
        "SELECT user_id FROM user WHERE user_id = ?",
        [user_id]
      );

      if (user.length === 0) {
        return sendResponse(res, 404, false, "User not found");
      }

      // Mark user as blocked
      await connection.query(
        "UPDATE user SET is_blocked = TRUE WHERE user_id = ?",
        [user_id]
      );

      // Delete or invalidate all tokens (logout)
      await connection.query(
        "DELETE FROM tokens WHERE user_id = ?",
        [user_id]
      );

      sendResponse(res, 200, true, "User blocked and logged out successfully");
    } catch (error) {
      console.error(error);
      sendResponse(res, 500, false, "Internal Server Error");
    } finally {
      connection.release();
    }
  }
);

// Unblock user
router.post(
  "/unblock/:user_id",
  AdminAuthorization,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const { user_id } = req.params;

      // Check if user exists
      const [userRows] = await connection.query(
        "SELECT user_id FROM user WHERE user_id = ?",
        [user_id]
      );

      if (userRows.length === 0) {
        return sendResponse(res, 404, false, "User not found");
      }

      // Use boolean value instead of string 'false'
      await connection.query(
        "UPDATE user SET is_blocked = FALSE WHERE user_id = ?",
        [user_id]
      );

      sendResponse(res, 200, true, "User unblocked successfully", { user_id });
    } catch (error) {
      console.error("Unblock user error:", error);
      sendResponse(res, 500, false, "Internal Server Error");
    } finally {
      connection.release();
    }
  }
);


module.exports = router;