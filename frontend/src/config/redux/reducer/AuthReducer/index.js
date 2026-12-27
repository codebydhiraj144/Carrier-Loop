import { createSlice } from "@reduxjs/toolkit";
import {
  loginUser,
  googleAuthUser,
  registerUser,
  sendVerificationEmail,
  verifyEmailToken,
  logoutUser,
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
  loginLoading: false,
  googleLoading: false,
  registerLoading: false,
  isError: false,
  isSuccess: false,
  loggedIn: false,
  message: "",
  all_profiles_fetched: false,
  verificationLoading: false,
  verificationSent: false,
  verificationError: "",
  verificationMessage: "",
};

const extractErrorMessage = (payload, fallback = "Something went wrong") => {
  if (typeof payload === "string") return payload;
  return payload?.message || fallback;
};

const clearAuthStorage = () => {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    localStorage.removeItem("user");
  } catch (_) {}
};

const syncAuthStorage = (token, role, user) => {
  if (typeof window === "undefined") return;
  try {
    if (token) localStorage.setItem("token", token);
    if (role) localStorage.setItem("role", role);
    if (user) localStorage.setItem("user", JSON.stringify(user));
  } catch (_) {}
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    reset: () => {
      clearAuthStorage();
      return { ...initialState };
    },
    emptyMessage: (state) => {
      state.message = "";
      state.isError = false;
      state.isSuccess = false;
      state.verificationError = "";
      state.verificationMessage = "";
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
      state.role = "student";
      state.verificationSent = false;
      state.verificationError = "";
      state.verificationMessage = "";
    },
  },
  extraReducers: (builder) => {
    builder
      // --- Login ---
      .addCase(loginUser.pending, (state) => {
        state.isLoading = true;
        state.loginLoading = true;
        state.isError = false;
        state.isSuccess = false;
        state.message = "Signing you in...";
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        const userObj = action.payload?.user || null;
        const token = action.payload?.token || "";
        const resolvedRole = String(
          action.payload?.role || userObj?.role || state.role || "student"
        ).toLowerCase();

        state.isLoading = false;
        state.loginLoading = false;
        state.isError = false;
        state.isSuccess = true;
        state.user = userObj;
        state.role = resolvedRole;
        state.loggedIn = Boolean(token || userObj);
        state.isTokenThere = Boolean(token);
        state.message = action.payload?.message || "Login successful";

        syncAuthStorage(token, resolvedRole, userObj);
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.isLoading = false;
        state.loginLoading = false;
        state.isError = true;
        state.isSuccess = false;
        state.loggedIn = false;
        state.isTokenThere = false;
        state.message = extractErrorMessage(action.payload, "Login failed");
      })

      // --- Google Sign-In ---
      .addCase(googleAuthUser.pending, (state) => {
        state.isLoading = true;
        state.googleLoading = true;
        state.isError = false;
        state.isSuccess = false;
        state.message = "Signing in with Google...";
      })
      .addCase(googleAuthUser.fulfilled, (state, action) => {
        const userObj = action.payload?.user || null;
        const token = action.payload?.token || "";
        const resolvedRole = String(
          action.payload?.role || userObj?.role || state.role || "student"
        ).toLowerCase();

        state.isLoading = false;
        state.googleLoading = false;
        state.isError = false;
        state.isSuccess = true;
        state.user = userObj;
        state.role = resolvedRole;
        state.loggedIn = Boolean(token || userObj);
        state.isTokenThere = Boolean(token);
        state.message = action.payload?.message || "Google sign-in successful";

        syncAuthStorage(token, resolvedRole, userObj);
      })
      .addCase(googleAuthUser.rejected, (state, action) => {
        state.isLoading = false;
        state.googleLoading = false;
        state.isError = true;
        state.isSuccess = false;
        state.loggedIn = false;
        state.isTokenThere = false;
        state.message = extractErrorMessage(
          action.payload,
          "Google sign-in failed"
        );
      })

      // --- Register ---
      .addCase(registerUser.pending, (state) => {
        state.isLoading = true;
        state.registerLoading = true;
        state.isError = false;
        state.isSuccess = false;
        state.message = "Registering you...";
      })
      .addCase(registerUser.fulfilled, (state, action) => {
        const userObj = action.payload?.user || null;
        const token = action.payload?.token || "";
        const resolvedRole = String(
          action.payload?.role || userObj?.role || state.role || "student"
        ).toLowerCase();

        state.isLoading = false;
        state.registerLoading = false;
        state.isError = false;
        state.isSuccess = true;
        state.user = userObj;
        state.role = resolvedRole;
        state.loggedIn = Boolean(token || userObj);
        state.isTokenThere = Boolean(token);
        state.message = action.payload?.message || "User created successfully.";

        if (token) {
          syncAuthStorage(token, resolvedRole, userObj);
        }
      })
      .addCase(registerUser.rejected, (state, action) => {
        state.isLoading = false;
        state.registerLoading = false;
        state.isError = true;
        state.isSuccess = false;
        state.loggedIn = false;
        state.message = extractErrorMessage(
          action.payload,
          "Registration failed"
        );
      })

      // --- Send Verification Email ---
      .addCase(sendVerificationEmail.pending, (state) => {
        state.verificationLoading = true;
        state.verificationError = "";
        state.verificationMessage = "";
      })
      .addCase(sendVerificationEmail.fulfilled, (state, action) => {
        state.verificationLoading = false;
        state.verificationSent = true;
        state.verificationError = "";
        state.verificationMessage =
          action.payload?.message ||
          "Verification email sent. Please check your inbox.";
      })
      .addCase(sendVerificationEmail.rejected, (state, action) => {
        state.verificationLoading = false;
        state.verificationError = extractErrorMessage(
          action.payload,
          "Failed to send verification email"
        );
      })

      // --- Verify Email Token ---
      .addCase(verifyEmailToken.pending, (state) => {
        state.verificationLoading = true;
        state.verificationError = "";
        state.verificationMessage = "";
      })
      .addCase(verifyEmailToken.fulfilled, (state, action) => {
        state.verificationLoading = false;
        state.verificationSent = false;
        state.verificationError = "";
        state.verificationMessage =
          action.payload?.message || "Email verified successfully.";

        const updatedUser = state.user
          ? { ...state.user, isVerified: true }
          : { isVerified: true };
        state.user = updatedUser;

        if (typeof window !== "undefined") {
          try {
            const raw = localStorage.getItem("user");
            const parsed = raw ? JSON.parse(raw) : {};
            localStorage.setItem(
              "user",
              JSON.stringify({ ...parsed, ...updatedUser, isVerified: true })
            );
          } catch (_) {}
        }
      })
      .addCase(verifyEmailToken.rejected, (state, action) => {
        state.verificationLoading = false;
        state.verificationError = extractErrorMessage(
          action.payload,
          "Verification link is invalid or expired"
        );
      })

      // --- Logout ---
      .addCase(logoutUser.fulfilled, () => {
        clearAuthStorage();
        return { ...initialState };
      })
      .addCase(logoutUser.rejected, () => {
        clearAuthStorage();
        return { ...initialState };
      })

      // --- Get User Profile ---
      .addCase(getAboutUser.pending, (state) => {
        state.isError = false;
      })
      .addCase(getAboutUser.fulfilled, (state, action) => {
        const profile = action.payload?.profile || null;
        const incomingUser = action.payload?.user || profile?.userId || null;
        const mergedUser = incomingUser
          ? {
              ...(state.user || {}),
              ...incomingUser,
              isVerified:
                typeof incomingUser?.isVerified === "boolean"
                  ? incomingUser.isVerified
                  : Boolean(state.user?.isVerified),
            }
          : state.user;

        const resolvedRole = String(
          mergedUser?.role || profile?.role || state.role || "student"
        ).toLowerCase();

        state.isError = false;
        state.loggedIn = true;
        state.isTokenThere = true;
        state.profileFetched = true;
        state.profile = profile;
        state.user = mergedUser;
        state.role = resolvedRole;
        state.connections = action.payload?.connections || [];
        state.connectionRequest = action.payload?.connectionRequest || [];
      })
      .addCase(getAboutUser.rejected, (state, action) => {
        const status = action.payload?.status;
        state.isError = true;
        state.message = extractErrorMessage(
          action.payload,
          "Failed to load profile"
        );

        // Clear session state on expired/revoked or forbidden auth responses
        if (status === 401 || status === 403) {
          state.loggedIn = false;
          state.isTokenThere = false;
          state.profileFetched = false;
          state.user = null;
          state.profile = null;
          state.role = "student";
          state.verificationSent = false;
          state.verificationError = "";
          state.verificationMessage = "";
          clearAuthStorage();
        }
      })

      // --- Get All Users ---
      .addCase(getAllUsers.fulfilled, (state, action) => {
        state.all_profiles_fetched = true;
        state.all_users = action.payload?.profiles || action.payload || [];
      })

      // --- Get Incoming Connection Requests ---
      .addCase(getMyConnectionRequests.fulfilled, (state, action) => {
        state.connectionRequest = (action.payload || []).filter(
          (req) => !req.status_accepted
        );
      })
      .addCase(getMyConnectionRequests.rejected, (state, action) => {
        state.message = extractErrorMessage(
          action.payload,
          "Failed to fetch connection requests"
        );
      })

      // --- Accept / Ignore Connection Request ---
      .addCase(acceptConnectionRequest.fulfilled, (state, action) => {
        const targetId = String(action.payload?.requestId || "");
        state.connectionRequest = state.connectionRequest.filter(
          (req) => String(req?._id || req?.id || "") !== targetId
        );
      });
  },
});

export const { reset, emptyMessage, setTokenIsThere, setTokenIsNotThere } =
  authSlice.actions;

export default authSlice.reducer;