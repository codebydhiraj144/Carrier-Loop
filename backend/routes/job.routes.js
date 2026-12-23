import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  createJob,
  getRecruiterJobs,
  getAllJobs,
  updateJobStatus,
  deleteJob,
  toggleSavedJob,
  getSavedJobs,
} from "../controllers/job.controller.js";

const router = Router();

router.post("/jobs/create", requireAuth, requireRole("recruiter"), createJob);
router.get("/jobs/recruiter", requireAuth, requireRole("recruiter"), getRecruiterJobs);
router.get("/jobs/all", getAllJobs);
router.patch("/jobs/:jobId/status", requireAuth, requireRole("recruiter"), updateJobStatus);
router.delete("/jobs/:jobId", requireAuth, requireRole("recruiter"), deleteJob);

router.post("/toggle_saved_job", requireAuth, toggleSavedJob);
router.get("/get_saved_jobs", requireAuth, getSavedJobs);

export default router;