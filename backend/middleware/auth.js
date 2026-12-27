import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/user.model.js";

/**
 * Verifies the incoming JWT (from an httpOnly cookie or Authorization Bearer header),
 * confirms the account is still active, and checks tokenVersion to support instant
 * session revocation on logout or password reset.
 */
export const requireAuth = async (req, res, next) => {
  try {
    // Fail explicitly if JWT_SECRET is missing instead of returning a misleading 401
    if (!process.env.JWT_SECRET) {
      return res
        .status(500)
        .json({ message: "Server authentication configuration error." });
    }

    // Extract token from the httpOnly cookie first, falling back to the Bearer header
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : null;
    const token = req.cookies?.token || bearerToken;

    if (!token) {
      return res.status(401).json({ message: "Authentication required." });
    }

    // Verify token signature and expiration
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      return res.status(401).json({ message: "Invalid or expired token." });
    }

    const userId = decoded?.id || decoded?._id || decoded?.userId;
    if (!userId || !mongoose.isValidObjectId(userId)) {
      return res.status(401).json({ message: "Invalid authentication token." });
    }

    // Fetch current user state without exposing the password hash
    const user = await User.findById(userId).select("-password");

    if (!user || user.active === false) {
      return res
        .status(401)
        .json({ message: "Account not found or inactive." });
    }

    // Invalidate tokens issued before the most recent logout or password reset
    if ((user.tokenVersion ?? 0) !== (decoded.tokenVersion ?? 0)) {
      return res
        .status(401)
        .json({ message: "Session expired. Please log in again." });
    }

    req.user = user;
    return next();
  } catch (err) {
    console.error("requireAuth error:", err);
    return res
      .status(500)
      .json({ message: "Authentication check failed." });
  }
};

/**
 * Role-based access control (RBAC) middleware.
 * Must be placed after requireAuth so req.user is populated.
 */
export const requireRole = (...roles) => {
  // Normalize allowed roles once for case-insensitive matching
  const allowedRoles = new Set(roles.map((r) => String(r).toLowerCase()));

  return (req, res, next) => {
    const userRole = String(req.user?.role || "").toLowerCase();

    if (!req.user || !allowedRoles.has(userRole)) {
      return res
        .status(403)
        .json({ message: "Forbidden: insufficient permissions." });
    }

    return next();
  };
};

/**
 * Option 1 soft-gate helper: allows login and browsing, blocks high-trust writes
 * until the user verifies their email (or signs in via verified Google OAuth).
 */
export const requireVerifiedEmail = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: "Authentication required." });
  }

  if (!req.user.isVerified) {
    return res.status(403).json({
      code: "EMAIL_NOT_VERIFIED",
      message: "Please verify your email address to continue.",
    });
  }

  return next();
};