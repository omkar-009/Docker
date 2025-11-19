const express = require("express");
const router = express.Router();
const pool = require("../../../config/db");
const AdminAuthorization = require("../../../middleware/adminAuthorization");
const fetchAdmin = require("../../../middleware/fetchAdmin");
const validateRequiredFields = require("../../../middleware/validateRequiredFields");
const sendResponse = require("../../../utils/response");
const multer = require('multer');
const path = require('path');
const fs = require('fs');


const validateVolunteerFields = validateRequiredFields([
  "full_name",
  "email",
  "contact_number",
  "emergency_contact",
  "age"
]);

const uploadDir = path.join(__dirname, '../../../../uploads/volunteer');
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
    const filename = `volunteer_${timestamp}_${Math.random().toString(36).substring(2)}${extension}`;
    cb(null, filename);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit per file
    files: 5 // Maximum 5 files
  },
  fileFilter: (req, file, cb) => {
    // Allow images and PDFs (expand as needed)
    const allowedTypes = ['image/', 'application/pdf'];
    if (allowedTypes.some(type => file.mimetype.startsWith(type))) {
      cb(null, true);
    } else {
      cb(new Error('Only images and PDFs are allowed'), false);
    }
  }
});

// Post volunteer details
router.post(
  "/applyvolunteer",
  upload.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'documents', maxCount: 1 }
  ]),
  AdminAuthorization,
  fetchAdmin,
  validateVolunteerFields,
  async (req, res, next) => {
    try {
      const {
        user_id,
        full_name,
        email,
        contact_number,
        emergency_contact,
        age,
        experience,
        avalability,
      } = req.body;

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
          });
        }
        return sendResponse(res, 400, false, "Age must be a valid number and at least 18.");
      }

      // Handle uploaded files
      let photo = null;
      let documents = null;
      const url = req.protocol + "://" + req.get("host");
      if (req.files) {
        if (req.files.photo && req.files.photo.length > 0) {
          photo = `${req.files.photo[0].filename}`;
          console.log('Uploaded photo:', photo);
        }
        if (req.files.documents && req.files.documents.length > 0) {
          const filePaths = req.files.documents.map(file => `${file.filename}`);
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
        documents: documents ? JSON.parse(documents) : null,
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

// Get all volunteer applications with pagination and search
router.get(
  "/applications", 
  AdminAuthorization,
  async (req, res, next) => {
  try {
    let { page = 1, search = "", sortBy = "newest" } = req.query;
    
    const limitNum = 20;
    let pageNum = Number(page) || 1;
    search = search.trim();

    // Search filter
    let searchQuery = "";
    let queryParams = [];

    if (search !== "") {
      searchQuery = `WHERE application_id LIKE ? OR full_name LIKE ? OR email LIKE ? OR contact_number LIKE ?`;
      const likeSearch = `%${search}%`;
      queryParams.push(likeSearch, likeSearch, likeSearch, likeSearch);
    }

    // Count total applications
    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM volunteer_applications ${searchQuery}`,
      queryParams
    );

    const totalApplications = countRows[0].total;
    const totalPages = Math.ceil(totalApplications / limitNum);

    if (totalApplications === 0) {
      return sendResponse(res, 404, false, "No applications found");
    }

    if (pageNum > totalPages) pageNum = totalPages;
    const newOffset = (pageNum - 1) * limitNum;

    // Determine sort order
    const orderBy = sortBy === "oldest" ? "application_id ASC" : "application_id DESC";

    // Fetch paginated applications
    const [rows] = await pool.query(
      `SELECT * FROM volunteer_applications ${searchQuery} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      [...queryParams, limitNum, newOffset]
    );

    sendResponse(res, 200, true, "Volunteer applications fetched successfully", {
      applications: rows,
      pagination: {
        totalApplications,
        totalPages,
        currentPage: pageNum,
        limit: limitNum,
        search,
        sortBy,
      },
    });
  } catch (error) {
    next(error);
  }
});

// Update application
router.put(
  "/update/:id",
  upload.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'documents', maxCount: 3 }
  ]),
  AdminAuthorization,
  fetchAdmin,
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

      // Fetch existing application to check ownership and status
      const [applications] = await pool.query(
        `SELECT * FROM volunteer_applications WHERE application_id = ?`,
        [application_id]
      );

      if (applications.length === 0) {
        return sendResponse(res, 404, false, "Application not found.");
      }

      const existingApp = applications[0];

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
      const url = req.protocol + "://" + req.get("host");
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
          photo = `${req.files.photo[0].filename}`;
          console.log('Updated photo:', photo);
        }

        // Handle documents
        if (req.files.documents && req.files.documents.length > 0) {
          // Delete old documents if they exist
          let oldFilePaths = [];
          if (existingApp.documents) {
            try {
              oldFilePaths = JSON.parse(existingApp.documents);
            } catch (error) {
              console.error('Error parsing old documents:', error);
            }
          }
          oldFilePaths.forEach(oldPath => {
            const fileName = path.basename(oldPath);
            const fullPath = path.join(uploadDir, fileName);
            if (fs.existsSync(fullPath)) {
              fs.unlink(fullPath, err => {
                if (err) console.error(`Failed to delete old file ${fullPath}:`, err);
              });
            }
          });
          const filePaths = req.files.documents.map(file => `${file.filename}`);
          documents = JSON.stringify(filePaths);
          console.log('Updated documents:', filePaths);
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

      // Parse documents back into array
      let parsedDocuments = null;
      if (updatedApp.documents) {
        try {
          parsedDocuments = JSON.parse(updatedApp.documents);
        } catch (error) {
          console.error('Error parsing documents:', error);
          parsedDocuments = null;
        }
      }

      sendResponse(res, 200, true, "Application updated successfully", {
        application_id: updatedApp.application_id,
        full_name: updatedApp.full_name,
        email: updatedApp.email,
        contact_number: updatedApp.contact_number,
        emergency_contact: updatedApp.emergency_contact,
        age: updatedApp.age,
        experience: updatedApp.experience || null,
        avalability: updatedApp.avalability || null,
        photo: updatedApp.photo || null,
        documents: parsedDocuments,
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

// Delete application
router.delete(
  "/delete/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { id } = req.params;

      const [rows] = await pool.query(
        "SELECT * FROM volunteer_applications WHERE application_id = ?",
        [id]
      );

      if (rows.length === 0) {
        return sendResponse(res, 404, false, "Application not found");
      }

      await pool.query("DELETE FROM volunteer_applications WHERE application_id = ?", [id]);

      sendResponse(res, 200, true, "Application deleted successfully", rows[0]);
    } catch (error) {
      next(error);
    }
  }
);

// Approve application
router.put(
  "/approve/:id",
  AdminAuthorization,
  fetchAdmin,
  async (req, res, next) => {
    try {
      const { id } = req.params;

      const [result] = await pool.query(
        `UPDATE volunteer_applications 
         SET approval_status = 'approved' 
         WHERE application_id = ?`,
        [id]
      );

      if (!result.affectedRows) {
        return sendResponse(res, 404, false, "Application not found");
      }

      sendResponse(res, 200, true, "Application approved successfully", {
        application_id: id,
        approved: true
      });
    } catch (error) {
      next(error);
    }
  }
);

// Reject application
router.put(
  "/reject/:id", 
  AdminAuthorization,
  async (req, res, next) => {
  try {
    const { id } = req.params;

    const [result] = await pool.query(
      `UPDATE volunteer_applications 
       SET approval_status = 'rejected' 
       WHERE application_id = ?`,
      [id]
    );

    if (!result.affectedRows) {
      return sendResponse(res, 404, false, "Application not found");
    }
    

    sendResponse(res, 200, true, "Application rejected successfully", {
      application_id: id,
      rejected: true,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
