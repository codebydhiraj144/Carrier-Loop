import mongoose from "mongoose";
import User from "../models/user.model.js";
import Post from "../models/posts.model.js";
import Comment from "../models/comments.model.js";
import Profile from "../models/profile.model.js";
import { createNotification } from "../utils/createNotification.js";

const getAuthUserId = (req) =>
  req.user?._id || req.user?.id || req.userId || null;

const normalizeMediaList = (post) => {
  if (Array.isArray(post?.mediaList) && post.mediaList.length > 0) {
    return post.mediaList.filter(Boolean);
  }
  return post?.media ? [post.media] : [];
};

export const activecheck = async (req, res) => {
  return res.status(200).json({ message: "RUNNING" });
};

export const createPost = async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return res.status(401).json({ message: "Authentication required." });
    }

    const user = await User.findById(authUserId).select(
      "_id name username profilepicture"
    );
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const body = (req.body?.body ?? "").trim();

    const uploadedFiles = Array.isArray(req.files)
      ? req.files
      : req.file
      ? [req.file]
      : [];

    const mediaList = uploadedFiles.map((f) => f.filename).filter(Boolean);
    const media = mediaList[0] || "";
    const firstFile = uploadedFiles[0];
    const filetype = firstFile?.mimetype
      ? firstFile.mimetype.split("/")[1]
      : "";

    if (!body && mediaList.length === 0) {
      return res
        .status(400)
        .json({ message: "Post text or media is required." });
    }

    const post = await Post.create({
      userId: user._id,
      body,
      media,
      mediaList,
      filetype,
      likes: [],
    });

    const authorProfile = await Profile.findOne({ userId: user._id }).select(
      "connections"
    );
    const connectionIds = authorProfile?.connections || [];

    if (connectionIds.length > 0) {
      const results = await Promise.allSettled(
        connectionIds.map((connUserId) =>
          createNotification({
            recipientId: connUserId,
            senderId: user._id,
            type: "NEW_POST",
            title: "New Post from Connection",
            message: `${user.name} published a new post.`,
            link: `/dashboard?postId=${post._id}`,
          })
        )
      );

      results.forEach((result) => {
        if (result.status === "rejected") {
          console.error("NEW_POST notification failed:", result.reason);
        }
      });
    }

    const createdPost = post.toObject();
    createdPost.userId = {
      _id: user._id,
      name: user.name,
      username: user.username,
      profilepicture: user.profilepicture,
    };
    createdPost.userProfile = authorProfile || null;

    return res
      .status(201)
      .json({ message: "Post created successfully", post: createdPost });
  } catch (error) {
    console.error("Backend createPost crash:", error);
    return res.status(500).json({ message: error.message });
  }
};

export const getAllPosts = async (req, res) => {
  try {
    const posts = await Post.find()
      .populate("userId", "name username email profilepicture")
      .populate("comments")
      .sort({ createdAt: -1 });

    const userIds = posts.map((p) => p.userId?._id).filter(Boolean);
    const profiles = await Profile.find({ userId: { $in: userIds } });
    const profileMap = new Map(
      profiles.map((prof) => [String(prof.userId), prof])
    );

    const enrichedPosts = posts.map((post) => {
      const obj = post.toObject();
      const prof = obj.userId?._id
        ? profileMap.get(String(obj.userId._id))
        : null;
      return {
        ...obj,
        mediaList: normalizeMediaList(obj),
        userProfile: prof || null,
      };
    });

    return res.json({ posts: enrichedPosts });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const deletePost = async (req, res) => {
  const post_id = req.body?.post_id || req.body?.postId;

  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ message: "Authentication required." });
    }
    if (!post_id || !mongoose.Types.ObjectId.isValid(post_id)) {
      return res.status(400).json({ message: "Valid post_id is required" });
    }

    const post = await Post.findById(post_id);
    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }

    if (post.userId.toString() !== userId.toString()) {
      return res
        .status(403)
        .json({ message: "Unauthorized to delete this post" });
    }

    await Post.deleteOne({ _id: post_id });
    return res.status(200).json({ message: "Post deleted successfully" });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const commentPost = async (req, res) => {
  const { commentBody, parentCommentId } = req.body || {};
  const post_id = req.body?.post_id || req.body?.postId;

  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ message: "Authentication required." });
    }
    if (
      !post_id ||
      !mongoose.Types.ObjectId.isValid(post_id) ||
      !commentBody?.trim()
    ) {
      return res
        .status(400)
        .json({ message: "Valid post_id and commentBody are required" });
    }

    const user = await User.findById(userId).select("_id name");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const post = await Post.findById(post_id);
    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }

    const comment = new Comment({
      userId: user._id,
      postId: post._id,
      body: commentBody.trim(),
      comment: commentBody.trim(),
    });

    await comment.save();

    let parentComment = null;
    if (parentCommentId && mongoose.Types.ObjectId.isValid(parentCommentId)) {
      parentComment = await Comment.findById(parentCommentId).select("userId");
    }

    const isReply = Boolean(parentComment && parentComment.userId);
    const postLink = `/dashboard?postId=${post._id}&openComments=1`;

    if (isReply) {
      await createNotification({
        recipientId: parentComment.userId,
        senderId: user._id,
        type: "POST_COMMENT",
        title: "New Reply",
        message: `${user.name} replied to your comment: "${commentBody.slice(0, 50)}"`,
        link: postLink,
      });
    }

    if (!isReply || String(post.userId) !== String(parentComment.userId)) {
      await createNotification({
        recipientId: post.userId,
        senderId: user._id,
        type: "POST_COMMENT",
        title: isReply ? "New Reply on Your Post" : "New Comment",
        message: isReply
          ? `${user.name} replied to a comment on your post: "${commentBody.slice(0, 50)}"`
          : `${user.name} commented on your post: "${commentBody.slice(0, 50)}"`,
        link: postLink,
      });
    }

    return res
      .status(201)
      .json({ message: "Comment created successfully", comment });
  } catch (error) {
    console.error("Backend commentPost crash:", error);
    return res.status(500).json({ message: error.message });
  }
};

