import React, { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { io } from "socket.io-client";
import { clientServer, BASE_URL } from "@/config";
import UserLayout from "@/layout/UserLayout";
import styles from "./message.module.css";

const API_BASE = String(BASE_URL || "http://localhost:9090").replace(/\/+$/, "");
const LAST_CHAT_KEY = "careerloop_active_chat_userId";

// Turn a timestamp into a short clock string like "6:24 PM"
const formatMessageTime = (dateValue) => {
  if (!dateValue) return "";
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

// Build a full image URL for profile pictures (or return "" so we show initials)
const getAvatarSrc = (profilepicture) => {
  if (!profilepicture || profilepicture === "default.jpg") return "";
  const raw = String(profilepicture).trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  const clean = raw.replace(/\\/g, "/").replace(/^\/+/, "");
  return clean.startsWith("uploads/")
    ? `${API_BASE}/${encodeURI(clean)}`
    : `${API_BASE}/uploads/${encodeURI(clean)}`;
};

// Standardize user objects so different API shapes all have _id, name, username, and avatar
const normalizeUserEntity = (raw) => {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw._id || raw.id || "").trim();
  if (!id) return null;

  return {
    _id: id,
    name: raw.name || raw.username || "Member",
    username: raw.username || "",
    profilepicture: raw.profilepicture || raw.profilePicture || "default.jpg",
  };
};

// True if a connection request has been accepted
const isAcceptedConnection = (req) =>
  req?.status_accepted === true ||
  req?.accepted === true ||
  String(req?.status || "").toLowerCase() === "accepted";

// Fallback chat list: build conversations from accepted sent/incoming connection requests
const buildConversationsFromRequests = (sentRes, incomingRes, currentUserId) => {
  const sent = sentRes?.data?.connections || sentRes?.data || [];
  const incoming = incomingRes?.data?.connections || incomingRes?.data || [];
  const myId = String(currentUserId || "").trim();

  const map = new Map();

  for (const req of [...sent, ...incoming]) {
    if (!isAcceptedConnection(req)) continue;

    const sender = req?.userId;
    const receiver = req?.connectionId;
    const senderId = String(sender?._id || sender?.id || sender || "").trim();
    const receiverId = String(receiver?._id || receiver?.id || receiver || "").trim();

    const otherRaw =
      senderId && senderId === myId
        ? receiver
        : receiverId && receiverId === myId
          ? sender
          : receiver || sender;

    const otherUser = normalizeUserEntity(otherRaw);
    if (!otherUser || otherUser._id === myId) continue;

    if (!map.has(otherUser._id)) {
      map.set(otherUser._id, {
        user: otherUser,
        lastMessage: null,
        unreadCount: 0,
      });
    }
  }

  return Array.from(map.values());
};

// Show a circular photo if available, otherwise a colored initial badge
const renderAvatar = (person, size = 34) => {
  const src = getAvatarSrc(person?.profilepicture);
  const initial = (person?.name || person?.username || "?")
    .charAt(0)
    .toUpperCase();

  if (src) {
    return (
      <img
        src={src}
        alt={person?.name || "User avatar"}
        onError={(e) => {
          e.currentTarget.onerror = null;
          e.currentTarget.style.display = "none";
        }}
        style={{
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: "50%",
          objectFit: "cover",
          flexShrink: 0,
        }}
      />
    );
  }

  return (
    <span
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: "50%",
        backgroundColor: "#e2e8f0",
        color: "#0f172a",
        fontSize: `${Math.round(size * 0.42)}px`,
        fontWeight: 700,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      {initial}
    </span>
  );
};

export default function MessagesPage() {
  const router = useRouter();
  const { userId: queryUserId } = router.query;

  // Logged-in user & chat list state
  const [currentUserId, setCurrentUserId] = useState("");
  const [conversations, setConversations] = useState([]);

  // Active thread & live socket state
  const [activeUser, setActiveUser] = useState(null);
  const [messages, setMessages] = useState([]);
  const [onlineUserIds, setOnlineUserIds] = useState([]);
  const [text, setText] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [deletingIds, setDeletingIds] = useState({});

  // Refs let Socket.IO callbacks read the latest values without reconnecting
  const socketRef = useRef(null);
  const bottomRef = useRef(null);
  const activeUserRef = useRef(null);
  const currentUserIdRef = useRef("");
  const loadConversationsRef = useRef(null);

  useEffect(() => {
    activeUserRef.current = activeUser;
  }, [activeUser]);

  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

  // Find the logged-in user's ID from localStorage first, then confirm via API
  const resolveCurrentUser = useCallback(async () => {
    let resolvedId = "";

    try {
      const savedUser = JSON.parse(localStorage.getItem("user") || "null");
      const candidate =
        savedUser?._id ||
        savedUser?.id ||
        savedUser?.userId?._id ||
        savedUser?.userId;
      if (candidate) {
        resolvedId = String(candidate);
        setCurrentUserId(resolvedId);
        currentUserIdRef.current = resolvedId;
      }
    } catch (_) {}

    try {
      const res = await clientServer.get("/get_user_and_profile");
      const prof = res.data?.profile;
      const apiUid =
        prof?.userId?._id || prof?.userId || res.data?.user?._id || "";
      if (apiUid) {
        const strId = String(apiUid);
        setCurrentUserId(strId);
        currentUserIdRef.current = strId;
        return strId;
      }
    } catch (_) {}

    return resolvedId;
  }, []);

  // Load connected conversations; fall back to connection requests if the chat list endpoint isn't there
  const loadConversations = useCallback(async () => {
    try {
      const res = await clientServer.get("/messages/connections");
      const list = Array.isArray(res.data?.conversations)
        ? res.data.conversations
        : [];
      if (list.length > 0) {
        const currentActiveId = activeUserRef.current?._id;
        setConversations(
          currentActiveId
            ? list.map((item) =>
                String(item.user?._id) === String(currentActiveId)
                  ? { ...item, unreadCount: 0 }
                  : item
              )
            : list
        );
        return;
      }
    } catch (err) {
      if (err.response?.status === 401) {
        router.replace("/login");
        return;
      }
      if (err.response?.status !== 404) {
        console.error("Failed to load connected chats:", err);
      }
    }

    try {
      const uid = currentUserIdRef.current || (await resolveCurrentUser());
      const [sentRes, incomingRes] = await Promise.all([
        clientServer.get("/user/getConnectionRequests"),
        clientServer.get("/user/user_connection_request"),
      ]);

      const fallbackConversations = buildConversationsFromRequests(
        sentRes,
        incomingRes,
        uid
      );
      setConversations(fallbackConversations);
    } catch (err) {
      if (err.response?.status === 401) {
        router.replace("/login");
        return;
      }
      console.error("Failed to load connections fallback:", err);
    }
  }, [router, resolveCurrentUser]);

  useEffect(() => {
    loadConversationsRef.current = loadConversations;
  }, [loadConversations]);

  // Fetch past messages with targetUser and clear their unread badge
  const loadHistory = useCallback(
    async (targetUser) => {
      if (!targetUser?._id) return;

      setErrorMsg("");
      try {
        const res = await clientServer.get(`/messages/${targetUser._id}`);
        setMessages(res.data?.messages || []);
        setConversations((prev) =>
          prev.map((item) =>
            String(item.user._id) === String(targetUser._id)
              ? { ...item, unreadCount: 0 }
              : item
          )
        );

        const token =
          typeof window !== "undefined" ? localStorage.getItem("token") : null;
        if (socketRef.current?.connected) {
          socketRef.current.emit("mark_seen", {
            ...(token ? { token } : {}),
            senderId: targetUser._id,
          });
        }
      } catch (err) {
        if (err.response?.status === 401) {
          router.replace("/login");
          return;
        }
        if (err.response?.status === 404) {
          setMessages([]);
          return;
        }
        setMessages([]);
        setErrorMsg(err.response?.data?.message || "Cannot open chat");
      }
    },
    [router]
  );

  // Connect to Socket.IO once for online status, incoming messages, deletes, and read receipts
  useEffect(() => {
    let active = true;

    async function init() {
      const uid = await resolveCurrentUser();
      if (!active) return;

      await loadConversationsRef.current?.();
      if (!active) return;

      const token =
        typeof window !== "undefined" ? localStorage.getItem("token") : null;

      const socket = io(API_BASE, {
        transports: ["websocket", "polling"],
        withCredentials: true,
        auth: token ? { token } : undefined,
      });
      socketRef.current = socket;

      socket.on("connect", () => {
        socket.emit("register_user", {
          ...(token ? { token } : {}),
          ...(uid ? { userId: uid } : {}),
        });
      });

      socket.on("connect_error", (err) => {
        if (err?.message?.toLowerCase().includes("unauthorized")) {
          window.dispatchEvent(new Event("auth:unauthorized"));
        }
      });

      socket.on("online_users", (ids) => {
        setOnlineUserIds(Array.isArray(ids) ? ids.map(String) : []);
      });

      socket.on("receive_message", (msg) => {
        const senderId = String(msg?.senderId?._id || msg?.senderId || "");
        const receiverId = String(msg?.receiverId?._id || msg?.receiverId || "");
        const normalizedMsg = {
          ...msg,
          senderId,
          receiverId,
          createdAt: msg.createdAt || msg.timestamp || new Date().toISOString(),
        };

        const currentActive = activeUserRef.current;
        const isForCurrentChat =
          currentActive &&
          (senderId === String(currentActive._id) ||
            receiverId === String(currentActive._id));

        if (isForCurrentChat) {
          setErrorMsg("");
          setMessages((prev) => {
            const exists = prev.some(
              (m) => String(m._id) === String(normalizedMsg._id)
            );
            return exists ? prev : [...prev, normalizedMsg];
          });
        }

        loadConversationsRef.current?.();
      });

      socket.on("message_deleted", ({ messageId }) => {
        if (!messageId) return;
        setMessages((prev) =>
          prev.filter((m) => String(m._id) !== String(messageId))
        );
        loadConversationsRef.current?.();
      });

      socket.on("messages_seen", ({ byUserId }) => {
        if (!byUserId) return;
        setMessages((prev) =>
          prev.map((m) =>
            String(m.receiverId?._id || m.receiverId) === String(byUserId) &&
            !m.seen
              ? { ...m, seen: true }
              : m
          )
        );
      });

      socket.on("message_error", (payload) => {
        setErrorMsg(payload?.message || "Message could not be delivered");
      });
    }

    init();

    return () => {
      active = false;
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [resolveCurrentUser]);

  // Auto-open the chat from ?userId= in the URL, or restore the last opened chat
  useEffect(() => {
    if (!conversations.length) return;

    let savedId = "";
    try {
      savedId = localStorage.getItem(LAST_CHAT_KEY) || "";
    } catch (_) {}

    const targetId = String(queryUserId || savedId || "");
    if (!targetId) return;

    const match = conversations.find((c) => String(c.user._id) === targetId);
    if (match && String(activeUserRef.current?._id) !== String(match.user._id)) {
      setActiveUser(match.user);
      loadHistory(match.user);
    }
  }, [queryUserId, conversations, loadHistory]);

  // Scroll to the newest message automatically
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Switch active conversation, remember it, and update the URL query without reloading
  const handleSelectUser = (user) => {
    setActiveUser(user);
    loadHistory(user);

    try {
      localStorage.setItem(LAST_CHAT_KEY, String(user._id));
    } catch (_) {}

    if (String(router.query.userId || "") !== String(user._id)) {
      router.replace(
        {
          pathname: router.pathname,
          query: { ...router.query, userId: user._id },
        },
        undefined,
        { shallow: true }
      );
    }
  };

  // Send a chat message over Socket.IO
  const handleSend = (e) => {
    e.preventDefault();
    if (!activeUser?._id || !text.trim()) return;

    const token =
      typeof window !== "undefined" ? localStorage.getItem("token") : null;

    socketRef.current?.emit("send_message", {
      ...(token ? { token } : {}),
      receiverId: activeUser._id,
      text: text.trim(),
    });
    setText("");
  };

  // Delete one of your own messages on the server and notify the socket room
  const handleDeleteMessage = async (messageId) => {
    const idStr = String(messageId || "");
    if (!idStr || deletingIds[idStr]) return;

    setDeletingIds((prev) => ({ ...prev, [idStr]: true }));
    try {
      await clientServer.delete(`/messages/${idStr}`);
      setMessages((prev) => prev.filter((m) => String(m._id) !== idStr));
      const token =
        typeof window !== "undefined" ? localStorage.getItem("token") : null;
      socketRef.current?.emit("delete_message", {
        ...(token ? { token } : {}),
        messageId: idStr,
      });
      loadConversationsRef.current?.();
    } catch (err) {
      if (err.response?.status === 401) {
        router.replace("/login");
        return;
      }
      setErrorMsg(err.response?.data?.message || "Could not delete message");
    } finally {
      setDeletingIds((prev) => {
        const next = { ...prev };
        delete next[idStr];
        return next;
      });
    }
  };

  const isActiveUserOnline = activeUser
    ? onlineUserIds.includes(String(activeUser._id))
    : false;

  const activeUid = currentUserId || currentUserIdRef.current;
  const profileHref = activeUser?.username
    ? `/view_profile/${activeUser.username}`
    : activeUser?._id
      ? `/view_profile/${activeUser._id}`
      : "/profile";

  return (
    <UserLayout>
      <div className={styles.container}>
        {/* Left column: connected people & latest message previews */}
        <div className={styles.sidebar}>
          <h2 className={styles.sidebarTitle}>Connections</h2>
          {conversations.length === 0 ? (
            <p className={styles.emptyText}>
              Connect with users first to start messaging.
            </p>
          ) : (
            <div className={styles.conversationList}>
              {conversations.map(({ user, lastMessage, unreadCount }) => {
                const isSelected =
                  activeUser && String(activeUser._id) === String(user._id);
                const isOnline = onlineUserIds.includes(String(user._id));
                const lastTime = formatMessageTime(
                  lastMessage?.createdAt || lastMessage?.timestamp
                );

                return (
                  <button
                    key={user._id}
                    type="button"
                    onClick={() => handleSelectUser(user)}
                    className={`${styles.conversationItem} ${
                      isSelected ? styles.conversationItemActive : ""
                    }`}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                      }}
                    >
                      <div style={{ position: "relative", flexShrink: 0 }}>
                        {renderAvatar(user, 36)}
                        <span
                          style={{
                            position: "absolute",
                            right: 0,
                            bottom: 0,
                            width: "9px",
                            height: "9px",
                            borderRadius: "50%",
                            border: "2px solid #ffffff",
                            backgroundColor: isOnline ? "#16a34a" : "#94a3b8",
                          }}
                          title={isOnline ? "Active now" : "Offline"}
                        />
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className={styles.conversationTop}>
                          <strong>{user.name}</strong>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                            }}
                          >
                            {lastTime && (
                              <span
                                style={{ fontSize: "0.72rem", color: "#64748b" }}
                              >
                                {lastTime}
                              </span>
                            )}
                            {unreadCount > 0 && (
                              <span className={styles.unreadBadge}>
                                {unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className={styles.conversationPreview}>
                          {lastMessage?.text || `@${user.username}`}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right column: active conversation */}
        <div className={styles.chatPane}>
          {!activeUser ? (
            <div className={styles.placeholderState}>
              Select a connection on the left to start chatting.
            </div>
          ) : (
            <>
              <div className={styles.chatHeader}>
                <Link
                  href={profileHref}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    textDecoration: "none",
                    color: "inherit",
                  }}
                >
                  {renderAvatar(activeUser, 38)}
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "baseline",
                        gap: "0.4rem",
                      }}
                    >
                      <strong>{activeUser.name}</strong>
                      <span className={styles.chatHandle}>
                        @{activeUser.username}
                      </span>
                    </div>
                    <span style={{ fontSize: "0.74rem", color: "#2563eb" }}>
                      View Profile
                    </span>
                  </div>
                </Link>

                <span
                  style={{
                    fontSize: "0.78rem",
                    fontWeight: 600,
                    color: isActiveUserOnline ? "#16a34a" : "#64748b",
                  }}
                >
                  {isActiveUserOnline ? "● Active now" : "Offline"}
                </span>
              </div>

              {errorMsg && <div className={styles.errorText}>{errorMsg}</div>}

              <div className={styles.messageList}>
                {messages.map((m, idx) => {
                  const senderId = String(m.senderId?._id || m.senderId || "");
                  const isMine =
                    Boolean(activeUid) && senderId === String(activeUid);
                  const msgTime = formatMessageTime(m.createdAt || m.timestamp);
                  const isDeleting = Boolean(deletingIds[String(m._id)]);

                  return (
                    <div
                      key={m._id || idx}
                      className={`${styles.messageBubble} ${
                        isMine ? styles.messageMine : styles.messageTheirs
                      }`}
                    >
                      <div>{m.text}</div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: isMine ? "flex-end" : "flex-start",
                          gap: "8px",
                          fontSize: "0.7rem",
                          marginTop: "4px",
                          opacity: 0.85,
                        }}
                      >
                        <span>
                          {msgTime}
                          {isMine && m.seen ? " · Seen" : ""}
                        </span>
                        {isMine && m._id && (
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleDeleteMessage(m._id)}
                            style={{
                              background: "transparent",
                              border: "none",
                              color: "inherit",
                              textDecoration: "underline",
                              cursor: isDeleting ? "not-allowed" : "pointer",
                              fontSize: "0.68rem",
                              padding: 0,
                              opacity: isDeleting ? 0.6 : 1,
                            }}
                          >
                            {isDeleting ? "Deleting..." : "Delete"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              <form onSubmit={handleSend} className={styles.inputForm}>
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={`Message ${activeUser.name}...`}
                  className={styles.messageInput}
                />
                <button type="submit" className={styles.sendBtn}>
                  Send
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </UserLayout>
  );
}