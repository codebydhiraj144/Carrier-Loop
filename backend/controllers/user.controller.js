import Profile from "../models/profile.model.js";
import User from "../models/user.model.js";
import ConnectionRequest from "../models/connections.model.js";
import { createNotification } from "../utils/createNotification.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import nodemailer from "nodemailer"; // npm install nodemailer
import { OAuth2Client } from "google-auth-library"; // npm install google-auth-library

// Brute-force login protection & OTP settings
const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_TIME_MS = 15 * 60 * 1000;
const OTP_EXPIRY_MS = 15 * 60 * 1000; // 15 minutes
const UPLOADS_DIR = path.resolve(process.cwd(), "uploads");
const isEmailVerificationRequired = () =>
  process.env.EMAIL_VERIFICATION_REQUIRED !== "false";

// Google OAuth client for verifying ID tokens on the server
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Allowlist of user fields that can be updated via updateUserProfile
const ALLOWED_USER_UPDATE_FIELDS = [
  "name",
  "email",
  "username",
  "companyName",
  "profilepicture",
  "coverPicture",
];

// Create a reusable SMTP transporter from environment variables
const createMailTransporter = () =>
  nodemailer.createTransport({
    host: process.env.SMTP_HOST?.trim(),
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: {
      user: process.env.SMTP_USER?.trim(),
      pass: process.env.SMTP_PASS?.replace(/\s+/g, ""),
    },
  });

// Generate a 6-digit numeric OTP and its SHA-256 hash for safe DB storage
const generateOtpPair = () => {
  const code = String(crypto.randomInt(100000, 999999));
  const hash = crypto.createHash("sha256").update(code).digest("hex");
  return { code, hash };
};

const hashOtp = (code) =>
  crypto.createHash("sha256").update(String(code).trim()).digest("hex");

