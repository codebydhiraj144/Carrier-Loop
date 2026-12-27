import { createAsyncThunk } from "@reduxjs/toolkit";
import { clientServer } from "@/config";

// Normalize Axios/network errors so reducers can inspect `status` and `code` (e.g. EMAIL_NOT_VERIFIED)
const normalizeError = (err, fallbackMessage = "Something went wrong") => {
  const status = err?.response?.status ?? err?.status;
  const data = err?.response?.data;

  if (typeof data === "string") {
    return { status, message: data };
  }
  if (data && typeof data === "object") {
    return {
      status,
      ...data,
      message: data.message || err?.message || fallbackMessage,
    };
  }
  return { status, message: err?.message || fallbackMessage };
};

const resolvePostId = (input) =>
  String(
    (typeof input === "string" ? input : input?.post_id || input?.postId) || ""
  ).trim();

// Fetch public/feed posts for the main CareerLoop timeline
export const getAllposts = createAsyncThunk(
  "post/getAllposts",
  async (_, thunkAPI) => {
    try {
      const response = await clientServer.get("/posts");
      return response.data;
    } catch (e) {
      return thunkAPI.rejectWithValue(normalizeError(e));
    }
  }
);

// Upload a new post as multipart FormData, normalizing single-file and multi-file inputs
export const createPost = createAsyncThunk(
  "post/createPost",
  async (post = {}, thunkAPI) => {
    const { files, file, body } = post;

    try {
      const formData = new FormData();
      formData.append("body", body ?? "");

      const fileList =
        Array.isArray(files) && files.length > 0
          ? files
          : file
            ? [file]
            : [];

      fileList.forEach((item) => {
        if (item) {
          formData.append("media", item);
        }
      });

      const response = await clientServer.post("/post", formData);

      if (response.status === 200 || response.status === 201) {
        return response.data;
      }
      return thunkAPI.rejectWithValue({
        status: response.status,
        message: "Something went wrong",
      });
    } catch (e) {
      return thunkAPI.rejectWithValue(normalizeError(e));
    }
  }
);

// Update post text; sends both post_id and postId for backend route compatibility
export const updatePost = createAsyncThunk(
  "post/updatePost",
  async (postData, thunkAPI) => {
    const postId = resolvePostId(postData);
    if (!postId) {
      return thunkAPI.rejectWithValue({
        status: 400,
        message: "Post ID is required",
      });
    }

    try {
      const body = postData?.body ?? "";

      const response = await clientServer.put("/update_post", {
        post_id: postId,
        postId,
        body,
      });

      return thunkAPI.fulfillWithValue({
        ...response.data,
        post_id: postId,
        body,
      });
    } catch (e) {
      return thunkAPI.rejectWithValue(normalizeError(e));
    }
  }
);

// Axios DELETE requires payloads under `data` to pass identifiers in the request body
export const deletePost = createAsyncThunk(
  "post/deletePost",
  async (postData, thunkAPI) => {
    const postId = resolvePostId(postData);
    if (!postId) {
      return thunkAPI.rejectWithValue({
        status: 400,
        message: "Post ID is required",
      });
    }

    try {
      const response = await clientServer.delete("/delete_post", {
        data: {
          post_id: postId,
          postId,
        },
      });
      return thunkAPI.fulfillWithValue({
        ...response.data,
        post_id: postId,
      });
    } catch (e) {
      return thunkAPI.rejectWithValue(normalizeError(e));
    }
  }
);

// Toggle/increment reaction count on a post; reducer reconciles the updated state
export const incrementLikes = createAsyncThunk(
  "post/incrementLike",
  async (post, thunkAPI) => {
    const postId = resolvePostId(post);
    if (!postId) {
      return thunkAPI.rejectWithValue({
        status: 400,
        message: "Post ID is required",
      });
    }

    try {
      const response = await clientServer.post("/increment_post_like", {
        post_id: postId,
        postId,
      });
      return thunkAPI.fulfillWithValue({
        ...response.data,
        post_id: postId,
      });
    } catch (e) {
      return thunkAPI.rejectWithValue(normalizeError(e));
    }
  }
);

// Fetch comments for a post and attach post_id so the reducer keys threads properly
export const getAllComments = createAsyncThunk(
  "post/getAllComments",
  async (postData, thunkAPI) => {
    const postId = resolvePostId(postData);
    if (!postId) {
      return thunkAPI.rejectWithValue({
        status: 400,
        message: "Post ID is required",
      });
    }

    try {
      const response = await clientServer.get("/get_comments", {
        params: {
          post_id: postId,
          postId,
        },
      });
      return thunkAPI.fulfillWithValue({
        comments: response.data?.comments || response.data || [],
        post_id: postId,
      });
    } catch (e) {
      return thunkAPI.rejectWithValue(normalizeError(e));
    }
  }
);

// Create a top-level comment or nested reply when parentCommentId is provided
export const postComment = createAsyncThunk(
  "post/postComment",
  async ({ post_id, postId, commentBody, parentCommentId = null } = {}, thunkAPI) => {
    const targetId = resolvePostId(post_id || postId);
    const trimmedBody = String(commentBody ?? "").trim();

    if (!targetId) {
      return thunkAPI.rejectWithValue({
        status: 400,
        message: "Post ID is required",
      });
    }
    if (!trimmedBody) {
      return thunkAPI.rejectWithValue({
        status: 400,
        message: "Comment cannot be empty",
      });
    }

    try {
      const response = await clientServer.post("/comment", {
        post_id: targetId,
        postId: targetId,
        commentBody: trimmedBody,
        body: trimmedBody,
        ...(parentCommentId ? { parentCommentId } : {}),
      });
      const data =
        response.data && typeof response.data === "object"
          ? response.data
          : { data: response.data };

      return thunkAPI.fulfillWithValue({
        ...data,
        post_id: targetId,
        parentCommentId: parentCommentId || null,
      });
    } catch (e) {
      return thunkAPI.rejectWithValue(normalizeError(e));
    }
  }
);

// Repost/share an existing post (gated by email verification on the backend)
export const sharePost = createAsyncThunk(
  "post/sharePost",
  async ({ post_id, postId, body = "" } = {}, thunkAPI) => {
    const targetId = resolvePostId(post_id || postId);
    if (!targetId) {
      return thunkAPI.rejectWithValue({
        status: 400,
        message: "Post ID is required",
      });
    }

    try {
      const response = await clientServer.post("/share_post", {
        post_id: targetId,
        postId: targetId,
        body: String(body ?? ""),
      });
      const data =
        response.data && typeof response.data === "object"
          ? response.data
          : { data: response.data };

      return thunkAPI.fulfillWithValue({
        ...data,
        post_id: targetId,
      });
    } catch (e) {
      return thunkAPI.rejectWithValue(normalizeError(e));
    }
  }
);