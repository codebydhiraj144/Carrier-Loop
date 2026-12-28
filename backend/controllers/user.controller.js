
import mongoose from "mongoose";
import Profile from "../models/profile.model.js";
import User from "../models/user.model.js";
import ConnectionRequest from "../models/connections.model.js";
import Application from "../models/application.model.js";
import cloudinary from "../config/cloudinary.js";
import { createNotification } from "../utils/createNotification.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import PDFDocument from "pdfkit";
import { OAuth2Client } from "google-auth-library";

const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_TIME_MS = 15 * 60 * 1000;
const RESET_LINK_EXPIRY_MS = 15 * 60 * 1000;
const VERIFY_LINK_EXPIRY_MS = 24 * 60 * 60 * 1000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_DIR = path.resolve(__dirname, "../uploads");
const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const ALLOWED_USER_UPDATE_FIELDS = [
  "name",
  "email",
  "username",
  "companyName",
  "profilepicture",
  "coverPicture",
];

const ALLOWED_PROFILE_DATA_FIELDS = [
  "bio",
  "currentPost",
  "phone",
  "location",
  "github",
  "pastWork",
  "education",
  "skills",
  "projects",
  "certifications",
];

const escapeRegex = (str) =>
  str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getUploadedMediaUrl = (file) =>
  file?.path || file?.secure_url || file?.url || file?.filename || "";

const extractCloudinaryPublicId = (value = "") => {
  if (!value || !value.includes("res.cloudinary.com")) return null;

  try {
    const parsed = new URL(value);
    const uploadMarker = "/image/upload/";
    const idx = parsed.pathname.indexOf(uploadMarker);

    if (idx === -1) return null;

    let rest = parsed.pathname.slice(idx + uploadMarker.length);
    rest = rest.replace(/^v\d+\//, "");

    return rest.replace(/\.[^/.]+$/, "");
  } catch {
    return null;
  }
};

const deleteCloudinaryAsset = async (urlOrPublicId) => {
  const publicId = urlOrPublicId?.startsWith("http")
    ? extractCloudinaryPublicId(urlOrPublicId)
    : urlOrPublicId;

  if (!publicId) return;

  try {
    await cloudinary.uploader.destroy(publicId, {
      resource_type: "image",
    });
  } catch (err) {
    console.error("Cloudinary cleanup failed:", err.message);
  }
};

const parseExpiresInToMs = (
  value,
  fallbackMs = 7 * 24 * 60 * 60 * 1000
) => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value * 1000;
  }

  const raw = String(value || "").trim().toLowerCase();
  const match = raw.match(/^(\d+)\s*(s|m|h|d)$/);

  if (!match) return fallbackMs;

  const amount = Number(match[1]);

  const unitMap = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };

  return amount * unitMap[match[2]];
};

const parseMailFrom = () => {
  const raw = String(
    process.env.MAIL_FROM || process.env.SMTP_USER || ""
  ).trim();

  const match = raw.match(/^(.*)<([^>]+)>$/);

  if (match) {
    const email = match[2].trim();

    if (!email) {
      throw new Error(
        "MAIL_FROM or SMTP_USER must contain a valid sender email"
      );
    }

    return {
      name: match[1].trim().replace(/^"|"$/g, "") || "CareerLoop",
      email,
    };
  }

  if (!raw) {
    throw new Error("MAIL_FROM or SMTP_USER is not configured");
  }

  return {
    name: "CareerLoop",
    email: raw,
  };
};

