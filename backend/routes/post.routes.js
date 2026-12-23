import { Router } from "express";
import multer from "multer";
import { requireAuth } from "../middleware/auth.js";
import {
  activecheck,
  createPost,
  getAllPosts,
  deletePost,
  commentPost,
  getCommentsByPost,
  deleteComment,
  incrementLikes,
  sharePost,
} from "../controllers/post.controllers.js";

const router = Router();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "uploads/");
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  },
});

const upload = multer({ storage });

router.route("/").get(activecheck);
router.route("/posts").get(getAllPosts);
router.route("/get_comments").get(getCommentsByPost);

router.route("/post").post(requireAuth, upload.array("media", 8), createPost);
router.route("/delete_post").delete(requireAuth, deletePost);
router.route("/comment").post(requireAuth, commentPost);
router.route("/delete_comment").delete(requireAuth, deleteComment);
router.route("/increment_post_like").post(requireAuth, incrementLikes);
router.route("/share_post").post(requireAuth, sharePost);

export default router;