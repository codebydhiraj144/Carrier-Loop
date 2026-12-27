import { createSlice } from "@reduxjs/toolkit";
import {
  getSavedJobs,
  toggleSavedJob,
} from "@/config/redux/action/jobAction";

const initialState = {
  jobs: [],
  savedJobs: [],
  savingJobIds: [],
  loading: false,
  error: null,
};

const extractErrorMessage = (payload, fallback = "Something went wrong") => {
  if (typeof payload === "string") return payload;
  return payload?.message || fallback;
};

const resolveJobId = (action) => {
  const arg = action?.meta?.arg;
  const raw = typeof arg === "string" ? arg : arg?.jobId;
  return String(raw || action?.payload?.jobId || "").trim();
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
        state.savedJobs = Array.isArray(action.payload?.savedJobs)
          ? action.payload.savedJobs
          : [];
      })
      .addCase(getSavedJobs.rejected, (state, action) => {
        state.loading = false;
        state.error = extractErrorMessage(
          action.payload,
          "Failed to fetch saved jobs"
        );
      })

      .addCase(toggleSavedJob.pending, (state, action) => {
        state.error = null;
        const jobId = resolveJobId(action);
        if (jobId && !state.savingJobIds.includes(jobId)) {
          state.savingJobIds.push(jobId);
        }
      })
      .addCase(toggleSavedJob.fulfilled, (state, action) => {
        state.error = null;
        const jobId = resolveJobId(action);
        if (jobId) {
          state.savingJobIds = state.savingJobIds.filter((id) => id !== jobId);
        }

        const payload = action.payload || {};
        if (Array.isArray(payload.savedJobs)) {
          const rawSaved = payload.savedJobs;
          const allObjectsAreJobs =
            rawSaved.length > 0 &&
            rawSaved.every(
              (item) => item && typeof item === "object" && item._id
            );

          if (allObjectsAreJobs) {
            state.savedJobs = rawSaved;
            return;
          }

          const updatedIdSet = new Set(
            rawSaved
              .map((id) =>
                typeof id === "object" && id?._id ? String(id._id) : String(id)
              )
              .filter(Boolean)
          );

          const allKnownJobs = [
            ...(state.jobs || []),
            ...(state.savedJobs || []),
          ];
          const uniqueMap = new Map();

          allKnownJobs.forEach((job) => {
            const id = job?._id ? String(job._id) : "";
            if (id && updatedIdSet.has(id)) {
              uniqueMap.set(id, job);
            }
          });

          state.savedJobs = Array.from(uniqueMap.values());
          return;
        }

        // Fallback if the backend only returns { saved: boolean, jobId }
        if (typeof payload.saved === "boolean" && jobId) {
          if (payload.saved) {
            const exists = state.savedJobs.some(
              (job) => String(job?._id || "") === jobId
            );
            if (!exists) {
              const knownJob = (state.jobs || []).find(
                (job) => String(job?._id || "") === jobId
              );
              state.savedJobs.push(knownJob || { _id: jobId });
            }
          } else {
            state.savedJobs = state.savedJobs.filter(
              (job) => String(job?._id || "") !== jobId
            );
          }
        }
      })
      .addCase(toggleSavedJob.rejected, (state, action) => {
        const jobId = resolveJobId(action);
        if (jobId) {
          state.savingJobIds = state.savingJobIds.filter((id) => id !== jobId);
        }
        state.error = extractErrorMessage(
          action.payload,
          "Failed to toggle saved job"
        );
      });
  },
});

export const { clearJobError } = jobSlice.actions;

export default jobSlice.reducer;