import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import Message from "../models/message.model.js";
import Profile from "../models/profile.model.js";
import User from "../models/user.model.js";
import ConnectionRequest from "../models/connections.model.js";
import { areUsersConnected } from "../utils/areUsersConnected.js";

// Extract the authentication token from cookie, Authorization header, or body.
const extractToken = (req) =>
  req.cookies?.token ||
  req.headers?.authorization?.replace(/^Bearer\s+/i, "").trim() ||
  req.body?.token ||
  "";

// Authenticate using JWT and enforce tokenVersion + account active status.
const findAuthenticatedUser = async (req) => {
  const token = extractToken(req);
  if (!token) {
    return { error: { status: 401, message: "Authentication token is required" } };
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded?.id || decoded?._id || decoded?.userId;

    if (!userId || !mongoose.isValidObjectId(userId)) {
      return { error: { status: 401, message: "Invalid authentication token" } };
    }

    const user = await User.findById(userId).select(
      "_id name tokenVersion active isVerified role"
    );

    if (!user || user.active === false) {
      return { error: { status: 401, message: "Invalid user session" } };
    }

    const tokenVersion = decoded?.tokenVersion ?? 0;
    if ((user.tokenVersion ?? 0) !== tokenVersion) {
      return { error: { status: 401, message: "Session expired. Please log in again." } };
    }

    return { user };
  } catch (_) {
    return { error: { status: 401, message: "Invalid or expired token" } };
  }
};

// Fetch connected users along with their latest messages and unread counts.
export const getConnectedUsers = async (req, res) => {
  try {
    const { user: currentUser, error } = await findAuthenticatedUser(req);
    if (error) {
      return res.status(error.status).json({ message: error.message });
    }

    // Sync previously accepted connection requests with both users' profiles.
    const acceptedRequests = await ConnectionRequest.find({
      status_accepted: true,
      $or: [{ userId: currentUser._id }, { connectionId: currentUser._id }],
    }).lean();

    if (acceptedRequests.length > 0) {
      const peerIds = acceptedRequests.map((connReq) =>
        String(connReq.userId) === String(currentUser._id)
          ? connReq.connectionId
          : connReq.userId
      );

      await Profile.findOneAndUpdate(
        { userId: currentUser._id },
        { $addToSet: { connections: { $each: peerIds } } },
        { upsert: true }
      );

      await Promise.all(
        peerIds.map((peerId) =>
          Profile.findOneAndUpdate(
            { userId: peerId },
            { $addToSet: { connections: currentUser._id } },
            { upsert: true }
          )
        )
      );
    }

    const profile = await Profile.findOne({ userId: currentUser._id }).populate(
      "connections",
      "name username email profilepicture role companyName"
    );

    const connections = profile?.connections || [];

    // Build conversation previews and unread-message counts for the chat list.
    const enriched = await Promise.all(
      connections.map(async (otherUser) => {
        const lastMessage = await Message.findOne({
          $or: [
            { senderId: currentUser._id, receiverId: otherUser._id },
            { senderId: otherUser._id, receiverId: currentUser._id },
          ],
        })
          .sort({ createdAt: -1 })
          .lean();

        const unreadCount = await Message.countDocuments({
          senderId: otherUser._id,
          receiverId: currentUser._id,
          seen: false,
        });

        return {
          user: otherUser,
          lastMessage: lastMessage || null,
          unreadCount,
        };
      })
    );

    return res.status(200).json({ conversations: enriched });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Return chat history only when both users have an accepted connection.
export const getChatHistory = async (req, res) => {
  try {
    const { otherUserId } = req.params;
    if (!mongoose.isValidObjectId(otherUserId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    const { user: currentUser, error } = await findAuthenticatedUser(req);
    if (error) {
      return res.status(error.status).json({ message: error.message });
    }

    // Prevent users from accessing conversations outside their connections.
    const connected = await areUsersConnected(currentUser._id, otherUserId);
    if (!connected) {
      return res.status(403).json({
        message: "You can only view or send messages to connected users",
      });
    }

    const messages = await Message.find({
      $or: [
        { senderId: currentUser._id, receiverId: otherUserId },
        { senderId: otherUserId, receiverId: currentUser._id },
      ],
    }).sort({ createdAt: 1 });

    // Mark incoming unread messages as seen when the conversation is opened.
    await Message.updateMany(
      { senderId: otherUserId, receiverId: currentUser._id, seen: false },
      { $set: { seen: true, seenAt: new Date() } }
    );

    return res.status(200).json({ messages });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Allow users to delete only messages they originally sent.
export const deleteMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    if (!mongoose.isValidObjectId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const { user: currentUser, error } = await findAuthenticatedUser(req);
    if (error) {
      return res.status(error.status).json({ message: error.message });
    }

    const msg = await Message.findById(messageId);
    if (!msg) {
      return res.status(404).json({ message: "Message not found" });
    }

    if (String(msg.senderId) !== String(currentUser._id)) {
      return res.status(403).json({ message: "You can only delete your own messages" });
    }

    await Message.findByIdAndDelete(messageId);
    return res.status(200).json({ message: "Message deleted", messageId });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};