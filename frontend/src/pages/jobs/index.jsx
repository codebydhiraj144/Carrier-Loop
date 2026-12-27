import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useRouter } from "next/router";
import { useDispatch, useSelector } from "react-redux";
import { clientServer } from "@/config";
import { sendVerificationEmail } from "@/config/redux/action/authAction";
import UserLayout from "@/layout/UserLayout";
import styles from "./jobs.module.css";

const FILTERS = ["All", "Internship", "Full-Time"];
const APP_FILTERS = ["All", "Shortlisted", "Rejected", "Read", "Unread"];
const MAX_RESUME_BYTES = 5 * 1024 * 1024;

// Splits raw job text into readable paragraphs and highlights Responsibilities/Requirements/Qualifications headings
function JobDescription({ text, className }) {
  if (!text) return null;

  const formattedText = String(text)
    .replace(/\r\n/g, "\n")
    .replace(/\s*(responsibilities\s*:)/gi, "\n\n$1")
    .replace(/\s*(requirements\s*:)/gi, "\n\n$1")
    .replace(/\s*(qualifications\s*:)/gi, "\n\n$1")
    .trim();

  const paragraphs = formattedText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className={className}>
      {paragraphs.map((para, idx) => {
        const match = para.match(
          /^(responsibilities|requirements|qualifications)\s*:\s*(.*)$/i
        );

        if (match) {
          const heading = `${match[1][0].toUpperCase()}${match[1].slice(1).toLowerCase()}:`;
          const body = match[2]?.trim();

          return (
            <div key={idx} className={styles.descSection}>
              <div className={styles.descHeading}>{heading}</div>
              {body && <p className={styles.descBody}>{body}</p>}
            </div>
          );
        }

        return (
          <p key={idx} className={styles.descBody}>
            {para}
          </p>
        );
      })}
    </div>
  );
}

// Color pill styles for application outcomes
const getStatusBadgeStyle = (status) => {
  if (status === "Shortlisted") {
    return { background: "#dcfce7", color: "#15803d" };
  }
  if (status === "Rejected") {
    return { background: "#fee2e2", color: "#b91c1c" };
  }
  return { background: "#f1f5f9", color: "#475569" };
};

// Shows "Just now / 5m ago / 2h ago" for recent items, or a full Indian date+time for older ones
const formatRelativeOrDate = (value, prefix = "") => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";

  const diffSec = Math.floor((Date.now() - parsed.getTime()) / 1000);
  if (diffSec < 60) return `${prefix ? `${prefix} ` : ""}Just now`;

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${prefix ? `${prefix} ` : ""}${diffMin}m ago`;

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${prefix ? `${prefix} ` : ""}${diffHr}h ago`;

  const formattedDate = parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const formattedTime = parsed.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return `${prefix ? `${prefix} ` : ""}${formattedDate} • ${formattedTime}`;
};

// Formats numeric pay values with ₹ and Indian comma grouping
const formatPay = (pay) => {
  if (!pay) return "";
  const digits = Number(String(pay).replace(/[^\d]/g, ""));
  return digits > 0 && !String(pay).includes("₹")
    ? `₹${digits.toLocaleString("en-IN")}`
    : pay;
};

