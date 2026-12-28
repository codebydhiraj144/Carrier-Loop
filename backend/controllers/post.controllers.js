import mongoose from "mongoose";
import User from "../models/user.model.js";
import Post from "../models/posts.model.js";
import Comment from "../models/comments.model.js";
import Profile from "../models/profile.model.js";
import { createNotification } from "../utils/createNotification.js";

// Get the authenticated user's ID from supported authentication formats.
const getAuthUserId = (req) =>
  req.user?._id || req.user?.id || req.userId || null;

// Support both the current mediaList format and older single-media posts.
const normalizeMediaList = (post) => {
  if (Array.isArray(post?.mediaList) && post.mediaList.length > 0) {
    return post.mediaList.filter(Boolean);
  }
  return post?.media ? [post.media] : [];
};

const unverifiedResponse = (res, actionText) =>
  res.status(403).json({
    code: "EMAIL_NOT_VERIFIED",
    message: `Please verify your email address before ${actionText}.`,
  });

const notifySafely = async (label, payload) => {
  try {
    await createNotification(payload);
  } catch (error) {
    console.error(`${label} notification failed:`, error);
  }
};

export const activecheck = async (req, res) => {
  return res.status(200).json({ message: "RUNNING" });
};

// Create a post with text, uploaded media, and notifications for connections.
export const createPost = async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return res.status(401).json({ message: "Authentication required." });
    }

    const user = await User.findById(authUserId).select(
      "_id name username profilepicture isVerified"
    );
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Soft gate: allow browsing & login, require verified email to publish posts.
    if (!user.isVerified) {
      return unverifiedResponse(res, "publishing posts");
    }

    const body = (req.body?.body ?? "").trim();

    const uploadedFiles = Array.isArray(req.files)
      ? req.files
      : req.file
      ? [req.file]
      : [];

    const mediaList = uploadedFiles
      .map((f) => f.path || f.secure_url || f.filename)
      .filter(Boolean);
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

    // Notify connections without allowing notification failures to cancel post creation.
    if (connectionIds.length > 0) {
      const results = await Promise.allSettled(
        connectionIds
          .filter((connUserId) => String(connUserId) !== String(user._id))
          .map((connUserId) =>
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

// Fetch posts with author details, comments, and profile information.
export const getAllPosts = async (req, res) => {
  try {
    const posts = await Post.find()
      .populate("userId", "name username profilepicture")
      .sort({ createdAt: -1 });

    const postIds = posts.map((p) => p._id);
    const commentCounts = await Comment.aggregate([
      { $match: { postId: { $in: postIds } } },
      { $group: { _id: "$postId", count: { $sum: 1 } } },
    ]);
    const commentCountMap = new Map(
      commentCounts.map((c) => [String(c._id), c.count])
    );

    const userIds = posts.map((p) => p.userId?._id).filter(Boolean);
    const profiles = await Profile.find({ userId: { $in: userIds } });
    const profileMap = new Map(
      profiles.map((prof) => [String(prof.userId), prof])
    );

    // Attach profiles, normalize media, and include accurate comment counts.
    const enrichedPosts = posts.map((post) => {
      const obj = post.toObject();
      const prof = obj.userId?._id
        ? profileMap.get(String(obj.userId._id))
        : null;
      const count = commentCountMap.get(String(post._id)) ?? 0;
      return {
        ...obj,
        mediaList: normalizeMediaList(obj),
        commentsCount: count,
        userProfile: prof || null,
      };
    });

    return res.json({ posts: enrichedPosts });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Update a post only when the authenticated user owns it.
export const updatePost = async (req, res) => {
  const post_id = req.body?.post_id || req.body?.postId;
  const body = (req.body?.body ?? "").trim();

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
        .json({ message: "Unauthorized to update this post" });
    }

    const mediaList = normalizeMediaList(post);
    if (!body && mediaList.length === 0) {
      return res
        .status(400)
        .json({ message: "Post text or media is required." });
    }

    post.body = body;
    post.editedAt = new Date();
    await post.save();

    return res.status(200).json({
      message: "Post updated successfully",
      post,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Delete a post after verifying that it belongs to the current user.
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

    await Comment.deleteMany({ postId: post_id });
    await Post.deleteOne({ _id: post_id });
    return res.status(200).json({ message: "Post deleted successfully" });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Create comments or replies and notify the relevant users.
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

    const user = await User.findById(userId).select("_id name isVerified");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (!user.isVerified) {
      return unverifiedResponse(res, "commenting on posts");
    }

    const post = await Post.findById(post_id);
    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }

    const trimmedComment = commentBody.trim();
    const comment = new Comment({
      userId: user._id,
      postId: post._id,
      body: trimmedComment,
      comment: trimmedComment,
    });

    await comment.save();

    // Determine whether this is a reply so the parent commenter can be notified.
    let parentComment = null;
    if (parentCommentId && mongoose.Types.ObjectId.isValid(parentCommentId)) {
      parentComment = await Comment.findById(parentCommentId).select("userId");
    }

    const isReply = Boolean(parentComment && parentComment.userId);
    const commenterId = String(user._id);
    const postOwnerId = String(post.userId);
    const parentOwnerId = isReply ? String(parentComment.userId) : null;
    const postLink = `/dashboard?postId=${post._id}&openComments=1`;
    const preview = trimmedComment.slice(0, 50);

    if (isReply && parentOwnerId && parentOwnerId !== commenterId) {
      await notifySafely("POST_REPLY", {
        recipientId: parentComment.userId,
        senderId: user._id,
        type: "POST_COMMENT",
        title: "New Reply",
        message: `${user.name} replied to your comment: "${preview}"`,
        link: postLink,
      });
    }

    if (postOwnerId !== commenterId && postOwnerId !== parentOwnerId) {
      await notifySafely("POST_COMMENT", {
        recipientId: post.userId,
        senderId: user._id,
        type: "POST_COMMENT",
        title: isReply ? "New Reply on Your Post" : "New Comment",
        message: isReply
          ? `${user.name} replied to a comment on your post: "${preview}"`
          : `${user.name} commented on your post: "${preview}"`,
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

// Retrieve comments with their authors' profile information.
export const getCommentsByPost = async (req, res) => {
  const post_id = req.query?.post_id || req.query?.postId;

  try {
    if (!post_id || !mongoose.Types.ObjectId.isValid(post_id)) {
      return res
        .status(400)
        .json({ message: "Valid post_id query parameter is required" });
    }

    const comments = await Comment.find({ postId: post_id })
      .populate("userId", "name username profilepicture")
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

// Allow comment deletion only by its original author.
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

// Toggle a user's like and notify the post owner when a new like is added.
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

    const user = await User.findById(userId).select("_id name isVerified");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (!user.isVerified) {
      return unverifiedResponse(res, "liking posts");
    }

    const existingPost = await Post.findOne({ _id: post_id, likes: user._id });

    let updatedPost;
    let isLiked = false;

    // Use MongoDB set operators to add or remove the user's like.
    if (existingPost) {
      updatedPost = await Post.findByIdAndUpdate(
        post_id,
        { $pull: { likes: user._id } },
        { new: true }
      );
      isLiked = false;
    } else {
      updatedPost = await Post.findByIdAndUpdate(
        post_id,
        { $addToSet: { likes: user._id } },
        { new: true }
      );
      isLiked = true;
    }

    if (!updatedPost) {
      return res.status(404).json({ message: "Post not found" });
    }

    if (isLiked && String(updatedPost.userId) !== String(user._id)) {
      await notifySafely("POST_LIKE", {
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

// Share an existing post by creating a new post with its content and media.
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

    const user = await User.findById(userId).select("_id name isVerified");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (!user.isVerified) {
      return unverifiedResponse(res, "sharing posts");
    }

    const originalPost = await Post.findById(post_id);
    if (!originalPost) {
      return res.status(404).json({ message: "Original post not found" });
    }

    const sharedMediaList = normalizeMediaList(originalPost);

    const sharedPost = new Post({
      userId: user._id,
      body: (body ?? "").trim() || originalPost.body || "",
      media: sharedMediaList[0] || "",
      mediaList: sharedMediaList,
      filetype: originalPost.filetype || "",
      likes: [],
    });

    await sharedPost.save();

    if (String(originalPost.userId) !== String(user._id)) {
      await notifySafely("POST_SHARE", {
        recipientId: originalPost.userId,
        senderId: user._id,
        type: "POST_SHARE",
        title: "Post Shared",
        message: `${user.name} shared your post.`,
        link: `/dashboard?postId=${originalPost._id}`,
      });
    }

    return res.status(201).json({
      message: "Post shared successfully",
      post: sharedPost,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};