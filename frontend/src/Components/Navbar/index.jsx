import React, { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/router";
import { useSelector, useDispatch } from "react-redux";
import { reset } from "@/config/redux/reducer/AuthReducer";
import { clientServer } from "@/config";
import styles from "./styles.module.css";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, "");

export default function NavBarComponent() {
  const router = useRouter();
  const dispatch = useDispatch();
  const authState = useSelector((state) => state.auth);
  const [hasToken, setHasToken] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setHasToken(Boolean(localStorage.getItem("token")));
  }, [router.asPath, authState?.loggedIn, authState?.profileFetched]);

  const isAuthenticated = Boolean(
    authState?.profileFetched || authState?.loggedIn || hasToken
  );

  const fetchUnreadCount = useCallback(async () => {
    if (!isAuthenticated) {
      setUnreadCount(0);
      return;
    }
    try {
      const res = await clientServer.get("/notifications");
      const list = Array.isArray(res.data?.notifications)
        ? res.data.notifications
        : [];
      const count =
        typeof res.data?.unreadCount === "number"
          ? res.data.unreadCount
          : list.filter((n) => !n.isRead).length;
      setUnreadCount(count);
    } catch (_) {}
  }, [isAuthenticated]);

  useEffect(() => {
    fetchUnreadCount();
    if (!isAuthenticated) return;

    const onFocus = () => fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 30000);
    window.addEventListener("focus", onFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [isAuthenticated, router.asPath, fetchUnreadCount]);

  const handleLogout = async () => {
    const storedToken =
      typeof window !== "undefined" ? localStorage.getItem("token") : null;

    try {
      await fetch(`${API_BASE_URL}/logout`, {
        method: "POST",
        credentials: "include",
        headers: storedToken ? { Authorization: `Bearer ${storedToken}` } : {},
      });
    } catch (_) {}

    if (typeof window !== "undefined") {
      localStorage.removeItem("token");
      localStorage.removeItem("role");
      localStorage.removeItem("user");
    }
    setHasToken(false);
    setUnreadCount(0);
    dispatch(reset());
    router.replace("/login");
  };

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
                aria-label={
                  unreadCount > 0
                    ? `Notifications (${unreadCount} unread)`
                    : "Notifications"
                }
                title="Notifications"
                onClick={() => router.push("/Notifications")}
                style={{
                  position: "relative",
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
                {unreadCount > 0 && (
                  <span
                    style={{
                      position: "absolute",
                      top: "-2px",
                      right: "-4px",
                      minWidth: "17px",
                      height: "17px",
                      padding: "0 4px",
                      borderRadius: "999px",
                      background: "#dc2626",
                      color: "#ffffff",
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      lineHeight: "17px",
                      textAlign: "center",
                    }}
                  >
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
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