import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { v2 as cloudinary } from "cloudinary";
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
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

const hasCloudinaryConfig = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
);

if (hasCloudinaryConfig) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

const mediaDir = path.resolve(process.cwd(), "uploads");
if (!hasCloudinaryConfig && !fs.existsSync(mediaDir)) {
  fs.mkdirSync(mediaDir, { recursive: true });
}

const storage = hasCloudinaryConfig
  ? multer.memoryStorage()
  : multer.diskStorage({
      destination: (req, file, cb) => cb(null, mediaDir),
      filename: (req, file, cb) => {
        const ext = path.extname(file.originalname || "").toLowerCase();
        const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : "";
        const uniqueName = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${safeExt}`;
        cb(null, uniqueName);
      },
    });

const uploadMedia = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024, files: 8 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const mime = String(file.mimetype || "").toLowerCase();
    if (ALLOWED_EXTENSIONS.has(ext) && ALLOWED_MIME_TYPES.has(mime)) {
      return cb(null, true);
    }
    const err = new Error("Unsupported media file type");
    err.statusCode = 400;
    return cb(err);
  },
});

const uploadBufferToCloudinary = (file) =>
  new Promise((resolve, reject) => {
    const isVideo = String(file.mimetype || "").startsWith("video/");
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "careerloop/posts",
        resource_type: isVideo ? "video" : "image",
      },
      (error, result) => {
        if (error) return reject(error);
        return resolve(result);
      }
    );
    stream.end(file.buffer);
  });

const handleMediaUpload = (req, res, next) => {
  uploadMedia.array("media", 8)(req, res, async (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res
            .status(413)
            .json({ message: "Each media file must be 15 MB or smaller" });
        }
        if (err.code === "LIMIT_FILE_COUNT") {
          return res
            .status(400)
            .json({ message: "You can upload up to 8 media files per post" });
        }
      }
      return res.status(err.statusCode || 400).json({
        message: err.message || "Invalid media upload",
      });
    }

    if (!hasCloudinaryConfig || !Array.isArray(req.files) || req.files.length === 0) {
      return next();
    }

    try {
      const uploaded = await Promise.all(
        req.files.map(async (file) => {
          const result = await uploadBufferToCloudinary(file);
          return {
            ...file,
            filename: result.secure_url,
            path: result.secure_url,
            secure_url: result.secure_url,
            public_id: result.public_id,
          };
        })
      );
      req.files = uploaded;
      return next();
    } catch (uploadErr) {
      console.error("Cloudinary post upload failed:", uploadErr);
      return res.status(502).json({
        message: "Failed to upload media to cloud storage.",
      });
    }
  });
};

// Public read endpoints (soft-gate: browsing remains open)
router.get("/", activecheck);
router.get("/posts", getAllPosts);
router.get("/get_comments", getCommentsByPost);

// Authenticated write endpoints (email verification enforced in controllers)
router.post("/post", requireAuth, handleMediaUpload, createPost);
router.put("/update_post", requireAuth, updatePost);
router.delete("/delete_post", requireAuth, deletePost);
router.post("/comment", requireAuth, commentPost);
router.delete("/delete_comment", requireAuth, deleteComment);
router.post("/increment_post_like", requireAuth, incrementLikes);
router.post("/share_post", requireAuth, sharePost);

export default router;