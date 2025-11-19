const twilio = require("twilio");

/**
 * Twilio Service for sending OTP messages
 * This service handles OTP message sending via Twilio SMS
 */

// Initialize Twilio client
let twilioClient = null;

// Initialize Twilio client if credentials are available
if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
  twilioClient = twilio(
    process.env.TWILIO_ACCOUNT_SID,
    process.env.TWILIO_AUTH_TOKEN
  );
}

/**
 * Generate OTP message template
 * @param {string} otp - The 6-digit OTP code
 * @param {string} appName - Name of the application (optional)
 * @returns {string} Formatted OTP message
 */
const generateOTPMessage = (otp, appName = "NCF App") => {
  return `Your ${appName} password reset OTP is: ${otp}.  This OTP is valid for 10 minutes. Do not share this OTP with anyone.`;
};

/**
 * Send OTP via Twilio SMS
 * @param {string} phoneNumber - Phone number in E.164 format (e.g., +919876543210)
 * @param {string} otp - The 6-digit OTP code
 * @param {Object} options - Additional options
 * @returns {Promise<Object>} Twilio message response
 */
const sendOTP = async (phoneNumber, otp, options = {}) => {
  // Check if Twilio is configured
  if (!twilioClient) {
    throw new Error(
      "Twilio is not configured. Please set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN in environment variables."
    );
  }

  // Validate phone number format
  if (!phoneNumber || !phoneNumber.startsWith("+")) {
    throw new Error(
      "Phone number must be in E.164 format (e.g., +919876543210)"
    );
  }

  // Validate OTP
  if (!otp || !/^\d{6}$/.test(otp)) {
    throw new Error("OTP must be a 6-digit number");
  }

  // Get Twilio phone number from environment or use default
  const fromNumber =
    process.env.TWILIO_PHONE_NUMBER || options.fromNumber || null;

  if (!fromNumber) {
    throw new Error(
      "Twilio phone number not configured. Please set TWILIO_PHONE_NUMBER in environment variables."
    );
  }

  // Generate message
  const message = options.message || generateOTPMessage(otp, options.appName);

  try {
    // Send SMS via Twilio
    const messageResponse = await twilioClient.messages.create({
      body: message,
      from: fromNumber,
      to: phoneNumber,
    });

    console.log("\n========================================");
    console.log("📱 OTP SENT VIA TWILIO");
    console.log("========================================");
    console.log(`📞 To: ${phoneNumber}`);
    console.log(`🔐 OTP: ${otp}`);
    console.log(`📝 Message SID: ${messageResponse.sid}`);
    console.log(`✅ Status: ${messageResponse.status}`);
    console.log("========================================\n");

    return {
      success: true,
      messageSid: messageResponse.sid,
      status: messageResponse.status,
      to: messageResponse.to,
      from: messageResponse.from,
    };
  } catch (error) {
    console.error("\n========================================");
    console.error("❌ TWILIO ERROR");
    console.error("========================================");
    console.error(`📞 Phone Number: ${phoneNumber}`);
    console.error(`🔐 OTP: ${otp}`);
    console.error(`❌ Error Code: ${error.code}`);
    console.error(`❌ Error Message: ${error.message}`);
    console.error("========================================\n");

    // Handle specific Twilio errors
    if (error.code === 21608) {
      // Unverified number (trial account)
      throw new Error(
        "This phone number is not verified in your Twilio trial account. Please verify it in Twilio Console or upgrade your account."
      );
    } else if (error.code === 21211) {
      // Invalid phone number
      throw new Error("Invalid phone number format");
    } else if (error.code === 21614) {
      // Unsubscribed number
      throw new Error("This phone number has unsubscribed from SMS messages");
    }

    throw error;
  }
};

/**
 * Format Indian phone number to E.164 format
 * @param {string} phoneNumber - Phone number (10 digits or with country code)
 * @returns {string} Phone number in E.164 format
 */
const formatPhoneNumber = (phoneNumber) => {
  // Remove all non-digit characters
  const digits = phoneNumber.replace(/\D/g, "");

  // If it's a 10-digit number, add +91
  if (digits.length === 10) {
    return `+91${digits}`;
  }

  // If it already has country code (11 digits starting with 91)
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+${digits}`;
  }

  // If it already starts with +
  if (phoneNumber.startsWith("+")) {
    return phoneNumber;
  }

  // Default: assume it's a 10-digit Indian number
  return `+91${digits.slice(-10)}`;
};

/**
 * Check if Twilio is properly configured
 * @returns {boolean} True if Twilio is configured
 */
const isTwilioConfigured = () => {
  return !!(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_PHONE_NUMBER
  );
};

module.exports = {
  sendOTP,
  generateOTPMessage,
  formatPhoneNumber,
  isTwilioConfigured,
  twilioClient,
};

