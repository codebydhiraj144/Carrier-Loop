import axios from "axios";

const RAW_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:9090"
).trim();

const markdownMatch = RAW_BASE_URL.match(/\[[^\]]*\]\(([^)]+)\)/);
const extractedUrl = markdownMatch ? markdownMatch[1] : RAW_BASE_URL;
const cleanedUrl = extractedUrl
  .replace(/[[\]()'"`]/g, "")
  .replace(/\/+$/, "");

export const BASE_URL = /^https?:\/\//i.test(cleanedUrl)
  ? cleanedUrl
  : `https://${cleanedUrl}`;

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

// Attach the stored JWT on client requests (SSR-safe check for window)
clientServer.interceptors.request.use((config) => {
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

// Clear stale client session state on 401 and notify app shells to redirect/reset Redux
clientServer.interceptors.response.use(
  (response) => response,
  (error) => {
    const requestUrl = String(error?.config?.url || "");
    const isAuthRequest = AUTH_PATHS.some((path) => requestUrl.includes(path));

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
      window.dispatchEvent(new Event("auth:unauthorized"));
    }
    return Promise.reject(error);
  }
);