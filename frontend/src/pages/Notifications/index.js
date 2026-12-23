import React, { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/router";
import { clientServer } from "@/config";
import UserLayout from "@/layout/UserLayout";
import styles from "./index.module.css";

const TABS = ["All", "Unread", "Read"];

function formatTimeAgo(dateString) {
  if (!dateString) return "";
  const diffSec = Math.floor((Date.now() - new Date(dateString).getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export default function NotificationsPage() {
  const router = useRouter();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("All");
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await clientServer.get("/notifications");
      setNotifications(res.data?.notifications || []);
    } catch (err) {
      if (err.response?.status === 401) {
        router.replace("/login");
        return;
      }
      console.error("Failed to load notifications:", err);
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const filteredNotifications = useMemo(() => {
    if (activeTab === "Unread") return notifications.filter((n) => !n.isRead);
    if (activeTab === "Read") return notifications.filter((n) => n.isRead);
    return notifications;
  }, [notifications, activeTab]);

  const handleOpenNotification = async (item) => {
    if (!item.isRead) {
      try {
        await clientServer.patch(`/notifications/${item._id}/read`);
        setNotifications((prev) =>
          prev.map((n) => (n._id === item._id ? { ...n, isRead: true } : n))
        );
      } catch (err) {
        if (err.response?.status === 401) {
          router.replace("/login");
          return;
        }
      }
    }

    if (item.link) {
      router.push(item.link);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;

    setMarkingAll(true);
    try {
      await clientServer.patch("/notifications/read-all");
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch (err) {
      if (err.response?.status === 401) {
        router.replace("/login");
      }
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <UserLayout>
      <div className={styles.container}>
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

        <div className={styles.filterRow}>
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`${styles.filterBtn} ${
                activeTab === tab ? styles.filterBtnActive : ""
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {loading ? (
          <div className={styles.emptyCard}>Loading notifications...</div>
        ) : filteredNotifications.length === 0 ? (
          <div className={styles.emptyCard}>
            No {activeTab.toLowerCase()} notifications right now.
          </div>
        ) : (
          <div className={styles.list}>
            {filteredNotifications.map((item) => (
              <button
                key={item._id}
                type="button"
                onClick={() => handleOpenNotification(item)}
                className={`${styles.card} ${!item.isRead ? styles.unreadCard : ""}`}
              >
                <div className={styles.cardTop}>
                  <span className={styles.cardTitle}>{item.title}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                    {item.createdAt && (
                      <span className={styles.timeText}>
                        {formatTimeAgo(item.createdAt)}
                      </span>
                    )}
                    {!item.isRead && <span className={styles.newTag}>New</span>}
                  </div>
                </div>
                <p className={styles.cardMessage}>{item.message}</p>
              </button>
            ))}
          </div>
        )}
      </div>
    </UserLayout>
  );
}