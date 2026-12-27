import { createSlice } from "@reduxjs/toolkit";
import {
  createPost,
  deletePost,
  getAllComments,
  getAllposts,
  incrementLikes,
  postComment,
  sharePost,
  updatePost,
} from "../../action/postAction";

const initialState = {
  posts: [],
  isError: false,
  postfetched: false,
  isloggedin: false,
  comments: [],
  isLoading: false,
  isSubmitting: false,
  message: "",
  errorCode: null,
  postId: "",
};

const extractErrorMessage = (payload, fallback = "Something went wrong") => {
  if (typeof payload === "string") return payload;
  return payload?.message || fallback;
};

// Clone before sorting so Redux state remains immutable; newest posts lead the feed
const sortNewestFirst = (list = []) =>
  [...list].sort(
    (a, b) => new Date(b?.createdAt || 0) - new Date(a?.createdAt || 0)
  );

const upsertPostTop = (posts, post) => {
  if (!post?._id) return posts;
  return [
    post,
    ...posts.filter((p) => String(p._id) !== String(post._id)),
  ];
};

const postSlice = createSlice({
  name: "post",
  initialState,
  reducers: {
    reset: () => initialState,
    clearPostFeedback: (state) => {
      state.isError = false;
      state.message = "";
      state.errorCode = null;
    },
    // Clear active comment drawer state when switching or closing a post thread
    resetpostId: (state) => {
      state.postId = "";
      state.comments = [];
    },
  },
  extraReducers: (builder) => {
    builder
      // --- Feed ---
      .addCase(getAllposts.pending, (state) => {
        state.isLoading = true;
        state.isError = false;
        state.errorCode = null;
      })
      .addCase(getAllposts.fulfilled, (state, action) => {
        state.isLoading = false;
        state.isError = false;
        state.errorCode = null;
        state.postfetched = true;
        const payload = action.payload;
        const incoming = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.posts)
            ? payload.posts
            : [];
        state.posts = sortNewestFirst(incoming);
      })
      .addCase(getAllposts.rejected, (state, action) => {
        state.isLoading = false;
        state.isError = true;
        state.errorCode = action.payload?.code || null;
        state.message = extractErrorMessage(
          action.payload,
          "Failed to load posts"
        );
      })

      // --- Create Post ---
      .addCase(createPost.pending, (state) => {
        state.isSubmitting = true;
        state.isError = false;
        state.errorCode = null;
      })
      .addCase(createPost.fulfilled, (state, action) => {
        state.isSubmitting = false;
        state.isError = false;
        state.errorCode = null;
        state.message = action.payload?.message || "Post created successfully";
        state.posts = upsertPostTop(state.posts, action.payload?.post);
      })
      .addCase(createPost.rejected, (state, action) => {
        state.isSubmitting = false;
        state.isError = true;
        state.errorCode = action.payload?.code || null;
        state.message = extractErrorMessage(
          action.payload,
          "Failed to create post"
        );
      })

      // --- Update Post ---
      .addCase(updatePost.fulfilled, (state, action) => {
        const updated = action.payload?.post;
        const targetId = updated?._id || action.payload?.post_id;
        if (!targetId) return;
        state.posts = state.posts.map((p) => {
          if (String(p._id) !== String(targetId)) return p;
          return updated
            ? { ...p, ...updated }
            : { ...p, body: action.payload.body };
        });
      })
      .addCase(updatePost.rejected, (state, action) => {
        state.isError = true;
        state.errorCode = action.payload?.code || null;
        state.message = extractErrorMessage(
          action.payload,
          "Failed to update post"
        );
      })

      // --- Delete Post ---
      .addCase(deletePost.fulfilled, (state, action) => {
        const deletedId = action.payload?.post_id;
        if (deletedId) {
          state.posts = state.posts.filter(
            (p) => String(p._id) !== String(deletedId)
          );
        }
      })
      .addCase(deletePost.rejected, (state, action) => {
        state.isError = true;
        state.errorCode = action.payload?.code || null;
        state.message = extractErrorMessage(
          action.payload,
          "Failed to delete post"
        );
      })

      // --- Likes ---
      .addCase(incrementLikes.fulfilled, (state, action) => {
        const { post_id, likes, likesCount } = action.payload || {};
        if (!post_id) return;
        state.posts = state.posts.map((p) => {
          if (String(p._id) !== String(post_id)) return p;
          const nextLikes = Array.isArray(likes) ? likes : p.likes;
          const nextCount =
            typeof likesCount === "number"
              ? likesCount
              : Array.isArray(nextLikes)
                ? nextLikes.length
                : p.likesCount;
          return {
            ...p,
            ...(Array.isArray(likes) ? { likes } : {}),
            ...(typeof nextCount === "number" ? { likesCount: nextCount } : {}),
          };
        });
      })
      .addCase(incrementLikes.rejected, (state, action) => {
        state.isError = true;
        state.errorCode = action.payload?.code || null;
        state.message = extractErrorMessage(
          action.payload,
          "Failed to update like"
        );
      })

      // --- Comments ---
      .addCase(getAllComments.fulfilled, (state, action) => {
        state.postId = action.payload.post_id;
        state.comments = Array.isArray(action.payload.comments)
          ? action.payload.comments
          : action.payload.comments?.comments || [];
      })
      .addCase(getAllComments.rejected, (state, action) => {
        state.isError = true;
        state.errorCode = action.payload?.code || null;
        state.message = extractErrorMessage(
          action.payload,
          "Failed to load comments"
        );
      })
      .addCase(postComment.fulfilled, (state, action) => {
        const createdComment = action.payload?.comment;
        if (createdComment?._id) {
          state.comments = [
            createdComment,
            ...state.comments.filter(
              (c) => String(c._id) !== String(createdComment._id)
            ),
          ];
        }
      })
      .addCase(postComment.rejected, (state, action) => {
        state.isError = true;
        state.errorCode = action.payload?.code || null;
        state.message = extractErrorMessage(
          action.payload,
          "Failed to post comment"
        );
      })

      // --- Share Post ---
      .addCase(sharePost.pending, (state) => {
        state.isSubmitting = true;
        state.isError = false;
        state.errorCode = null;
      })
      .addCase(sharePost.fulfilled, (state, action) => {
        state.isSubmitting = false;
        state.isError = false;
        state.errorCode = null;
        state.message = action.payload?.message || "Post shared successfully";
        state.posts = upsertPostTop(state.posts, action.payload?.post);
      })
      .addCase(sharePost.rejected, (state, action) => {
        state.isSubmitting = false;
        state.isError = true;
        state.errorCode = action.payload?.code || null;
        state.message = extractErrorMessage(
          action.payload,
          "Failed to share post"
        );
      });
  },
});

export const { reset, clearPostFeedback, resetpostId } = postSlice.actions;
export default postSlice.reducer;