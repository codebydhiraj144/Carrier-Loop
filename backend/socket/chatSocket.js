import { Server } from "socket.io";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import Message from "../models/message.model.js";
import User from "../models/user.model.js";
import { areUsersConnected } from "../utils/areUsersConnected.js";

const onlineUsers = new Map(); // userId -> Set(socketId)
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:3000";

const emitOnlineUsers = (io) => {
  io.emit("online_users", Array.from(onlineUsers.keys()));
};

// [CHANGE] Resolves socket user via JWT first, then falls back to DB token lookup
const resolveSocketUser = async (token) => {
  const cleanToken = String(token || "").trim();
  if (!cleanToken) return null;

  try {
    const decoded = jwt.verify(cleanToken, process.env.JWT_SECRET);
    const userId = decoded?.id || decoded?._id || decoded?.userId;
    if (userId && mongoose.isValidObjectId(userId)) {
      const jwtUser = await User.findById(userId).select("_id");
      if (jwtUser) return jwtUser;
    }
  } catch (_) {
    // Not a valid/current JWT; fall through to opaque DB token lookup
  }

  return User.findOne({ token: cleanToken }).select("_id");
};

export const initChatSocket = (httpServer) => {
  const io = new Server(httpServer, {
    // [CHANGE] Match Express CORS with credentials support
    cors: {
      origin: CLIENT_ORIGIN,
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  io.on("connection", (socket) => {
    socket.on("register_user", async ({ token } = {}) => {
      try {
        const socketToken = token || socket.handshake?.auth?.token;
        const user = await resolveSocketUser(socketToken);
        if (!user) return;

        const userIdStr = String(user._id);
        socket.data.userId = userIdStr;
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
        const cleanText = (text || "").trim();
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

        io.to(String(sender._id)).emit("receive_message", savedMessage);
        io.to(String(receiverId)).emit("receive_message", savedMessage);
      } catch (err) {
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