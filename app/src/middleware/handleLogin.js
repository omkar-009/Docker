// const pool = require("../config/db");
// const jwt = require("jsonwebtoken");
// const bcrypt = require("bcrypt");

// const handleLogin = async (req, res, next) => {
//   try {
//     let user;

//     // If login comes from socialLogin, req.user is already set
//     if (req.user) {
//       user = req.user;
//     } else {
//       const { contact_no, email, password } = req.body;

//       if (!password || (!contact_no && !email)) {
//         return res.status(400).json({
//           status: 400,
//           success: false,
//           error: "Please provide either contact number or email, and password.",
//         });
//       }

//       let query = "";
//       let value = "";

//       if (contact_no) {
//         query = "SELECT * FROM user WHERE contact_no = ?";
//         value = contact_no;
//       } else {
//         query = "SELECT * FROM user WHERE email = ?";
//         value = email;
//       }

//       const [rows] = await pool.query(query, [value]);
//       if (rows.length === 0) {
//         return res
//           .status(404)
//           .json({ status: 404, success: false, error: "User not found." });
//       }

//       user = rows[0];

//       const isPasswordValid = await bcrypt.compare(password, user.password);
//       if (!isPasswordValid) {
//         return res
//           .status(401)
//           .json({ status: 401, success: false, error: "Invalid password." });
//       }
//     }

//     const tokenPayload = {
//       userId: user.user_id,
//       full_name: user.full_name,
//       email: user.email,
//       contact_no: user.contact_no,
//       whatsapp_no: user.whatsapp_no,
//       birthdate: user.birthdate,
//       gender: user.gender,
//       state: user.state,
//       city: user.city,
//       pincode: user.pincode,
//       bio: user.bio,
//       profile_picture: user.profile_picture,
//       blood_group: user.blood_group,
//       created_at: user.created_at,
//     };

//     // Generate Access Token
//     const accessToken = jwt.sign(tokenPayload, process.env.JWT_SECRET, {
//       expiresIn: "90d",
//     });

//     // Store Refresh Token in DB
//     const expiresAt = new Date(Date.now() + 100 * 24 * 60 * 60 * 1000);
//     const [insertResult] = await pool.query(
//       "INSERT INTO tokens (user_id, refresh_token, expires_at) VALUES (?, ?, ?)",
//       [user.user_id, "PENDING", expiresAt]
//     );

//     // Generate Refresh Token with tokenId
//     const refreshToken = jwt.sign(
//       { userId: user.user_id, tokenId: insertResult.insertId },
//       process.env.JWT_REFRESH_SECRET,
//       { expiresIn: "100d", subject: "refresh" }
//     );

//     // Save actual token into DB
//     await pool.query(
//       "UPDATE tokens SET refresh_token = ? WHERE token_id = ?",
//       [refreshToken, insertResult.insertId]
//     );

//     res.status(200).json({
//       status: 200,
//       success: true,
//       message: "Login successful",
//       accessToken,
//       refreshToken,
//     });

//     console.log(`User logged in. Identifier: ${user.email || user.contact_no}`);
//   } catch (error) {
//     next(error);
//   }
// };

// module.exports = handleLogin;
const pool = require("../config/db");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");

const handleLogin = async (req, res, next) => {
  try {
    const { contact_no, email, password } = req.body;

    if (!password || (!contact_no && !email)) {
      return res.status(400).json({
        status: 400,
        success: false,
        error: "Please provide either contact number or email, and password.",
      });
    }

    // Fetch user
    const query = contact_no
      ? "SELECT * FROM user WHERE contact_no = ?"
      : "SELECT * FROM user WHERE email = ?";
    const value = contact_no || email;

    const [rows] = await pool.query(query, [value]);
    if (rows.length === 0) {
      return res
        .status(404)
        .json({ status: 404, success: false, error: "User not found." });
    }

    const user = rows[0];

    // Check if user is blocked
    if (user.is_blocked) {
      return res.status(403).json({
        status: 403,
        success: false,
        error: "Your account has been blocked. Please contact support.",
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res
        .status(401)
        .json({ status: 401, success: false, error: "Invalid password." });
    }

    // Prepare token payload
    const tokenPayload = {
      userId: user.user_id,
      full_name: user.full_name,
      email: user.email,
      contact_no: user.contact_no,
      alternate_contact_no: user.alternate_contact_no,
      gender: user.gender,
      state: user.state,
      city: user.city,
      pincode: user.pincode,
      bio: user.bio,
      profile_picture: user.profile_picture,
      blood_group: user.blood_group,
      created_at: user.created_at,
    };

    // Generate JWT (no expiration)
    const accessToken = jwt.sign(tokenPayload, process.env.JWT_SECRET);

    // Store raw token in DB
    await pool.query(
      "INSERT INTO tokens (user_id, access_token, created_at) VALUES (?, ?, NOW())",
      [user.user_id, accessToken]
    );

    // Set cookie (httpOnly, secure, sameSite)
    res.cookie("Authorization", accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
    });

    // Send response
    res.status(200).json({
      status: 200,
      success: true,
      message: "Login successful",
      accessToken,
    });

    console.log(`User logged in: ${user.email || user.contact_no}`);
  } catch (error) {
    next(error);
  }
};

module.exports = handleLogin;