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

// Support one or more comma-separated frontend origins (e.g. localhost + Vercel)
const rawOrigins =
  process.env.CLIENT_ORIGINS ||
  process.env.CLIENT_ORIGIN ||
  "http://localhost:3000";
const allowedOrigins = rawOrigins
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const isAllowedOrigin = (origin) => {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  return /^https:\/\/carrier-loop-[a-z0-9-]+-codebydhiraj144s-projects\.vercel\.app$/i.test(
    origin
  );
};

const corsOptions = {
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin not allowed by CORS: ${origin}`));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
};

// Fail fast on missing required environment variables before accepting traffic
if (!MONGO_URI) {
  console.error("Missing MONGO_URI in environment variables.");
  process.exit(1);
}

if (!process.env.JWT_SECRET) {
  console.error("Missing JWT_SECRET in environment variables.");
  process.exit(1);
}

// Trust Render's reverse proxy so rate-limiters and req.ip read X-Forwarded-For properly
app.set("trust proxy", 1);

// Security headers, cookies, and credentialed CORS for cross-site Vercel -> Render requests
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);
app.use(cookieParser());
app.use(cors(corsOptions));
app.options("*", cors(corsOptions));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Lightweight health check for Render monitoring and cold-start checks
app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

// Rate-limit authentication and password-reset endpoints against brute-force abuse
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
    "/forgot-password",
    "/reset-password",
  ],
  authLimiter
);

// Block direct public access to uploaded resumes; enforce RBAC via controller endpoints
app.use("/uploads/resumes", (req, res) => {
  return res.status(403).json({
    message:
      "Direct access to resumes is forbidden. Use the authorized resume endpoint.",
  });
});
app.use("/uploads", express.static(uploadsDir));

// Feature routers
app.use(postRoutes);
app.use(userRoutes);
app.use(jobRoutes);
app.use(applicationRoutes);

// Scope message routes under /messages to avoid path collisions
app.use("/messages", messageRoutes);
app.use(notificationRoutes);

// Centralized JSON error handler for CORS, Multer limits, and unexpected errors
app.use((err, req, res, next) => {
  if (err?.message?.startsWith("Origin not allowed by CORS")) {
    return res.status(403).json({ message: err.message });
  }
  if (err?.code === "LIMIT_FILE_SIZE") {
    return res
      .status(400)
      .json({ message: "Uploaded file is too large (max 5 MB)." });
  }
  if (err?.message?.includes("Only PDF, DOC, and DOCX")) {
    return res.status(400).json({ message: err.message });
  }
  const status = err?.status || err?.statusCode || 500;
  return res
    .status(status)
    .json({ message: err?.message || "Internal server error" });
});

// Attach Socket.IO real-time messaging to the shared HTTP server
initChatSocket(server);

// Handle port conflicts and runtime server errors cleanly
server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(
      `Port ${PORT} is already in use. Stop the existing process and retry.`
    );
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

start();import express from "express";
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

// Support one or more comma-separated frontend origins (e.g. localhost + Vercel)
const rawOrigins =
  process.env.CLIENT_ORIGINS ||
  process.env.CLIENT_ORIGIN ||
  "http://localhost:3000";
const allowedOrigins = rawOrigins
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const isAllowedOrigin = (origin) => {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  return /^https:\/\/carrier-loop-[a-z0-9-]+-codebydhiraj144s-projects\.vercel\.app$/i.test(
    origin
  );
};

const corsOptions = {
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin not allowed by CORS: ${origin}`));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
};

// Fail fast on missing required environment variables before accepting traffic
if (!MONGO_URI) {
  console.error("Missing MONGO_URI in environment variables.");
  process.exit(1);
}

if (!process.env.JWT_SECRET) {
  console.error("Missing JWT_SECRET in environment variables.");
  process.exit(1);
}

// Trust Render's reverse proxy so rate-limiters and req.ip read X-Forwarded-For properly
app.set("trust proxy", 1);

// Security headers, cookies, and credentialed CORS for cross-site Vercel -> Render requests
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);
app.use(cookieParser());
app.use(cors(corsOptions));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Lightweight health check for Render monitoring and cold-start checks
app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

// Rate-limit authentication and password-reset endpoints against brute-force abuse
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
    "/forgot-password",
    "/reset-password",
  ],
  authLimiter
);

// Block direct public access to uploaded resumes; enforce RBAC via controller endpoints
app.use("/uploads/resumes", (req, res) => {
  return res.status(403).json({
    message:
      "Direct access to resumes is forbidden. Use the authorized resume endpoint.",
  });
});
app.use("/uploads", express.static(uploadsDir));

// Feature routers
app.use(postRoutes);
app.use(userRoutes);
app.use(jobRoutes);
app.use(applicationRoutes);

// Scope message routes under /messages to avoid path collisions
app.use("/messages", messageRoutes);
app.use(notificationRoutes);

// Centralized JSON error handler for CORS, Multer limits, and unexpected errors
app.use((err, req, res, next) => {
  if (err?.message?.startsWith("Origin not allowed by CORS")) {
    return res.status(403).json({ message: err.message });
  }
  if (err?.code === "LIMIT_FILE_SIZE") {
    return res
      .status(400)
      .json({ message: "Uploaded file is too large (max 5 MB)." });
  }
  if (err?.message?.includes("Only PDF, DOC, and DOCX")) {
    return res.status(400).json({ message: err.message });
  }
  const status = err?.status || err?.statusCode || 500;
  return res
    .status(status)
    .json({ message: err?.message || "Internal server error" });
});

// Attach Socket.IO real-time messaging to the shared HTTP server
initChatSocket(server);

// Handle port conflicts and runtime server errors cleanly
server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(
      `Port ${PORT} is already in use. Stop the existing process and retry.`
    );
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