const express = require('express');
const router = express.Router();
const Razorpay = require('razorpay');

// Ensure these are set in your .env
// RAZORPAY_KEY_ID=rzp_test_xxxxx
// RAZORPAY_KEY_SECRET=xxxxxxxx

const keyId = process.env.RAZORPAY_KEY_ID;
const keySecret = process.env.RAZORPAY_KEY_SECRET;

if (!keyId || !keySecret) {
  console.warn('Razorpay keys are not set. Please add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env');
}

// Create client lazily to avoid crashing when keys are missing
let razorpay = null;
function getClient() {
  if (!keyId || !keySecret) return null;
  if (!razorpay) {
    razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
  }
  return razorpay;
}

// Create order
router.post('/order', async (req, res, next) => {
  try {
    const { amount, currency = 'INR', receipt, notes } = req.body || {};
    if (!amount) {
      return res.status(400).json({ error: 'amount is required (in rupees)' });
    }
    const client = getClient();
    if (!client) {
      return res.status(500).json({ error: 'Razorpay keys missing on server' });
    }

    // Razorpay expects amount in paise
    const options = {
      amount: Math.round(Number(amount) * 100),
      currency,
      receipt: receipt || `rcpt_${Date.now()}`,
      notes: notes || {},
    };

    const order = await client.orders.create(options);
    return res.json({
      success: true,
      order,
      key: keyId,
    });
  } catch (err) {
    console.error('Razorpay order error:', err.message);
    return next(err);
  }
});

module.exports = router;


