import { Router } from "express";
import {
  getConnectedUsers,
  getChatHistory,
  deleteMessage,
} from "../controllers/message.controller.js";

const router = Router();

router.get("/connections", getConnectedUsers);
router.get("/:otherUserId", getChatHistory);
router.delete("/:messageId", deleteMessage);

export default router;