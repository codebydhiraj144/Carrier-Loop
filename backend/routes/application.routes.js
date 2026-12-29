import { Router } from "express";
import multer from "multer";
import path from "path";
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

const ALLOWED_EXTENSIONS = new Set([".pdf", ".doc", ".docx"]);
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

const uploadResume = multer({
  storage: multer.memoryStorage(),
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

const handleResumeUpload = (req, res, next) => {
  uploadResume.single("resume")(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return res
        .status(413)
        .json({ message: "Resume file must be 5 MB or smaller" });
    }
    return res.status(err.statusCode || 400).json({
      message: err.message || "Invalid resume upload",
    });
  });
};

router.post("/applications/apply", requireAuth, handleResumeUpload, applyToJob);
router.get("/applications/my", requireAuth, getMyApplications);
router.get(
  "/applications/:applicationId/resume",
  requireAuth,
  downloadApplicationResume
);

router.get(
  "/applications/job/:jobId",
  requireAuth,
  requireRole("recruiter"),
  getJobApplicants
);
router.get(
  "/applications/recruiter",
  requireAuth,
  requireRole("recruiter"),
  getRecruiterApplications
);
router.patch(
  "/applications/:applicationId/read",
  requireAuth,
  requireRole("recruiter"),
  markApplicationRead
);
router.patch(
  "/applications/:applicationId/status",
  requireAuth,
  requireRole("recruiter"),
  updateApplicationStatus
);
router.post(
  "/applications/:applicationId/analyze",
  requireAuth,
  requireRole("recruiter"),
  analyzeApplicationResume
);

export default router;