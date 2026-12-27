import Notification from "../models/notification.module.js"; // or ../models/notification.module.js

let emitToUser = null;

export function setNotificationEmitter(emitterFn) {
  emitToUser = typeof emitterFn === "function" ? emitterFn : null;
}

export async function createNotification({
  recipientId,
  senderId = null,
  type,
  title,
  message,
  link = "/dashboard",
}) {
  if (!recipientId || !title || !message) return null;

  if (senderId && String(senderId) === String(recipientId)) {
    return null;
  }

  const doc = await Notification.create({
    recipientId,
    senderId,
    type,
    title,
    message,
    link,
    isRead: false,
  });

  if (emitToUser) {
    try {
      emitToUser(String(recipientId), doc);
    } catch (err) {
      console.error("Socket notification emit failed:", err);
    }
  }

  return doc;
}