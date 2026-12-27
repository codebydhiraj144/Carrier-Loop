import mongoose from "mongoose";
import Job from "../models/job.model.js";
import Profile from "../models/profile.model.js";
import Application from "../models/application.model.js";

// Escape special regex characters to prevent unintended search patterns.
const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Check recruiter permissions before allowing job-management operations.
const isRecruiter = (user) =>
  String(user?.role || "").toLowerCase() === "recruiter";

const ALLOWED_JOB_TYPES = new Set(["Internship", "Full-Time"]);

// Create a job post after validating recruiter access, email verification, and required fields.
export const createJob = async (req, res) => {
  try {
    if (!isRecruiter(req.user)) {
      return res.status(403).json({ message: "Only recruiters can post jobs" });
    }

    // Soft gate (Option 1): allow browsing & login, require verified email to post jobs.
    if (!req.user?.isVerified) {
      return res.status(403).json({
        code: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email address before posting jobs.",
      });
    }

    const {
      title,
      company,
      location,
      jobType,
      experienceLevel,
      batchEligibility,
      stipendOrSalary,
      requiredSkills,
      description,
      deadline,
    } = req.body;

    const finalCompany = (company || req.user.companyName || "").trim();
    if (!title?.trim() || !finalCompany || !description?.trim()) {
      return res.status(400).json({
        message: "Job title, company name, and description are required",
      });
    }

    const normalizedJobType = ALLOWED_JOB_TYPES.has(jobType)
      ? jobType
      : "Full-Time";

    // Accept skills as either an array or comma-separated text.
    const normalizedSkills = Array.isArray(requiredSkills)
      ? requiredSkills.map((s) => String(s).trim()).filter(Boolean).slice(0, 25)
      : typeof requiredSkills === "string"
        ? requiredSkills
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 25)
        : [];

    let parsedDeadline;
    if (deadline !== undefined && deadline !== null && deadline !== "") {
      const d = new Date(deadline);
      if (Number.isNaN(d.getTime())) {
        return res.status(400).json({ message: "Invalid application deadline" });
      }
      parsedDeadline = d;
    }

    const newJob = await Job.create({
      title: title.trim().slice(0, 120),
      company: finalCompany.slice(0, 120),
      location: (location || "Remote").trim().slice(0, 120),
      jobType: normalizedJobType,
      experienceLevel: (experienceLevel || "0–1 yrs (Fresher)").trim().slice(0, 80),
      batchEligibility: (batchEligibility || "2026, 2027").trim().slice(0, 80),
      stipendOrSalary: (stipendOrSalary || "").trim().slice(0, 80),
      requiredSkills: normalizedSkills,
      description: description.trim().slice(0, 5000),
      ...(parsedDeadline ? { deadline: parsedDeadline } : {}),
      postedBy: req.user._id,
    });

    return res.status(201).json({
      message: "Job posted successfully",
      job: newJob,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Return jobs posted by the logged-in recruiter with pagination.
export const getRecruiterJobs = async (req, res) => {
  try {
    if (!isRecruiter(req.user)) {
      return res.status(403).json({ message: "Recruiter access required" });
    }

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const skip = (page - 1) * limit;

    const filter = { postedBy: req.user._id };

    // Fetch the current page and total count concurrently.
    const [jobs, total] = await Promise.all([
      Job.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Job.countDocuments(filter),
    ]);

    return res.status(200).json({
      jobs,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// List open jobs with optional search and job-type filters.
export const getAllJobs = async (req, res) => {
  try {
    const { search, jobType } = req.query;
    const filter = { status: "Open" };

    if (jobType && jobType !== "All") {
      if (!ALLOWED_JOB_TYPES.has(jobType)) {
        return res.status(400).json({ message: "Invalid jobType filter" });
      }
      filter.jobType = jobType;
    }

    // Escape user input before using it in a case-insensitive search.
    if (search?.trim()) {
      const regex = new RegExp(escapeRegex(search.trim().slice(0, 100)), "i");
      filter.$or = [
        { title: regex },
        { company: regex },
        { location: regex },
        { requiredSkills: regex },
      ];
    }

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const skip = (page - 1) * limit;

    const [jobs, total] = await Promise.all([
      Job.find(filter)
        .populate("postedBy", "name username companyName")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Job.countDocuments(filter),
    ]);

    return res.status(200).json({
      jobs,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Allow only the recruiter who created a job to change its status.
export const updateJobStatus = async (req, res) => {
  try {
    if (!isRecruiter(req.user)) {
      return res.status(403).json({ message: "Recruiter access required" });
    }

    const { jobId } = req.params;
    const { status } = req.body;

    if (!mongoose.Types.ObjectId.isValid(jobId)) {
      return res.status(400).json({ message: "Valid Job ID is required" });
    }

    if (!["Open", "Closed"].includes(status)) {
      return res.status(400).json({ message: "Status must be Open or Closed" });
    }

    const job = await Job.findById(jobId);
    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }

    if (job.postedBy.toString() !== req.user._id.toString()) {
      return res
        .status(403)
        .json({ message: "Not authorized to update this job" });
    }

    job.status = status;
    await job.save();

    return res.status(200).json({
      message: `Job marked as ${status}`,
      job,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Delete a job and clean up its related applications and saved-job references.
export const deleteJob = async (req, res) => {
  try {
    if (!isRecruiter(req.user)) {
      return res.status(403).json({ message: "Recruiter access required" });
    }

    const { jobId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(jobId)) {
      return res.status(400).json({ message: "Valid Job ID is required" });
    }

    const job = await Job.findById(jobId);
    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }

    if (job.postedBy.toString() !== req.user._id.toString()) {
      return res
        .status(403)
        .json({ message: "Not authorized to delete this job" });
    }

    // Remove related records together to keep the database consistent.
    await Promise.all([
      Job.findByIdAndDelete(jobId),
      Application?.deleteMany ? Application.deleteMany({ jobId }) : Promise.resolve(),
      Profile.updateMany({ savedJobs: jobId }, { $pull: { savedJobs: jobId } }),
    ]);

    return res.status(200).json({ message: "Job deleted successfully" });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Save or unsave a job for the currently logged-in candidate.
export const toggleSavedJob = async (req, res) => {
  try {
    if (isRecruiter(req.user)) {
      return res.status(403).json({ message: "Recruiters cannot save jobs" });
    }

    const { jobId } = req.body;
    if (!jobId || !mongoose.Types.ObjectId.isValid(jobId)) {
      return res.status(400).json({ message: "Valid Job ID is required" });
    }

    const jobExists = await Job.exists({ _id: jobId });
    if (!jobExists) {
      return res.status(404).json({ message: "Job not found" });
    }

    const existingProfile = await Profile.findOne(
      { userId: req.user._id },
      { savedJobs: 1 }
    );

    const alreadySaved = (existingProfile?.savedJobs || []).some(
      (id) => id.toString() === jobId.toString()
    );

    // Use atomic MongoDB operators to avoid duplicate saved-job references.
    const updatedProfile = await Profile.findOneAndUpdate(
      { userId: req.user._id },
      alreadySaved
        ? { $pull: { savedJobs: jobId } }
        : { $addToSet: { savedJobs: jobId } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    return res.status(200).json({
      message: alreadySaved
        ? "Job removed from saved"
        : "Job saved successfully",
      savedJobs: updatedProfile.savedJobs || [],
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Retrieve saved jobs along with basic recruiter information.
export const getSavedJobs = async (req, res) => {
  try {
    if (isRecruiter(req.user)) {
      return res.status(403).json({ message: "Recruiters do not have saved jobs" });
    }

    const profile = await Profile.findOne({ userId: req.user._id }).populate({
      path: "savedJobs",
      model: "Job",
      populate: { path: "postedBy", select: "name username companyName" },
    });

    if (!profile) {
      return res.status(200).json({ savedJobs: [] });
    }

    const validSavedJobs = (profile.savedJobs || []).filter(Boolean);
    return res.status(200).json({ savedJobs: validSavedJobs });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};