export const getCommentsByPost = async (req, res) => {
  const post_id = req.query?.post_id || req.query?.postId;

  try {
    if (!post_id || !mongoose.Types.ObjectId.isValid(post_id)) {
      return res
        .status(400)
        .json({ message: "Valid post_id query parameter is required" });
    }

    const comments = await Comment.find({ postId: post_id })
      .populate("userId", "name username email profilepicture")
      .sort({ createdAt: -1 });

    const userIds = comments.map((c) => c.userId?._id).filter(Boolean);
    const profiles = await Profile.find({ userId: { $in: userIds } });
    const profileMap = new Map(
      profiles.map((prof) => [String(prof.userId), prof])
    );

    const enrichedComments = comments.map((comm) => {
      const obj = comm.toObject();
      const prof = obj.userId?._id
        ? profileMap.get(String(obj.userId._id))
        : null;
      return {
        ...obj,
        userProfile: prof || null,
      };
    });

    return res.json({ comments: enrichedComments });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const deleteComment = async (req, res) => {
  const comment_id = req.body?.comment_id || req.body?.commentId;

  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ message: "Authentication required." });
    }
    if (!comment_id || !mongoose.Types.ObjectId.isValid(comment_id)) {
      return res.status(400).json({ message: "Valid comment_id is required" });
    }

    const comment = await Comment.findById(comment_id);
    if (!comment) {
      return res.status(404).json({ message: "Comment not found" });
    }

    if (comment.userId.toString() !== userId.toString()) {
      return res
        .status(403)
        .json({ message: "Unauthorized to delete this comment" });
    }

    await Comment.deleteOne({ _id: comment_id });
    return res.json({ message: "Comment deleted successfully" });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

export const incrementLikes = async (req, res) => {
  const post_id = req.body?.post_id || req.body?.postId;

  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ message: "Authentication required." });
    }
    if (!post_id || !mongoose.Types.ObjectId.isValid(post_id)) {
      return res.status(400).json({ message: "Valid post_id is required" });
    }

    const user = await User.findById(userId).select("_id name");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const existingPost = await Post.findOne({ _id: post_id, likes: user._id });

    let updatedPost;
    let isLiked = false;

    if (existingPost) {
      updatedPost = await Post.findByIdAndUpdate(
        post_id,
        { $pull: { likes: user._id } },
        { returnDocument: "after" }
      );
      isLiked = false;
    } else {
      updatedPost = await Post.findByIdAndUpdate(
        post_id,
        { $addToSet: { likes: user._id } },
        { returnDocument: "after" }
      );
      isLiked = true;
    }

    if (!updatedPost) {
      return res.status(404).json({ message: "Post not found" });
    }

    if (isLiked) {
      await createNotification({
        recipientId: updatedPost.userId,
        senderId: user._id,
        type: "POST_LIKE",
        title: "New Like",
        message: `${user.name} liked your post.`,
        link: `/dashboard?postId=${updatedPost._id}`,
      });
    }

    return res.status(200).json({
      message: isLiked ? "Post liked" : "Post unliked",
      likesCount: updatedPost.likes.length,
      likes: updatedPost.likes,
    });
  } catch (error) {
    console.error("Backend incrementLikes crash:", error);
    return res.status(500).json({ message: error.message });
  }
};

export const sharePost = async (req, res) => {
  const { body } = req.body || {};
  const post_id = req.body?.post_id || req.body?.postId;

  try {
    const userId = getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ message: "Authentication required." });
    }
    if (!post_id || !mongoose.Types.ObjectId.isValid(post_id)) {
      return res.status(400).json({ message: "Valid post_id is required" });
    }

    const user = await User.findById(userId).select("_id name");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const originalPost = await Post.findById(post_id);
    if (!originalPost) {
      return res.status(404).json({ message: "Original post not found" });
    }

    const sharedMediaList = normalizeMediaList(originalPost);

    const sharedPost = new Post({
      userId: user._id,
      body: body || originalPost.body || "",
      media: sharedMediaList[0] || "",
      mediaList: sharedMediaList,
      filetype: originalPost.filetype || "",
      likes: [],
    });

    await sharedPost.save();

    await createNotification({
      recipientId: originalPost.userId,
      senderId: user._id,
      type: "POST_SHARE",
      title: "Post Shared",
      message: `${user.name} shared your post.`,
      link: `/dashboard?postId=${originalPost._id}`,
    });

    return res.status(201).json({
      message: "Post shared successfully",
      post: sharedPost,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};