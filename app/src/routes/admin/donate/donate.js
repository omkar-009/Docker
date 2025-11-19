const express = require("express");
const router = express.Router();
const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const sendResponse = require("../../../utils/response");

const ALLOWED_TYPES = new Set(["money", "cycle", "food", "other"]);

// GET /admin/donate/getall
// Query params: page, limit, type, search, sortBy(newest|oldest)
router.get("/getall", AdminAuthorization, fetchAdmin, async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      type,
      search = "",
      sortBy = "newest",
    } = req.query;

    const currentPage = Math.max(parseInt(page) || 1, 1);
    const pageSize = Math.min(Math.max(parseInt(limit) || 20, 1), 200);
    const offset = (currentPage - 1) * pageSize;

    const whereParts = [];
    const params = [];

    if (type && ALLOWED_TYPES.has(type)) {
      whereParts.push("donation_type = ?");
      params.push(type);
    }

    if (search && search.trim()) {
      const like = `%${search.trim()}%`;
      whereParts.push(
        "(CAST(donation_id AS CHAR) LIKE ? OR CAST(user_id AS CHAR) LIKE ? OR CAST(amount AS CHAR) LIKE ? OR contact_phone LIKE ? OR payment_method LIKE ? OR payment_status LIKE ? OR donation_status LIKE ?)"
      );
      params.push(like, like, like, like, like, like, like);
    }

    const whereSql = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";
    const orderSql = sortBy === "oldest" ? "ORDER BY created_at ASC" : "ORDER BY created_at DESC";

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS cnt FROM donations ${whereSql}`,
      params
    );
    const totalDonations = countRows[0]?.cnt || 0;
    const totalPages = Math.max(1, Math.ceil(totalDonations / pageSize));

    const [rows] = await pool.query(
      `SELECT donation_id, user_id, donation_type, amount, description, item_name, quantity, condition_status, expiry_date, pickup_address, contact_phone, payment_method, payment_status, donation_status, admin_notes, created_at, updated_at
       FROM donations ${whereSql} ${orderSql} LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );

    return sendResponse(res, 200, true, "Donations fetched successfully", {
      donations: rows,
      pagination: {
        currentPage,
        totalPages,
        totalDonations,
        pageSize,
      },
    });
  } catch (err) {
    console.error(err);
    return sendResponse(res, 500, false, "Server error while fetching donations", { error: err.message });
  }
});

// POST /admin/donate/create
// Body: user_id, donation_type, amount?, description?, item_name?, quantity?, condition_status?, expiry_date?, pickup_address?, contact_phone?, payment_method?, payment_status?, donation_status?, admin_notes?
router.post("/create", AdminAuthorization, fetchAdmin, async (req, res) => {
  try {
    const {
      user_id,
      donation_type,
      amount = null,
      description = null,
      item_name = null,
      quantity = null,
      condition_status = null,
      expiry_date = null,
      pickup_address = null,
      contact_phone = null,
      payment_method = null,
      payment_status = "pending",
      donation_status = "pending",
      admin_notes = null,
    } = req.body || {};

    if (!user_id || !donation_type || !ALLOWED_TYPES.has(donation_type)) {
      return sendResponse(res, 400, false, "user_id and valid donation_type are required");
    }

    if (donation_type === "money") {
      if (amount == null || !contact_phone || !payment_method) {
        return sendResponse(res, 400, false, "For money donations, amount, contact_phone and payment_method are required");
      }
    }

    const [result] = await pool.query(
      `INSERT INTO donations (user_id, donation_type, amount, description, item_name, quantity, condition_status, expiry_date, pickup_address, contact_phone, payment_method, payment_status, donation_status, admin_notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user_id,
        donation_type,
        amount,
        description,
        item_name,
        quantity,
        condition_status,
        expiry_date,
        pickup_address,
        contact_phone,
        payment_method,
        payment_status,
        donation_status,
        admin_notes,
      ]
    );

    const donationId = result.insertId;
    const [createdRows] = await pool.query(
      `SELECT * FROM donations WHERE donation_id = ?`,
      [donationId]
    );

    return sendResponse(res, 201, true, "Donation created successfully", createdRows[0]);
  } catch (err) {
    console.error(err);
    return sendResponse(res, 500, false, "Server error while creating donation", { error: err.message });
  }
});

// PUT /admin/donate/update/:donation_id
router.put("/update/:donation_id", AdminAuthorization, fetchAdmin, async (req, res) => {
  try {
    const { donation_id } = req.params;
    const donationId = parseInt(donation_id);
    if (isNaN(donationId)) return sendResponse(res, 400, false, "Invalid donation ID");

    // Build dynamic update
    const fields = [
      "user_id",
      "donation_type",
      "amount",
      "description",
      "item_name",
      "quantity",
      "condition_status",
      "expiry_date",
      "pickup_address",
      "contact_phone",
      "payment_method",
      "payment_status",
      "donation_status",
      "admin_notes",
    ];
    const sets = [];
    const params = [];
    for (const f of fields) {
      if (f in req.body) {
        if (f === "donation_type" && !ALLOWED_TYPES.has(req.body[f])) {
          return sendResponse(res, 400, false, "Invalid donation_type");
        }
        sets.push(`${f} = ?`);
        params.push(req.body[f]);
      }
    }

    if (sets.length === 0) {
      return sendResponse(res, 400, false, "No fields to update");
    }

    params.push(donationId);
    await pool.query(`UPDATE donations SET ${sets.join(", ")} WHERE donation_id = ?`, params);

    const [updated] = await pool.query(`SELECT * FROM donations WHERE donation_id = ?`, [donationId]);
    return sendResponse(res, 200, true, "Donation updated successfully", updated[0]);
  } catch (err) {
    console.error(err);
    return sendResponse(res, 500, false, "Server error while updating donation", { error: err.message });
  }
});

// DELETE /admin/donate/delete/:donation_id
router.delete("/delete/:donation_id", AdminAuthorization, fetchAdmin, async (req, res) => {
  try {
    const { donation_id } = req.params;
    const donationId = parseInt(donation_id);
    if (isNaN(donationId)) return sendResponse(res, 400, false, "Invalid donation ID");

    await pool.query(`DELETE FROM donations WHERE donation_id = ?`, [donationId]);
    return sendResponse(res, 200, true, "Donation deleted successfully", { donation_id: donationId });
  } catch (err) {
    console.error(err);
    return sendResponse(res, 500, false, "Server error while deleting donation", { error: err.message });
  }
});

module.exports = router;