export default function JobsBoard() {
  const router = useRouter();
  const dispatch = useDispatch();
  const authState = useSelector((state) => state.auth);

  // Role & board data
  const [role, setRole] = useState("student");
  const [roleLoaded, setRoleLoaded] = useState(false);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);

  // Search, filters, and view switcher ("open" | "saved" | "applied")
  const [search, setSearch] = useState("");
  const [jobType, setJobType] = useState("All");
  const [viewMode, setViewMode] = useState("open");

  // Bookmarked, hidden, and currently opened job in the side detail panel
  const [savedJobIds, setSavedJobIds] = useState([]);
  const [dismissedIds, setDismissedIds] = useState([]);
  const [savingJobId, setSavingJobId] = useState(null);
  const [activeJobId, setActiveJobId] = useState(null);

  // Application modal + tracking state
  const [selectedJob, setSelectedJob] = useState(null);
  const [appliedIds, setAppliedIds] = useState([]);
  const [myApplications, setMyApplications] = useState([]);
  const [appFilter, setAppFilter] = useState("All");
  const [coverNote, setCoverNote] = useState("");
  const [resumeFile, setResumeFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState({
    type: "",
    text: "",
    needsVerification: false,
  });

  const jobFetchSeqRef = useRef(0);
  const closeModalTimerRef = useRef(null);

  const authRole = String(
    authState?.role ||
      authState?.user?.role ||
      authState?.user?.user?.role ||
      ""
  ).toLowerCase();

  const isRecruiter = String(role || "").toLowerCase() === "recruiter";

  useEffect(() => {
    return () => {
      if (closeModalTimerRef.current) {
        clearTimeout(closeModalTimerRef.current);
      }
    };
  }, []);

  // Sync role from Redux auth state first, falling back to localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    let resolvedRole =
      authRole || String(localStorage.getItem("role") || "").toLowerCase();
    if (!resolvedRole) {
      try {
        const parsedUser = JSON.parse(localStorage.getItem("user") || "null");
        resolvedRole = String(
          parsedUser?.role || parsedUser?.user?.role || "student"
        ).toLowerCase();
      } catch (_) {
        resolvedRole = "student";
      }
    }
    setRole(resolvedRole || "student");
    setRoleLoaded(true);
  }, [authRole]);

  // Fetch public jobs from the backend using current search and job-type filters
  const fetchJobs = useCallback(async (queryText = "", typeFilter = "All") => {
    const seq = ++jobFetchSeqRef.current;
    setLoading(true);
    try {
      const res = await clientServer.get("/jobs/all", {
        params: {
          search: queryText.trim() || undefined,
          jobType: typeFilter !== "All" ? typeFilter : undefined,
        },
      });
      if (seq !== jobFetchSeqRef.current) return;
      const list = Array.isArray(res.data?.jobs) ? res.data.jobs : [];
      setJobs(list);
      setActiveJobId((prev) =>
        prev && list.some((j) => String(j._id) === String(prev)) ? prev : null
      );
    } catch (err) {
      if (seq !== jobFetchSeqRef.current) return;
      console.error("Failed to load jobs:", err);
      setJobs([]);
      setActiveJobId(null);
    } finally {
      if (seq === jobFetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  // Load IDs and records of jobs the student has already applied to
  const fetchAppliedJobs = useCallback(async () => {
    try {
      const res = await clientServer.get("/applications/my");
      const rawIds = Array.isArray(res.data?.appliedJobIds)
        ? res.data.appliedJobIds
        : [];
      setAppliedIds(rawIds.map((id) => String(id || "")).filter(Boolean));
      setMyApplications(
        Array.isArray(res.data?.applications) ? res.data.applications : []
      );
    } catch (err) {
      if (err.response?.status === 401) {
        setAppliedIds([]);
        setMyApplications([]);
      }
    }
  }, []);

  // Load bookmarked job IDs for the student
  const fetchSavedJobs = useCallback(async () => {
    try {
      const res = await clientServer.get("/get_saved_jobs");
      const rawSaved = Array.isArray(res.data?.savedJobs)
        ? res.data.savedJobs
        : [];
      const ids = rawSaved
        .map((item) => String(item?._id || item || ""))
        .filter(Boolean);
      setSavedJobIds(Array.from(new Set(ids)));
    } catch (err) {
      if (err.response?.status === 401) {
        setSavedJobIds([]);
      }
    }
  }, []);

  // Recruiters only see the public preview; students load their saved & applied lists
  useEffect(() => {
    if (!roleLoaded) return;
    if (isRecruiter) {
      setAppliedIds([]);
      setMyApplications([]);
      setSavedJobIds([]);
      setViewMode("open");
      setSelectedJob(null);
      return;
    }
    fetchAppliedJobs();
    fetchSavedJobs();
  }, [roleLoaded, isRecruiter, fetchAppliedJobs, fetchSavedJobs]);

  // Debounce search/filter changes by 200ms to avoid spamming the API while typing
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchJobs(search, jobType);
    }, 200);
    return () => clearTimeout(timer);
  }, [search, jobType, fetchJobs]);

  // Bookmark or unbookmark a job on the server
  const handleToggleSaveJob = async (e, jobId) => {
    e?.stopPropagation?.();
    if (isRecruiter) return;
    const idStr = String(jobId || "");
    if (!idStr || savingJobId === idStr) return;
    setSavingJobId(idStr);
    try {
      const res = await clientServer.post("/toggle_saved_job", {
        jobId: idStr,
      });
      if (Array.isArray(res.data?.savedJobs)) {
        const nextIds = res.data.savedJobs
          .map((item) => String(item?._id || item || ""))
          .filter(Boolean);
        setSavedJobIds(Array.from(new Set(nextIds)));
      } else {
        setSavedJobIds((prev) =>
          prev.includes(idStr)
            ? prev.filter((id) => id !== idStr)
            : [...prev, idStr]
        );
      }
    } catch (err) {
      if (err.response?.status === 401) {
        router.push("/login");
        return;
      }
      console.error("Failed to toggle saved job:", err);
    } finally {
      setSavingJobId(null);
    }
  };

  // Hide a job locally for the current session
  const handleDismissJob = (e, jobId) => {
    e.stopPropagation();
    const idStr = String(jobId);
    setDismissedIds((prev) => (prev.includes(idStr) ? prev : [...prev, idStr]));
    if (String(activeJobId) === idStr) {
      setActiveJobId(null);
    }
  };

  // Reset form fields before opening the apply modal
  const openApplyModal = (job) => {
    if (isRecruiter) return;
    if (closeModalTimerRef.current) {
      clearTimeout(closeModalTimerRef.current);
      closeModalTimerRef.current = null;
    }
    setSelectedJob(job);
    setCoverNote("");
    setResumeFile(null);
    setStatusMessage({ type: "", text: "", needsVerification: false });
  };

  const handleResumeChange = (e) => {
    const file = e.target.files?.[0] || null;
    if (!file) {
      setResumeFile(null);
      return;
    }
    if (file.size > MAX_RESUME_BYTES) {
      setResumeFile(null);
      e.target.value = "";
      setStatusMessage({
        type: "error",
        text: "Resume must be 5MB or smaller.",
        needsVerification: false,
      });
      return;
    }
    setStatusMessage({ type: "", text: "", needsVerification: false });
    setResumeFile(file);
  };

  // Submit cover note + optional resume file as multipart FormData
  const handleApplySubmit = async (e) => {
    e.preventDefault();
    if (!selectedJob || isRecruiter || submitting) return;

    setSubmitting(true);
    setStatusMessage({ type: "", text: "", needsVerification: false });

    try {
      const formData = new FormData();
      formData.append("jobId", selectedJob._id);
      formData.append("coverNote", coverNote);

      if (resumeFile) {
        formData.append("resume", resumeFile);
      }

      await clientServer.post("/applications/apply", formData);

      const appliedId = selectedJob._id.toString();
      setAppliedIds((prev) =>
        prev.includes(appliedId) ? prev : [...prev, appliedId]
      );
      await fetchAppliedJobs();
      setStatusMessage({
        type: "success",
        text: `Applied to ${selectedJob.title} at ${selectedJob.company}.`,
        needsVerification: false,
      });

      closeModalTimerRef.current = setTimeout(() => {
        setSelectedJob(null);
        setStatusMessage({ type: "", text: "", needsVerification: false });
      }, 1000);
    } catch (err) {
      if (err.response?.status === 401) {
        router.push("/login");
        return;
      }
      const data = err.response?.data || {};
      const msg = data.message || "Could not submit application.";
      if (err.response?.status === 409) {
        const appliedId = selectedJob._id.toString();
        setAppliedIds((prev) =>
          prev.includes(appliedId) ? prev : [...prev, appliedId]
        );
      }
      setStatusMessage({
        type: "error",
        text: msg,
        needsVerification: data.code === "EMAIL_NOT_VERIFIED",
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Quick lookup: jobId -> application record
  const appByJobId = useMemo(() => {
    if (isRecruiter) return {};
    const map = {};
    for (const app of myApplications) {
      const jId = app.jobId?._id
        ? app.jobId._id.toString()
        : app.jobId?.toString();
      if (jId) map[jId] = app;
    }
    return map;
  }, [myApplications, isRecruiter]);

  // Fast Sets for checking applied, saved, and dismissed jobs
  const appliedSet = useMemo(() => {
    if (isRecruiter) return new Set();
    const set = new Set(appliedIds.map(String));
    Object.keys(appByJobId).forEach((id) => set.add(String(id)));
    return set;
  }, [appliedIds, appByJobId, isRecruiter]);

  const savedSet = useMemo(
    () => (isRecruiter ? new Set() : new Set(savedJobIds.map(String))),
    [savedJobIds, isRecruiter]
  );
  const dismissedSet = useMemo(
    () => new Set(dismissedIds.map(String)),
    [dismissedIds]
  );

  const openJobs = useMemo(
    () =>
      jobs.filter((job) => {
        const id = String(job._id);
        return !dismissedSet.has(id) && !appliedSet.has(id);
      }),
    [jobs, dismissedSet, appliedSet]
  );

  const appliedJobsFromFeed = useMemo(
    () =>
      isRecruiter ? [] : jobs.filter((job) => appliedSet.has(String(job._id))),
    [jobs, appliedSet, isRecruiter]
  );

  const appliedJobs = useMemo(() => {
    if (isRecruiter) return [];
    const byId = new Map();
    appliedJobsFromFeed.forEach((job) => byId.set(String(job._id), job));
    myApplications.forEach((app) => {
      if (app.jobId && typeof app.jobId === "object" && app.jobId._id) {
        const id = String(app.jobId._id);
        if (!byId.has(id)) {
          byId.set(id, app.jobId);
        }
      }
    });
    return Array.from(byId.values());
  }, [appliedJobsFromFeed, myApplications, isRecruiter]);

  const savedOpenJobs = useMemo(
    () =>
      isRecruiter
        ? []
        : openJobs.filter((job) => savedSet.has(String(job._id))),
    [openJobs, savedSet, isRecruiter]
  );

  const displayedJobs = useMemo(() => {
    if (isRecruiter) return openJobs;
    if (viewMode === "applied") return appliedJobs;
    if (viewMode === "saved") return savedOpenJobs;
    return openJobs;
  }, [isRecruiter, viewMode, appliedJobs, savedOpenJobs, openJobs]);

  const detailJob = activeJobId
    ? displayedJobs.find((j) => String(j._id) === String(activeJobId)) || null
    : null;

  const filteredApplications = myApplications.filter((app) => {
    const statusVal = app.status || "Applied";
    const readVal = Boolean(app.isRead);

    if (appFilter === "Shortlisted") return statusVal === "Shortlisted";
    if (appFilter === "Rejected") return statusVal === "Rejected";
    if (appFilter === "Read") return readVal;
    if (appFilter === "Unread") return !readVal;
    return true;
  });

  const detailKey = detailJob ? detailJob._id.toString() : "";
  const detailApp = !isRecruiter && detailKey ? appByJobId[detailKey] : null;
  const detailApplied =
    !isRecruiter && detailKey ? appliedSet.has(detailKey) : false;
  const detailSaved =
    !isRecruiter && detailKey ? savedSet.has(detailKey) : false;
  const detailStatus = detailApp?.status || "Applied";
  const detailStatusStyle = getStatusBadgeStyle(detailStatus);
  const detailShowOutcome =
    detailStatus === "Shortlisted" || detailStatus === "Rejected";
  const detailRead = Boolean(detailApp?.isRead);
  const detailPosted = detailJob
    ? formatRelativeOrDate(
        detailJob.createdAt || detailJob.postedAt || detailJob.datePosted,
        "Posted"
      )
    : "";
  const detailAppliedLabel = detailApp
    ? formatRelativeOrDate(
        detailApp.appliedAt || detailApp.createdAt,
        "Applied"
      )
    : "";

  return (
    <UserLayout>
      <div className={styles.container}>
        <div className={styles.header}>
          <div>
            <span className={styles.badge}>
              {isRecruiter ? "Recruiter Job Preview" : "Student Jobs Board"}
            </span>
            <h1 className={styles.title}>
              {isRecruiter
                ? "Public jobs directory"
                : "Jobs based on your preferences"}
            </h1>
            <p className={styles.subtitle}>
              {isRecruiter
                ? "Preview open listings and market roles. Manage postings and applicants in Recruiter Studio."
                : "Click any role to view skills, description, and apply."}
            </p>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              flexWrap: "wrap",
            }}
          >
            {isRecruiter && (
              <button
                type="button"
                onClick={() => router.push("/recruiter/dashboard")}
                className={styles.filterBtn}
              >
                Open Recruiter Studio
              </button>
            )}
            <div className={styles.countPill}>{openJobs.length} Open</div>
          </div>
        </div>

        <div className={styles.filterBar}>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search role, company, city, or skill (React, Node, MongoDB)..."
            className={styles.searchInput}
          />

          <div className={styles.filterGroup}>
            {FILTERS.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setViewMode("open");
                  setJobType(type);
                  setActiveJobId(null);
                }}
                className={`${styles.filterBtn} ${
                  viewMode === "open" && jobType === type
                    ? styles.filterBtnActive
                    : ""
                }`}
              >
                {type}
              </button>
            ))}

            {!isRecruiter && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode((prev) => (prev === "saved" ? "open" : "saved"));
                    setActiveJobId(null);
                  }}
                  className={`${styles.filterBtn} ${
                    viewMode === "saved" ? styles.filterBtnActive : ""
                  }`}
                >
                  Saved ({savedOpenJobs.length})
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setViewMode((prev) =>
                      prev === "applied" ? "open" : "applied"
                    );
                    setActiveJobId(null);
                  }}
                  className={`${styles.filterBtn} ${
                    viewMode === "applied" ? styles.filterBtnActive : ""
                  }`}
                >
                  Applied ({appliedJobs.length})
                </button>
              </>
            )}

            {dismissedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setDismissedIds([])}
                className={styles.filterBtn}
              >
                Restore ({dismissedIds.length})
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className={styles.emptyCard}>Loading open positions...</div>
        ) : displayedJobs.length === 0 ? (
          <div className={styles.emptyCard}>
            {!isRecruiter && viewMode === "applied"
              ? "No applied jobs yet."
              : !isRecruiter && viewMode === "saved"
                ? "No saved open jobs yet. Click Save on any role to bookmark it here."
                : "No matching openings right now. Try clearing your search or filter."}
          </div>
        ) : (
          <div
            className={`${styles.layoutGrid} ${
              detailJob ? styles.hasDetail : styles.listOnly
            }`}
          >
            <div className={styles.feedCard}>
              {displayedJobs.map((job) => {
                const jobKey = job._id.toString();
                const initials = (job.company || "CL").slice(0, 2).toUpperCase();
                const payLabel = formatPay(job.stipendOrSalary);
                const isActive = detailJob && String(detailJob._id) === jobKey;
                const isApplied = !isRecruiter && appliedSet.has(jobKey);
                const isSaved = !isRecruiter && savedSet.has(jobKey);
                const metaLine = [
                  job.company,
                  job.location || "Remote",
                  payLabel,
                ]
                  .filter(Boolean)
                  .join(" • ");

                const statusParts = [
                  isSaved ? "Saved" : null,
                  isApplied ? appByJobId[jobKey]?.status || "Applied" : null,
                  job.jobType || null,
                ].filter(Boolean);

                return (
                  <div
                    key={job._id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setActiveJobId(jobKey)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setActiveJobId(jobKey);
                      }
                    }}
                    className={`${styles.feedRow} ${
                      isActive ? styles.feedRowActive : ""
                    }`}
                  >
                    <div className={styles.companyBadgeSm}>{initials}</div>

                    <div className={styles.feedRowBody}>
                      <div className={styles.feedTitle}>{job.title}</div>
                      <div className={styles.feedMeta}>{metaLine}</div>
                      <div className={styles.feedSubRow}>
                        {statusParts.map((part, idx) => (
                          <React.Fragment key={part}>
                            {idx > 0 && <span className={styles.dot}>·</span>}
                            <span
                              className={
                                part === "Applied" ||
                                part === "Shortlisted" ||
                                part === "Rejected"
                                  ? styles.feedApplied
                                  : styles.feedMuted
                              }
                            >
                              {part}
                            </span>
                          </React.Fragment>
                        ))}
                      </div>
                    </div>

                    {!isRecruiter && (
                      <div className={styles.feedRowActions}>
                        <button
                          type="button"
                          disabled={savingJobId === jobKey}
                          onClick={(e) => handleToggleSaveJob(e, job._id)}
                          className={styles.inlineSaveBtn}
                        >
                          {savingJobId === jobKey
                            ? "..."
                            : isSaved
                              ? "Saved"
                              : "Save"}
                        </button>
                        {viewMode !== "applied" && (
                          <button
                            type="button"
                            aria-label={`Hide ${job.title}`}
                            onClick={(e) => handleDismissJob(e, job._id)}
                            className={styles.dismissBtn}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {detailJob && (
              <aside className={styles.detailPanel}>
                <div className={styles.detailTopBar}>
                  <button
                    type="button"
                    onClick={() => setActiveJobId(null)}
                    className={styles.closeDetailBtn}
                  >
                    ← Close details
                  </button>
                </div>

                <div className={styles.detailHeader}>
                  <div className={styles.companyBadgeLg}>
                    {(detailJob.company || "CL").slice(0, 2).toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h2 className={styles.detailTitle}>{detailJob.title}</h2>
                    <p className={styles.detailCompany}>
                      {detailJob.company} •{" "}
                      <span className={styles.capitalize}>
                        {detailJob.location || "Remote"}
                      </span>
                    </p>
                    {(detailPosted || detailAppliedLabel) && (
                      <div className={styles.detailDates}>
                        {detailPosted && <span>{detailPosted}</span>}
                        {detailAppliedLabel && (
                          <span className={styles.appliedDateText}>
                            {detailAppliedLabel}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className={styles.detailMetaRow}>
                  <span className={styles.metaPill}>{detailJob.jobType}</span>
                  <span className={styles.metaPill}>
                    {detailJob.experienceLevel || "0–1 yrs (Fresher)"}
                  </span>
                  {detailJob.batchEligibility && (
                    <span className={styles.metaPill}>
                      Batch: {detailJob.batchEligibility}
                    </span>
                  )}
                </div>

                {formatPay(detailJob.stipendOrSalary) && (
                  <div className={styles.detailPay}>
                    {formatPay(detailJob.stipendOrSalary)}
                  </div>
                )}

                <div className={styles.detailActions}>
                  {isRecruiter ? (
                    <button
                      type="button"
                      onClick={() => router.push("/recruiter/dashboard")}
                      className={styles.applyBtn}
                    >
                      Manage in Recruiter Studio
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={detailApplied}
                        onClick={() => openApplyModal(detailJob)}
                        className={
                          detailApplied ? styles.appliedBtn : styles.applyBtn
                        }
                      >
                        {detailApplied ? "Applied" : "Apply Now"}
                      </button>

                      <button
                        type="button"
                        disabled={savingJobId === detailKey}
                        onClick={(e) => handleToggleSaveJob(e, detailJob._id)}
                        className={styles.saveBtn}
                        style={{
                          background: detailSaved ? "#e0f2fe" : "#ffffff",
                        }}
                      >
                        {savingJobId === detailKey
                          ? "Saving..."
                          : detailSaved
                            ? "Saved"
                            : "Save Job"}
                      </button>

                      {detailApplied && (
                        <>
                          {detailShowOutcome && (
                            <span
                              className={styles.statusPill}
                              style={{
                                background: detailStatusStyle.background,
                                color: detailStatusStyle.color,
                              }}
                            >
                              {detailStatus}
                            </span>
                          )}
                          <span
                            className={styles.statusPill}
                            style={{
                              background: detailRead ? "#dcfce7" : "#fef3c7",
                              color: detailRead ? "#15803d" : "#92400e",
                            }}
                          >
                            {detailRead
                              ? "Read by Recruiter"
                              : "Unread by Recruiter"}
                          </span>
                        </>
                      )}
                    </>
                  )}
                </div>

                {detailJob.requiredSkills?.length > 0 && (
                  <div className={styles.detailSection}>
                    <h3 className={styles.sectionHeading}>Required Skills</h3>
                    <div className={styles.skillsRow}>
                      {detailJob.requiredSkills.map((skill, idx) => (
                        <span key={idx} className={styles.skillChip}>
                          {skill}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className={styles.detailSection}>
                  <h3 className={styles.sectionHeading}>About the Role</h3>
                  <JobDescription
                    text={detailJob.description}
                    className={styles.detailDescription}
                  />
                </div>
              </aside>
            )}
          </div>
        )}

        {!isRecruiter && myApplications.length > 0 && (
          <div className={styles.applicationsSection}>
            <div className={styles.applicationsHeader}>
              <h2 className={styles.applicationsTitle}>
                My Applications ({filteredApplications.length}
                {appFilter !== "All" ? ` of ${myApplications.length}` : ""})
              </h2>

              <div className={styles.appFilterRow}>
                {APP_FILTERS.map((filterName) => {
                  const isActive = appFilter === filterName;
                  return (
                    <button
                      key={filterName}
                      type="button"
                      onClick={() => setAppFilter(filterName)}
                      className={`${styles.appFilterBtn} ${
                        isActive ? styles.appFilterBtnActive : ""
                      }`}
                    >
                      {filterName}
                    </button>
                  );
                })}
              </div>
            </div>

            {filteredApplications.length === 0 ? (
              <p className={styles.emptyAppsText}>
                No applications match the &ldquo;{appFilter}&rdquo; filter.
              </p>
            ) : (
              <div className={styles.applicationsList}>
                {filteredApplications.map((app) => {
                  const statusVal = app.status || "Applied";
                  const badgeStyle = getStatusBadgeStyle(statusVal);
                  const appliedAtLabel = formatRelativeOrDate(
                    app.appliedAt || app.createdAt,
                    "Applied"
                  );

                  return (
                    <div key={app._id} className={styles.applicationItem}>
                      <div>
                        <div className={styles.applicationRole}>
                          <strong>{app.jobId?.title || "Job Role"}</strong>
                          <span className={styles.applicationCompany}>
                            {" "}
                            - {app.jobId?.company || "Company"}
                          </span>
                        </div>
                        {appliedAtLabel && (
                          <div className={styles.appliedSubdate}>
                            {appliedAtLabel}
                          </div>
                        )}
                      </div>

                      <div className={styles.applicationBadges}>
                        <span
                          className={styles.statusPill}
                          style={{
                            background: badgeStyle.background,
                            color: badgeStyle.color,
                          }}
                        >
                          {statusVal}
                        </span>
                        <span
                          className={styles.statusPill}
                          style={{
                            background: app.isRead ? "#dcfce7" : "#fef3c7",
                            color: app.isRead ? "#15803d" : "#92400e",
                          }}
                        >
                          {app.isRead ? "Read" : "Unread"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {!isRecruiter && selectedJob && (
          <div
            onClick={() => {
              if (!submitting) setSelectedJob(null);
            }}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.55)",
              zIndex: 9998,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "16px",
            }}
          >
            <form
              onSubmit={handleApplySubmit}
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: "500px",
                background: "#fff",
                borderRadius: "12px",
                padding: "22px",
                boxShadow: "0 20px 40px rgba(0, 0, 0, 0.2)",
                display: "flex",
                flexDirection: "column",
                gap: "14px",
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: "1.15rem", color: "#0f172a" }}>
                  Apply to {selectedJob.title}
                </h2>
                <p style={{ margin: "4px 0 0", fontSize: "0.9rem", color: "#475569" }}>
                  {selectedJob.company} • {selectedJob.location || "Remote"}
                </p>
              </div>

              {statusMessage.text && (
                <div
                  role="alert"
                  style={{
                    padding: "10px 12px",
                    borderRadius: "8px",
                    fontSize: "0.86rem",
                    fontWeight: 600,
                    background:
                      statusMessage.type === "success" ? "#dcfce7" : "#fef2f2",
                    color:
                      statusMessage.type === "success" ? "#15803d" : "#b91c1c",
                    border:
                      statusMessage.type === "success"
                        ? "1px solid #86efac"
                        : "1px solid #fecaca",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <span>{statusMessage.text}</span>
                  {statusMessage.needsVerification && (
                    <button
                      type="button"
                      disabled={authState.verificationLoading}
                      onClick={() => dispatch(sendVerificationEmail())}
                      style={{
                        alignSelf: "flex-start",
                        padding: "4px 10px",
                        borderRadius: "6px",
                        border: "1px solid #dc2626",
                        background: "#fff",
                        color: "#b91c1c",
                        fontSize: "0.8rem",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {authState.verificationLoading
                        ? "Sending..."
                        : "Resend verification email"}
                    </button>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="coverNote"
                  style={{
                    display: "block",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    marginBottom: "6px",
                    color: "#334155",
                  }}
                >
                  Cover Note
                </label>
                <textarea
                  id="coverNote"
                  rows={4}
                  value={coverNote}
                  onChange={(e) => setCoverNote(e.target.value)}
                  placeholder="Briefly share why you're a strong fit..."
                  style={{
                    width: "100%",
                    resize: "vertical",
                    border: "1px solid #cbd5e1",
                    borderRadius: "8px",
                    padding: "10px 12px",
                    fontSize: "0.9rem",
                  }}
                />
              </div>

              <div>
                <label
                  htmlFor="resumeFile"
                  style={{
                    display: "block",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    marginBottom: "6px",
                    color: "#334155",
                  }}
                >
                  Resume (PDF/DOC, max 5MB)
                </label>
                <input
                  id="resumeFile"
                  type="file"
                  accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={handleResumeChange}
                  style={{ fontSize: "0.85rem" }}
                />
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "10px",
                  marginTop: "4px",
                }}
              >
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setSelectedJob(null)}
                  className={styles.filterBtn}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className={styles.applyBtn}
                >
                  {submitting ? "Submitting..." : "Submit Application"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </UserLayout>
  );
}