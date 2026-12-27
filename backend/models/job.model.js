import mongoose from "mongoose";

const JobSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    company: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    location: {
      type: String,
      default: "Remote",
      trim: true,
      maxlength: 120,
    },
    jobType: {
      type: String,
      enum: ["Internship", "Full-Time"],
      default: "Full-Time",
    },
    experienceLevel: {
      type: String,
      default: "0–1 yrs (Fresher)",
      trim: true,
      maxlength: 80,
    },
    batchEligibility: {
      type: String,
      default: "2026, 2027",
      trim: true,
      maxlength: 80,
    },
    stipendOrSalary: {
      type: String,
      default: "",
      trim: true,
      maxlength: 80,
    },
    requiredSkills: {
      type: [String],
      default: [],
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 5000,
    },
    deadline: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ["Open", "Closed"],
      default: "Open",
    },
    postedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

JobSchema.index({ postedBy: 1, createdAt: -1 });
JobSchema.index({ status: 1, jobType: 1, createdAt: -1 });
JobSchema.index({ deadline: 1 });

const Job = mongoose.models.Job || mongoose.model("Job", JobSchema);

export default Job;