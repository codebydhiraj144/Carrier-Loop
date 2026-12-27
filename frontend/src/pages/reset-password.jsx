import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import UserLayout from "@/layout/UserLayout";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:9090"
).replace(/\/+$/, "");

export default function ResetPasswordPage() {
  const router = useRouter();
  const token =
    typeof router.query.token === "string" ? router.query.token.trim() : "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (!router.isReady) return;
    if (!token) {
      setError("Reset token is missing. Request a new reset link.");
    } else {
      setError("");
    }
  }, [router.isReady, token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError("");
    setSuccess("");

    if (!token) {
      setError("Reset token is missing. Request a new reset link.");
      return;
    }
    if (newPassword.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ token, newPassword }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.message || "Invalid or expired reset link.");
        return;
      }

      setSuccess(data.message || "Password reset successful. Please log in.");
      setNewPassword("");
      setConfirmPassword("");
    } catch (_) {
      setError("Could not reach the server. Try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <UserLayout>
      <main style={{ maxWidth: 440, margin: "80px auto", padding: 24 }}>
        <h1 style={{ marginBottom: 16 }}>Set New Password</h1>

        {error && (
          <p role="alert" style={{ color: "red", marginBottom: 12 }}>
            {error}
          </p>
        )}
        {success && (
          <p role="status" style={{ color: "green", marginBottom: 12 }}>
            {success}
          </p>
        )}

        {!success ? (
          <form
            onSubmit={handleSubmit}
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            <input
              type="password"
              autoComplete="new-password"
              placeholder="New password (min 6 characters)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              style={{ padding: 10, borderRadius: 6, border: "1px solid #ccc" }}
            />
            <input
              type="password"
              autoComplete="new-password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              style={{ padding: 10, borderRadius: 6, border: "1px solid #ccc" }}
            />
            <button
              type="submit"
              disabled={loading || !token}
              style={{
                padding: "10px 16px",
                borderRadius: 6,
                border: "none",
                background: "#0a66c2",
                color: "#fff",
                fontWeight: 600,
                cursor: loading || !token ? "not-allowed" : "pointer",
                opacity: loading || !token ? 0.65 : 1,
              }}
            >
              {loading ? "Updating..." : "Reset Password"}
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => router.push("/login")}
            style={{
              padding: "10px 16px",
              borderRadius: 6,
              border: "none",
              background: "#0a66c2",
              color: "#fff",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Back to Sign In
          </button>
        )}
      </main>
    </UserLayout>
  );
}