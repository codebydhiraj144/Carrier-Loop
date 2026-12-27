import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  getConnectedUsers,
  getChatHistory,
  deleteMessage,
} from "../controllers/message.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/connections", getConnectedUsers);
router.get("/:otherUserId", getChatHistory);
router.delete("/:messageId", deleteMessage);

export default router;