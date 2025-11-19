const express = require('express');
const router = express.Router();
const pool = require('../../config/db');
const Authorization = require('../../middleware/authorization');
const fetchUser = require('../../middleware/fetchUser');

// Create a new donation
router.post('/create', Authorization, fetchUser, async (req, res) => {
    try {
        const {
            donation_type,
            amount,
            description,
            item_name,
            quantity,
            condition_status,
            expiry_date,
            pickup_address,
            contact_phone,
            payment_method
        } = req.body;

        const user_id = req.user.user_id;

        // Validate required fields based on donation type
        if (!donation_type || !['money', 'cycle', 'food', 'other'].includes(donation_type)) {
            return res.status(400).json({
                success: false,
                message: 'Valid donation type is required'
            });
        }

        // For money donations, amount is required
        if (donation_type === 'money' && (!amount || amount <= 0)) {
            return res.status(400).json({
                success: false,
                message: 'Valid amount is required for money donations'
            });
        }

        // For other donations, description or item_name is required
        if (donation_type !== 'money' && !description && !item_name) {
            return res.status(400).json({
                success: false,
                message: 'Description or item name is required for non-money donations'
            });
        }

        const query = `
            INSERT INTO donations (
                user_id, donation_type, amount, description, item_name, 
                quantity, condition_status, expiry_date, pickup_address, 
                contact_phone, payment_method, payment_status, donation_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const payment_status = donation_type === 'money' ? 'pending' : null;
        const donation_status = donation_type === 'money' ? 'pending' : 'pending';

        const values = [
            user_id,
            donation_type,
            amount || null,
            description || null,
            item_name || null,
            quantity || null,
            condition_status || null,
            expiry_date || null,
            pickup_address || null,
            contact_phone || null,
            payment_method || null,
            payment_status,
            donation_status
        ];

        const [result] = await pool.query(query, values);

        res.status(201).json({
            success: true,
            message: 'Donation created successfully',
            data: {
                donation_id: result.insertId,
                donation_type,
                amount: amount || null,
                donation_status
            }
        });

    } catch (error) {
        console.error('Error creating donation:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error'
        });
    }
});

// Get user's donations
router.get('/my-donations', Authorization, fetchUser, async (req, res) => {
    try {
        const user_id = req.user.user_id;

        const query = `
            SELECT 
                donation_id,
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
                created_at,
                updated_at
            FROM donations 
            WHERE user_id = ? 
            ORDER BY created_at DESC
        `;

        const [donations] = await pool.query(query, [user_id]);

        res.json({
            success: true,
            data: donations
        });

    } catch (error) {
        console.error('Error fetching donations:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error'
        });
    }
});

// Get donation by ID
router.get('/:id', Authorization, fetchUser, async (req, res) => {
    try {
        const { id } = req.params;
        const user_id = req.user.user_id;

        const query = `
            SELECT 
                donation_id,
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
                created_at,
                updated_at
            FROM donations 
            WHERE donation_id = ? AND user_id = ?
        `;

        const [donations] = await pool.query(query, [id, user_id]);

        if (donations.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Donation not found'
            });
        }

        res.json({
            success: true,
            data: donations[0]
        });

    } catch (error) {
        console.error('Error fetching donation:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error'
        });
    }
});

// Update donation status (for payment confirmation)
router.put('/:id/status', Authorization, fetchUser, async (req, res) => {
    try {
        const { id } = req.params;
        const { payment_status, donation_status } = req.body;
        const user_id = req.user.user_id;

        if (!payment_status && !donation_status) {
            return res.status(400).json({
                success: false,
                message: 'At least one status update is required'
            });
        }

        let updateFields = [];
        let values = [];

        if (payment_status) {
            updateFields.push('payment_status = ?');
            values.push(payment_status);
        }

        if (donation_status) {
            updateFields.push('donation_status = ?');
            values.push(donation_status);
        }

        values.push(id, user_id);

        const query = `
            UPDATE donations 
            SET ${updateFields.join(', ')}, updated_at = CURRENT_TIMESTAMP
            WHERE donation_id = ? AND user_id = ?
        `;

        const [result] = await pool.query(query, values);

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: 'Donation not found'
            });
        }

        res.json({
            success: true,
            message: 'Donation status updated successfully'
        });

    } catch (error) {
        console.error('Error updating donation status:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error'
        });
    }
});

// Get donation statistics
router.get('/stats/overview', async (req, res) => {
    try {
        const query = `
            SELECT 
                donation_type,
                COUNT(*) as total_donations,
                SUM(CASE WHEN donation_type = 'money' THEN amount ELSE 0 END) as total_amount,
                SUM(CASE WHEN donation_status = 'completed' THEN 1 ELSE 0 END) as completed_donations
            FROM donations 
            WHERE donation_status != 'cancelled'
            GROUP BY donation_type
        `;

        const [stats] = await pool.query(query);

        // Calculate totals
        const totalDonations = stats.reduce((sum, stat) => sum + stat.total_donations, 0);
        const totalAmount = stats.reduce((sum, stat) => sum + (stat.total_amount || 0), 0);
        const totalCompleted = stats.reduce((sum, stat) => sum + stat.completed_donations, 0);

        res.json({
            success: true,
            data: {
                by_type: stats,
                totals: {
                    total_donations: totalDonations,
                    total_amount: totalAmount,
                    completed_donations: totalCompleted
                }
            }
        });

    } catch (error) {
        console.error('Error fetching donation stats:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error'
        });
    }
});

module.exports = router;
