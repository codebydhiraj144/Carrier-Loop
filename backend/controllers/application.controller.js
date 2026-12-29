import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import streamifier from "streamifier";
import cloudinary from "../config/cloudinary.js";
import Application from "../models/application.model.js";
import Job from "../models/job.model.js";
import { createNotification } from "../utils/createNotification.js";
import { analyzeResumeAgainstJob } from "../utils/analyzeResume.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RESUMES_ROOT = path.resolve(__dirname, "../uploads/resumes");
const ALLOWED_STATUSES = new Set(["Applied", "Shortlisted", "Rejected"]);

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const isRecruiterRole = (user) =>
  String(user?.role || "").toLowerCase() === "recruiter";

const safeUnlink = async (filePath) => {
  if (!filePath || /^https?:\/\//i.test(filePath)) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (_) {}
};

const notifySafely = async (payload) => {
  try {
    await createNotification(payload);
  } catch (err) {
    console.error("createNotification failed:", err?.message || err);
  }
};

const parsePagination = (query, defaultLimit = 20) => {
  const page = Math.max(parseInt(query?.page, 10) || 1, 1);
  const limit = Math.min(
    Math.max(parseInt(query?.limit, 10) || defaultLimit, 1),
    50
  );
  return { page, limit, skip: (page - 1) * limit };
};

const sanitizeResumeUrl = (input, username) => {
  const trimmed = String(input || "").trim();
  if (!trimmed) {
    return username ? `/resume-preview/${encodeURIComponent(username)}` : "";
  }
  if (trimmed.startsWith("/resume-preview/")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch (_) {}
  return username ? `/resume-preview/${encodeURIComponent(username)}` : "";
};

const uploadResumeToCloudinary = (buffer, originalName) => {
  return new Promise((resolve, reject) => {
    const cleanName = String(originalName || "resume")
      .replace(/\.[^/.]+$/, "")
      .replace(/[^a-zA-Z0-9-_]/g, "_");

    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "careerloop/resumes",
        resource_type: "raw",
        public_id: `${Date.now()}-${cleanName}.pdf`,
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );

    streamifier.createReadStream(buffer).pipe(stream);
  });
};

export const applyToJob = async (req, res) => {
  const uploadedDiskPath = req.file?.path || "";

  try {
    if (isRecruiterRole(req.user)) {
      await safeUnlink(uploadedDiskPath);
      return res.status(403).json({
        message: "Recruiters cannot apply to job postings",
      });
    }

    if (!req.user?.isVerified) {
      await safeUnlink(uploadedDiskPath);
      return res.status(403).json({
        code: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email address before applying to jobs.",
      });
    }

    const { jobId, coverNote } = req.body;
    if (!jobId || !isValidId(jobId)) {
      await safeUnlink(uploadedDiskPath);
      return res.status(400).json({ message: "Valid Job ID is required" });
    }

    const job = await Job.findById(jobId);
    if (!job) {
      await safeUnlink(uploadedDiskPath);
      return res.status(404).json({ message: "Job not found" });
    }

    if (job.status !== "Open") {
      await safeUnlink(uploadedDiskPath);
      return res
        .status(400)
        .json({ message: "This job is closed for applications" });
    }

    if (job.deadline && new Date() > new Date(job.deadline)) {
      await safeUnlink(uploadedDiskPath);
      return res
        .status(400)
        .json({ message: "Application deadline has passed" });
    }

    if (job.postedBy.toString() === req.user._id.toString()) {
      await safeUnlink(uploadedDiskPath);
      return res
        .status(400)
        .json({ message: "You cannot apply to your own job post" });
    }

    const existing = await Application.exists({
      jobId: job._id,
      applicantId: req.user._id,
    });
    if (existing) {
      await safeUnlink(uploadedDiskPath);
      return res
        .status(409)
        .json({ message: "You have already applied to this job" });
    }

    let uploadedResumeUrl = "";
    let uploadedResumeName = "";

    if (req.file) {
      if (req.file.buffer) {
        const uploaded = await uploadResumeToCloudinary(
          req.file.buffer,
          req.file.originalname
        );
        uploadedResumeUrl = uploaded.secure_url;
      } else if (/^https?:\/\//i.test(req.file.path || "")) {
        uploadedResumeUrl = req.file.path;
      } else if (req.file.path) {
        const uploaded = await cloudinary.uploader.upload(req.file.path, {
          folder: "careerloop/resumes",
          resource_type: "raw",
        });
        uploadedResumeUrl = uploaded.secure_url;
        await safeUnlink(req.file.path);
      } else {
        uploadedResumeUrl = `/uploads/resumes/${req.file.filename}`;
      }

      uploadedResumeName = path.basename(
        req.file.originalname || req.file.filename || "resume.pdf"
      );
    } else if (req.body?.useProfileResume === "true" || req.body?.resumeUrl) {
      uploadedResumeUrl = sanitizeResumeUrl(
        req.body?.resumeUrl,
        req.user.username
      );
      uploadedResumeName = "CareerLoop Resume";
    }

    const application = await Application.create({
      jobId: job._id,
      applicantId: req.user._id,
      recruiterId: job.postedBy,
      coverNote: String(coverNote || "").trim().slice(0, 2000),
      resumeUrl: uploadedResumeUrl,
      resumeName: uploadedResumeName,
      status: "Applied",
      isRead: false,
    });

    await notifySafely({
      recipientId: job.postedBy,
      senderId: req.user._id,
      type: "JOB_APPLIED",
      title: "New Job Application",
      message: `${req.user.name} applied for ${job.title} at ${job.company}.`,
      link: "/recruiter/jobs",
    });

    return res.status(201).json({
      message: "Application submitted successfully",
      application,
    });
  } catch (error) {
    await safeUnlink(uploadedDiskPath);
    console.error("applyToJob error:", error);
    if (error.code === 11000) {
      return res
        .status(409)
        .json({ message: "You have already applied to this job" });
    }
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const getMyApplications = async (req, res) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 20);
    const filter = { applicantId: req.user._id };

    const [applications, total] = await Promise.all([
      Application.find(filter)
        .populate(
          "jobId",
          "title company location jobType stipendOrSalary status deadline"
        )
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Application.countDocuments(filter),
    ]);

    const appliedJobIds = applications
      .filter((app) => app.jobId)
      .map((app) =>
        app.jobId._id ? app.jobId._id.toString() : app.jobId.toString()
      );

    return res.status(200).json({
      applications,
      appliedJobIds,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getMyApplications error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const getJobApplicants = async (req, res) => {
  try {
    if (!isRecruiterRole(req.user)) {
      return res.status(403).json({ message: "Recruiter access required" });
    }

    const { jobId } = req.params;
    if (!isValidId(jobId)) {
      return res.status(400).json({ message: "Valid Job ID is required" });
    }

    const job = await Job.findById(jobId);
    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }

    if (job.postedBy.toString() !== req.user._id.toString()) {
      return res
        .status(403)
        .json({ message: "Not authorized to view applicants for this job" });
    }

    const { page, limit, skip } = parsePagination(req.query, 20);
    const filter = { jobId: job._id };

    const [applications, total] = await Promise.all([
      Application.find(filter)
        .populate(
          "applicantId",
          "name username email profilepicture isVerified"
        )
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Application.countDocuments(filter),
    ]);

    return res.status(200).json({
      applications,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getJobApplicants error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const markApplicationRead = async (req, res) => {
  try {
    if (!isRecruiterRole(req.user)) {
      return res.status(403).json({ message: "Recruiter access required" });
    }

    const { applicationId } = req.params;
    if (!isValidId(applicationId)) {
      return res
        .status(400)
        .json({ message: "Valid Application ID is required" });
    }

    const application = await Application.findById(applicationId);
    if (!application) {
      return res.status(404).json({ message: "Application not found" });
    }

    if (application.recruiterId.toString() !== req.user._id.toString()) {
      return res
        .status(403)
        .json({ message: "Not authorized to update this application" });
    }

    const wasUnread = !application.isRead;
    if (wasUnread) {
      application.isRead = true;
      await application.save();

      const job = await Job.findById(application.jobId).select("title company");

      await notifySafely({
        recipientId: application.applicantId,
        senderId: req.user._id,
        type: "APPLICATION_READ",
        title: "Application Viewed",
        message: `${req.user.name} viewed your application for ${job?.title || "a job"}${job?.company ? ` at ${job.company}` : ""}.`,
        link: "/jobs",
      });
    }

    return res.status(200).json({
      message: "Application marked as read",
      application,
    });
  } catch (error) {
    console.error("markApplicationRead error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const getRecruiterApplications = async (req, res) => {
  try {
    if (!isRecruiterRole(req.user)) {
      return res.status(403).json({ message: "Recruiter access required" });
    }

    const { page, limit, skip } = parsePagination(req.query, 20);
    const filter = { recruiterId: req.user._id };

    const [applications, total, unreadTotal, jobCounts] = await Promise.all([
      Application.find(filter)
        .populate(
          "applicantId",
          "name username email profilepicture isVerified"
        )
        .populate("jobId", "title company location jobType")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Application.countDocuments(filter),
      Application.countDocuments({ ...filter, isRead: false }),
      Application.aggregate([
        { $match: { recruiterId: req.user._id } },
        { $group: { _id: "$jobId", count: { $sum: 1 } } },
      ]),
    ]);

    const countsByJob = {};
    for (const row of jobCounts) {
      if (row._id) countsByJob[row._id.toString()] = row.count;
    }

    const groupedByJob = {};
    for (const app of applications) {
      if (!app.jobId) continue;
      const jobKey = app.jobId._id
        ? app.jobId._id.toString()
        : app.jobId.toString();
      if (!groupedByJob[jobKey]) {
        groupedByJob[jobKey] = [];
      }
      groupedByJob[jobKey].push(app);
    }

    return res.status(200).json({
      applications,
      groupedByJob,
      countsByJob,
      totalApplications: total,
      unreadTotal,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("getRecruiterApplications error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const updateApplicationStatus = async (req, res) => {
  try {
    if (!isRecruiterRole(req.user)) {
      return res.status(403).json({ message: "Recruiter access required" });
    }

    const { applicationId } = req.params;
    const { status } = req.body;

    if (!isValidId(applicationId)) {
      return res
        .status(400)
        .json({ message: "Valid Application ID is required" });
    }

    if (!ALLOWED_STATUSES.has(status)) {
      return res.status(400).json({
        message: "Invalid status. Must be Applied, Shortlisted, or Rejected",
      });
    }

    const application = await Application.findById(applicationId);
    if (!application) {
      return res.status(404).json({ message: "Application not found" });
    }

    if (application.recruiterId.toString() !== req.user._id.toString()) {
      return res
        .status(403)
        .json({ message: "Not authorized to update this application" });
    }

    const statusChanged = application.status !== status;
    application.status = status;
    application.statusUpdatedAt = new Date();
    if (status === "Shortlisted" || status === "Rejected") {
      application.isRead = true;
    }

    await application.save();

    if (statusChanged) {
      const job = await Job.findById(application.jobId).select("title company");

      await notifySafely({
        recipientId: application.applicantId,
        senderId: req.user._id,
        type: "APPLICATION_STATUS",
        title: `Application ${status}`,
        message: `Your application for ${job?.title || "a job"}${job?.company ? ` at ${job.company}` : ""} is now ${status}.`,
        link: "/jobs",
      });
    }

    return res.status(200).json({
      message: `Application marked as ${status}`,
      application,
    });
  } catch (error) {
    console.error("updateApplicationStatus error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const analyzeApplicationResume = async (req, res) => {
  try {
    if (!isRecruiterRole(req.user)) {
      return res.status(403).json({ message: "Recruiter access required" });
    }

    const { applicationId } = req.params;
    if (!isValidId(applicationId)) {
      return res
        .status(400)
        .json({ message: "Valid Application ID is required" });
    }

    const force = req.query?.force === "true" || req.body?.force === true;

    const application = await Application.findById(applicationId);
    if (!application) {
      return res.status(404).json({ message: "Application not found" });
    }

    if (application.recruiterId.toString() !== req.user._id.toString()) {
      return res
        .status(403)
        .json({ message: "Not authorized to analyze this application" });
    }

    const job = await Job.findById(application.jobId).select(
      "title description requiredSkills"
    );
    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }

    const analysis = await analyzeResumeAgainstJob(application.resumeUrl, job, {
      force,
      previousAnalysis: force ? null : application.analysis,
    });

    application.analysis = {
      ...(application.analysis?.toObject?.() || application.analysis || {}),
      ...analysis,
      sections: analysis.sections || [],
      foundSections: analysis.sections || [],
      hasGithub: Boolean(analysis.hasGithub),
      hasLinkedin: Boolean(analysis.hasLinkedin),
      hasLinks: Boolean(analysis.hasGithub || analysis.hasLinkedin),
      extractedLinksCount: analysis.extractedLinksCount ?? 0,
    };
    application.markModified("analysis");

    await application.save();

    return res.status(200).json({
      message: "Resume analyzed successfully",
      analysis: application.analysis,
      application,
    });
  } catch (error) {
    console.error("analyzeApplicationResume error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const downloadApplicationResume = async (req, res) => {
  try {
    const { applicationId } = req.params;
    if (!isValidId(applicationId)) {
      return res
        .status(400)
        .json({ message: "Valid Application ID is required" });
    }

    const application = await Application.findById(applicationId);
    if (!application) {
      return res.status(404).json({ message: "Application not found" });
    }

    const userId = req.user._id.toString();
    const isRecruiter =
      isRecruiterRole(req.user) &&
      application.recruiterId?.toString() === userId;
    const isApplicant = application.applicantId?.toString() === userId;
    const isAdmin = String(req.user.role || "").toLowerCase() === "admin";

    if (!isRecruiter && !isApplicant && !isAdmin) {
      return res
        .status(403)
        .json({ message: "Not authorized to access this resume" });
    }

    if (!application.resumeUrl) {
      return res.status(404).json({ message: "No resume attached" });
    }

    if (/^https?:\/\//i.test(application.resumeUrl)) {
      return res.redirect(application.resumeUrl);
    }

    if (application.resumeUrl.startsWith("/uploads/resumes/")) {
      const safeName = path.basename(application.resumeUrl);
      const resolvedPath = path.resolve(RESUMES_ROOT, safeName);

      if (!resolvedPath.startsWith(RESUMES_ROOT + path.sep)) {
        return res.status(400).json({ message: "Invalid resume path" });
      }

      if (!fs.existsSync(resolvedPath)) {
        return res.status(404).json({ message: "Resume file not found" });
      }

      const downloadName = path.basename(application.resumeName || safeName);
      res.setHeader("X-Content-Type-Options", "nosniff");
      return res.download(resolvedPath, downloadName, (err) => {
        if (err && !res.headersSent) {
          console.error("res.download error:", err);
          res.status(500).json({ message: "Failed to download resume" });
        }
      });
    }

    return res.status(400).json({
      message: "Resume is not a direct downloadable file",
      previewPath: application.resumeUrl,
    });
  } catch (error) {
    console.error("downloadApplicationResume error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
};