// Send an email verification or password-reset OTP
const sendOtpEmail = async ({ to, subject, heading, code }) => {
  const transporter = createMailTransporter();
  const info = await transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    text: `${heading}\n\nYour verification code is: ${code}\nThis code expires in 15 minutes.`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.5;">
        <h2>${heading}</h2>
        <p>Your CareerLoop verification code is:</p>
        <p style="font-size: 24px; font-weight: bold; letter-spacing: 4px;">${code}</p>
        <p>This code expires in 15 minutes. If you did not request this, ignore this email.</p>
      </div>
    `,
  });

  const previewUrl = nodemailer.getTestMessageUrl(info);
  if (previewUrl) {
    console.log("OTP preview URL:", previewUrl);
  }
};

// Sign a short/medium-lived JWT containing user id, role, and tokenVersion for revocation
const signToken = (user) =>
  jwt.sign(
    { id: user._id, role: user.role, tokenVersion: user.tokenVersion ?? 0 },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );

// Build cookie options compatible with both same-site and cross-site deployments
const getCookieOptions = () => {
  const isCrossSite = process.env.COOKIE_SAME_SITE === "none";
  return {
    httpOnly: true,
    sameSite: isCrossSite ? "none" : "lax",
    secure: isCrossSite ? true : process.env.NODE_ENV === "production",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
};

// Attach the auth JWT as an httpOnly cookie
const setAuthCookie = (res, token) => {
  res.cookie("token", token, getCookieOptions());
};

// Generate a unique username for first-time Google OAuth sign-ups
const buildUniqueUsername = async (seed) => {
  const base =
    String(seed || "user")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 14) || "user";

  let candidate = base;
  while (await User.exists({ username: candidate })) {
    candidate = `${base}${Math.floor(100 + Math.random() * 900)}`;
  }
  return candidate;
};

// Render a user's profile data into a downloadable PDF in /uploads
const convertUserDataToPDF = (userData) =>
  new Promise((resolve, reject) => {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });

    const doc = new PDFDocument();
    const fileName = crypto.randomBytes(32).toString("hex") + ".pdf";
    const fullPath = path.join(UPLOADS_DIR, fileName);
    const stream = fs.createWriteStream(fullPath);

    stream.on("finish", () => resolve(fileName));
    stream.on("error", reject);
    doc.on("error", reject);

    doc.pipe(stream);

    if (userData.userId?.profilepicture) {
      const imagePath = path.join(UPLOADS_DIR, userData.userId.profilepicture);
      if (fs.existsSync(imagePath)) {
        doc.image(imagePath, { align: "center", width: 100 });
      }
    }

    doc.fontSize(14).text(`Name: ${userData.userId?.name || "N/A"}`);
    doc.fontSize(14).text(`Username: ${userData.userId?.username || "N/A"}`);
    doc.fontSize(14).text(`Email: ${userData.userId?.email || "N/A"}`);
    doc.fontSize(14).text(`Bio: ${userData.bio || "N/A"}`);
    doc.fontSize(14).text(`Current Position: ${userData.currentPost || "N/A"}`);

    doc.fontSize(14).text("Past Work: ");
    if (userData.pastWork?.length) {
      userData.pastWork.forEach((work) => {
        doc.fontSize(12).text(`  - Company: ${work.company || "N/A"}`);
        doc.fontSize(12).text(`    Position: ${work.position || "N/A"}`);
        doc.fontSize(12).text(`    Years: ${work.years || "N/A"}`);
      });
    }

    doc.end();
  });

// Register a new user with email/password (verification OTP is gated by EMAIL_VERIFICATION_REQUIRED)
export const register = async (req, res) => {
  try {
    const { name, email, password, username, role, companyName } = req.body;

    if (!name || !email || !password || !username) {
      return res.status(400).json({ message: "All fields are required" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedUsername = String(username).trim().toLowerCase();

    // Check email and username separately so the client gets an accurate conflict reason
    const existingEmail = await User.findOne({ email: normalizedEmail }).select("_id");
    if (existingEmail) {
      return res
        .status(409)
        .json({ message: "Email is already registered" });
    }

    const existingUsername = await User.findOne({ username: normalizedUsername }).select("_id");
    if (existingUsername) {
      return res
        .status(409)
        .json({ message: "Username is already taken" });
    }

    const normalizedRole = role === "recruiter" ? "recruiter" : "student";
    if (normalizedRole === "recruiter" && !companyName?.trim()) {
      return res
        .status(400)
        .json({ message: "Company name is required for recruiters" });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const verificationRequired = isEmailVerificationRequired();
    const otpPair = verificationRequired ? generateOtpPair() : null;

    const newUser = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      password: hashedPassword,
      username: normalizedUsername,
      role: normalizedRole,
      companyName: normalizedRole === "recruiter" ? companyName.trim() : "",
      isVerified: !verificationRequired,
      authProvider: "local",
      emailVerificationToken: otpPair?.hash,
      emailVerificationExpires: otpPair
        ? new Date(Date.now() + OTP_EXPIRY_MS)
        : undefined,
    });

    await Profile.create({ userId: newUser._id });

    let emailSent = false;
    if (verificationRequired && otpPair) {
      // Send OTP email without failing registration if SMTP isn't configured yet
      try {
        await sendOtpEmail({
          to: normalizedEmail,
          subject: "Verify your CareerLoop email",
          heading: "Verify your email address",
          code: otpPair.code,
        });
        emailSent = true;
      } catch (mailError) {
        console.error("Verification email send failed:", mailError.message);
      }
    }

    const token = signToken(newUser);
    setAuthCookie(res, token);

    return res.status(201).json({
      message: !verificationRequired
        ? "User Created."
        : emailSent
          ? "User Created. Verification code sent to email."
          : "User Created. Verification email could not be sent right now.",
      verificationRequired,
      emailSent,
      token,
      role: newUser.role,
      user: {
        _id: newUser._id,
        name: newUser.name,
        username: newUser.username,
        email: newUser.email,
        role: newUser.role,
        companyName: newUser.companyName,
        isVerified: newUser.isVerified,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      const dupField = Object.keys(error.keyPattern || {})[0];
      if (dupField === "email") {
        return res.status(409).json({ message: "Email is already registered" });
      }
      if (dupField === "username") {
        return res.status(409).json({ message: "Username is already taken" });
      }
      return res
        .status(409)
        .json({ message: "Email or username already exists" });
    }
    return res.status(500).json({ message: error.message });
  }
};

// Send or resend a 6-digit email verification code
export const sendVerificationCode = async (req, res) => {
  try {
    const emailInput = req.body?.email || req.user?.email;
    if (!emailInput) {
      return res.status(400).json({ message: "Email is required" });
    }

    const normalizedEmail = String(emailInput).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (user.isVerified) {
      return res.json({ message: "Email is already verified" });
    }

    const { code, hash } = generateOtpPair();
    user.emailVerificationToken = hash;
    user.emailVerificationExpires = new Date(Date.now() + OTP_EXPIRY_MS);
    await user.save();

    try {
      await sendOtpEmail({
        to: user.email,
        subject: "CareerLoop Email Verification Code",
        heading: "Verify your email address",
        code,
      });
    } catch (mailError) {
      console.error("Verification email send failed:", mailError.message);
      return res
        .status(502)
        .json({ message: "Failed to send verification email" });
    }

    return res.json({ message: "Verification code sent to your email" });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Verify a user's email using the 6-digit code
export const verifyEmailCode = async (req, res) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) {
      return res.status(400).json({ message: "Email and code are required" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select(
      "+emailVerificationToken +emailVerificationExpires"
    );

    if (!user || !user.emailVerificationToken || !user.emailVerificationExpires) {
      return res.status(400).json({ message: "No active verification code found" });
    }

    if (user.emailVerificationExpires.getTime() < Date.now()) {
      return res.status(400).json({ message: "Verification code has expired" });
    }

    if (hashOtp(code) !== user.emailVerificationToken) {
      return res.status(400).json({ message: "Invalid verification code" });
    }

    user.isVerified = true;
    user.emailVerificationToken = undefined;
    user.emailVerificationExpires = undefined;
    await user.save();

    return res.json({ message: "Email verified successfully", isVerified: true });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Send a 6-digit password reset code (generic response prevents email enumeration)
export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    if (user) {
      const { code, hash } = generateOtpPair();
      user.passwordResetToken = hash;
      user.passwordResetExpires = new Date(Date.now() + OTP_EXPIRY_MS);
      await user.save();

      try {
        await sendOtpEmail({
          to: user.email,
          subject: "Reset your CareerLoop password",
          heading: "Password reset code",
          code,
        });
      } catch (mailError) {
        console.error("Password reset email send failed:", mailError.message);
      }
    }

    return res.json({
      message: "If an account exists for that email, a reset code has been sent.",
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Reset password using email, 6-digit code, and new password; revoke old sessions
export const resetPassword = async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;
    if (!email || !code || !newPassword) {
      return res
        .status(400)
        .json({ message: "Email, code, and new password are required" });
    }

    if (String(newPassword).length < 6) {
      return res
        .status(400)
        .json({ message: "Password must be at least 6 characters" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select(
      "+password +passwordResetToken +passwordResetExpires"
    );

    if (!user || !user.passwordResetToken || !user.passwordResetExpires) {
      return res.status(400).json({ message: "Invalid or expired reset code" });
    }

    if (user.passwordResetExpires.getTime() < Date.now()) {
      return res.status(400).json({ message: "Reset code has expired" });
    }

    if (hashOtp(code) !== user.passwordResetToken) {
      return res.status(400).json({ message: "Invalid reset code" });
    }

    user.password = await bcrypt.hash(String(newPassword), 12);
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    user.loginAttempts = 0;
    user.lockUntil = null;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1; // Invalidate existing JWTs
    await user.save();

    const { maxAge, ...clearOptions } = getCookieOptions();
    res.clearCookie("token", clearOptions);

    return res.json({ message: "Password reset successful. Please log in." });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Authenticate with email/password, enforcing account lockout after repeated failures
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: "All fields are required" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select("+password");
    if (!user) {
      return res.status(404).json({ message: "User does not exist" });
    }

    if (user.active === false) {
      return res.status(403).json({ message: "Account is deactivated" });
    }

    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
      const mins = Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000);
      return res
        .status(423)
        .json({ message: `Account locked. Try again in ${mins} min.` });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      const nextAttempts = (user.loginAttempts || 0) + 1;
      const updates = { loginAttempts: nextAttempts };
      if (nextAttempts >= MAX_LOGIN_ATTEMPTS) {
        updates.lockUntil = new Date(Date.now() + LOCK_TIME_MS);
        updates.loginAttempts = 0;
      }
      await User.findByIdAndUpdate(user._id, updates);
      return res.status(400).json({ message: "Invalid credentials" });
    }

    await User.findByIdAndUpdate(user._id, {
      loginAttempts: 0,
      lockUntil: null,
      lastLoginAt: new Date(),
    });

    const role = user.role || "student";
    const token = signToken(user);
    setAuthCookie(res, token);

    return res.json({
      token,
      role,
      user: {
        _id: user._id,
        name: user.name,
        username: user.username,
        email: user.email,
        role,
        companyName: user.companyName || "",
        profilepicture: user.profilepicture || "default.jpg",
        isVerified: Boolean(user.isVerified),
      },
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Verify Google ID token on the backend; require verified email, allow any verified Google account
export const googleAuth = async (req, res) => {
  try {
    const { idToken, role } = req.body;
    if (!idToken) {
      return res.status(400).json({ message: "Google ID token is required" });
    }

    // Verify signature, expiration, and audience with Google
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();

    // Reject unverified emails, but do not block personal/recruiter domains
    if (!payload?.email || payload.email_verified !== true) {
      return res
        .status(403)
        .json({ message: "Please use a verified Google account" });
    }

    const normalizedEmail = payload.email.trim().toLowerCase();
    let user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      const normalizedRole = role === "recruiter" ? "recruiter" : "student";
      const username = await buildUniqueUsername(normalizedEmail.split("@")[0]);

      // Store an unusable random hash since Google manages sign-in
      const randomSecret = crypto.randomBytes(32).toString("hex");
      const hashedPassword = await bcrypt.hash(randomSecret, 12);

      user = await User.create({
        name: payload.name?.trim() || normalizedEmail.split("@")[0],
        email: normalizedEmail,
        password: hashedPassword,
        username,
        role: normalizedRole,
        companyName: "",
        isVerified: true,
        authProvider: "google",
        googleId: payload.sub,
      });

      await Profile.create({ userId: user._id });
    } else {
      if (user.active === false) {
        return res.status(403).json({ message: "Account is deactivated" });
      }
      user.isVerified = true;
      user.googleId = user.googleId || payload.sub;
      if (user.authProvider === "local") {
        user.authProvider = "hybrid";
      }
      user.lastLoginAt = new Date();
      await user.save();
    }

    const token = signToken(user);
    setAuthCookie(res, token);

    return res.json({
      token,
      role: user.role || "student",
      user: {
        _id: user._id,
        name: user.name,
        username: user.username,
        email: user.email,
        role: user.role || "student",
        companyName: user.companyName || "",
        profilepicture: user.profilepicture || "default.jpg",
        isVerified: true,
      },
    });
  } catch (error) {
    return res.status(401).json({ message: "Invalid Google token" });
  }
};

// Revoke existing JWTs via tokenVersion and clear the auth cookie
export const logout = async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.user._id, { $inc: { tokenVersion: 1 } });
    const { maxAge, ...clearOptions } = getCookieOptions();
    res.clearCookie("token", clearOptions);
    return res.json({ message: "Logged out" });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Update the authenticated user's avatar filename
export const update_profile_picture = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "No image file provided" });
    }
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { profilepicture: req.file.filename },
      { new: true, runValidators: true }
    );
    return res.json({
      message: "Profile picture updated",
      profilepicture: user.profilepicture,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const uploadprofilepicture = update_profile_picture;

// Update the authenticated user's cover banner filename
export const update_cover_picture = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "No cover file provided" });
    }
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { coverPicture: req.file.filename },
      { new: true, runValidators: true }
    );
    return res.json({
      message: "Cover picture updated",
      coverPicture: user.coverPicture,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Update allowlisted account fields while guarding against duplicate email/username
export const updateUserProfile = async (req, res) => {
  try {
    const safeUpdates = {};
    for (const key of ALLOWED_USER_UPDATE_FIELDS) {
      if (req.body[key] !== undefined) {
        if (key === "email" || key === "username") {
          safeUpdates[key] = String(req.body[key]).trim().toLowerCase();
        } else if (typeof req.body[key] === "string") {
          safeUpdates[key] = req.body[key].trim();
        } else {
          safeUpdates[key] = req.body[key];
        }
      }
    }

    if (safeUpdates.username || safeUpdates.email) {
      const existingUser = await User.findOne({
        $or: [
          ...(safeUpdates.username ? [{ username: safeUpdates.username }] : []),
          ...(safeUpdates.email ? [{ email: safeUpdates.email }] : []),
        ],
      });
      if (
        existingUser &&
        existingUser._id.toString() !== req.user._id.toString()
      ) {
        return res
          .status(409)
          .json({ message: "Username or email already in use" });
      }
    }

    const updated = await User.findByIdAndUpdate(req.user._id, safeUpdates, {
      new: true,
      runValidators: true,
    }).select("-password");

    return res.json({ message: "User updated successfully", user: updated });
  } catch (error) {
    if (error.code === 11000) {
      return res
        .status(409)
        .json({ message: "Username or email already in use" });
    }
    return res.status(500).json({ message: error.message });
  }
};

// Fetch the current user's profile (creating one if missing)
export const getUserAndProfile = async (req, res) => {
  try {
    let userProfile = await Profile.findOne({ userId: req.user._id }).populate(
      "userId",
      "name email username profilepicture coverPicture role companyName isVerified"
    );

    if (!userProfile) {
      await Profile.create({ userId: req.user._id });
      userProfile = await Profile.findOne({ userId: req.user._id }).populate(
        "userId",
        "name email username profilepicture coverPicture role companyName isVerified"
      );
    }

    return res.json({ profile: userProfile });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Upsert extended profile fields (bio, work history, education, skills)
export const updateProfileData = async (req, res) => {
  try {
    const { userId, _id, ...newProfileData } = req.body;
    const profileToUpdate = await Profile.findOneAndUpdate(
      { userId: req.user._id },
      newProfileData,
      { new: true, upsert: true, runValidators: true }
    );
    return res.json({
      message: "Profile updated successfully",
      profile: profileToUpdate,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// List all user profiles for directory/network views
export const getAllUserProfile = async (req, res) => {
  try {
    const profiles = await Profile.find().populate(
      "userId",
      "name username email profilepicture coverPicture role companyName"
    );
    return res.json({ profiles });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Generate and return the download URL for a user's profile PDF
export const downloadProfile = async (req, res) => {
  try {
    const userId = req.query.id;
    if (!userId) {
      return res.status(400).json({ message: "User ID is required" });
    }

    const userProfile = await Profile.findOne({ userId }).populate(
      "userId",
      "name email username profilepicture coverPicture"
    );
    if (!userProfile) {
      return res.status(404).json({ message: "Profile not found" });
    }

    const fileName = await convertUserDataToPDF(userProfile);
    return res.json({
      message: fileName,
      url: `/uploads/${fileName}`,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Send a connection request and notify the recipient
export const sendConnectionRequest = async (req, res) => {
  try {
    const { connectionId } = req.body;
    if (!connectionId) {
      return res.status(400).json({ message: "Connection ID is required" });
    }

    if (connectionId.toString() === req.user._id.toString()) {
      return res
        .status(400)
        .json({ message: "You cannot send a connection request to yourself" });
    }

    const connectionUser = await User.findById(connectionId);
    if (!connectionUser) {
      return res.status(404).json({ message: "Connection user not found" });
    }

    const existingRequest = await ConnectionRequest.findOne({
      userId: req.user._id,
      connectionId: connectionUser._id,
    });
    if (existingRequest) {
      return res.status(400).json({ message: "Request already sent" });
    }

    await ConnectionRequest.create({
      userId: req.user._id,
      connectionId: connectionUser._id,
    });

    await createNotification({
      recipientId: connectionUser._id,
      senderId: req.user._id,
      type: "CONNECTION_REQUEST",
      title: "New Connection Request",
      message: `${req.user.name} sent you a connection request.`,
      link: "/my_connections",
    });

    return res.json({ message: "Request sent" });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Fetch outgoing connection requests for the current user
export const getMyConnectionRequests = async (req, res) => {
  try {
    const connections = await ConnectionRequest.find({
      userId: req.user._id,
    }).populate(
      "connectionId",
      "name email username profilepicture coverPicture role companyName"
    );
    return res.json({ connections });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Fetch incoming connection requests for the current user
export const whatAreMyConnections = async (req, res) => {
  try {
    const connections = await ConnectionRequest.find({
      connectionId: req.user._id,
    }).populate(
      "userId",
      "name email username profilepicture coverPicture role companyName"
    );
    return res.json({ connections });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Accept or decline an incoming connection request and sync both profiles
export const acceptConnectionRequest = async (req, res) => {
  try {
    const { requestId, action_type } = req.body;
    const connection = await ConnectionRequest.findById(requestId);
    if (!connection) {
      return res.status(404).json({ message: "Connection not found" });
    }
    if (connection.connectionId.toString() !== req.user._id.toString()) {
      return res
        .status(403)
        .json({ message: "Not authorized to respond to this request" });
    }

    if (action_type === "accept") {
      connection.status_accepted = true;
      await connection.save();

      await Profile.findOneAndUpdate(
        { userId: connection.userId },
        { $addToSet: { connections: connection.connectionId } },
        { upsert: true }
      );
      await Profile.findOneAndUpdate(
        { userId: connection.connectionId },
        { $addToSet: { connections: connection.userId } },
        { upsert: true }
      );

      await createNotification({
        recipientId: connection.userId,
        senderId: req.user._id,
        type: "CONNECTION_ACCEPTED",
        title: "Connection Accepted",
        message: `${req.user.name} accepted your connection request.`,
        link: "/my_connections",
      });
    } else {
      connection.status_accepted = false;
      await connection.save();
    }

    return res.json({ message: "Connection updated successfully" });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Suggest up to 5 unconnected profiles
export const getSuggestedConnections = async (req, res) => {
  try {
    const currentUserProfile = await Profile.findOne({ userId: req.user._id });
    const existingConnections = currentUserProfile?.connections || [];

    const suggestions = await Profile.find({
      userId: { $nin: [...existingConnections, req.user._id] },
    })
      .populate(
        "userId",
        "name username email profilepicture coverPicture role companyName"
      )
      .limit(5);

    return res.status(200).json({ suggestions });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Look up a public user profile by case-insensitive username
export const getUserProfileAndUserBasedUsername = async (req, res) => {
  try {
    const { username } = req.query;
    if (!username) {
      return res.status(400).json({ message: "Username is required" });
    }

    const cleanUsername = username.trim();
    const user = await User.findOne({
      username: { $regex: new RegExp(`^${cleanUsername}$`, "i") },
    }).select("-password");

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    let profile = await Profile.findOne({ userId: user._id });
    if (!profile) {
      profile = {
        userId: user,
        bio: "",
        pastWork: [],
        education: [],
        skills: [],
        projects: [],
        certifications: [],
        connections: [],
      };
    } else {
      profile = await profile.populate(
        "userId",
        "name username email profilepicture coverPicture role companyName"
      );
    }

    return res.status(200).json({ profile });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};