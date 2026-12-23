import { createAsyncThunk } from "@reduxjs/toolkit";
import { clientServer } from "@/config";

const normalizeError = (err) => {
  const status = err?.response?.status ?? err?.status;
  const data = err?.response?.data;

  if (typeof data === "string") {
    return { status, message: data };
  }
  if (data && typeof data === "object") {
    return {
      status,
      ...data,
      message: data.message || err?.message || "Request failed",
    };
  }
  return { status, message: err?.message || "Network error" };
};

export const loginUser = createAsyncThunk(
  "user/login",
  async (user, thunkAPI) => {
    try {
      const email = String(user?.email || "").trim();
      const password = user?.password || "";

      const response = await clientServer.post("/login", {
        email,
        password,
      });

      const data = response.data || {};
      const userObj = data.user || null;

      if (!data.token && !userObj) {
        return thunkAPI.rejectWithValue({
          status: response.status,
          message: data.message || "Login failed",
        });
      }

      const isVerified = userObj?.isVerified !== false;
      const role = data.role || userObj?.role || "student";

      if (typeof window !== "undefined" && isVerified && data.token) {
        localStorage.setItem("token", data.token);
        localStorage.setItem("role", role);
        if (userObj) {
          localStorage.setItem("user", JSON.stringify(userObj));
        }
      }

      return {
        token: data.token || null,
        role,
        user: userObj || { email, role },
        message: data.message,
      };
    } catch (err) {
      return thunkAPI.rejectWithValue(normalizeError(err));
    }
  },
  {
    condition: (_, { getState }) => {
      const auth = getState()?.auth;
      return !auth?.isLoading;
    },
  }
);

export const registerUser = createAsyncThunk(
  "user/register",
  async (user, thunkAPI) => {
    try {
      const normalizedRole = user.role === "recruiter" ? "recruiter" : "student";

      const response = await clientServer.post("/register", {
        name: String(user.name || "").trim(),
        email: String(user.email || "").trim(),
        password: user.password,
        username: String(user.username || "").trim(),
        role: normalizedRole,
        companyName:
          normalizedRole === "recruiter" ? String(user.companyName || "").trim() : "",
      });

      return response.data;
    } catch (err) {
      return thunkAPI.rejectWithValue(normalizeError(err));
    }
  },
  {
    condition: (_, { getState }) => {
      const auth = getState()?.auth;
      return !auth?.isLoading;
    },
  }
);

export const getAboutUser = createAsyncThunk(
  "user/getAboutUser",
  async (_, thunkAPI) => {
    try {
      const response = await clientServer.get("/get_user_and_profile");
      return thunkAPI.fulfillWithValue(response.data);
    } catch (err) {
      return thunkAPI.rejectWithValue(normalizeError(err));
    }
  }
);

export const getAllUsers = createAsyncThunk(
  "user/getAllUsers",
  async (_, thunkAPI) => {
    try {
      const response = await clientServer.get("/user/get_all_users");
      return thunkAPI.fulfillWithValue(response.data);
    } catch (err) {
      return thunkAPI.rejectWithValue(normalizeError(err));
    }
  }
);

export const getMyConnectionRequests = createAsyncThunk(
  "user/getMyConnectionRequests",
  async (_, thunkAPI) => {
    try {
      const response = await clientServer.get("/user/user_connection_request");
      return thunkAPI.fulfillWithValue(response.data?.connections || []);
    } catch (err) {
      return thunkAPI.rejectWithValue(normalizeError(err));
    }
  }
);

export const acceptConnectionRequest = createAsyncThunk(
  "user/acceptConnectionRequest",
  async ({ requestId, action_type }, thunkAPI) => {
    try {
      const response = await clientServer.post("/user/accept_connection_request", {
        requestId,
        action_type,
      });
      return thunkAPI.fulfillWithValue({
        requestId,
        action_type,
        data: response.data,
      });
    } catch (err) {
      return thunkAPI.rejectWithValue(normalizeError(err));
    }
  }
);