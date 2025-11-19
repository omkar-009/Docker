const express = require("express");
const router = express.Router();
const pool = require("../../config/db");
const validateRequiredFields = require("../../middleware/validateRequiredFields");
const Authorization = require("../../middleware/authorization");
const fetchUser = require("../../middleware/fetchUser");
const sendResponse = require("../../utils/response");
const twilio = require("twilio");

const validateSosFeilds = validateRequiredFields(["names", "contact_no", "relation"]);

// Twilio client setup
let client = null;
if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
  try {
    client = new twilio(
      process.env.TWILIO_ACCOUNT_SID,
      process.env.TWILIO_AUTH_TOKEN
    );
  } catch (err) {
    console.error("Twilio client initialization error:", err);
  }
}

// Get SOS Contacts
router.get(
    "/contacts",
    Authorization,
    fetchUser,
    async (req, res, next) => {
        try {
            const userId = req.user.user_id;

            const [contacts] = await pool.query(
                `SELECT member_id, names, contact_no, relation, added_at 
                FROM sos_alert_members 
                WHERE user_id = ? 
                ORDER BY added_at DESC`,
                [userId]
            );

            return sendResponse(res, 200, true, "SOS contacts fetched successfully", {
                contacts: contacts || [],
            });

        } catch (error) {
            next(error);
        }
    }
);

// Add SOS Contact
router.post(
    "/addcontact",
    Authorization,
    fetchUser,
    validateSosFeilds,
    async (req, res, next) => {
        try {
            const { names, contact_no, relation } = req.body;
            const userId = req.user.user_id;

            const [rows] = await pool.query(
                "SELECT full_name FROM user WHERE user_id = ?",
                [userId]
            );

            if (rows.length === 0) {
                return sendResponse(res, 404, false, "User not found");
            }

            const [result] = await pool.query(
                `INSERT INTO sos_alert_members 
                (user_id, names, contact_no, relation, added_at) 
                VALUES (?, ?, ?, ?, NOW())`,
                [userId, names, contact_no, relation]
            );

            if (!result.insertId) {
                return sendResponse(res, 500, false, "Failed to add SOS contact");
            }

            return sendResponse(res, 201, true, "SOS contact added successfully", {
                contact_added: result.insertId,
            });

        } catch (error) {
            next(error);
        }
    }
);

// Delete SOS Contact
router.delete(
    "/contact/:memberId",
    Authorization,
    fetchUser,
    async (req, res, next) => {
        try {
            const { memberId } = req.params;
            const userId = req.user.user_id;

            const [result] = await pool.query(
                `DELETE FROM sos_alert_members 
                WHERE member_id = ? AND user_id = ?`,
                [memberId, userId]
            );

            if (result.affectedRows === 0) {
                return sendResponse(res, 404, false, "Contact not found or unauthorized");
            }

            return sendResponse(res, 200, true, "SOS contact deleted successfully");

        } catch (error) {
            next(error);
        }
    }
);

// Send SOS alert message
router.post(
  "/sendalert",
  Authorization,
  fetchUser, 
  async (req, res) => {
  const { latitude, longitude } = req.body;
  const userId = req.user.user_id;
  const fullName = req.user.full_name;

  if (!latitude || !longitude) {
    return sendResponse(res, 400, false, "Missing required fields");
  }

  const connection = await pool.getConnection();
  try {
  await connection.beginTransaction();

  const [alertResult] = await connection.query(
    `INSERT INTO sos_alerts (user_id, full_name, latitude, longitude)
     VALUES (?, ?, ?, ?)`,
    [userId, fullName, latitude, longitude]
  );

  const alert_id = alertResult.insertId;

  const [contacts] = await connection.query(
    `SELECT names, contact_no FROM sos_alert_members WHERE user_id = ?`,
    [userId]
  );

  if (contacts.length === 0) {
    await connection.rollback();
    connection.release();
    return sendResponse(res, 404, false, "No SOS contacts found for user");
  }

  // Create short URL for maps (160 char limit for SMS)
  const encodedCoords = encodeURIComponent(`${latitude},${longitude}`);
  const googleMapsLink = `https://maps.google.com/?q=${encodedCoords}`;
  
  // Create message within 160 characters
  let messageBody;
  const shortName = fullName.length > 15 ? fullName.substring(0, 15) : fullName;
  messageBody = `🚨 SOS: ${shortName} needs help! Location: ${googleMapsLink}`;
  
  // Ensure message is within 160 characters
  if (messageBody.length > 160) {
    // Further shorten if needed
    const shorterName = fullName.length > 10 ? fullName.substring(0, 10) : fullName;
    const shortMsg = `🚨 SOS: ${shorterName} needs help! ${googleMapsLink}`;
    if (shortMsg.length <= 160) {
      messageBody = shortMsg;
    } else {
      // Last resort - very short message
      messageBody = `SOS: ${shorterName} ${googleMapsLink}`;
    }
  }

  // Send response immediately (fire and forget for SMS)
  const contactNames = contacts.map((c) => c.names);
  sendResponse(res, 200, true, "SOS alert sent successfully", {
    sent_to: contactNames,
    alert_id: alert_id,
  });

  // Commit transaction
  await connection.commit();
  connection.release();

  // Send SMS in background (fire and forget)
  if (client && process.env.TWILIO_PHONE_NUMBER) {
    contacts.forEach((contact) => {
      const phone = `+91${contact.contact_no}`;
      client.messages
        .create({
          body: messageBody,
          from: process.env.TWILIO_PHONE_NUMBER,
          to: phone,
        })
        .then(() => {
          console.log(`SMS sent successfully to ${contact.names}`);
        })
        .catch((err) => {
          console.error(`Failed to send SMS to ${contact.names}:`, err);
        });
    });
  } else {
    console.warn("Twilio not configured. SMS not sent.");
  }

  // Update alert status after SMS attempts
  setTimeout(async () => {
    try {
      await pool.query(
        `UPDATE sos_alerts SET alert_status = TRUE WHERE alert_id = ?`,
        [alert_id]
      );
    } catch (err) {
      console.error("Error updating alert status:", err);
    }
  }, 1000);

} catch (err) {
  await connection.rollback();
  connection.release();
  console.error("SOS alert error:", err);
  return sendResponse(res, 500, false, "Failed to send SOS alert");
}
});

module.exports = router;