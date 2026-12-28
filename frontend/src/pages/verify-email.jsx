
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:9090"
).replace(/\/+$/, "");

// Update the verified user in localStorage
function syncVerifiedLocalUser(serverUser) {
  if (typeof window === "undefined") return "";

  try {
    const raw = localStorage.getItem("user");
    const role = String(
      localStorage.getItem("role") || ""
    ).toLowerCase();

    const parsed = raw ? JSON.parse(raw) : {};

    const merged = {
      ...(parsed && typeof parsed === "object" ? parsed : {}),
      ...(serverUser && typeof serverUser === "object"
        ? serverUser
        : {}),
      isVerified: true,
    };

    localStorage.setItem("user", JSON.stringify(merged));

    if (merged.role) {
      localStorage.setItem(
        "role",
        String(merged.role).toLowerCase()
      );
    }

    return String(
      merged.role || role || ""
    ).toLowerCase();
  } catch (error) {
    console.error("Local user sync failed:", error);
    return "";
  }
}

export default function VerifyEmailPage() {
  const router = useRouter();

  const attemptedTokenRef = useRef("");
  const [status, setStatus] = useState("loading");
  const [message, setMessage] = useState(
    "Verifying your email..."
  );
  const [nextRoute, setNextRoute] = useState("/dashboard");

  useEffect(() => {
    if (!router.isReady) return;

    // Extract token from URL
    const queryToken = router.query.token;

    const token =
      typeof queryToken === "string"
        ? queryToken.trim()
        : "";

    if (!token) {
      setStatus("error");
      setMessage(
        "Verification token is missing. Please request a new verification email."
      );
      return;
    }

    // Prevent duplicate verification requests
    if (attemptedTokenRef.current === token) return;

    attemptedTokenRef.current = token;

    let cancelled = false;

    const verifyEmail = async () => {
      try {
        setStatus("loading");
        setMessage("Verifying your email...");

        console.log("Email verification started");
        console.log("Token exists:", Boolean(token));
        console.log("Token length:", token.length);
        console.log("API URL:", API_BASE);

        const response = await fetch(
          `${API_BASE}/verify-email`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            credentials: "include",
            cache: "no-store",
            body: JSON.stringify({ token }),
          }
        );

        const data = await response.json().catch(() => ({}));

        if (cancelled) return;

        console.log(
          "Verification response status:",
          response.status
        );

        console.log(
          "Verification response message:",
          data.message
        );

        if (!response.ok) {
          setStatus("error");

          setMessage(
            data.message ||
              "Invalid or expired verification link. Please request a new link."
          );

          return;
        }

        // Sync verified user information
        const role = syncVerifiedLocalUser(data.user);

        // Redirect based on user role
        const destination =
          role === "recruiter"
            ? "/recruiter/dashboard"
            : "/dashboard";

        setNextRoute(destination);

        setStatus("success");

        setMessage(
          data.message || "Your email has been verified successfully!"
        );
      } catch (error) {
        if (cancelled) return;

        console.error("Email verification error:", error);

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
        <h1 style={{ fontSize: "26px", marginBottom: "16px" }}>
          Email Verification
        </h1>

        {status === "loading" && (
          <div style={{ marginBottom: "20px" }}>
            <p style={{ color: "#374151" }}>
              Verifying your email address...
            </p>
          </div>
        )}

        {status === "success" && (
          <div style={{ marginBottom: "20px" }}>
            <div style={{ fontSize: "48px" }}>✓</div>

            <p
              style={{
                color: "#15803d",
                fontSize: "16px",
                fontWeight: "600",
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
                marginTop: "12px",
              }}
            >
              Go to Dashboard
            </button>
          </div>
        )}

        {status === "error" && (
          <div style={{ marginBottom: "20px" }}>
            <div style={{ fontSize: "48px" }}>!</div>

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
    </main>
  );
}
