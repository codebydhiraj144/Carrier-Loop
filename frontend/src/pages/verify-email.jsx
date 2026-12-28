import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:9090"
).replace(/\/+$/, "");

function syncVerifiedLocalUser(serverUser) {
  if (typeof window === "undefined") return "";
  try {
    const raw = localStorage.getItem("user");
    const role = String(localStorage.getItem("role") || "").toLowerCase();
    const parsed = raw ? JSON.parse(raw) : {};
    const merged = {
      ...(parsed && typeof parsed === "object" ? parsed : {}),
      ...(serverUser && typeof serverUser === "object" ? serverUser : {}),
      isVerified: true,
    };
    localStorage.setItem("user", JSON.stringify(merged));
    if (merged.role) {
      localStorage.setItem("role", String(merged.role).toLowerCase());
    }
    return String(merged.role || role || "").toLowerCase();
  } catch (_) {
    return "";
  }
}

export default function VerifyEmailPage() {
  const router = useRouter();
  const attemptedTokenRef = useRef("");
  const [status, setStatus] = useState("loading");
  const [message, setMessage] = useState("Verifying your email...");
  const [nextRoute, setNextRoute] = useState("/dashboard");

  useEffect(() => {
    if (!router.isReady) return;

    const token =
      typeof router.query.token === "string" ? router.query.token.trim() : "";

    if (!token) {
      setStatus("error");
      setMessage("Verification token is missing.");
      return;
    }

    if (attemptedTokenRef.current === token) return;
    attemptedTokenRef.current = token;

    let cancelled = false;

    const verify = async () => {
      try {
        const res = await fetch(`${API_BASE}/verify-email`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ token }),
        });

        const data = await res.json().catch(() => ({}));
        if (cancelled) return;

        if (res.ok) {
          const role = syncVerifiedLocalUser(data.user);
          setNextRoute(
            role === "recruiter" ? "/recruiter/dashboard" : "/dashboard"
          );
          setStatus("success");
          setMessage(data.message || "Email verified successfully.");
        } else {
          setStatus("error");
          setMessage(data.message || "Invalid or expired verification link.");
        }
      } catch {
        if (cancelled) return;
        setStatus("error");
        setMessage("Could not reach the verification server.");
      }
    };

    verify();
    return () => {
      cancelled = true;
    };
  }, [router.isReady, router.query.token]);

  const handleGoToDashboard = () => {
    if (typeof window !== "undefined") {
      window.location.assign(nextRoute);
      return;
    }
    router.push(nextRoute);
  };

  return (
    <main style={{ maxWidth: 480, margin: "80px auto", padding: 24 }}>
      <h1>Email Verification</h1>
      <p
        role={status === "error" ? "alert" : "status"}
        style={{
          color:
            status === "error"
              ? "#b91c1c"
              : status === "success"
              ? "#15803d"
              : "#374151",
        }}
      >
        {message}
      </p>
      {status === "success" && (
        <button type="button" onClick={handleGoToDashboard}>
          Go to Dashboard
        </button>
      )}
      {status === "error" && (
        <button type="button" onClick={() => router.push("/login")}>
          Back to Login
        </button>
      )}
    </main>
  );
}