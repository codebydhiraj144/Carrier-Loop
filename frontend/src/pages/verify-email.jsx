
import { useEffect, useState } from "react";
import { useRouter } from "next/router";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:9090"
).replace(/\/+$/, "");

// Update the verified user in localStorage
function syncVerifiedLocalUser(serverUser) {
  if (typeof window === "undefined") return "";

  try {
    const rawUser = localStorage.getItem("user");
    const storedRole = localStorage.getItem("role") || "";

    let existingUser = {};

    try {
      existingUser = rawUser ? JSON.parse(rawUser) : {};
    } catch {
      existingUser = {};
    }

    const mergedUser = {
      ...(existingUser && typeof existingUser === "object"
        ? existingUser
        : {}),
      ...(serverUser && typeof serverUser === "object"
        ? serverUser
        : {}),
      isVerified: true,
    };

    localStorage.setItem("user", JSON.stringify(mergedUser));

    const role = String(
      mergedUser.role || storedRole || "student"
    ).toLowerCase();

    localStorage.setItem("role", role);

    return role;
  } catch (error) {
    console.error("Local user sync failed:", error);
    return "";
  }
}

export default function VerifyEmailPage() {
  const router = useRouter();

  const [status, setStatus] = useState("loading");
  const [message, setMessage] = useState(
    "Verifying your email address..."
  );
  const [nextRoute, setNextRoute] = useState("/dashboard");

  useEffect(() => {
    if (!router.isReady) return;

    const queryToken = router.query.token;

    const token =
      typeof queryToken === "string"
        ? queryToken.trim()
        : Array.isArray(queryToken) && queryToken.length === 1
          ? queryToken[0].trim()
          : "";

    if (!token) {
      setStatus("error");
      setMessage(
        "Verification token is missing. Please request a new verification email."
      );
      return;
    }

    let cancelled = false;

    const verifyEmail = async () => {
      setStatus("loading");
      setMessage("Verifying your email address...");

      try {
        if (!API_BASE || API_BASE.includes("localhost")) {
          console.warn(
            "Check NEXT_PUBLIC_API_URL. Current API:",
            API_BASE
          );
        }

        console.log("Email verification started");
        console.log("Token received:", Boolean(token));
        console.log("Token length:", token.length);
        console.log("API endpoint:", `${API_BASE}/verify-email`);

        const response = await fetch(
          `${API_BASE}/verify-email`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            credentials: "include",
            cache: "no-store",
            body: JSON.stringify({
              token,
            }),
          }
        );

        const data = await response.json().catch(() => ({}));

        console.log("Verification HTTP status:", response.status);
        console.log("Verification message:", data.message);

        if (cancelled) return;

        if (!response.ok) {
          setStatus("error");
          setMessage(
            data.message ||
              "Invalid or expired verification link. Please request a new verification email."
          );
          return;
        }

        const role = syncVerifiedLocalUser(data.user);

        const destination =
          role === "recruiter"
            ? "/recruiter/dashboard"
            : "/dashboard";

        setNextRoute(destination);
        setStatus("success");

        setMessage(
          data.message ||
            "Your email has been verified successfully!"
        );
      } catch (error) {
        console.error("Email verification failed:", error);

        if (cancelled) return;

        setStatus("error");
        setMessage(
          "Unable to connect to the verification server. Please check your internet connection and try again."
        );
      }
    };

    verifyEmail();

    return () => {
      cancelled = true;
    };
  }, [router.isReady, router.query.token]);

  const handleGoToDashboard = () => {
    window.location.assign(nextRoute);
  };

  const handleLogin = () => {
    router.push("/login");
  };

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
        background: "#f8fafc",
        fontFamily: "Arial, sans-serif",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "440px",
          background: "#ffffff",
          padding: "32px 24px",
          borderRadius: "16px",
          boxShadow: "0 8px 30px rgba(0,0,0,0.08)",
          textAlign: "center",
          boxSizing: "border-box",
        }}
      >
        <h1
          style={{
            fontSize: "26px",
            marginBottom: "16px",
            color: "#111827",
          }}
        >
          Email Verification
        </h1>

        {status === "loading" && (
          <div>
            <div
              style={{
                width: "36px",
                height: "36px",
                border: "4px solid #e5e7eb",
                borderTopColor: "#2563eb",
                borderRadius: "50%",
                margin: "20px auto",
                animation: "spin 1s linear infinite",
              }}
            />

            <p style={{ color: "#374151" }}>
              {message}
            </p>
          </div>
        )}

        {status === "success" && (
          <div>
            <div
              style={{
                fontSize: "52px",
                color: "#15803d",
                marginBottom: "12px",
              }}
            >
              ✓
            </div>

            <p
              style={{
                color: "#15803d",
                fontSize: "16px",
                fontWeight: "600",
                lineHeight: "1.6",
              }}
            >
              {message}
            </p>

            <button
              type="button"
              onClick={handleGoToDashboard}
              style={{
                width: "100%",
                padding: "14px",
                border: "none",
                borderRadius: "8px",
                background: "#2563eb",
                color: "#ffffff",
                fontSize: "16px",
                fontWeight: "600",
                cursor: "pointer",
                marginTop: "16px",
              }}
            >
              Go to Dashboard
            </button>
          </div>
        )}

        {status === "error" && (
          <div>
            <div
              style={{
                fontSize: "48px",
                color: "#dc2626",
                marginBottom: "12px",
              }}
            >
              !
            </div>

            <p
              role="alert"
              style={{
                color: "#b91c1c",
                fontSize: "15px",
                lineHeight: "1.6",
              }}
            >
              {message}
            </p>

            <button
              type="button"
              onClick={handleLogin}
              style={{
                width: "100%",
                padding: "14px",
                border: "none",
                borderRadius: "8px",
                background: "#2563eb",
                color: "#ffffff",
                fontSize: "16px",
                fontWeight: "600",
                cursor: "pointer",
                marginTop: "12px",
              }}
            >
              Back to Login
            </button>
          </div>
        )}
      </div>

      <style jsx>{`
        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }
      `}</style>
    </main>
  );
}
