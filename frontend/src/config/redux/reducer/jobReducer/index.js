import { createSlice } from "@reduxjs/toolkit";
import {
  getSavedJobs,
  toggleSavedJob,
} from "@/config/redux/action/jobAction";

const initialState = {
  jobs: [],
  savedJobs: [],
  loading: false,
  error: null,
};

const extractErrorMessage = (payload, fallback = "Something went wrong") => {
  if (typeof payload === "string") return payload;
  return payload?.message || fallback;
};

const jobSlice = createSlice({
  name: "job",
  initialState,
  reducers: {
    clearJobError: (state) => {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(getSavedJobs.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(getSavedJobs.fulfilled, (state, action) => {
        state.loading = false;
        state.error = null;
        state.savedJobs = action.payload?.savedJobs || [];
      })
      .addCase(getSavedJobs.rejected, (state, action) => {
        state.loading = false;
        state.error = extractErrorMessage(
          action.payload,
          "Failed to fetch saved jobs"
        );
      })

      .addCase(toggleSavedJob.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      // Backend returns updated savedJob IDs (or objects), so rebuild full job objects from known state
      .addCase(toggleSavedJob.fulfilled, (state, action) => {
        state.loading = false;
        state.error = null;

        const rawSaved = action.payload?.savedJobs || [];
        const allObjectsAreJobs =
          rawSaved.length > 0 &&
          typeof rawSaved[0] === "object" &&
          rawSaved[0]?._id;

        if (allObjectsAreJobs) {
          state.savedJobs = rawSaved;
          return;
        }

        const updatedIds = rawSaved.map((id) =>
          typeof id === "object" && id?._id ? String(id._id) : String(id)
        );
        const allKnownJobs = [
          ...(state.jobs || []),
          ...(state.savedJobs || []),
        ];

        // Deduplicate by _id while preserving only still-saved jobs
        const uniqueMap = new Map();
        allKnownJobs.forEach((job) => {
          if (job && job._id && updatedIds.includes(String(job._id))) {
            uniqueMap.set(String(job._id), job);
          }
        });
        state.savedJobs = Array.from(uniqueMap.values());
      })
      .addCase(toggleSavedJob.rejected, (state, action) => {
        state.loading = false;
        state.error = extractErrorMessage(
          action.payload,
          "Failed to toggle saved job"
        );
      });
  },
});

export const { clearJobError } = jobSlice.actions;

export default jobSlice.reducer;