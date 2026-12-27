import React, { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { useSelector, useDispatch } from "react-redux";
import { reset } from "@/config/redux/reducer/AuthReducer";
import styles from "./styles.module.css";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, "");

export default function NavBarComponent() {
  const router = useRouter();
  const dispatch = useDispatch();
  const authState = useSelector((state) => state.auth);
  const [hasToken, setHasToken] = useState(false);

  // Sync token presence after hydration/route changes to avoid SSR/client mismatch
  useEffect(() => {
    if (typeof window === "undefined") return;
    setHasToken(Boolean(localStorage.getItem("token")));
  }, [router.asPath, authState?.loggedIn, authState?.profileFetched]);

  const isAuthenticated = Boolean(
    authState?.profileFetched || authState?.loggedIn || hasToken
  );

  // Revoke server session/cookie first, then clear client state before redirecting
  const handleLogout = async () => {
    const storedToken =
      typeof window !== "undefined" ? localStorage.getItem("token") : null;

    try {
      await fetch(`${API_BASE_URL}/logout`, {
        method: "POST",
        credentials: "include",
        headers: storedToken ? { Authorization: `Bearer ${storedToken}` } : {},
      });
    } catch (_) {
      // Proceed with local cleanup even if the network request fails
    }

    if (typeof window !== "undefined") {
      localStorage.removeItem("token");
      localStorage.removeItem("role");
      localStorage.removeItem("user");
    }
    setHasToken(false);
    dispatch(reset());
    router.replace("/login");
  };

  // Route authenticated users to their role-specific home workspace
  const handleLogoClick = () => {
    if (isAuthenticated) {
      const storedRole =
        typeof window !== "undefined" ? localStorage.getItem("role") : "";
      const role = String(authState?.role || storedRole || "").toLowerCase();
      router.push(role === "recruiter" ? "/recruiter/dashboard" : "/dashboard");
    } else {
      router.push("/");
    }
  };

  return (
    <header className={styles.container}>
      <nav className={styles.navbar} aria-label="Primary navigation">
        <button
          type="button"
          onClick={handleLogoClick}
          style={{
            background: "transparent",
            border: "none",
            padding: 0,
            cursor: "pointer",
            fontSize: "1.5rem",
            fontWeight: 700,
            color: "inherit",
          }}
        >
          CareerLoop
        </button>

        <div className={styles.navbarOptionContainer}>
          {isAuthenticated ? (
            <div style={{ display: "flex", gap: "1.2rem", alignItems: "center" }}>
              <button
                type="button"
                aria-label="Notifications"
                title="Notifications"
                onClick={() => router.push("/Notifications")}
                style={{
                  background: "transparent",
                  border: "none",
                  padding: "4px",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color:
                    router.pathname === "/Notifications" ? "#0a66c2" : "#1e293b",
                }}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
              </button>

              <button
                type="button"
                onClick={() => router.push("/profile")}
                style={{
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  fontWeight: "bold",
                  cursor: "pointer",
                  color: "inherit",
                }}
              >
                Profile
              </button>

              <button
                type="button"
                onClick={handleLogout}
                style={{
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  fontWeight: "bold",
                  cursor: "pointer",
                  color: "#d9534f",
                }}
              >
                Logout
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => router.push("/login")}
              className={styles.buttonJoin}
            >
              Be a part
            </button>
          )}
        </div>
      </nav>
    </header>
  );
}