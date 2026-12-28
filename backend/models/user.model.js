
import mongoose from "mongoose";

const UserSchema = new mongoose.Schema(
  {
    // ==========================================
    // BASIC USER INFORMATION
    // ==========================================
    name: {
      type: String,
      required: true,
      trim: true,
    },

    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },

    role: {
      type: String,
      enum: ["student", "recruiter", "admin"],
      default: "student",
    },

    companyName: {
      type: String,
      default: "",
      trim: true,
    },

    active: {
      type: Boolean,
      default: true,
    },

    // ==========================================
    // AUTHENTICATION
    // ==========================================
    password: {
      type: String,
      required: true,
      select: false,
    },

    authProvider: {
      type: String,
      enum: ["local", "google", "hybrid"],
      default: "local",
    },

    googleId: {
      type: String,
      sparse: true,
      index: true,
    },

    // ==========================================
    // PROFILE INFORMATION
    // ==========================================
    coverPicture: {
      type: String,
      default: "",
    },

    profilepicture: {
      type: String,
      default: "default.jpg",
    },

    savedJobs: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Job",
      },
    ],

    // ==========================================
    // EMAIL VERIFICATION
    // ==========================================
    isVerified: {
      type: Boolean,
      default: false,
    },

    emailVerificationToken: {
      type: String,
      select: false,
      default: undefined,
    },

    emailVerificationExpires: {
      type: Date,
      select: false,
      default: undefined,
    },

    // ==========================================
    // PASSWORD RESET
    // ==========================================
    passwordResetToken: {
      type: String,
      select: false,
      default: undefined,
    },

    passwordResetExpires: {
      type: Date,
      select: false,
      default: undefined,
    },

    // ==========================================
    // SECURITY
    // ==========================================
    tokenVersion: {
      type: Number,
      default: 0,
    },

    loginAttempts: {
      type: Number,
      default: 0,
    },

    lockUntil: {
      type: Date,
      default: null,
    },

    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// ==========================================
// MODEL
// ==========================================
const User =
  mongoose.models.User ||
  mongoose.model("User", UserSchema);

export default User;
