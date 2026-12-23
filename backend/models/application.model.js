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
    isRead: {
      type: Boolean,
      default: false,
    },
    analysis: {
      mode: { type: String, enum: ["deterministic", "hybrid"], default: "deterministic" },
      resumeHash: { type: String, default: "" },
      matchScore: { type: Number, default: null }, // 0–100
      matchedSkills: { type: [String], default: [] },
      missingSkills: { type: [String], default: [] },
      sections: { type: [String], default: [] },
      foundSections: { type: [String], default: [] },
      hasGithub: { type: Boolean, default: false },
      hasLinkedin: { type: Boolean, default: false },
      hasLinks: { type: Boolean, default: false },
      extractedLinksCount: { type: Number, default: 0 },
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

const Application =
  mongoose.models.Application || mongoose.model("Application", applicationSchema);

export default Application;