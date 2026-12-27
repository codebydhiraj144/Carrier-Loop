import mongoose from "mongoose";

const applicationSchema = new mongoose.Schema(
  {
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Job",
      required: true,
    },
    applicantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    recruiterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    coverNote: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },
    resumeUrl: {
      type: String,
      trim: true,
      default: "",
    },
    resumeName: {
      type: String,
      trim: true,
      default: "",
    },
    status: {
      type: String,
      enum: ["Applied", "Shortlisted", "Rejected"],
      default: "Applied",
    },
    statusUpdatedAt: {
      type: Date,
      default: null,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    analysis: {
      mode: {
        type: String,
        enum: ["deterministic", "hybrid"],
        default: "deterministic",
      },
      resumeHash: { type: String, default: "" },
      matchScore: { type: Number, min: 0, max: 100, default: null },
      matchedSkills: { type: [String], default: [] },
      missingSkills: { type: [String], default: [] },
      sections: { type: [String], default: [] },
      foundSections: { type: [String], default: [] },
      hasGithub: { type: Boolean, default: false },
      hasLinkedin: { type: Boolean, default: false },
      hasLinks: { type: Boolean, default: false },
      extractedLinksCount: { type: Number, min: 0, default: 0 },
      summary: { type: String, default: "" },
      strengths: { type: [String], default: [] },
      gaps: { type: [String], default: [] },
      interviewFocus: { type: [String], default: [] },
      analyzedAt: { type: Date, default: null },
      note: { type: String, default: "" },
    },
  },
  { timestamps: true }
);

// Prevent duplicate applications for the same job at the DB level
applicationSchema.index({ jobId: 1, applicantId: 1 }, { unique: true });

// Speed up recruiter/applicant dashboards and analytics queries
applicationSchema.index({ recruiterId: 1, createdAt: -1 });
applicationSchema.index({ applicantId: 1, createdAt: -1 });
applicationSchema.index({ jobId: 1, status: 1 });

const Application =
  mongoose.models.Application || mongoose.model("Application", applicationSchema);

export default Application;