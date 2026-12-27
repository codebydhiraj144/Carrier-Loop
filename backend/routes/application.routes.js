import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  applyToJob,
  getMyApplications,
  getJobApplicants,
  markApplicationRead,
  getRecruiterApplications,
  updateApplicationStatus,
  analyzeApplicationResume,
  downloadApplicationResume,
} from "../controllers/application.controller.js";

const router = Router();

const resumeDir = path.resolve(process.cwd(), "uploads", "resumes");
if (!fs.existsSync(resumeDir)) {
  fs.mkdirSync(resumeDir, { recursive: true });
}

const ALLOWED_EXTENSIONS = new Set([".pdf", ".doc", ".docx"]);
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

// Rename uploaded resumes randomly to avoid filename collisions and path leaks
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, resumeDir),
  filename: (req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}`;
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${uniqueSuffix}${ext}`);
  },
});

// Enforce 5 MB cap and require both extension and MIME type to match document formats
const uploadResume = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mime = String(file.mimetype || "").toLowerCase();
    if (ALLOWED_EXTENSIONS.has(ext) && ALLOWED_MIME_TYPES.has(mime)) {
      return cb(null, true);
    }
    const err = new Error("Only PDF, DOC, and DOCX files are allowed");
    err.statusCode = 400;
    cb(err);
  },
});

// Normalize Multer errors into JSON responses (e.g., 413 for oversized files)
const handleResumeUpload = (req, res, next) => {
  uploadResume.single("resume")(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ message: "Resume file must be 5 MB or smaller" });
    }
    return res.status(err.statusCode || 400).json({
      message: err.message || "Invalid resume upload",
    });
  });
};

// Applicant endpoints (soft-gate verification & ownership checks run in controller)
router.post("/applications/apply", requireAuth, handleResumeUpload, applyToJob);
router.get("/applications/my", requireAuth, getMyApplications);
router.get("/applications/:applicationId/resume", requireAuth, downloadApplicationResume);

// Recruiter-only endpoints guarded at the router layer
router.get("/applications/job/:jobId", requireAuth, requireRole("recruiter"), getJobApplicants);
router.get("/applications/recruiter", requireAuth, requireRole("recruiter"), getRecruiterApplications);
router.patch("/applications/:applicationId/read", requireAuth, requireRole("recruiter"), markApplicationRead);
router.patch("/applications/:applicationId/status", requireAuth, requireRole("recruiter"), updateApplicationStatus);
router.post("/applications/:applicationId/analyze", requireAuth, requireRole("recruiter"), analyzeApplicationResume);

export default router;