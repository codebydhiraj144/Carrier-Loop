import express from "express";
import mongoose from "mongoose";
import Notification from "../models/notification.module.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

// GET /notifications
router.get("/notifications", requireAuth, async (req, res) => {
  try {
    const userId = req.user._id;

    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ recipientId: userId })
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
      Notification.countDocuments({ recipientId: userId, isRead: false }),
    ]);

    return res.status(200).json({ notifications, unreadCount });
  } catch (err) {
    console.error("Error fetching notifications:", err);
    return res.status(500).json({ message: "Failed to load notifications" });
  }
});

// PATCH /notifications/read-all (must stay before /:id/read)
router.patch("/notifications/read-all", requireAuth, async (req, res) => {
  try {
    const userId = req.user._id;

    await Notification.updateMany(
      { recipientId: userId, isRead: false },
      { $set: { isRead: true } }
    );

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error("Error marking all notifications read:", err);
    return res.status(500).json({ message: "Failed to mark all as read" });
  }
});

// PATCH /notifications/:id/read
router.patch("/notifications/:id/read", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid notification ID" });
    }

    const updated = await Notification.findOneAndUpdate(
      { _id: id, recipientId: req.user._id },
      { $set: { isRead: true } },
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ message: "Notification not found" });
    }

    return res.status(200).json({ notification: updated });
  } catch (err) {
    console.error("Error marking notification read:", err);
    return res.status(500).json({ message: "Failed to update notification" });
  }
});

export default router;