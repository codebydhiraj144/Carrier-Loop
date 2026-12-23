import multer from "multer";
import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  register,
  login,
  googleAuth, // Verifies Google ID token + email_verified on backend
  sendVerificationCode, // Sends/resends 6-digit email verification OTP
  verifyEmailCode, // Verifies 6-digit email OTP and sets isVerified: true
  forgotPassword, // Sends 6-digit password reset OTP
  resetPassword, // Validates OTP, updates password, revokes old JWTs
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

// Configure local disk storage for profile and cover uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "uploads/"),
  filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
});
const upload = multer({ storage });

// --- Authentication & OTP routes ---
router.post("/register", register);
router.post("/login", login);
router.post("/google-login", googleAuth);
router.post("/send-verification-code", sendVerificationCode);
router.post("/verify-email", verifyEmailCode);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);
router.post("/logout", requireAuth, logout);

// --- Account & media update routes ---
router.post("/user_update", requireAuth, updateUserProfile);
router.post("/update_profile_picture", requireAuth, upload.single("profile_picture"), update_profile_picture);
router.post("/upload_profile_picture", requireAuth, upload.single("profile_picture"), uploadprofilepicture);
router.post("/update_cover_picture", requireAuth, upload.single("cover_picture"), update_cover_picture);

// --- Profile read/write & resume export routes ---
router.get("/get_user_and_profile", requireAuth, getUserAndProfile);
router.get("/get_user_and_profile_info", requireAuth, getUserAndProfile);
router.get("/user/get_user_and_profile", requireAuth, getUserAndProfile);

router.post("/update_profile_data", requireAuth, updateProfileData);
router.get("/user/get_all_users", getAllUserProfile);
router.get("/user/download_resume", downloadProfile);
router.get("/user/get_user_profile_and_user_based_username", getUserProfileAndUserBasedUsername);

// --- Connection & networking routes ---
router.post("/user/send_connection_request", requireAuth, sendConnectionRequest);
router.get("/user/getConnectionRequests", requireAuth, getMyConnectionRequests);
router.get("/user/user_connection_request", requireAuth, whatAreMyConnections);
router.post("/user/accept_connection_request", requireAuth, acceptConnectionRequest);
router.get("/user/suggested_connections", requireAuth, getSuggestedConnections);

export default router;