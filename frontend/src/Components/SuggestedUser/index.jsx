import React, { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/router";
import { clientServer, BASE_URL } from "@/config";
import styles from "./styles.module.css";

const DEFAULT_AVATAR =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Ccircle cx='32' cy='32' r='32' fill='%23e2e8f0'/%3E%3Ccircle cx='32' cy='24' r='11' fill='%2394a3b8'/%3E%3Cpath d='M12 55c3.5-10 11.5-15 20-15s16.5 5 20 15' fill='%2394a3b8'/%3E%3C/svg%3E";

const getEntityId = (item) => {
  if (!item) return "";
  const userObj = item.userId && typeof item.userId === "object" ? item.userId : item;
  return String(userObj?._id || userObj?.id || item?.userId || item?._id || "");
};

const getCurrentUserId = () => {
  if (typeof window === "undefined") return "";
  try {
    const rawUser = localStorage.getItem("user");
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      const id = parsed?._id || parsed?.id || parsed?.userId;
      if (id) return String(id);
    }
  } catch {
    // Ignore malformed JSON in localStorage
  }

  const token = localStorage.getItem("token");
  if (!token) return "";
  const parts = token.split(".");
  if (parts.length !== 3) return "";
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    return String(payload?.id || payload?._id || payload?.userId || "");
  } catch {
    return "";
  }
};

// Normalize stored avatar filenames/paths and fall back to inline SVG on empty values
const buildAvatarUrl = (raw) => {
  if (!raw) return DEFAULT_AVATAR;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === "default.jpg" || trimmed === "/default.jpg") {
    return DEFAULT_AVATAR;
  }
  if (/^(https?:\/\/|data:|blob:)/i.test(trimmed)) return trimmed;
  const cleaned = trimmed
    .replace(/\\/g, "/")
    .replace(/^\/?uploads\//i, "")
    .replace(/^\/+/, "");
  return `${String(BASE_URL || "http://localhost:9090").replace(/\/+$/, "")}/uploads/${cleaned}`;
};

export default function SuggestedUser() {
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pendingIds, setPendingIds] = useState(() => new Set());
  const [feedbackError, setFeedbackError] = useState("");
  const router = useRouter();

  const fetchSuggestions = useCallback(async () => {
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
    if (!token) {
      setLoading(false);
      return;
    }

    try {
      const [usersRes, sentRes, incomingRes] = await Promise.all([
        clientServer.get("/user/get_all_users"),
        clientServer.get("/user/getConnectionRequests").catch(() => ({ data: [] })),
        clientServer.get("/user/user_connection_request").catch(() => ({ data: [] })),
      ]);

      const rawUsers = usersRes.data;
      const userList = Array.isArray(rawUsers)
        ? rawUsers
        : rawUsers?.users || rawUsers?.profiles || rawUsers?.suggestions || [];

      const sentData = sentRes.data;
      const sentRequests = Array.isArray(sentData)
        ? sentData
        : Array.isArray(sentData?.connections)
          ? sentData.connections
          : [];

      const incomingData = incomingRes.data;
      const incomingRequests = Array.isArray(incomingData)
        ? incomingData
        : Array.isArray(incomingData?.connections)
          ? incomingData.connections
          : [];

      const excludedIds = new Set();
      const currentUserId = getCurrentUserId();
      if (currentUserId) {
        excludedIds.add(currentUserId);
      }

      sentRequests.forEach((req) => {
        const connId = req?.connectionId?._id || req?.connectionId?.id || req?.connectionId;
        if (connId) excludedIds.add(String(connId));
      });

      incomingRequests.forEach((req) => {
        const senderId = req?.userId?._id || req?.userId?.id || req?.userId;
        if (senderId) excludedIds.add(String(senderId));
      });

      const seenIds = new Set();
      const filteredUsers = userList.filter((user) => {
        const uId = getEntityId(user);
        if (!uId || excludedIds.has(uId) || seenIds.has(uId)) return false;
        seenIds.add(uId);
        return true;
      });

      setSuggestions(filteredUsers.slice(0, 5));
    } catch (err) {
      console.error("Failed to load suggestions", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSuggestions();
  }, [fetchSuggestions]);

  // Optimistically remove the candidate; roll back on any failed request
  const handleConnect = async (userItem) => {
    const targetUserId = getEntityId(userItem);
    if (!targetUserId) {
      setFeedbackError("Invalid user ID.");
      return;
    }

    if (pendingIds.has(targetUserId)) return;

    setFeedbackError("");
    setPendingIds((prev) => {
      const next = new Set(prev);
      next.add(targetUserId);
      return next;
    });

    const previousSuggestions = suggestions;
    setSuggestions((prev) =>
      prev.filter((item) => getEntityId(item) !== targetUserId)
    );

    try {
      await clientServer.post("/user/send_connection_request", {
        connectionId: targetUserId,
        receiverId: targetUserId,
      });
    } catch (err) {
      setSuggestions(previousSuggestions);
      setFeedbackError(
        err?.response?.data?.message || "Could not send connection request."
      );
      console.error("Connection request failed:", err?.response?.data?.message || err.message);
    } finally {
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.delete(targetUserId);
        return next;
      });
    }
  };

  const openProfile = (username) => {
    const cleanUsername = String(username || "").trim();
    if (cleanUsername) {
      router.push(`/view_profile/${cleanUsername}`);
    }
  };

  if (loading) return null;

  return (
    <div className={styles.widgetCard}>
      <h4 className={styles.widgetTitle}>People You May Know</h4>

      {feedbackError ? (
        <p
          role="alert"
          style={{ color: "#b91c1c", fontSize: "0.8rem", margin: "0 0 8px" }}
        >
          {feedbackError}
        </p>
      ) : null}

      {suggestions.length === 0 ? (
        <p
          style={{
            color: "#777",
            fontSize: "0.85rem",
            textAlign: "center",
            padding: "10px 0",
          }}
        >
          No new suggestions right now. Check back later!
        </p>
      ) : (
        <div className={styles.userList}>
          {suggestions.map((user) => {
            const userObj = user?.userId && typeof user.userId === "object" ? user.userId : user;
            const userId = getEntityId(user);
            const rawAvatar = userObj.profilepicture || userObj.profilePicture;
            const avatar = buildAvatarUrl(rawAvatar);
            const userHeadline =
              userObj.headline || userObj.bio || `@${userObj.username || "user"}`;
            const isPending = pendingIds.has(userId);

            return (
              <div key={userId} className={styles.userRow}>
                <button
                  type="button"
                  onClick={() => openProfile(userObj.username)}
                  aria-label={`View ${userObj.name || "user"} profile`}
                  style={{
                    background: "transparent",
                    border: "none",
                    padding: 0,
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  <img
                    src={avatar}
                    alt={userObj.name || "User"}
                    className={styles.avatar}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_AVATAR;
                    }}
                  />
                </button>

                <div className={styles.userInfo}>
                  <button
                    type="button"
                    className={styles.userName}
                    onClick={() => openProfile(userObj.username)}
                    style={{
                      background: "transparent",
                      border: "none",
                      padding: 0,
                      textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    {userObj.name || "User"}
                  </button>
                  <span className={styles.userHeadline} title={userHeadline}>
                    {userHeadline}
                  </span>
                </div>

                <button
                  type="button"
                  className={styles.connectBtn}
                  disabled={isPending}
                  onClick={() => handleConnect(user)}
                >
                  {isPending ? "Sending..." : "+ Connect"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}