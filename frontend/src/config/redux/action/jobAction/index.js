import { createAsyncThunk } from "@reduxjs/toolkit";
import { clientServer } from "@/config";

const normalizeError = (error, fallbackMessage) => {
  const status = error?.response?.status ?? error?.status;
  const data = error?.response?.data;

  if (typeof data === "string") {
    return { status, message: data };
  }
  if (data && typeof data === "object") {
    return {
      status,
      ...data,
      message: data.message || error?.message || fallbackMessage,
    };
  }
  return { status, message: error?.message || fallbackMessage };
};

// Bookmark or unbookmark a job on the server; reducer syncs the savedJobs list
export const toggleSavedJob = createAsyncThunk(
  "job/toggleSavedJob",
  async ({ jobId } = {}, thunkAPI) => {
    try {
      const cleanJobId = String(jobId || "").trim();
      if (!cleanJobId) {
        return thunkAPI.rejectWithValue({
          status: 400,
          message: "Job ID is required",
        });
      }

      const response = await clientServer.post("/toggle_saved_job", {
        jobId: cleanJobId,
      });
      return thunkAPI.fulfillWithValue(response.data);
    } catch (error) {
      return thunkAPI.rejectWithValue(
        normalizeError(error, "Failed to toggle saved job")
      );
    }
  }
);

// Load the candidate's bookmarked jobs for the saved-jobs view
export const getSavedJobs = createAsyncThunk(
  "job/getSavedJobs",
  async (_, thunkAPI) => {
    try {
      const response = await clientServer.get("/get_saved_jobs");
      return thunkAPI.fulfillWithValue(response.data);
    } catch (error) {
      return thunkAPI.rejectWithValue(
        normalizeError(error, "Failed to fetch saved jobs")
      );
    }
  }
);