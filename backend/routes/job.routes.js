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

// Recruiter job management (ownership checks are also enforced inside the controllers)
router.post("/jobs/create", requireAuth, requireRole("recruiter"), createJob);
router.get("/jobs/recruiter", requireAuth, requireRole("recruiter"), getRecruiterJobs);
router.patch("/jobs/:jobId/status", requireAuth, requireRole("recruiter"), updateJobStatus);
router.delete("/jobs/:jobId", requireAuth, requireRole("recruiter"), deleteJob);

// Public job board listing (returns Open jobs with search and jobType filters)
router.get("/jobs/all", getAllJobs);

// Candidate saved-jobs bookmarks (controller blocks recruiters from saving)
router.post("/toggle_saved_job", requireAuth, toggleSavedJob);
router.get("/get_saved_jobs", requireAuth, getSavedJobs);

export default router;