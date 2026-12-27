import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  register,
  login,
  googleAuth, // Verifies Google ID token + email_verified on backend
  sendVerificationEmail, // Sends/resends Brevo email verification link
  verifyEmail, // Validates hashed token, sets isVerified = true
  forgotPassword, // Sends one-time password reset link
  resetPassword, // Validates reset token, updates password, revokes old JWTs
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

const uploadsDir = path.resolve(process.cwd(), "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const ALLOWED_IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

// Configure local disk storage for profile and cover uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_IMAGE_EXT.has(ext) ? ext : ".jpg";
    const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
    cb(null, `${uniqueSuffix}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mime = String(file.mimetype || "").toLowerCase();
    if (ALLOWED_IMAGE_EXT.has(ext) && ALLOWED_IMAGE_MIME.has(mime)) {
      return cb(null, true);
    }
    const err = new Error("Only JPG, JPEG, PNG, and WEBP images are allowed");
    err.statusCode = 400;
    cb(err);
  },
});

const handleImageUpload = (fieldName) => (req, res, next) => {
  upload.single(fieldName)(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ message: "Image must be 3 MB or smaller" });
    }
    return res.status(err.statusCode || 400).json({
      message: err.message || "Invalid image upload",
    });
  });
};

// --- Authentication, email verification & password reset routes ---
router.post("/register", register);
router.post("/login", login);
router.post("/google-login", googleAuth);
router.post("/send-verification", requireAuth, sendVerificationEmail);
router.get("/verify-email", verifyEmail);
router.post("/verify-email", verifyEmail);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);
router.post("/logout", requireAuth, logout);

// --- Account & media update routes ---
router.post("/user_update", requireAuth, updateUserProfile);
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

// --- Profile read/write & resume export routes ---
router.get("/get_user_and_profile", requireAuth, getUserAndProfile);
router.get("/get_user_and_profile_info", requireAuth, getUserAndProfile);
router.get("/user/get_user_and_profile", requireAuth, getUserAndProfile);

router.post("/update_profile_data", requireAuth, updateProfileData);
router.get("/user/get_all_users", getAllUserProfile);
router.get("/user/download_resume", requireAuth, downloadProfile);
router.get(
  "/user/get_user_profile_and_user_based_username",
  getUserProfileAndUserBasedUsername
);

// --- Connection & networking routes ---
router.post("/user/send_connection_request", requireAuth, sendConnectionRequest);
router.get("/user/getConnectionRequests", requireAuth, getMyConnectionRequests);
router.get("/user/user_connection_request", requireAuth, whatAreMyConnections);
router.post("/user/accept_connection_request", requireAuth, acceptConnectionRequest);
router.get("/user/suggested_connections", requireAuth, getSuggestedConnections);

export default router;