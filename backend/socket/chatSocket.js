import { Server } from "socket.io";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import Message from "../models/message.model.js";
import User from "../models/user.model.js";
import { areUsersConnected } from "../utils/areUsersConnected.js";
import { setNotificationEmitter } from "../utils/createNotification.js";
// Optional: uncomment after adding "NEW_MESSAGE" to notification.model.js enum
// import { createNotification } from "../utils/createNotification.js";

// Track multiple active tabs/sockets per user so presence only drops when all disconnect
const onlineUsers = new Map();
const MAX_MESSAGE_LENGTH = 2000;

const getAllowedOrigins = () => {
  const raw =
    process.env.CLIENT_ORIGINS ||
    process.env.CLIENT_ORIGIN ||
    process.env.FRONTEND_URL ||
    "http://localhost:3000";

  return raw
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
};

const emitOnlineUsers = (io) => {
  io.emit("online_users", Array.from(onlineUsers.keys()));
};

const resolveSocketUser = async (token) => {
  if (!process.env.JWT_SECRET) {
    console.error("Socket auth error: JWT_SECRET is not configured");
    return null;
  }

  const cleanToken = String(token || "").trim();
  if (!cleanToken) return null;

  try {
    const decoded = jwt.verify(cleanToken, process.env.JWT_SECRET);
    const userId = decoded?.id || decoded?._id || decoded?.userId;
    if (!userId || !mongoose.isValidObjectId(userId)) return null;

    const user = await User.findById(userId).select(
      "_id name profilepicture tokenVersion active"
    );
    if (!user || user.active === false) return null;

    if (
      typeof decoded?.tokenVersion === "number" &&
      decoded.tokenVersion !== (user.tokenVersion ?? 0)
    ) {
      return null;
    }

    return user;
  } catch (_) {
    return null;
  }
};

export const initChatSocket = (httpServer) => {
  const allowedOrigins = getAllowedOrigins();

  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        const cleanOrigin = origin ? origin.replace(/\/+$/, "") : "";
        if (!cleanOrigin || allowedOrigins.includes(cleanOrigin)) {
          return callback(null, true);
        }
        return callback(new Error("Not allowed by Socket.IO CORS"));
      },
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  // Connect createNotification() to Socket.IO so likes/comments/shares/jobs push live
  setNotificationEmitter((userId, notificationDoc) => {
    io.to(String(userId)).emit("notification:new", notificationDoc);
  });

  io.on("connection", (socket) => {
    socket.on("register_user", async ({ token } = {}) => {
      try {
        const socketToken = token || socket.handshake?.auth?.token;
        const user = await resolveSocketUser(socketToken);
        if (!user) return;

        const userIdStr = String(user._id);
        socket.data.userId = userIdStr;
        socket.data.userName = user.name;
        socket.join(userIdStr);

        if (!onlineUsers.has(userIdStr)) {
          onlineUsers.set(userIdStr, new Set());
        }
        onlineUsers.get(userIdStr).add(socket.id);
        emitOnlineUsers(io);
      } catch (err) {
        console.error("Socket register error:", err.message);
      }
    });

    socket.on("send_message", async ({ token, receiverId, text } = {}) => {
      try {
        const cleanText = String(text || "").trim().slice(0, MAX_MESSAGE_LENGTH);
        const socketToken = token || socket.handshake?.auth?.token;

        if (!socketToken || !receiverId || !cleanText) {
          socket.emit("message_error", {
            message: "Receiver and message text are required",
          });
          return;
        }

        if (!mongoose.isValidObjectId(receiverId)) {
          socket.emit("message_error", { message: "Invalid receiver ID" });
          return;
        }

        const sender = await resolveSocketUser(socketToken);
        if (!sender) {
          socket.emit("message_error", { message: "Invalid user session" });
          return;
        }

        const connected = await areUsersConnected(sender._id, receiverId);
        if (!connected) {
          socket.emit("message_error", {
            message: "Messaging is only available for accepted connections",
          });
          return;
        }

        const savedMessage = await Message.create({
          senderId: sender._id,
          receiverId,
          text: cleanText,
        });

        const senderIdStr = String(sender._id);
        const receiverIdStr = String(receiverId);

        io.to(senderIdStr).emit("receive_message", savedMessage);
        io.to(receiverIdStr).emit("receive_message", savedMessage);

        // Live DM notification (toast / unread badge) for the recipient
        io.to(receiverIdStr).emit("message_notification", {
          messageId: savedMessage._id,
          senderId: senderIdStr,
          senderName: sender.name,
          senderAvatar: sender.profilepicture,
          text: cleanText.slice(0, 120),
          createdAt: savedMessage.createdAt,
        });

        // Optional persistent bell alert once "NEW_MESSAGE" is added to notification.model.js enum:
        // if (!onlineUsers.has(receiverIdStr)) {
        //   await createNotification({
        //     recipientId: receiverId,
        //     senderId: sender._id,
        //     type: "NEW_MESSAGE",
        //     title: "New Message",
        //     message: `${sender.name}: ${cleanText.slice(0, 80)}`,
        //     link: `/messages?userId=${senderIdStr}`,
        //   });
        // }
      } catch (err) {
        console.error("Socket send_message error:", err.message);
        socket.emit("message_error", { message: "Failed to send message" });
      }
    });

    socket.on("mark_seen", async ({ token, senderId } = {}) => {
      try {
        const socketToken = token || socket.handshake?.auth?.token;
        if (!socketToken || !senderId || !mongoose.isValidObjectId(senderId)) {
          return;
        }

        const receiver = await resolveSocketUser(socketToken);
        if (!receiver) return;

        await Message.updateMany(
          { senderId, receiverId: receiver._id, seen: false },
          { $set: { seen: true, seenAt: new Date() } }
        );

        io.to(String(senderId)).emit("messages_seen", {
          byUserId: String(receiver._id),
        });
      } catch (err) {
        console.error("Mark seen error:", err.message);
      }
    });

    socket.on("delete_message", async ({ token, messageId } = {}) => {
      try {
        const socketToken = token || socket.handshake?.auth?.token;
        if (!socketToken || !messageId || !mongoose.isValidObjectId(messageId)) {
          return;
        }

        const user = await resolveSocketUser(socketToken);
        if (!user) return;

        const msg = await Message.findById(messageId);
        if (!msg) {
          io.to(String(user._id)).emit("message_deleted", { messageId });
          return;
        }

        if (String(msg.senderId) !== String(user._id)) {
          socket.emit("message_error", {
            message: "You can only delete your own messages",
          });
          return;
        }

        await Message.findByIdAndDelete(messageId);
        io.to(String(msg.senderId)).emit("message_deleted", { messageId });
        io.to(String(msg.receiverId)).emit("message_deleted", { messageId });
      } catch (err) {
        console.error("Delete message socket error:", err.message);
      }
    });

    socket.on("disconnect", () => {
      const userIdStr = socket.data.userId;
      if (userIdStr && onlineUsers.has(userIdStr)) {
        const sockets = onlineUsers.get(userIdStr);
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          onlineUsers.delete(userIdStr);
        }
        emitOnlineUsers(io);
      }
    });
  });

  return io;
};