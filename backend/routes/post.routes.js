import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { requireAuth } from "../middleware/auth.js";
import {
  activecheck,
  createPost,
  getAllPosts,
  updatePost,
  deletePost,
  commentPost,
  getCommentsByPost,
  deleteComment,
  incrementLikes,
  sharePost,
} from "../controllers/post.controllers.js";

const router = Router();

const mediaDir = path.resolve(process.cwd(), "uploads");
if (!fs.existsSync(mediaDir)) {
  fs.mkdirSync(mediaDir, { recursive: true });
}

const ALLOWED_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".mp4",
  ".webm",
  ".mov",
]);

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, mediaDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueName = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${ext}`;
    cb(null, uniqueName);
  },
});

const uploadMedia = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024, files: 8 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mime = String(file.mimetype || "").toLowerCase();
    if (ALLOWED_EXTENSIONS.has(ext) && ALLOWED_MIME_TYPES.has(mime)) {
      return cb(null, true);
    }
    const err = new Error("Unsupported media file type");
    err.statusCode = 400;
    cb(err);
  },
});

const handleMediaUpload = (req, res, next) => {
  uploadMedia.array("media", 8)(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ message: "Each media file must be 15 MB or smaller" });
    }
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_COUNT") {
      return res.status(400).json({ message: "You can upload up to 8 media files per post" });
    }
    return res.status(err.statusCode || 400).json({
      message: err.message || "Invalid media upload",
    });
  });
};

// Public read endpoints (Option 1 soft-gate: browsing remains open)
router.route("/").get(activecheck);
router.route("/posts").get(getAllPosts);
router.route("/get_comments").get(getCommentsByPost);

// Authenticated write endpoints (email verification soft-gate enforced in controllers)
router.route("/post").post(requireAuth, handleMediaUpload, createPost);
router.route("/update_post").put(requireAuth, updatePost);
router.route("/delete_post").delete(requireAuth, deletePost);
router.route("/comment").post(requireAuth, commentPost);
router.route("/delete_comment").delete(requireAuth, deleteComment);
router.route("/increment_post_like").post(requireAuth, incrementLikes);
router.route("/share_post").post(requireAuth, sharePost);

export default router;