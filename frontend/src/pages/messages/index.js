import React, { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { io } from "socket.io-client";
import { clientServer, BASE_URL } from "@/config";
import UserLayout from "@/layout/UserLayout";
import styles from "./message.module.css";

const API_BASE = String(BASE_URL || "http://localhost:9090").replace(/\/+$/, "");
const LAST_CHAT_KEY = "careerloop_active_chat_userId";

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

const getAvatarSrc = (profilepicture) => {
  if (!profilepicture || profilepicture === "default.jpg") return "";
  const raw = String(profilepicture).trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  const clean = raw.replace(/\\/g, "/").replace(/^\/+/, "");
  return clean.startsWith("uploads/")
    ? `${API_BASE}/${encodeURI(clean)}`
    : `${API_BASE}/uploads/${encodeURI(clean)}`;
};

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

const isAcceptedConnection = (req) =>
  req?.status_accepted === true ||
  req?.accepted === true ||
  String(req?.status || "").toLowerCase() === "accepted";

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

  const [currentUserId, setCurrentUserId] = useState("");
  const [conversations, setConversations] = useState([]);
  const [activeUser, setActiveUser] = useState(null);
  const [messages, setMessages] = useState([]);
  const [onlineUserIds, setOnlineUserIds] = useState([]);
  const [text, setText] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const socketRef = useRef(null);
  const bottomRef = useRef(null);
  const activeUserRef = useRef(null);
  const currentUserIdRef = useRef("");

  useEffect(() => {
    activeUserRef.current = activeUser;
  }, [activeUser]);

  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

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

  const loadConversations = useCallback(async () => {
    try {
      const res = await clientServer.get("/messages/connections");
      const list = Array.isArray(res.data?.conversations)
        ? res.data.conversations
        : [];
      if (list.length > 0) {
        setConversations(list);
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
      } catch (err) {
        if (err.response?.status === 401) {
          router.replace("/login");
          return;
        }
        // Route missing or no existing conversation doc yet: allow live socket chat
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

  useEffect(() => {
    let active = true;

    async function init() {
      const uid = await resolveCurrentUser();
      if (!active) return;

      await loadConversations();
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

      socket.on("online_users", (ids) => {
        setOnlineUserIds(Array.isArray(ids) ? ids.map(String) : []);
      });

      socket.on("receive_message", (msg) => {
        const normalizedMsg = {
          ...msg,
          createdAt: msg.createdAt || msg.timestamp || new Date().toISOString(),
        };

        const currentActive = activeUserRef.current;
        const isForCurrentChat =
          currentActive &&
          (String(normalizedMsg.senderId) === String(currentActive._id) ||
            String(normalizedMsg.receiverId) === String(currentActive._id));

        if (isForCurrentChat) {
          setMessages((prev) => {
            const exists = prev.some(
              (m) => String(m._id) === String(normalizedMsg._id)
            );
            return exists ? prev : [...prev, normalizedMsg];
          });
        }

        loadConversations();
      });

      socket.on("message_deleted", ({ messageId }) => {
        if (!messageId) return;
        setMessages((prev) =>
          prev.filter((m) => String(m._id) !== String(messageId))
        );
        loadConversations();
      });

      socket.on("messages_seen", ({ byUserId }) => {
        if (!byUserId) return;
        setMessages((prev) =>
          prev.map((m) =>
            String(m.receiverId) === String(byUserId) ? { ...m, seen: true } : m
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
  }, [resolveCurrentUser, loadConversations]);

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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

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

  const handleDeleteMessage = async (messageId) => {
    if (!messageId) return;

    try {
      await clientServer.delete(`/messages/${messageId}`);
      setMessages((prev) =>
        prev.filter((m) => String(m._id) !== String(messageId))
      );
      const token =
        typeof window !== "undefined" ? localStorage.getItem("token") : null;
      socketRef.current?.emit("delete_message", {
        ...(token ? { token } : {}),
        messageId,
      });
      loadConversations();
    } catch (err) {
      if (err.response?.status === 401) {
        router.replace("/login");
        return;
      }
      setErrorMsg(err.response?.data?.message || "Could not delete message");
    }
  };

  const isActiveUserOnline = activeUser
    ? onlineUserIds.includes(String(activeUser._id))
    : false;

  const activeUid = currentUserId || currentUserIdRef.current;
  const profileHref = activeUser?.username
    ? `/view_profile/${activeUser.username}`
    : "/profile";

  return (
    <UserLayout>
      <div className={styles.container}>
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
                            onClick={() => handleDeleteMessage(m._id)}
                            style={{
                              background: "transparent",
                              border: "none",
                              color: "inherit",
                              textDecoration: "underline",
                              cursor: "pointer",
                              fontSize: "0.68rem",
                              padding: 0,
                            }}
                          >
                            Delete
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