import mongoose from "mongoose";

const UserSchema = new mongoose.Schema(
  {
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
      enum: ["student", "recruiter"],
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
    password: {
      type: String,
      required: true,
      select: false, // Never returned in queries unless explicitly selected
    },
    coverPicture: {
      type: String,
      default: "",
    },
    profilepicture: {
      type: String,
      default: "default.jpg",
    },

    // --- OAuth / provider metadata ---
    authProvider: {
      type: String,
      enum: ["local", "google", "hybrid"],
      default: "local",
    },
    googleId: {
      type: String,
      default: null,
      sparse: true, // Allows multiple docs without a googleId while indexing non-null values
    },

    // --- Security fields ---
    isVerified: {
      type: Boolean,
      default: false,
    },
    emailVerificationToken: {
      type: String,
      select: false,
    },
    emailVerificationExpires: {
      type: Date,
      select: false,
    },
    passwordResetToken: {
      type: String,
      select: false,
    },
    passwordResetExpires: {
      type: Date,
      select: false,
    },
    // Increment this on logout-all or password change to invalidate old JWTs
    tokenVersion: {
      type: Number,
      default: 0,
    },
    // Account lockout against brute-force login attempts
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
    // Keep temporarily only if old routes still read user.token
    token: {
      type: String,
      default: "",
      select: false,
    },
  },
  { timestamps: true }
);

const User = mongoose.model("User", UserSchema);

export default User;