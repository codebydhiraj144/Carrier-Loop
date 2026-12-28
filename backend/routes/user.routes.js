
import multer from "multer";
import path from "path";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import { Router } from "express";
import cloudinary from "../config/cloudinary.js";
import { requireAuth } from "../middleware/auth.js";

import {
  register,
  login,
  googleAuth,
  sendVerificationEmail,
  verifyEmail,
  forgotPassword,
  resetPassword,
  logout,
  uploadprofilepicture,
  update_profile_picture,
  update_cover_picture,
  updateUserProfile,
  getUserAndProfile,
  updateProfileData,
  getAllUserProfile,
  downloadProfile,
  sendConnectionRequest,
  getMyConnectionRequests,
  whatAreMyConnections,
  acceptConnectionRequest,
  getSuggestedConnections,
  getUserProfileAndUserBasedUsername,
} from "../controllers/user.controller.js";

const router = Router();

const ALLOWED_IMAGE_EXT = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
]);

const ALLOWED_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

// Cloudinary storage
const storage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: "careerloop/users",
    allowed_formats: ["jpg", "jpeg", "png", "webp"],
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 3 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mime = String(file.mimetype || "").toLowerCase();

    if (
      ALLOWED_IMAGE_EXT.has(ext) &&
      ALLOWED_IMAGE_MIME.has(mime)
    ) {
      return cb(null, true);
    }

    const error = new Error(
      "Only JPG, JPEG, PNG, and WEBP images are allowed"
    );

    error.statusCode = 400;
    return cb(error);
  },
});

// Image upload error handling
const handleImageUpload = (fieldName) => (req, res, next) => {
  upload.single(fieldName)(req, res, (err) => {
    if (!err) {
      return next();
    }

    if (
      err instanceof multer.MulterError &&
      err.code === "LIMIT_FILE_SIZE"
    ) {
      return res.status(413).json({
        message: "Image must be 3 MB or smaller",
      });
    }

    return res.status(err.statusCode || 400).json({
      message: err.message || "Invalid image upload",
    });
  });
};

// ==========================================
// AUTHENTICATION
// ==========================================

router.post("/register", register);
router.post("/login", login);
router.post("/google-login", googleAuth);
router.post("/logout", requireAuth, logout);

// ==========================================
// EMAIL VERIFICATION
// These routes must remain PUBLIC.
// Do not add requireAuth here.
// ==========================================

router.post(
  "/send-verification",
  requireAuth,
  sendVerificationEmail
);

// Email links can open using GET.
router.get("/verify-email", verifyEmail);

// Frontend can verify using POST.
router.post("/verify-email", verifyEmail);

// ==========================================
// PASSWORD RESET
// ==========================================

router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);

// ==========================================
// ACCOUNT UPDATES
// ==========================================

router.post(
  "/user_update",
  requireAuth,
  updateUserProfile
);

router.post(
  "/update_profile_picture",
  requireAuth,
  handleImageUpload("profile_picture"),
  update_profile_picture
);

router.post(
  "/upload_profile_picture",
  requireAuth,
  handleImageUpload("profile_picture"),
  uploadprofilepicture
);

router.post(
  "/update_cover_picture",
  requireAuth,
  handleImageUpload("cover_picture"),
  update_cover_picture
);

// ==========================================
// PROFILE
// ==========================================

router.get(
  "/get_user_and_profile",
  requireAuth,
  getUserAndProfile
);

router.get(
  "/get_user_and_profile_info",
  requireAuth,
  getUserAndProfile
);

router.get(
  "/user/get_user_and_profile",
  requireAuth,
  getUserAndProfile
);

router.post(
  "/update_profile_data",
  requireAuth,
  updateProfileData
);

router.get(
  "/user/get_all_users",
  getAllUserProfile
);

router.get(
  "/user/download_resume",
  requireAuth,
  downloadProfile
);

router.get(
  "/user/get_user_profile_and_user_based_username",
  getUserProfileAndUserBasedUsername
);

// ==========================================
// CONNECTIONS
// ==========================================

router.post(
  "/user/send_connection_request",
  requireAuth,
  sendConnectionRequest
);

router.get(
  "/user/getConnectionRequests",
  requireAuth,
  getMyConnectionRequests
);

router.get(
  "/user/user_connection_request",
  requireAuth,
  whatAreMyConnections
);

router.post(
  "/user/accept_connection_request",
  requireAuth,
  acceptConnectionRequest
);

router.get(
  "/user/suggested_connections",
  requireAuth,
  getSuggestedConnections
);

export default router;
