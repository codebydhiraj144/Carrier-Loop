import express from "express";
import http from "http";
import cors from "cors";
import mongoose from "mongoose";
import path from "path";
import { fileURLToPath } from "url";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import "dotenv/config";
import postRoutes from "./routes/post.routes.js";
import userRoutes from "./routes/user.routes.js";
import jobRoutes from "./routes/job.routes.js";
import applicationRoutes from "./routes/application.routes.js";
import messageRoutes from "./routes/message.routes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import { initChatSocket } from "./socket/chatSocket.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.join(__dirname, "uploads");

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 9090;
const MONGO_URI = process.env.MONGO_URI;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:3000";

// Fail fast on missing required environment variables
if (!MONGO_URI) {
  console.error("Missing MONGO_URI in environment variables.");
  process.exit(1);
}

if (!process.env.JWT_SECRET) {
  console.error("Missing JWT_SECRET in environment variables.");
  process.exit(1);
}

// Security headers & cookie/CORS setup
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);
app.use(cookieParser());
app.use(
  cors({
    origin: CLIENT_ORIGIN,
    credentials: true,
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Rate-limit login, registration, Google OAuth, and email OTP / reset endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many auth requests. Try again in 15 minutes." },
});
app.use(
  [
    "/login",
    "/register",
    "/google-login",
    "/send-verification-code",
    "/verify-email",
    "/forgot-password",
    "/reset-password",
    "/auth/demo",
  ],
  authLimiter
);

// Serve uploaded avatars, covers, and resumes
app.use("/uploads", express.static(uploadsDir));

// Feature routers
app.use(postRoutes);
app.use(userRoutes);
app.use(jobRoutes);
app.use(applicationRoutes);

// Mount messageRoutes under /messages to avoid route collisions with other routers
app.use("/messages", messageRoutes);
app.use(notificationRoutes);

// Return JSON errors (including Multer file-type/size rejections) instead of HTML
app.use((err, req, res, next) => {
  if (err?.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ message: "Uploaded file is too large (max 5 MB)." });
  }
  if (err?.message?.includes("Only PDF, DOC, and DOCX")) {
    return res.status(400).json({ message: err.message });
  }
  const status = err?.status || err?.statusCode || 500;
  return res.status(status).json({ message: err?.message || "Internal server error" });
});

// Initialize Socket.IO chat server
initChatSocket(server);

// Handle bind/runtime server errors cleanly
server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use. Stop the existing process and retry.`);
  } else {
    console.error("HTTP server error:", err.message);
  }
  process.exit(1);
});

const start = async () => {
  try {
    await mongoose.connect(MONGO_URI);
    console.log("Connected to MongoDB");

    server.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  } catch (err) {
    console.error("Failed to start server:", err.message);
    process.exit(1);
  }
};

start();