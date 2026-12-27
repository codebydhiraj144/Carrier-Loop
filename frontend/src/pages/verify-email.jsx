import { useEffect, useState } from "react";
import { useRouter } from "next/router";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:9090";

export default function VerifyEmailPage() {
  const router = useRouter();
  const [status, setStatus] = useState("loading"); // loading | success | error
  const [message, setMessage] = useState("Verifying your email...");

  useEffect(() => {
    if (!router.isReady) return;

    const token =
      typeof router.query.token === "string" ? router.query.token : "";

    if (!token) {
      setStatus("error");
      setMessage("Verification token is missing.");
      return;
    }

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
          setStatus("success");
          setMessage(data.message || "Email verified successfully.");
        } else {
          setStatus("error");
          setMessage(data.message || "Invalid or expired verification link.");
        }
      } catch {
        if (!cancelled) {
          setStatus("error");
          setMessage("Could not reach the verification server.");
        }
      }
    };

    verify();

    return () => {
      cancelled = true;
    };
  }, [router.isReady, router.query.token]);

  return (
    <main style={{ maxWidth: 480, margin: "80px auto", padding: 24 }}>
      <h1>Email Verification</h1>
      <p>{message}</p>
      {status === "success" && (
        <button type="button" onClick={() => router.push("/dashboard")}>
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