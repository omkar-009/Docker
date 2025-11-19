const express = require("express");
const pool = require("../../config/db");
const axios = require("axios");
const handleLogin = require("../../middleware/handleLogin");

const router = express.Router();

// Google Login
router.post(
  "/google", 
  async (req, res, next) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ status: 400, success: false, error: "Google token required" });

    let googleRes;
    try {
      googleRes = await axios.get(
        `https://www.googleapis.com/oauth2/v3/tokeninfo?id_token=${token}`
      );
    } catch (err) {
      return res.status(401).json({ status: 401, success: false, error: "Invalid or expired Google token" });
    }

    const { email, name, sub: googleId } = googleRes.data;
    if (!email) {
      return res
        .status(400)
        .json({ status: 400, success: false, error: "Google account must provide email" });
    }

    let [rows] = await pool.query("SELECT * FROM user WHERE email = ?", [email]);
    if (rows.length === 0) {
      const [insertResult] = await pool.query(
        "INSERT INTO user (email, full_name, login_provider, provider_id) VALUES (?, ?, ?, ?)",
        [email, name || null, "google", googleId]
      );
      [rows] = await pool.query("SELECT * FROM user WHERE user_id = ?", [
        insertResult.insertId,
      ]);
    }

    const user = rows[0];
    
    // Generate tokens manually (similar to handleLogin)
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

    const accessToken = jwt.sign(tokenPayload, process.env.JWT_SECRET);

    // Store token in DB
    await pool.query(
      "INSERT INTO tokens (user_id, access_token, created_at) VALUES (?, ?, NOW())",
      [user.user_id, accessToken]
    );

    return res.status(200).json({
      status: 200,
      success: true,
      message: "Google login successful",
      accessToken,
      user: {
        user_id: user.user_id,
        full_name: user.full_name,
        email: user.email,
        contact_no: user.contact_no || null,
        login_provider: user.login_provider,
        provider_id: user.provider_id,
      },
    });
  } catch (error) {
    res.status(500).json({ status: 500, success: false, error: "Internal server error" });
  }
});

// Facebook Login
router.post(
  "/facebook", 
  async (req, res, next) => {
  try {
    const { access_token, contact_no } = req.body;
    if (!access_token) {
      return res.status(400).json({ status: 400, success: false, error: "Facebook access token required" });
    }

    let fbRes;
    try {
      fbRes = await axios.get(
        `https://graph.facebook.com/me?fields=id,name,email&access_token=${access_token}`
      );
    } catch (err) {
      return res.status(401).json({ status: 401, success: false, error: "Invalid or expired Facebook token" });
    }

    let { id: fbId, email, name } = fbRes.data;

    if (!email && !contact_no) {
      return res.status(400).json({
        status: 400,
        success: false,
        error: "Facebook did not return email. Please provide contact number.",
      });
    }

    let rows = [];
    if (email) {
      [rows] = await pool.query("SELECT * FROM user WHERE email = ?", [email]);
    } else {
      [rows] = await pool.query("SELECT * FROM user WHERE contact_no = ?", [
        contact_no,
      ]);
    }

    if (rows.length === 0) {
      const [insertResult] = await pool.query(
        "INSERT INTO user (email, contact_no, full_name, login_provider, provider_id) VALUES (?, ?, ?, ?, ?)",
        [email || null, contact_no || null, name || null, "facebook", fbId]
      );
      [rows] = await pool.query("SELECT * FROM user WHERE user_id = ?", [
        insertResult.insertId,
      ]);
    }

      const fbUser = rows[0];
      
      // Generate tokens manually
      const tokenPayload = {
        userId: fbUser.user_id,
        full_name: fbUser.full_name,
        email: fbUser.email,
        contact_no: fbUser.contact_no,
        alternate_contact_no: fbUser.alternate_contact_no,
        gender: fbUser.gender,
        state: fbUser.state,
        city: fbUser.city,
        pincode: fbUser.pincode,
        bio: fbUser.bio,
        profile_picture: fbUser.profile_picture,
        blood_group: fbUser.blood_group,
        created_at: fbUser.created_at,
      };

      const accessToken = jwt.sign(tokenPayload, process.env.JWT_SECRET);

      // Store token in DB
      await pool.query(
        "INSERT INTO tokens (user_id, access_token, created_at) VALUES (?, ?, NOW())",
        [fbUser.user_id, accessToken]
      );

      return res.status(200).json({
        status: 200,
        success: true,
        message: "Facebook login successful",
        accessToken,
        user: {
          user_id: fbUser.user_id,
          full_name: fbUser.full_name,
          email: fbUser.email,
          contact_no: fbUser.contact_no || null,
          login_provider: fbUser.login_provider,
          provider_id: fbUser.provider_id,
        },
      });
  } catch (error) {
    res.status(500).json({ status: 500, success: false, error: "Internal server error" });
  }
});

