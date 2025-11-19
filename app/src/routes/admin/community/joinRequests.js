const express = require("express");
const router = express.Router();
const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const sendResponse = require("../../../utils/response");

// Get all pending join requests for communities
router.get(
  "/pending",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT 
          cjr.request_id,
          cjr.community_id,
          cjr.user_id,
          cjr.user_name,
          cjr.user_email,
          cjr.contact_no,
          cjr.status,
          cjr.requested_at,
          cjr.notes,
          c.name as community_name,
          c.picture as community_picture
         FROM community_join_requests cjr
         JOIN communities c ON cjr.community_id = c.community_id
         WHERE cjr.status = 'pending'
         ORDER BY cjr.requested_at ASC`
      );

      sendResponse(res, 200, true, "Pending join requests fetched successfully", rows);
    } catch (error) {
      console.error('Error fetching pending requests:', error);
      next(error);
    }
  }
);

// Approve a join request
router.put(
  "/approve/:request_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      
      const { request_id } = req.params;
      const admin_id = req.admin.adminId;

      // Get the join request details
      const [requestRows] = await connection.query(
        `SELECT * FROM community_join_requests WHERE request_id = ? AND status = 'pending'`,
        [request_id]
      );

      if (requestRows.length === 0) {
        await connection.rollback();
        return sendResponse(res, 404, false, "Join request not found or already processed");
      }

      const request = requestRows[0];

      // Check if user is already a member
      const [existingMember] = await connection.query(
        `SELECT * FROM community_members WHERE community_id = ? AND user_id = ?`,
        [request.community_id, request.user_id]
      );

      if (existingMember.length > 0) {
        await connection.rollback();
        return sendResponse(res, 400, false, "User is already a member of this community");
      }

      // Add user to community_members table
      await connection.query(
        `INSERT INTO community_members (community_id, user_id, user_name, user_email, user_contact) 
         VALUES (?, ?, ?, ?, ?)`,
        [request.community_id, request.user_id, request.user_name, request.user_email, request.contact_no]
      );

      // Update join request status
      await connection.query(
        `UPDATE community_join_requests 
         SET status = 'approved', processed_at = CURRENT_TIMESTAMP, processed_by = ? 
         WHERE request_id = ?`,
        [admin_id, request_id]
      );

      // Update community member count
      await connection.query(
        `UPDATE communities 
         SET member_count = (SELECT COUNT(*) FROM community_members WHERE community_id = ?) 
         WHERE community_id = ?`,
        [request.community_id, request.community_id]
      );

      await connection.commit();

      sendResponse(res, 200, true, "Join request approved successfully", {
        request_id,
        community_id: request.community_id,
        user_id: request.user_id,
        status: 'approved'
      });
    } catch (error) {
      await connection.rollback();
      console.error('Error approving join request:', error);
      next(error);
    } finally {
      connection.release();
    }
  }
);

// Reject a join request
router.put(
  "/reject/:request_id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { request_id } = req.params;
      const { notes } = req.body;
      const admin_id = req.admin.adminId;

      // Update join request status
      const [result] = await pool.query(
        `UPDATE community_join_requests 
         SET status = 'rejected', processed_at = CURRENT_TIMESTAMP, processed_by = ?, notes = ?
         WHERE request_id = ? AND status = 'pending'`,
        [admin_id, notes || 'Request rejected by admin', request_id]
      );

      if (result.affectedRows === 0) {
        return sendResponse(res, 404, false, "Join request not found or already processed");
      }

      sendResponse(res, 200, true, "Join request rejected successfully", {
        request_id,
        status: 'rejected'
      });
    } catch (error) {
      console.error('Error rejecting join request:', error);
      next(error);
    }
  }
);

module.exports = router;
