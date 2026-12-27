import { createAsyncThunk } from "@reduxjs/toolkit";
import { clientServer } from "@/config";

// Flatten Axios/network errors into a consistent payload for Redux reducers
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

// Safely persist auth metadata in localStorage (ignores quota/privacy errors)
const persistAuthSession = ({ token, role, user }) => {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      localStorage.setItem("token", token);
    }
    if (role) {
      localStorage.setItem("role", role);
    }
    if (user) {
      localStorage.setItem("user", JSON.stringify(user));
    }
  } catch (_) {}
};

// Sync isVerified flag onto persisted user object without overwriting other fields
const persistVerifiedUser = () => {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem("user");
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      localStorage.setItem(
        "user",
        JSON.stringify({ ...parsed, isVerified: true })
      );
    }
  } catch (_) {}
};

// Clear client-side session artifacts after logout or expired token handling
const clearAuthSession = () => {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    localStorage.removeItem("user");
  } catch (_) {}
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

      const role = String(
        data.role || userObj?.role || "student"
      ).toLowerCase();

      persistAuthSession({ token: data.token, role, user: userObj });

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
    // Block duplicate login dispatches while a request is already in flight
    condition: (_, { getState }) => {
      const auth = getState()?.auth;
      return !auth?.isLoading;
    },
  }
);

export const googleAuthUser = createAsyncThunk(
  "user/googleAuth",
  async ({ idToken, role, companyName }, thunkAPI) => {
    try {
      const normalizedRole = role === "recruiter" ? "recruiter" : "student";
      const response = await clientServer.post("/google-login", {
        idToken,
        role: normalizedRole,
        companyName:
          normalizedRole === "recruiter"
            ? String(companyName || "").trim()
            : "",
      });

      const data = response.data || {};
      const userObj = data.user || null;
      const resolvedRole = String(
        data.role || userObj?.role || normalizedRole
      ).toLowerCase();

      persistAuthSession({
        token: data.token,
        role: resolvedRole,
        user: userObj,
      });

      return {
        token: data.token || null,
        role: resolvedRole,
        user: userObj,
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
      const requestedRole = user.role === "recruiter" ? "recruiter" : "student";

      const response = await clientServer.post("/register", {
        name: String(user.name || "").trim(),
        email: String(user.email || "").trim(),
        password: user.password,
        username: String(user.username || "").trim(),
        role: requestedRole,
        companyName:
          requestedRole === "recruiter"
            ? String(user.companyName || "").trim()
            : "",
      });

      const data = response.data || {};
      const resolvedRole = String(
        data.role || data.user?.role || requestedRole
      ).toLowerCase();

      persistAuthSession({
        token: data.token,
        role: resolvedRole,
        user: data.user,
      });

      return { ...data, role: resolvedRole };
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

export const sendVerificationEmail = createAsyncThunk(
  "user/sendVerificationEmail",
  async (_, thunkAPI) => {
    try {
      const response = await clientServer.post("/send-verification");
      return thunkAPI.fulfillWithValue(response.data);
    } catch (err) {
      return thunkAPI.rejectWithValue(normalizeError(err));
    }
  }
);

export const verifyEmailToken = createAsyncThunk(
  "user/verifyEmailToken",
  async (token, thunkAPI) => {
    try {
      const cleanToken = String(token || "").trim();
      const response = await clientServer.get("/verify-email", {
        params: { token: cleanToken },
      });

      persistVerifiedUser();
      return thunkAPI.fulfillWithValue(response.data);
    } catch (err) {
      return thunkAPI.rejectWithValue(normalizeError(err));
    }
  }
);

export const logoutUser = createAsyncThunk(
  "user/logout",
  async (_, thunkAPI) => {
    try {
      await clientServer.post("/logout");
    } catch (_) {
      // Still clear local state if the server token is already expired/revoked
    } finally {
      clearAuthSession();
    }
    return thunkAPI.fulfillWithValue({ loggedOut: true });
  }
);

export const getAboutUser = createAsyncThunk(
  "user/getAboutUser",
  async (_, thunkAPI) => {
    try {
      const response = await clientServer.get("/get_user_and_profile");
      const data = response.data || {};
      if (data.user) {
        persistAuthSession({
          role: String(data.user.role || "").toLowerCase() || undefined,
          user: data.user,
        });
      }
      return thunkAPI.fulfillWithValue(data);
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

// Return requestId/action_type so the reducer can update the pending list without refetching
export const acceptConnectionRequest = createAsyncThunk(
  "user/acceptConnectionRequest",
  async ({ requestId, action_type }, thunkAPI) => {
    try {
      const response = await clientServer.post(
        "/user/accept_connection_request",
        {
          requestId,
          action_type,
        }
      );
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