// Apple Login
router.post(
  "/apple",
  async (req, res, next) => {
    try {
      const { identityToken, authorizationCode, user, email, fullName } = req.body;
      
      if (!identityToken) {
        return res.status(400).json({ 
          status: 400, 
          success: false, 
          error: "Apple identity token required" 
        });
      }

      // Apple provides user identifier
      // If email is provided, use it; otherwise use user identifier
      const appleId = user || identityToken; // user is the Apple user ID
      const userEmail = email || null;
      const userName = fullName || null;

      // Check if user exists by email or provider_id
      let [rows] = [];
      
      if (userEmail) {
        [rows] = await pool.query(
          "SELECT * FROM user WHERE email = ? OR (login_provider = 'apple' AND provider_id = ?)",
          [userEmail, appleId]
        );
      } else {
        [rows] = await pool.query(
          "SELECT * FROM user WHERE login_provider = 'apple' AND provider_id = ?",
          [appleId]
        );
      }

      // If user doesn't exist, create new user
      if (rows.length === 0) {
        // Note: login_provider enum might need to be updated to include 'apple'
        // For now, we'll use 'google' as fallback or handle it
        // You may need to run: ALTER TABLE user MODIFY login_provider ENUM('local', 'google', 'facebook', 'apple') DEFAULT 'local';
        
        const [insertResult] = await pool.query(
          "INSERT INTO user (email, full_name, login_provider, provider_id) VALUES (?, ?, ?, ?)",
          [userEmail, userName, "apple", appleId]
        );
        
        [rows] = await pool.query("SELECT * FROM user WHERE user_id = ?", [
          insertResult.insertId,
        ]);
      } else {
        // Update user info if email/name was provided and is different
        if (userEmail && rows[0].email !== userEmail) {
          await pool.query(
            "UPDATE user SET email = ? WHERE user_id = ?",
            [userEmail, rows[0].user_id]
          );
        }
        if (userName && rows[0].full_name !== userName) {
          await pool.query(
            "UPDATE user SET full_name = ? WHERE user_id = ?",
            [userName, rows[0].user_id]
          );
        }
        // Refresh user data
        [rows] = await pool.query("SELECT * FROM user WHERE user_id = ?", [
          rows[0].user_id,
        ]);
      }

      const appleUser = rows[0];
      
      // Generate tokens manually
      const tokenPayload = {
        userId: appleUser.user_id,
        full_name: appleUser.full_name,
        email: appleUser.email,
        contact_no: appleUser.contact_no,
        alternate_contact_no: appleUser.alternate_contact_no,
        gender: appleUser.gender,
        state: appleUser.state,
        city: appleUser.city,
        pincode: appleUser.pincode,
        bio: appleUser.bio,
        profile_picture: appleUser.profile_picture,
        blood_group: appleUser.blood_group,
        created_at: appleUser.created_at,
      };

      const accessToken = jwt.sign(tokenPayload, process.env.JWT_SECRET);

      // Store token in DB
      await pool.query(
        "INSERT INTO tokens (user_id, access_token, created_at) VALUES (?, ?, NOW())",
        [appleUser.user_id, accessToken]
      );

      return res.status(200).json({
        status: 200,
        success: true,
        message: "Apple login successful",
        accessToken,
        user: {
          user_id: appleUser.user_id,
          full_name: appleUser.full_name,
          email: appleUser.email,
          contact_no: appleUser.contact_no || null,
          login_provider: appleUser.login_provider,
          provider_id: appleUser.provider_id,
        },
      });
    } catch (error) {
      console.error("Apple login error:", error);
      res.status(500).json({ 
        status: 500, 
        success: false, 
        error: "Internal server error",
        details: error.message 
      });
    }
  }
);

module.exports = router;