const sendBrevoEmail = async ({ to, subject, text, html }) => {
  const apiKey = process.env.BREVO_API_KEY?.trim();

  if (!apiKey) {
    throw new Error("BREVO_API_KEY is not configured");
  }

  const sender = parseMailFrom();

  const response = await fetch(BREVO_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-key": apiKey,
    },
    body: JSON.stringify({
      sender,
      to: [{ email: to }],
      subject,
      textContent: text,
      htmlContent: html,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Brevo API error (${response.status}): ${body}`);
  }
};

const hashToken = (token) =>
  crypto
    .createHash("sha256")
    .update(String(token).trim())
    .digest("hex");

const getFrontendBaseUrl = () => {
  const candidate = String(
    process.env.FRONTEND_URL ||
      process.env.CLIENT_URL ||
      "http://localhost:3000"
  )
    .split(",")[0]
    .trim()
    .replace(/\/+$/, "");

  try {
    const parsed = new URL(candidate);

    if (
      parsed.protocol !== "http:" &&
      parsed.protocol !== "https:"
    ) {
      return "http://localhost:3000";
    }

    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "");
  } catch {
    return "http://localhost:3000";
  }
};

const buildResetUrl = (rawToken) =>
  `${getFrontendBaseUrl()}/reset-password?token=${encodeURIComponent(
    rawToken
  )}`;

const buildVerifyEmailUrl = (rawToken) =>
  `${getFrontendBaseUrl()}/verify-email?token=${encodeURIComponent(
    rawToken
  )}`;

const sendPasswordResetLinkEmail = async ({ to, resetUrl }) => {
  await sendBrevoEmail({
    to,
    subject: "Reset your CareerLoop password",
    text: `Click the link below to reset your password (expires in 15 minutes):\n\n${resetUrl}\n\nIf you did not request this, ignore this email.`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.5;">
        <h2>Reset your CareerLoop password</h2>
        <p>Click the button below to set a new password. This link expires in 15 minutes.</p>
        <p style="margin: 20px 0;">
          <a href="${resetUrl}" style="background:#0a66c2;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600;">
            Reset Password
          </a>
        </p>
        <p style="font-size: 12px; color: #64748b;">Or copy this link: ${resetUrl}</p>
      </div>
    `,
  });
};

