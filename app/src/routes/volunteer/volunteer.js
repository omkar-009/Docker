const express = require("express");
const router = express.Router();
const pool = require("../../config/db");
const Authorization = require("../../middleware/authorization");
const fetchUser = require("../../middleware/fetchUser");
const validateRequiredFields = require("../../middleware/validateRequiredFields");
const sendResponse = require("../../utils/response");
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const uploadDir = path.join(__dirname, '../../../uploads/volunteer');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const timestamp = Date.now();
    const extension = path.extname(file.originalname);
    const prefix = file.fieldname === 'photo' ? 'photo' : 'volunteer';
    const filename = `${prefix}_${timestamp}_${Math.random().toString(36).substring(2)}${extension}`;
    cb(null, filename);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit per file
    files: 5 // Maximum 5 files (including photo and documents)
  },
  fileFilter: (req, file, cb) => {
    // Allow images for photo and images/PDFs for documents
    const allowedTypes = file.fieldname === 'photo' 
      ? ['image/'] 
      : ['image/', 'application/pdf'];
    if (allowedTypes.some(type => file.mimetype.startsWith(type))) {
      cb(null, true);
    } else {
      cb(new Error(file.fieldname === 'photo' ? 'Only images are allowed for photo' : 'Only images and PDFs are allowed for documents'), false);
    }
  }
});

const validateVolunteerFields = validateRequiredFields([
  "full_name",
  "email",
  "contact_number",
  "emergency_contact",
  "age"
]);

