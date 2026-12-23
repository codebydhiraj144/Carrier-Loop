import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  applyToJob,
  getMyApplications,
  getJobApplicants,
  markApplicationRead,
  getRecruiterApplications,
  updateApplicationStatus,
  analyzeApplicationResume,
} from "../controllers/application.controller.js";

const router = Router();

const resumeDir = "uploads/resumes";
if (!fs.existsSync(resumeDir)) {
  fs.mkdirSync(resumeDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, resumeDir),
  filename: (req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${uniqueSuffix}${path.extname(file.originalname)}`);
  },
});

const uploadResume = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = [".pdf", ".doc", ".docx"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) return cb(null, true);
    cb(new Error("Only PDF, DOC, and DOCX files are allowed"));
  },
});

router.post("/applications/apply", requireAuth, uploadResume.single("resume"), applyToJob);
router.get("/applications/my", requireAuth, getMyApplications);

router.get("/applications/job/:jobId", requireAuth, requireRole("recruiter"), getJobApplicants);
router.get("/applications/recruiter", requireAuth, requireRole("recruiter"), getRecruiterApplications);
router.patch("/applications/:applicationId/read", requireAuth, requireRole("recruiter"), markApplicationRead);
router.patch("/applications/:applicationId/status", requireAuth, requireRole("recruiter"), updateApplicationStatus);
router.post("/applications/:applicationId/analyze", requireAuth, requireRole("recruiter"), analyzeApplicationResume);

export default router;