const sendVerificationLinkEmail = async ({
  to,
  name,
  verifyUrl,
}) => {
  await sendBrevoEmail({
    to,
    subject: "Verify your CareerLoop email address",
    text: `Hi ${name || "there"},\n\nVerify your CareerLoop email (expires in 24 hours):\n\n${verifyUrl}\n\nYou can browse right away; verification unlocks job applications and postings.`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.5;">
        <h2>Verify your CareerLoop email</h2>
        <p>Hi ${name || "there"}, click below to verify your email address (expires in 24 hours).</p>
        <p style="margin: 20px 0;">
          <a href="${verifyUrl}" style="background:#0a66c2;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600;">
            Verify Email
          </a>
        </p>
        <p style="font-size: 12px; color: #64748b;">Or copy this link: ${verifyUrl}</p>
      </div>
    `,
  });
};

const issueEmailVerification = async (user) => {
  const rawToken = crypto.randomBytes(32).toString("hex");

  user.emailVerificationToken = hashToken(rawToken);
  user.emailVerificationExpires = new Date(
    Date.now() + VERIFY_LINK_EXPIRY_MS
  );

  await user.save();

  const verifyUrl = buildVerifyEmailUrl(rawToken);

  await sendVerificationLinkEmail({
    to: user.email,
    name: user.name,
    verifyUrl,
  });
};

const signToken = (user) =>
  jwt.sign(
    {
      id: user._id,
      role: user.role,
      tokenVersion: user.tokenVersion ?? 0,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || "7d",
    }
  );

const getCookieOptions = () => {
  const isCrossSite = process.env.COOKIE_SAME_SITE === "none";
  const maxAge = parseExpiresInToMs(process.env.JWT_EXPIRES_IN);

  return {
    httpOnly: true,
    sameSite: isCrossSite ? "none" : "lax",
    secure: isCrossSite
      ? true
      : process.env.NODE_ENV === "production",
    maxAge,
  };
};

const setAuthCookie = (res, token) => {
  res.cookie("token", token, getCookieOptions());
};

const buildUniqueUsername = async (seed) => {
  const base =
    String(seed || "user")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 14) || "user";

  let candidate = base;
  let attempts = 0;

  while (await User.exists({ username: candidate })) {
    attempts += 1;

    candidate = `${base}${Math.floor(100 + Math.random() * 900)}`;

    if (attempts > 25) {
      candidate = `${base}${Date.now().toString().slice(-4)}`;
      break;
    }
  }

  return candidate;
};

const convertUserDataToPDF = (userData) =>
  new Promise((resolve, reject) => {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });

    const doc = new PDFDocument();
    const fileName =
      crypto.randomBytes(32).toString("hex") + ".pdf";

    const fullPath = path.join(UPLOADS_DIR, fileName);
    const stream = fs.createWriteStream(fullPath);

    stream.on("finish", () => resolve(fileName));
    stream.on("error", reject);
    doc.on("error", reject);

    doc.pipe(stream);

    const avatarValue = String(
      userData.userId?.profilepicture || ""
    ).trim();

    if (
      avatarValue &&
      !/^https?:\/\//i.test(avatarValue)
    ) {
      const safeAvatar = path.basename(avatarValue);
      const imagePath = path.resolve(UPLOADS_DIR, safeAvatar);

      if (
        imagePath.startsWith(UPLOADS_DIR + path.sep) &&
        fs.existsSync(imagePath)
      ) {
        doc.image(imagePath, {
          align: "center",
          width: 100,
        });
      }
    }

    doc.fontSize(14).text(
      `Name: ${userData.userId?.name || "N/A"}`
    );
    doc.fontSize(14).text(
      `Username: ${userData.userId?.username || "N/A"}`
    );
    doc.fontSize(14).text(
      `Email: ${userData.userId?.email || "N/A"}`
    );
    doc.fontSize(14).text(`Bio: ${userData.bio || "N/A"}`);
    doc.fontSize(14).text(
      `Current Position: ${userData.currentPost || "N/A"}`
    );

    doc.fontSize(14).text("Past Work: ");

    if (userData.pastWork?.length) {
      userData.pastWork.forEach((work) => {
        doc.fontSize(12).text(
          `  - Company: ${work.company || "N/A"}`
        );
        doc.fontSize(12).text(
          `    Position: ${work.position || "N/A"}`
        );
        doc.fontSize(12).text(
          `    Years: ${work.years || "N/A"}`
        );
      });
    }

    doc.end();
  });

export const register = async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      username,
      role,
      companyName,
    } = req.body;

    if (!name || !email || !password || !username) {
      return res.status(400).json({
        message: "All fields are required",
      });
    }

    if (String(password).length < 6) {
      return res.status(400).json({
        message: "Password must be at least 6 characters",
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedUsername = String(username).trim().toLowerCase();

    const existingEmail = await User.findOne({
      email: normalizedEmail,
    }).select("_id");

    if (existingEmail) {
      return res.status(409).json({
        message: "Email is already registered",
      });
    }

    const existingUsername = await User.findOne({
      username: normalizedUsername,
    }).select("_id");

    if (existingUsername) {
      return res.status(409).json({
        message: "Username is already taken",
      });
    }

    const normalizedRole =
      role === "recruiter" ? "recruiter" : "student";

    if (
      normalizedRole === "recruiter" &&
      !companyName?.trim()
    ) {
      return res.status(400).json({
        message: "Company name is required for recruiters",
      });
    }

    const hashedPassword = await bcrypt.hash(
      String(password),
      12
    );

    const newUser = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      password: hashedPassword,
      username: normalizedUsername,
      role: normalizedRole,
      companyName:
        normalizedRole === "recruiter"
          ? companyName.trim()
          : "",
      isVerified: false,
      authProvider: "local",
    });

    await Profile.create({
      userId: newUser._id,
    });

    let verificationSent = false;

    try {
      await issueEmailVerification(newUser);
      verificationSent = true;
    } catch (mailError) {
      console.error(
        "Verification email send failed:",
        mailError.message
      );
    }

    const token = signToken(newUser);
    setAuthCookie(res, token);

    return res.status(201).json({
      message: verificationSent
        ? "User created. Check your inbox to verify your email."
        : "User created. You can resend the verification email from your dashboard.",
      verificationSent,
      token,
      role: newUser.role,
      user: {
        _id: newUser._id,
        name: newUser.name,
        username: newUser.username,
        email: newUser.email,
        role: newUser.role,
        companyName: newUser.companyName,
        profilepicture:
          newUser.profilepicture || "default.jpg",
        isVerified: Boolean(newUser.isVerified),
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      const dupField = Object.keys(
        error.keyPattern || {}
      )[0];

      if (dupField === "email") {
        return res.status(409).json({
          message: "Email is already registered",
        });
      }

      if (dupField === "username") {
        return res.status(409).json({
          message: "Username is already taken",
        });
      }

      return res.status(409).json({
        message: "Email or username already exists",
      });
    }

    console.error("register error:", error);

    return res.status(500).json({
      message: "Registration failed",
    });
  }
};

export const sendVerificationEmail = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select(
      "+emailVerificationToken +emailVerificationExpires"
    );

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    if (user.isVerified) {
      return res.json({
        message: "Email is already verified",
        isVerified: true,
      });
    }

    await issueEmailVerification(user);

    return res.json({
      message:
        "Verification link sent. Check your inbox or spam folder.",
      isVerified: false,
    });
  } catch (error) {
    console.error(
      "sendVerificationEmail error:",
      error.message
    );

    return res.status(500).json({
      message: "Failed to send verification email",
    });
  }
};

// UPDATED: Email verification works with repeated requests
// from different devices until the original link expires.
export const verifyEmail = async (req, res) => {
  try {
    const rawToken = req.body?.token ?? req.query?.token;

    if (
      typeof rawToken !== "string" ||
      !rawToken.trim()
    ) {
      return res.status(400).json({
        message: "Verification token is required",
      });
    }

    const hashedToken = hashToken(rawToken);

    const user = await User.findOne({
      emailVerificationToken: hashedToken,
      emailVerificationExpires: {
        $gt: new Date(),
      },
    }).select(
      "+emailVerificationToken +emailVerificationExpires"
    );

    if (!user) {
      return res.status(400).json({
        message:
          "Invalid or expired verification link. Please request a new verification email.",
      });
    }

    // Do not clear the token here.
    // This makes verification idempotent across devices.
    if (!user.isVerified) {
      user.isVerified = true;
      await user.save();
    }

    return res.status(200).json({
      message: "Email verified successfully.",
      user: {
        _id: user._id,
        name: user.name,
        username: user.username,
        email: user.email,
        role: user.role || "student",
        companyName: user.companyName || "",
        profilepicture:
          user.profilepicture || "default.jpg",
        isVerified: true,
      },
    });
  } catch (error) {
    console.error("verifyEmail error:", error);

    return res.status(500).json({
      message: "Email verification failed",
    });
  }
};

export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        message: "Email is required",
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({
      email: normalizedEmail,
    });

    if (user && user.active !== false) {
      const rawToken = crypto.randomBytes(32).toString("hex");

      user.passwordResetToken = hashToken(rawToken);
      user.passwordResetExpires = new Date(
        Date.now() + RESET_LINK_EXPIRY_MS
      );

      await user.save();

      const resetUrl = buildResetUrl(rawToken);

      try {
        await sendPasswordResetLinkEmail({
          to: user.email,
          resetUrl,
        });
      } catch (mailError) {
        console.error(
          "Password reset email send failed:",
          mailError.message
        );
      }
    }

    return res.json({
      message:
        "If an account exists for that email, a reset link has been sent.",
    });
  } catch (error) {
    console.error("forgotPassword error:", error);

    return res.status(500).json({
      message: "Failed to process password reset",
    });
  }
};

export const resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body;

    if (!token || !newPassword) {
      return res.status(400).json({
        message:
          "Reset token and new password are required",
      });
    }

    if (String(newPassword).length < 6) {
      return res.status(400).json({
        message: "Password must be at least 6 characters",
      });
    }

    const hashedToken = hashToken(token);

    const user = await User.findOne({
      passwordResetToken: hashedToken,
      passwordResetExpires: {
        $gt: new Date(),
      },
    }).select(
      "+password +passwordResetToken +passwordResetExpires"
    );

    if (!user) {
      return res.status(400).json({
        message: "Invalid or expired reset link",
      });
    }

    user.password = await bcrypt.hash(
      String(newPassword),
      12
    );

    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    user.loginAttempts = 0;
    user.lockUntil = null;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;

    await user.save();

    const { maxAge, ...clearOptions } = getCookieOptions();
    res.clearCookie("token", clearOptions);

    return res.json({
      message: "Password reset successful. Please log in.",
    });
  } catch (error) {
    console.error("resetPassword error:", error);

    return res.status(500).json({
      message: "Failed to reset password",
    });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "All fields are required",
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    const user = await User.findOne({
      email: normalizedEmail,
    }).select("+password");

    if (!user) {
      return res.status(404).json({
        message: "User does not exist",
      });
    }

    if (user.active === false) {
      return res.status(403).json({
        message: "Account is deactivated",
      });
    }

    if (
      user.lockUntil &&
      user.lockUntil.getTime() > Date.now()
    ) {
      const mins = Math.ceil(
        (user.lockUntil.getTime() - Date.now()) / 60000
      );

      return res.status(423).json({
        message: `Account locked. Try again in ${mins} min.`,
      });
    }

    if (!user.password) {
      return res.status(400).json({
        message:
          "Please sign in with Google or reset your password.",
      });
    }

    const isMatch = await bcrypt.compare(
      String(password),
      user.password
    );

    if (!isMatch) {
      const nextAttempts = (user.loginAttempts || 0) + 1;

      const updates = {
        loginAttempts: nextAttempts,
      };

      if (nextAttempts >= MAX_LOGIN_ATTEMPTS) {
        updates.lockUntil = new Date(
          Date.now() + LOCK_TIME_MS
        );
        updates.loginAttempts = 0;
      }

      await User.findByIdAndUpdate(user._id, updates);

      return res.status(400).json({
        message: "Invalid credentials",
      });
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
        profilepicture:
          user.profilepicture || "default.jpg",
        isVerified: Boolean(user.isVerified),
      },
    });
  } catch (error) {
    console.error("login error:", error);

    return res.status(500).json({
      message: "Login failed",
    });
  }
};

export const googleAuth = async (req, res) => {
  try {
    const { idToken, role, companyName } = req.body;

    if (!idToken) {
      return res.status(400).json({
        message: "Google ID token is required",
      });
    }

    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();

    if (
      !payload?.email ||
      payload.email_verified !== true
    ) {
      return res.status(403).json({
        message: "Please use a verified Google account",
      });
    }

    const normalizedEmail = payload.email.trim().toLowerCase();

    let user = await User.findOne({
      email: normalizedEmail,
    });

    if (!user) {
      const normalizedRole =
        role === "recruiter" ? "recruiter" : "student";

      const username = await buildUniqueUsername(
        normalizedEmail.split("@")[0]
      );

      const randomSecret = crypto.randomBytes(32).toString("hex");

      const hashedPassword = await bcrypt.hash(
        randomSecret,
        12
      );

      user = await User.create({
        name:
          payload.name?.trim() ||
          normalizedEmail.split("@")[0],
        email: normalizedEmail,
        password: hashedPassword,
        username,
        role: normalizedRole,
        companyName:
          normalizedRole === "recruiter"
            ? String(companyName || "").trim()
            : "",
        isVerified: true,
        authProvider: "google",
        googleId: payload.sub,
      });

      await Profile.create({
        userId: user._id,
      });
    } else {
      if (user.active === false) {
        return res.status(403).json({
          message: "Account is deactivated",
        });
      }

      user.isVerified = true;
      user.emailVerificationToken = undefined;
      user.emailVerificationExpires = undefined;
      user.googleId = user.googleId || payload.sub;

      if (
        user.role === "recruiter" &&
        companyName &&
        !user.companyName
      ) {
        user.companyName = String(companyName).trim();
      }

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
        profilepicture:
          user.profilepicture || "default.jpg",
        isVerified: true,
      },
    });
  } catch (error) {
    console.error("googleAuth error:", error);

    return res.status(401).json({
      message: "Invalid Google token",
    });
  }
};

export const logout = async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.user._id, {
      $inc: {
        tokenVersion: 1,
      },
    });

    const { maxAge, ...clearOptions } = getCookieOptions();
    res.clearCookie("token", clearOptions);

    return res.json({
      message: "Logged out",
    });
  } catch (error) {
    console.error("logout error:", error);

    return res.status(500).json({
      message: "Logout failed",
    });
  }
};

export const update_profile_picture = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        message: "No image file provided",
      });
    }

    const mediaUrl = getUploadedMediaUrl(req.file);

    if (!mediaUrl) {
      return res.status(500).json({
        message: "Upload succeeded without URL",
      });
    }

    const existingUser = await User.findById(
      req.user._id
    ).select("profilepicture");

    const previousAvatar = existingUser?.profilepicture;

    const user = await User.findByIdAndUpdate(
      req.user._id,
      {
        profilepicture: mediaUrl,
      },
      {
        new: true,
        runValidators: true,
      }
    );

    if (
      previousAvatar &&
      previousAvatar !== mediaUrl
    ) {
      await deleteCloudinaryAsset(previousAvatar);
    }

    return res.json({
      message: "Profile picture updated",
      profilepicture: user.profilepicture,
    });
  } catch (error) {
    console.error("update_profile_picture error:", error);

    return res.status(500).json({
      message: "Failed to update profile picture",
    });
  }
};

export const uploadprofilepicture = update_profile_picture;

export const update_cover_picture = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        message: "No cover file provided",
      });
    }

    const mediaUrl = getUploadedMediaUrl(req.file);

    if (!mediaUrl) {
      return res.status(500).json({
        message: "Upload succeeded without URL",
      });
    }

    const existingUser = await User.findById(
      req.user._id
    ).select("coverPicture");

    const previousCover = existingUser?.coverPicture;

    const user = await User.findByIdAndUpdate(
      req.user._id,
      {
        coverPicture: mediaUrl,
      },
      {
        new: true,
        runValidators: true,
      }
    );

    if (
      previousCover &&
      previousCover !== mediaUrl
    ) {
      await deleteCloudinaryAsset(previousCover);
    }

    return res.json({
      message: "Cover picture updated",
      coverPicture: user.coverPicture,
    });
  } catch (error) {
    console.error("update_cover_picture error:", error);

    return res.status(500).json({
      message: "Failed to update cover picture",
    });
  }
};

export const updateUserProfile = async (req, res) => {
  try {
    const safeUpdates = {};

    for (const key of ALLOWED_USER_UPDATE_FIELDS) {
      if (req.body[key] !== undefined) {
        if (key === "email" || key === "username") {
          safeUpdates[key] = String(req.body[key])
            .trim()
            .toLowerCase();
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
          ...(safeUpdates.username
            ? [{ username: safeUpdates.username }]
            : []),
          ...(safeUpdates.email
            ? [{ email: safeUpdates.email }]
            : []),
        ],
      });

      if (
        existingUser &&
        existingUser._id.toString() !==
          req.user._id.toString()
      ) {
        return res.status(409).json({
          message: "Username or email already in use",
        });
      }
    }

    let emailChanged = false;

    if (
      safeUpdates.email &&
      safeUpdates.email !== req.user.email
    ) {
      emailChanged = true;
      safeUpdates.isVerified = false;
      safeUpdates.emailVerificationToken = undefined;
      safeUpdates.emailVerificationExpires = undefined;
    }

    const updated = await User.findByIdAndUpdate(
      req.user._id,
      safeUpdates,
      {
        new: true,
        runValidators: true,
      }
    ).select("-password");

    let verificationSent = false;

    if (emailChanged && updated) {
      try {
        await issueEmailVerification(updated);
        verificationSent = true;
      } catch (mailError) {
        console.error(
          "Verification email resend failed:",
          mailError.message
        );
      }
    }

    return res.json({
      message: emailChanged
        ? verificationSent
          ? "User updated. Check your new email for a verification link."
          : "User updated. Please resend your email verification link."
        : "User updated successfully",
      verificationSent,
      user: updated,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "Username or email already in use",
      });
    }

    console.error("updateUserProfile error:", error);

    return res.status(500).json({
      message: "Failed to update user profile",
    });
  }
};

export const getUserAndProfile = async (req, res) => {
  try {
    let userProfile = await Profile.findOne({
      userId: req.user._id,
    }).populate(
      "userId",
      "name email username profilepicture coverPicture role companyName isVerified"
    );

    if (!userProfile) {
      await Profile.create({
        userId: req.user._id,
      });

      userProfile = await Profile.findOne({
        userId: req.user._id,
      }).populate(
        "userId",
        "name email username profilepicture coverPicture role companyName isVerified"
      );
    }

    return res.json({
      profile: userProfile,
    });
  } catch (error) {
    console.error("getUserAndProfile error:", error);

    return res.status(500).json({
      message: "Failed to load profile",
    });
  }
};

export const updateProfileData = async (req, res) => {
  try {
    const sanitizedData = {};

    for (const key of ALLOWED_PROFILE_DATA_FIELDS) {
      if (req.body[key] !== undefined) {
        sanitizedData[key] = req.body[key];
      }
    }

    const profileToUpdate = await Profile.findOneAndUpdate(
      {
        userId: req.user._id,
      },
      sanitizedData,
      {
        new: true,
        upsert: true,
        runValidators: true,
      }
    );

    return res.json({
      message: "Profile updated successfully",
      profile: profileToUpdate,
    });
  } catch (error) {
    console.error("updateProfileData error:", error);

    return res.status(500).json({
      message: "Failed to update profile data",
    });
  }
};

export const getAllUserProfile = async (req, res) => {
  try {
    const profiles = await Profile.find().populate(
      "userId",
      "name username email profilepicture coverPicture role companyName isVerified"
    );

    return res.json({
      profiles,
    });
  } catch (error) {
    console.error("getAllUserProfile error:", error);

    return res.status(500).json({
      message: "Failed to load profiles",
    });
  }
};

export const downloadProfile = async (req, res) => {
  try {
    const targetUserId = String(
      req.query.id || req.user._id
    ).trim();

    if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
      return res.status(400).json({
        message: "Valid User ID is required",
      });
    }

    const userProfile = await Profile.findOne({
      userId: targetUserId,
    }).populate(
      "userId",
      "name email username profilepicture coverPicture role"
    );

    if (!userProfile || !userProfile.userId) {
      return res.status(404).json({
        message: "Profile not found",
      });
    }

    const targetRole = String(
      userProfile.userId.role || ""
    ).toLowerCase();

    if (targetRole === "recruiter") {
      return res.status(403).json({
        message:
          "Recruiter profiles do not have downloadable resumes",
      });
    }

    const viewerId = String(req.user._id);
    const viewerRole = String(
      req.user.role || ""
    ).toLowerCase();

    const isOwner = viewerId === String(targetUserId);
    const isAdmin = viewerRole === "admin";

    let isAuthorizedRecruiter = false;

    if (!isOwner && !isAdmin && viewerRole === "recruiter") {
      isAuthorizedRecruiter = Boolean(
        await Application.exists({
          applicantId: targetUserId,
          recruiterId: req.user._id,
        })
      );
    }

    if (
      !isOwner &&
      !isAdmin &&
      !isAuthorizedRecruiter
    ) {
      return res.status(403).json({
        message: "Not authorized to download this resume",
      });
    }

    const fileName = await convertUserDataToPDF(userProfile);

    return res.json({
      message: fileName,
      url: `/uploads/${fileName}`,
    });
  } catch (error) {
    console.error("downloadProfile error:", error);

    return res.status(500).json({
      message: "Failed to generate resume",
    });
  }
};

export const sendConnectionRequest = async (req, res) => {
  try {
    const { connectionId } = req.body;

    if (
      !connectionId ||
      !mongoose.Types.ObjectId.isValid(connectionId)
    ) {
      return res.status(400).json({
        message: "Valid Connection ID is required",
      });
    }

    if (
      connectionId.toString() === req.user._id.toString()
    ) {
      return res.status(400).json({
        message:
          "You cannot send a connection request to yourself",
      });
    }

    const connectionUser = await User.findById(connectionId);

    if (!connectionUser) {
      return res.status(404).json({
        message: "Connection user not found",
      });
    }

    const existingRequest = await ConnectionRequest.findOne({
      $or: [
        {
          userId: req.user._id,
          connectionId: connectionUser._id,
        },
        {
          userId: connectionUser._id,
          connectionId: req.user._id,
        },
      ],
    });

    if (existingRequest) {
      return res.status(400).json({
        message: "Request already sent",
      });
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

    return res.json({
      message: "Request sent",
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({
        message: "Request already sent",
      });
    }

    console.error("sendConnectionRequest error:", error);

    return res.status(500).json({
      message: "Failed to send connection request",
    });
  }
};

export const getMyConnectionRequests = async (req, res) => {
  try {
    const connections = await ConnectionRequest.find({
      userId: req.user._id,
    }).populate(
      "connectionId",
      "name email username profilepicture coverPicture role companyName isVerified"
    );

    return res.json({
      connections,
    });
  } catch (error) {
    console.error("getMyConnectionRequests error:", error);

    return res.status(500).json({
      message: "Failed to load connection requests",
    });
  }
};

export const whatAreMyConnections = async (req, res) => {
  try {
    const connections = await ConnectionRequest.find({
      connectionId: req.user._id,
    }).populate(
      "userId",
      "name email username profilepicture coverPicture role companyName isVerified"
    );

    return res.json({
      connections,
    });
  } catch (error) {
    console.error("whatAreMyConnections error:", error);

    return res.status(500).json({
      message: "Failed to load incoming connections",
    });
  }
};

export const acceptConnectionRequest = async (req, res) => {
  try {
    const { requestId, action_type } = req.body;

    if (
      !requestId ||
      !mongoose.Types.ObjectId.isValid(requestId)
    ) {
      return res.status(400).json({
        message: "Valid request ID is required",
      });
    }

    if (
      action_type !== "accept" &&
      action_type !== "reject"
    ) {
      return res.status(400).json({
        message:
          "action_type must be 'accept' or 'reject'",
      });
    }

    const connection = await ConnectionRequest.findById(requestId);

    if (!connection) {
      return res.status(404).json({
        message: "Connection not found",
      });
    }

    if (
      connection.connectionId.toString() !==
      req.user._id.toString()
    ) {
      return res.status(403).json({
        message:
          "Not authorized to respond to this request",
      });
    }

    if (action_type === "accept") {
      connection.status_accepted = true;
      await connection.save();

      await Profile.findOneAndUpdate(
        {
          userId: connection.userId,
        },
        {
          $addToSet: {
            connections: connection.connectionId,
          },
        },
        {
          upsert: true,
        }
      );

      await Profile.findOneAndUpdate(
        {
          userId: connection.connectionId,
        },
        {
          $addToSet: {
            connections: connection.userId,
          },
        },
        {
          upsert: true,
        }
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
      await ConnectionRequest.findByIdAndDelete(requestId);
    }

    return res.json({
      message: "Connection updated successfully",
    });
  } catch (error) {
    console.error("acceptConnectionRequest error:", error);

    return res.status(500).json({
      message: "Failed to update connection",
    });
  }
};

export const getSuggestedConnections = async (req, res) => {
  try {
    const currentUserProfile = await Profile.findOne({
      userId: req.user._id,
    });

    const existingConnections =
      currentUserProfile?.connections || [];

    const suggestions = await Profile.find({
      userId: {
        $nin: [
          ...existingConnections,
          req.user._id,
        ],
      },
    })
      .populate(
        "userId",
        "name username email profilepicture coverPicture role companyName isVerified"
      )
      .limit(5);

    return res.status(200).json({
      suggestions,
    });
  } catch (error) {
    console.error("getSuggestedConnections error:", error);

    return res.status(500).json({
      message: "Failed to load suggestions",
    });
  }
};

export const getUserProfileAndUserBasedUsername = async (
  req,
  res
) => {
  try {
    const { username } = req.query;

    if (!username) {
      return res.status(400).json({
        message: "Username is required",
      });
    }

    const cleanUsername = escapeRegex(
      String(username).trim()
    );

    const user = await User.findOne({
      username: {
        $regex: new RegExp(
          `^${cleanUsername}$`,
          "i"
        ),
      },
    }).select("-password");

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    let profile = await Profile.findOne({
      userId: user._id,
    });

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
        "name username email profilepicture coverPicture role companyName isVerified"
      );
    }

    return res.status(200).json({
      profile,
    });
  } catch (error) {
    console.error(
      "getUserProfileAndUserBasedUsername error:",
      error
    );

    return res.status(500).json({
      message: "Failed to load user profile",
    });
  }
};
