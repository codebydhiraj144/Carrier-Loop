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
  async (input = {}, thunkAPI) => {
    try {
      const rawJobId = typeof input === "string" ? input : input?.jobId;
      const cleanJobId = String(rawJobId || "").trim();
      if (!cleanJobId) {
        return thunkAPI.rejectWithValue({
          status: 400,
          message: "Job ID is required",
        });
      }

      const response = await clientServer.post("/toggle_saved_job", {
        jobId: cleanJobId,
      });

      const payload =
        response.data && typeof response.data === "object"
          ? response.data
          : { data: response.data };

      return thunkAPI.fulfillWithValue({
        jobId: cleanJobId,
        ...payload,
      });
    } catch (error) {
      return thunkAPI.rejectWithValue(
        normalizeError(error, "Failed to toggle saved job")
      );
    }
  },
  {
    condition: (input, { getState }) => {
      const rawJobId = typeof input === "string" ? input : input?.jobId;
      const cleanJobId = String(rawJobId || "").trim();
      if (!cleanJobId) return true;

      const jobState = getState()?.job;
      const pendingIds = jobState?.savingJobIds;
      if (Array.isArray(pendingIds) && pendingIds.includes(cleanJobId)) {
        return false;
      }
      if (pendingIds instanceof Set && pendingIds.has(cleanJobId)) {
        return false;
      }
      return true;
    },
  }
);

// Load the candidate's bookmarked jobs for the saved-jobs view
export const getSavedJobs = createAsyncThunk(
  "job/getSavedJobs",
  async (_, thunkAPI) => {
    try {
      const response = await clientServer.get("/get_saved_jobs");
      const data = response.data;

      if (Array.isArray(data)) {
        return thunkAPI.fulfillWithValue({ savedJobs: data });
      }
      if (data && typeof data === "object") {
        const savedJobs = Array.isArray(data.savedJobs)
          ? data.savedJobs
          : Array.isArray(data.jobs)
            ? data.jobs
            : [];
        return thunkAPI.fulfillWithValue({ ...data, savedJobs });
      }

      return thunkAPI.fulfillWithValue({ savedJobs: [] });
    } catch (error) {
      return thunkAPI.rejectWithValue(
        normalizeError(error, "Failed to fetch saved jobs")
      );
    }
  }
);