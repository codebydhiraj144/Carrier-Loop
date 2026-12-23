import { createSlice } from "@reduxjs/toolkit";
import {
  loginUser,
  registerUser,
  getAboutUser,
  getAllUsers,
  getMyConnectionRequests,
  acceptConnectionRequest,
} from "@/config/redux/action/authAction";

const initialState = {
  user: null,
  profile: null,
  role: "student",
  isTokenThere: false,
  profileFetched: false,
  connections: [],
  connectionRequest: [],
  all_users: [],
  isLoading: false,
  isError: false,
  isSuccess: false,
  loggedIn: false,
  message: "",
  all_profiles_fetched: false,
};

const clearAuthStorage = () => {
  if (typeof window !== "undefined") {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    localStorage.removeItem("user");
  }
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    reset: () => {
      clearAuthStorage();
      return { ...initialState };
    },
    handleLoginUser: (state) => {
      state.message = "hello";
    },
    emptyMessage: (state) => {
      state.message = "";
      state.isError = false;
    },
    setTokenIsThere: (state) => {
      state.isTokenThere = true;
    },
    setTokenIsNotThere: (state) => {
      clearAuthStorage();
      state.isTokenThere = false;
      state.loggedIn = false;
      state.profileFetched = false;
      state.user = null;
      state.profile = null;
    },
  },
  extraReducers: (builder) => {
    builder
      // Login
      .addCase(loginUser.pending, (state) => {
        state.isLoading = true;
        state.isError = false;
        state.isSuccess = false;
        state.message = "knocking the door";
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        const userObj = action.payload?.user || null;
        const verified = userObj?.isVerified === true;
        const resolvedRole =
          action.payload?.role ||
          userObj?.role ||
          state.role ||
          "student";

        state.isLoading = false;
        state.isError = false;
        state.isSuccess = true;
        state.user = userObj;
        state.role = resolvedRole;
        state.loggedIn = verified;
        state.isTokenThere = Boolean(verified && action.payload?.token);
        state.message = verified
          ? "login success"
          : action.payload?.message || "Please verify your email before signing in.";
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.isLoading = false;
        state.isError = true;
        state.isSuccess = false;
        state.loggedIn = false;
        state.isTokenThere = false;
        state.message = action.payload;
      })

      // Register
      .addCase(registerUser.pending, (state) => {
        state.isLoading = true;
        state.isError = false;
        state.isSuccess = false;
        state.message = "Registering you";
      })
      .addCase(registerUser.fulfilled, (state, action) => {
        const userObj = action.payload?.user || null;
        const verified = userObj?.isVerified === true;
        const resolvedRole =
          action.payload?.role ||
          userObj?.role ||
          state.role ||
          "student";

        state.isLoading = false;
        state.isError = false;
        state.isSuccess = true;
        state.user = userObj;
        state.role = resolvedRole;
        state.loggedIn = verified;
        state.isTokenThere = Boolean(verified && action.payload?.token);
        state.message =
          action.payload?.message ||
          "User Created. Verification code sent to email.";
      })
      .addCase(registerUser.rejected, (state, action) => {
        state.isLoading = false;
        state.isError = true;
        state.isSuccess = false;
        state.loggedIn = false;
        state.message = action.payload;
      })

      // Get User Profile
      .addCase(getAboutUser.pending, (state) => {
        state.isError = false;
      })
      .addCase(getAboutUser.fulfilled, (state, action) => {
        const profile = action.payload?.profile || null;
        const userObj = profile?.userId || state.user || null;
        const verified = userObj?.isVerified !== false;
        const resolvedRole =
          userObj?.role ||
          profile?.role ||
          state.role ||
          "student";

        state.isError = false;
        state.loggedIn = verified;
        state.isTokenThere = verified;
        state.profileFetched = true;
        state.profile = profile;
        state.user = userObj;
        state.role = resolvedRole;
        state.connections = action.payload?.connections || [];
        state.connectionRequest = action.payload?.connectionRequest || [];
      })
      .addCase(getAboutUser.rejected, (state, action) => {
        state.isError = true;
        state.loggedIn = false;
        state.isTokenThere = false;
        state.profileFetched = false;
        state.user = null;
        state.profile = null;
        state.message = action.payload;
        clearAuthStorage();
      })

      // Get All Users
      .addCase(getAllUsers.fulfilled, (state, action) => {
        state.all_profiles_fetched = true;
        state.all_users = action.payload?.profiles || action.payload || [];
      })

      // Get Incoming Connection Requests
      .addCase(getMyConnectionRequests.fulfilled, (state, action) => {
        state.connectionRequest = (action.payload || []).filter(
          (req) => !req.status_accepted
        );
      })
      .addCase(getMyConnectionRequests.rejected, (state, action) => {
        state.message = action.payload;
      })

      // Accept / Ignore Connection Request
      .addCase(acceptConnectionRequest.fulfilled, (state, action) => {
        state.connectionRequest = state.connectionRequest.filter(
          (req) => req._id !== action.payload.requestId
        );
      });
  },
});

export const {
  reset,
  handleLoginUser,
  emptyMessage,
  setTokenIsThere,
  setTokenIsNotThere,
} = authSlice.actions;

export default authSlice.reducer;