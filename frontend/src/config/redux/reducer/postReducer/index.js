import { createSlice } from "@reduxjs/toolkit";
import {
  createPost,
  deletePost,
  getAllComments,
  getAllposts,
  incrementLikes,
} from "../../action/postAction";

const initialState = {
  posts: [],
  isError: false,
  postfetched: false,
  isloggedin: false,
  comments: [],
  isLoading: false,
  message: "",
  postId: "",
};

const sortNewestFirst = (list = []) =>
  [...list].sort(
    (a, b) => new Date(b?.createdAt || 0) - new Date(a?.createdAt || 0)
  );

const postSlice = createSlice({
  name: "post",
  initialState,
  reducers: {
    reset: () => initialState,
    resetpostId: (state) => {
      state.postId = "";
      state.comments = [];
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(getAllposts.pending, (state) => {
        state.isLoading = true;
        state.message = "knocking the door";
      })
      .addCase(getAllposts.fulfilled, (state, action) => {
        state.isLoading = false;
        state.isError = false;
        state.postfetched = true;
        const incoming = Array.isArray(action.payload?.posts)
          ? action.payload.posts
          : [];
        state.posts = sortNewestFirst(incoming);
      })
      .addCase(getAllposts.rejected, (state, action) => {
        state.isLoading = false;
        state.isError = true;
        state.message = action.payload;
      })
      .addCase(createPost.fulfilled, (state, action) => {
        const created = action.payload?.post;
        if (created?._id) {
          state.posts = [
            created,
            ...state.posts.filter((p) => String(p._id) !== String(created._id)),
          ];
        }
      })
      .addCase(deletePost.fulfilled, (state, action) => {
        const deletedId = action.payload?.post_id;
        if (deletedId) {
          state.posts = state.posts.filter(
            (p) => String(p._id) !== String(deletedId)
          );
        }
      })
      .addCase(incrementLikes.fulfilled, (state, action) => {
        const { post_id, likes, likesCount } = action.payload || {};
        if (!post_id) return;
        state.posts = state.posts.map((p) => {
          if (String(p._id) !== String(post_id)) return p;
          return {
            ...p,
            ...(Array.isArray(likes) ? { likes } : {}),
            ...(typeof likesCount === "number" ? { likesCount } : {}),
          };
        });
      })
      .addCase(getAllComments.fulfilled, (state, action) => {
        state.postId = action.payload.post_id;
        state.comments =
          action.payload.comments?.comments || action.payload.comments || [];
      });
  },
});

export const { reset, resetpostId } = postSlice.actions;
export default postSlice.reducer;