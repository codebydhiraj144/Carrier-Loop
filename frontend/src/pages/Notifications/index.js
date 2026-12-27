import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useRouter } from "next/router";
import { clientServer } from "@/config";
import UserLayout from "@/layout/UserLayout";
import styles from "./index.module.css";

const TABS = ["All", "Unread", "Read"];

// Turn a timestamp into a short label like "5m ago" or "2d ago"
function formatTimeAgo(dateString) {
  if (!dateString) return "";
  const parsed = new Date(dateString);
  if (Number.isNaN(parsed.getTime())) return "";

  const diffSec = Math.floor((Date.now() - parsed.getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

// Allow only relative in-app paths for notification deep links
function getSafeInternalLink(link) {
  if (typeof link !== "string") return "";
  const trimmed = link.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "";
  return trimmed;
}

export default function NotificationsPage() {
  const router = useRouter();

  // Notifications list, loading spinner, active filter tab, and bulk-update state
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("All");
  const [markingAll, setMarkingAll] = useState(false);
  const [openingId, setOpeningId] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");

  const fetchSeqRef = useRef(0);

  // Fetch notifications from the API; redirect to login if the session expired
  const loadNotifications = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await clientServer.get("/notifications");
      if (seq !== fetchSeqRef.current) return;
      setNotifications(
        Array.isArray(res.data?.notifications) ? res.data.notifications : []
      );
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      if (err.response?.status === 401) {
        router.replace("/login");
        return;
      }
      console.error("Failed to load notifications:", err);
      setNotifications([]);
      setErrorMsg(err.response?.data?.message || "Could not load notifications.");
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, [router]);

  // Load notifications once when the page opens
  useEffect(() => {
    loadNotifications();
    return () => {
      fetchSeqRef.current += 1;
    };
  }, [loadNotifications]);

  // Count how many notifications haven't been read yet
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  // Apply the selected tab filter (All, Unread, or Read)
  const filteredNotifications = useMemo(() => {
    if (activeTab === "Unread") return notifications.filter((n) => !n.isRead);
    if (activeTab === "Read") return notifications.filter((n) => n.isRead);
    return notifications;
  }, [notifications, activeTab]);

  // Mark one notification as read, then jump to its linked page if one exists
  const handleOpenNotification = async (item) => {
    const idStr = String(item?._id || "");
    if (!idStr || openingId === idStr) return;

    const safeLink = getSafeInternalLink(item.link);
    setOpeningId(idStr);
    setErrorMsg("");

    try {
      if (!item.isRead) {
        await clientServer.patch(`/notifications/${idStr}/read`);
        setNotifications((prev) =>
          prev.map((n) => (String(n._id) === idStr ? { ...n, isRead: true } : n))
        );
      }

      if (safeLink) {
        router.push(safeLink);
      }
    } catch (err) {
      if (err.response?.status === 401) {
        router.replace("/login");
        return;
      }
      if (safeLink) {
        router.push(safeLink);
        return;
      }
      setErrorMsg(
        err.response?.data?.message || "Could not mark notification as read."
      );
    } finally {
      setOpeningId(null);
    }
  };

  // Mark every notification as read in one request
  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return;

    setMarkingAll(true);
    setErrorMsg("");
    try {
      await clientServer.patch("/notifications/read-all");
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch (err) {
      if (err.response?.status === 401) {
        router.replace("/login");
        return;
      }
      setErrorMsg(
        err.response?.data?.message || "Could not mark all notifications as read."
      );
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <UserLayout>
      <div className={styles.container}>
        {/* Page title, unread badge, and actions */}
        <div className={styles.header}>
          <div>
            <span className={styles.badge}>Activity Center</span>
            <h1 className={styles.title}>Notifications</h1>
            <p className={styles.subtitle}>
              Stay updated on likes, comments, connections, and job applications.
            </p>
          </div>

          <div className={styles.headerRight}>
            <span className={styles.countPill}>{unreadCount} Unread</span>
            <button
              type="button"
              disabled={loading}
              onClick={loadNotifications}
              className={styles.filterBtn}
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAllRead}
                className={styles.markAllBtn}
              >
                {markingAll ? "Updating..." : "Mark all as read"}
              </button>
            )}
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            style={{
              background: "#fef2f2",
              border: "1px solid #fecaca",
              color: "#b91c1c",
              borderRadius: "10px",
              padding: "10px 14px",
              marginBottom: "12px",
              fontSize: "0.88rem",
              fontWeight: 600,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={() => setErrorMsg("")}
              style={{
                background: "none",
                border: "none",
                color: "#b91c1c",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              ✕
            </button>
          </div>
        )}

        {/* Filter tabs: All / Unread / Read */}
        <div className={styles.filterRow} role="group" aria-label="Filter notifications">
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              aria-pressed={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={`${styles.filterBtn} ${
                activeTab === tab ? styles.filterBtnActive : ""
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Loading, empty, or clickable notification cards */}
        {loading ? (
          <div className={styles.emptyCard}>Loading notifications...</div>
        ) : filteredNotifications.length === 0 ? (
          <div className={styles.emptyCard}>
            No {activeTab.toLowerCase()} notifications right now.
          </div>
        ) : (
          <div className={styles.list}>
            {filteredNotifications.map((item) => {
              const idStr = String(item._id);
              const isOpening = openingId === idStr;

              return (
                <button
                  key={item._id}
                  type="button"
                  disabled={isOpening}
                  onClick={() => handleOpenNotification(item)}
                  className={`${styles.card} ${
                    !item.isRead ? styles.unreadCard : ""
                  }`}
                >
                  <div className={styles.cardTop}>
                    <span className={styles.cardTitle}>{item.title}</span>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.45rem",
                      }}
                    >
                      {item.createdAt && (
                        <span className={styles.timeText}>
                          {formatTimeAgo(item.createdAt)}
                        </span>
                      )}
                      {/* Highlight unread items with a "New" tag */}
                      {!item.isRead && <span className={styles.newTag}>New</span>}
                    </div>
                  </div>
                  <p className={styles.cardMessage}>{item.message}</p>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </UserLayout>
  );
}