// Post volunteer details
router.post(
  "/applyvolunteer",
  upload.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'documents', maxCount: 1 }
  ]),
  Authorization,
  fetchUser,
  validateVolunteerFields,
  async (req, res, next) => {
    try {
      const {
        full_name,
        email,
        contact_number,
        emergency_contact,
        age,
        experience,
        avalability,
      } = req.body;

      const user_id = req.user.user_id;

      // Validate age
      const parsedAge = parseInt(age, 10);
      if (isNaN(parsedAge) || parsedAge < 18) {
        if (req.files && req.files.photo) {
          req.files.photo.forEach(file => {
            const filePath = path.join(uploadDir, file.filename);
            fs.unlink(filePath, err => {
              if (err) console.error(`Failed to delete ${filePath}:`, err);
            });
          });
        }
        if (req.files && req.files.documents) {
          req.files.documents.forEach(file => {
            const filePath = path.join(uploadDir, file.filename);
            fs.unlink(filePath, err => {
              if (err) console.error(`Failed to delete ${filePath}:`, err);
            });
          });n   
        }
        return sendResponse(res, 400, false, "Age must be a valid number and at least 18.");
      }

      // Handle uploaded files
      let photo = null;
      let documents = null;
      if (req.files) {
        if (req.files.photo && req.files.photo.length > 0) {
          photo = `/Uploads/volunteer/${req.files.photo[0].filename}`;
          console.log('Uploaded photo:', photo);
        }
        if (req.files.documents && req.files.documents.length > 0) {
          const filePaths = req.files.documents.map(file => `/Uploads/volunteer/${file.filename}`);
          documents = JSON.stringify(filePaths);
          console.log('Uploaded documents:', filePaths);
        }
      }

      // Check if contact_number already exists
      const [existing] = await pool.query(
        `SELECT * FROM volunteer_applications WHERE contact_number = ?`,
        [contact_number]
      );

      if (existing.length > 0) {
        // Cleanup: Delete uploaded files on validation error
        if (req.files) {
          if (req.files.photo) {
            req.files.photo.forEach(file => {
              const filePath = path.join(uploadDir, file.filename);
              fs.unlink(filePath, err => {
                if (err) console.error(`Failed to delete ${filePath}:`, err);
              });
            });
          }
          if (req.files.documents) {
            req.files.documents.forEach(file => {
              const filePath = path.join(uploadDir, file.filename);
              fs.unlink(filePath, err => {
                if (err) console.error(`Failed to delete ${filePath}:`, err);
              });
            });
          }
        }

        return sendResponse(res, 400, false, "Mobile number already exists.");
      }

      // Proceed with insert if no duplicate
      const [result] = await pool.query(
        `INSERT INTO volunteer_applications 
        (user_id, full_name, email, contact_number, emergency_contact, age, experience, 
         avalability, photo, documents)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          user_id,
          full_name,
          email,
          contact_number,
          emergency_contact,
          parsedAge,
          experience || null,
          avalability || null,
          photo,
          documents,
        ]
      );

      sendResponse(res, 201, true, "Application submitted successfully", {
        application_id: result.insertId,
        user_id,
        full_name,
        email,
        contact_number,
        emergency_contact,
        age: parsedAge,
        experience: experience || null,
        avalability: avalability || null,
        photo: photo || null,
        documents: documents || null,
        application_status: "pending"
      });
    } catch (error) {
      console.error(error);

      // Cleanup: Delete uploaded files on error
      if (req.files) {
        if (req.files.photo) {
          req.files.photo.forEach(file => {
            const filePath = path.join(uploadDir, file.filename);
            fs.unlink(filePath, err => {
              if (err) console.error(`Failed to delete ${filePath}:`, err);
            });
          });
        }
        if (req.files.documents) {
          req.files.documents.forEach(file => {
            const filePath = path.join(uploadDir, file.filename);
            fs.unlink(filePath, err => {
              if (err) console.error(`Failed to delete ${filePath}:`, err);
            });
          });
        }
      }

      if (error.code === "ER_NO_REFERENCED_ROW_2") {
        return sendResponse(
          res,
          400,
          false,
          "Invalid user_id: user does not exist. Please log in again or contact support."
        );
      }

      next(error);
    }
  }
);

// Update application
router.put(
  "/update/:id",
  upload.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'documents', maxCount: 1 }
  ]),
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const application_id = parseInt(req.params.id, 10);
      if (isNaN(application_id)) {
        return sendResponse(res, 400, false, "Invalid application_id.");
      }

      const {
        full_name,
        email,
        contact_number,
        emergency_contact,
        age,
        experience,
        avalability,
      } = req.body;

      const user_id = req.user.user_id;

      // Fetch existing application to check ownership and status
      const [applications] = await pool.query(
        `SELECT * FROM volunteer_applications WHERE application_id = ?`,
        [application_id]
      );

      if (applications.length === 0) {
        return sendResponse(res, 404, false, "Application not found.");
      }

      const existingApp = applications[0];

      if (existingApp.user_id !== user_id) {
        return sendResponse(res, 403, false, "You are not authorized to update this application.");
      }

      if (existingApp.application_status === "approved") {
        // Cleanup any uploaded files since update is not allowed
        if (req.files && (req.files.photo || req.files.documents)) {
          if (req.files.photo) {
            req.files.photo.forEach(file => {
              const filePath = path.join(uploadDir, file.filename);
              fs.unlink(filePath, err => {
                if (err) console.error(`Failed to delete ${filePath}:`, err);
              });
            });
          }
          if (req.files.documents) {
            req.files.documents.forEach(file => {
              const filePath = path.join(uploadDir, file.filename);
              fs.unlink(filePath, err => {
                if (err) console.error(`Failed to delete ${filePath}:`, err);
              });
            });
          }
        }
        return sendResponse(res, 403, false, "Approved applications cannot be updated.");
      }

      // Validate age if provided
      let parsedAge = existingApp.age;
      if (age !== undefined) {
        parsedAge = parseInt(age, 10);
        if (isNaN(parsedAge) || parsedAge < 18) {
          if (req.files && (req.files.photo || req.files.documents)) {
            if (req.files.photo) {
              req.files.photo.forEach(file => {
                const filePath = path.join(uploadDir, file.filename);
                fs.unlink(filePath, err => {
                  if (err) console.error(`Failed to delete ${filePath}:`, err);
                });
              });
            }
            if (req.files.documents) {
              req.files.documents.forEach(file => {
                const filePath = path.join(uploadDir, file.filename);
                fs.unlink(filePath, err => {
                  if (err) console.error(`Failed to delete ${filePath}:`, err);
                });
              });
            }
          }
          return sendResponse(res, 400, false, "Age must be a valid number and at least 18.");
        }
      }

      // Process uploaded files (if any) - replace existing photo and documents
      let photo = existingApp.photo;
      let documents = existingApp.documents;
      if (req.files) {
        // Handle photo
        if (req.files.photo && req.files.photo.length > 0) {
          // Delete old photo if it exists
          if (existingApp.photo) {
            const oldPhotoPath = path.join(uploadDir, path.basename(existingApp.photo));
            if (fs.existsSync(oldPhotoPath)) {
              fs.unlink(oldPhotoPath, err => {
                if (err) console.error(`Failed to delete old photo ${oldPhotoPath}:`, err);
              });
            }
          }
          photo = `/Uploads/volunteer/${req.files.photo[0].filename}`;
        }

        // Handle documents
        if (req.files.documents && req.files.documents.length > 0) {
          // Delete old documents if they exist
          if (existingApp.documents) {
            const oldFilePaths = JSON.parse(existingApp.documents);
            oldFilePaths.forEach(oldPath => {
              const fileName = path.basename(oldPath);
              const fullPath = path.join(uploadDir, fileName);
              if (fs.existsSync(fullPath)) {
                fs.unlink(fullPath, err => {
                  if (err) console.error(`Failed to delete old file ${fullPath}:`, err);
                });
              }
            });
          }
          const filePaths = req.files.documents.map(file => `/Uploads/volunteer/${file.filename}`);
          documents = JSON.stringify(filePaths);
        }
      }

      // If contact_number is being updated, check for uniqueness (exclude current application)
      let contactCheckQuery = `SELECT * FROM volunteer_applications WHERE contact_number = ? AND application_id != ?`;
      let contactCheckParams = [contact_number || existingApp.contact_number, application_id];

      const [existingContact] = await pool.query(contactCheckQuery, contactCheckParams);

      if (existingContact.length > 0) {
        // Cleanup: Delete any new uploaded files on validation error
        if (req.files && (req.files.photo || req.files.documents)) {
          if (req.files.photo) {
            req.files.photo.forEach(file => {
              const filePath = path.join(uploadDir, file.filename);
              fs.unlink(filePath, err => {
                if (err) console.error(`Failed to delete ${filePath}:`, err);
              });
            });
          }
          if (req.files.documents) {
            req.files.documents.forEach(file => {
              const filePath = path.join(uploadDir, file.filename);
              fs.unlink(filePath, err => {
                if (err) console.error(`Failed to delete ${filePath}:`, err);
              });
            });
          }
        }

        return sendResponse(res, 400, false, "Mobile number already exists.");
      }

      // Proceed with update - only update provided fields
      const updateFields = [];
      const updateValues = [];

      if (full_name !== undefined) {
        updateFields.push("full_name = ?");
        updateValues.push(full_name);
      }
      if (email !== undefined) {
        updateFields.push("email = ?");
        updateValues.push(email);
      }
      if (contact_number !== undefined) {
        updateFields.push("contact_number = ?");
        updateValues.push(contact_number);
      }
      if (emergency_contact !== undefined) {
        updateFields.push("emergency_contact = ?");
        updateValues.push(emergency_contact);
      }
      if (age !== undefined) {
        updateFields.push("age = ?");
        updateValues.push(parsedAge);
      }
      if (experience !== undefined) {
        updateFields.push("experience = ?");
        updateValues.push(experience);
      }
      if (avalability !== undefined) {
        updateFields.push("avalability = ?");
        updateValues.push(avalability);
      }
      if (photo !== existingApp.photo) {
        updateFields.push("photo = ?");
        updateValues.push(photo);
      }
      if (documents !== existingApp.documents) {
        updateFields.push("documents = ?");
        updateValues.push(documents);
      }

      if (updateFields.length === 0) {
        return sendResponse(res, 400, false, "No fields provided to update.");
      }

      const updateQuery = `
        UPDATE volunteer_applications
        SET ${updateFields.join(", ")}
        WHERE application_id = ?
      `;
      updateValues.push(application_id);

      await pool.query(updateQuery, updateValues);

      // Fetch updated application for response
      const [updated] = await pool.query(
        `SELECT * FROM volunteer_applications WHERE application_id = ?`,
        [application_id]
      );

      const updatedApp = updated[0];

      sendResponse(res, 200, true, "Application updated successfully", {
        application_id: updatedApp.application_id,
        user_id: updatedApp.user_id,
        full_name: updatedApp.full_name,
        email: updatedApp.email,
        contact_number: updatedApp.contact_number,
        emergency_contact: updatedApp.emergency_contact,
        age: updatedApp.age,
        experience: updatedApp.experience || null,
        avalability: updatedApp.avalability || null,
        photo: updatedApp.photo || null,
        documents: updatedApp.documents || null,
        application_status: updatedApp.application_status,
      });
    } catch (error) {
      console.error(error);

      // Cleanup: Delete any new uploaded files on error
      if (req.files && (req.files.photo || req.files.documents)) {
        if (req.files.photo) {
          req.files.photo.forEach(file => {
            const filePath = path.join(uploadDir, file.filename);
            fs.unlink(filePath, err => {
              if (err) console.error(`Failed to delete ${filePath}:`, err);
            });
          });
        }
        if (req.files.documents) {
          req.files.documents.forEach(file => {
            const filePath = path.join(uploadDir, file.filename);
            fs.unlink(filePath, err => {
              if (err) console.error(`Failed to delete ${filePath}:`, err);
            });
          });
        }
      }

      if (error.code === "ER_NO_REFERENCED_ROW_2") {
        return sendResponse(
          res,
          400,
          false,
          "Invalid user_id: user does not exist. Please log in again or contact support."
        );
      }

      next(error);
    }
  }
);

// Check if user has already applied
router.get(
  "/check-application", 
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const user_id = req.user.user_id;

      const [rows] = await pool.query(
        "SELECT application_id, approval_status, created_at FROM volunteer_applications WHERE user_id = ?",
        [user_id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 200, true, "No application found", { hasApplied: false });
      }

      sendResponse(res, 200, true, "Application found", { 
        hasApplied: true, 
        application: rows[0] 
      });
    } catch (error) {
      console.error(error);
      next(error);
    }
  }
);

// Get user volunteer applications
router.get(
  "/application/:id", 
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const userId = parseInt(id, 10);

      if (isNaN(userId)) {
        return sendResponse(res, 400, false, "Invalid user ID");
      }

      // Security: Ensure user can only fetch their own applications
      if (req.user.user_id !== userId) {
        return sendResponse(res, 403, false, "Unauthorized: You can only view your own application");
      }

      const [rows] = await pool.query(
        "SELECT * FROM volunteer_applications WHERE user_id = ?",
        [userId]
      );

      if (rows.length === 0) {
        return sendResponse(res, 200, true, "No applications found", []);
      }

      sendResponse(res, 200, true, "Volunteer applications fetched successfully", rows);
    } catch (error) {
      console.error(error);
      next(error);
    }
  }
);

// Delete application
router.delete(
  "/delete/:id",
  Authorization,
  fetchUser,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const user_id = req.user.user_id;

      const [rows] = await pool.query(
        "SELECT * FROM volunteer_applications WHERE application_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Application not found");
      }

      if (rows[0].user_id !== user_id) {
        return sendResponse(res, 403, false, "Unauthorized to delete this application");
      }

      if (rows[0].approval_status === 'approved') {
        return sendResponse(res, 403, false, "Approved applications cannot be deleted.");
      }

      await pool.query("DELETE FROM volunteer_applications WHERE application_id = ?", [id]);
      
      sendResponse(res, 200, true, "Application deleted successfully", rows[0]);
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;