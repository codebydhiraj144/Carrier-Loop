import mongoose from "mongoose";

const educationSchema = new mongoose.Schema({
  school: {
    type: String,
    trim: true,
    default: "",
  },
  degree: {
    type: String,
    trim: true,
    default: "",
  },
  fieldOfStudy: {
    type: String,
    trim: true,
    default: "",
  },
  year: {
    type: String,
    trim: true,
    default: "",
  },
  percentage: {
    type: String,
    trim: true,
    default: "",
  },
});

const workSchema = new mongoose.Schema({
  company: {
    type: String,
    trim: true,
    default: "",
  },
  position: {
    type: String,
    trim: true,
    default: "",
  },
  years: {
    type: String,
    trim: true,
    default: "",
  },
});

// --- UPDATED PROJECT SCHEMA ---
const projectSchema = new mongoose.Schema({
  title: {
    type: String,
    trim: true,
    default: "",
  },
  techStack: {
    type: String,
    trim: true,
    default: "",
  },
  description: {
    type: [String], // Stored as an array of clean bullet points
    default: [],
  },
  link: {
    type: String,
    trim: true,
    default: "",
  },
});
// ------------------------------

const certificationSchema = new mongoose.Schema({
  title: {
    type: String,
    trim: true,
    default: "",
  },
  issuer: {
    type: String,
    trim: true,
    default: "",
  },
  issueDate: {
    type: String,
    trim: true,
    default: "",
  },
});

const profileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },
    bio: {
      type: String,
      trim: true,
      default: "",
    },
    currentPost: {
      type: String,
      trim: true,
      default: "",
    },
    phone: {
      type: String,
      trim: true,
      default: "",
    },
    location: {
      type: String,
      trim: true,
      default: "",
    },
    github: {
      type: String,
      trim: true,
      default: "",
    },
    pastWork: {
      type: [workSchema],
      default: [],
    },
    education: {
      type: [educationSchema],
      default: [],
    },
    skills: {
      type: [String],
      default: [],
    },
    projects: {
      type: [projectSchema],
      default: [],
    },
    certifications: {
      type: [certificationSchema],
      default: [],
    },
    connections: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      default: [],
    },
    savedJobs: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Job" }],
      default: [],
    },
  },
  { timestamps: true }
);

const Profile =
  mongoose.models.Profile || mongoose.model("Profile", profileSchema);

export default Profile;