import axios from "axios";

const RAW_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:9090"
).trim();

const markdownMatch = RAW_BASE_URL.match(/\[[^\]]*\]\(([^)]+)\)/);
const extractedUrl = markdownMatch ? markdownMatch[1] : RAW_BASE_URL;
const cleanedUrl = extractedUrl
  .replace(/[[\]()'"`]/g, "")
  .replace(/\/+$/, "");

const isLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(cleanedUrl);

export const BASE_URL = /^https?:\/\//i.test(cleanedUrl)
  ? cleanedUrl
  : `${isLocalHost ? "http" : "https"}://${cleanedUrl}`;

export const buildAssetUrl = (value, fallback = "/images/default.jpg") => {
  const raw = String(value || "").trim();
  if (!raw || raw === "default.jpg") return fallback;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) return `${BASE_URL}${raw}`;
  return `${BASE_URL}/uploads/${raw}`;
};

// Send httpOnly cookies alongside Bearer tokens so cross-site/cookie auth both work
export const clientServer = axios.create({
  baseURL: BASE_URL,
  withCredentials: true,
});

const AUTH_PATHS = [
  "/login",
  "/register",
  "/google-login",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
];

let lastUnauthorizedDispatch = 0;
const UNAUTHORIZED_COOLDOWN_MS = 1000;

const isAuthEndpoint = (url = "") => {
  try {
    const pathname = new URL(url, BASE_URL).pathname;
    return AUTH_PATHS.some(
      (path) => pathname === path || pathname.endsWith(path)
    );
  } catch {
    return AUTH_PATHS.some((path) => url.includes(path));
  }
};

// Attach the stored JWT on client requests and let FormData set its own boundary
clientServer.interceptors.request.use((config) => {
  if (typeof FormData !== "undefined" && config.data instanceof FormData) {
    if (config.headers) {
      delete config.headers["Content-Type"];
      delete config.headers["content-type"];
    }
  }

  if (typeof window !== "undefined") {
    try {
      const token = localStorage.getItem("token");
      if (token && !config.headers?.Authorization) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch (_) {}
  }
  return config;
});

// Clear stale client session state on 401 and notify app shells (deduped)
clientServer.interceptors.response.use(
  (response) => response,
  (error) => {
    const requestUrl = String(error?.config?.url || "");
    const isAuthRequest = isAuthEndpoint(requestUrl);

    if (
      error?.response?.status === 401 &&
      !isAuthRequest &&
      typeof window !== "undefined"
    ) {
      try {
        localStorage.removeItem("token");
        localStorage.removeItem("role");
        localStorage.removeItem("user");
      } catch (_) {}

      const now = Date.now();
      if (now - lastUnauthorizedDispatch > UNAUTHORIZED_COOLDOWN_MS) {
        lastUnauthorizedDispatch = now;
        window.dispatchEvent(new Event("auth:unauthorized"));
      }
    }
    return Promise.reject(error);
  }
);