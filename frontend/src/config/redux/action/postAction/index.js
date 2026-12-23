import { createAsyncThunk } from "@reduxjs/toolkit";
import { clientServer } from "@/config";

const getToken = () =>
  typeof window !== "undefined" ? localStorage.getItem("token") || "" : "";

export const getAllposts = createAsyncThunk(
  "post/getAllposts",
  async (_, thunkAPI) => {
    try {
      const response = await clientServer.get("/posts");
      return response.data;
    } catch (e) {
      return thunkAPI.rejectWithValue(
        e.response?.data?.message || e.message || "Something went wrong"
      );
    }
  }
);

export const createPost = createAsyncThunk(
  "post/createPost",
  async (post = {}, thunkAPI) => {
    const { files, file, body } = post;

    try {
      const token = getToken();
      const formData = new FormData();
      formData.append("body", body ?? "");
      if (token) {
        formData.append("token", token);
      }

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
      return thunkAPI.rejectWithValue("Something went wrong");
    } catch (e) {
      return thunkAPI.rejectWithValue(
        e.response?.data?.message || e.message || "Something went wrong"
      );
    }
  }
);

export const deletePost = createAsyncThunk(
  "post/deletePost",
  async (postData, thunkAPI) => {
    try {
      const token = getToken();
      const postId = postData?.post_id || postData?.postId;
      const response = await clientServer.delete("/delete_post", {
        data: {
          token,
          post_id: postId,
          postId,
        },
      });
      return thunkAPI.fulfillWithValue({
        ...response.data,
        post_id: postId,
      });
    } catch (e) {
      return thunkAPI.rejectWithValue(
        e.response?.data?.message || e.message || "Something went wrong"
      );
    }
  }
);

export const incrementLikes = createAsyncThunk(
  "post/incrementLike",
  async (post, thunkAPI) => {
    try {
      const token = getToken();
      const postId = post?.post_id || post?.postId;
      const response = await clientServer.post("/increment_post_like", {
        token,
        post_id: postId,
        postId,
      });
      return thunkAPI.fulfillWithValue({
        ...response.data,
        post_id: postId,
      });
    } catch (e) {
      return thunkAPI.rejectWithValue(
        e.response?.data?.message || e.message || "Something went wrong"
      );
    }
  }
);

export const getAllComments = createAsyncThunk(
  "post/getAllComments",
  async (postData, thunkAPI) => {
    try {
      const postId = postData?.post_id || postData?.postId;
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
      return thunkAPI.rejectWithValue(
        e.response?.data?.message || e.message || "Something went wrong"
      );
    }
  }
);

export const postComment = createAsyncThunk(
  "post/postComment",
  async ({ post_id, commentBody, parentCommentId = null }, thunkAPI) => {
    try {
      const token = getToken();
      const response = await clientServer.post("/comment", {
        token,
        post_id,
        postId: post_id,
        commentBody,
        body: commentBody,
        ...(parentCommentId ? { parentCommentId } : {}),
      });
      return response.data;
    } catch (e) {
      return thunkAPI.rejectWithValue(
        e.response?.data?.message || e.message || "Something went wrong"
      );
    }
  }
);