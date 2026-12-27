import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/router";
import axios from "axios";
import UserLayout from "@/layout/UserLayout";
import DashboardLayout from "@/layout/DashboardLayout";
import styles from "./recruiterjobs.module.css";

// Backend base URL for jobs and application endpoints
const API_BASE = String(
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:9090"
).replace(/\/+$/, "");

// Build Authorization header when a bearer token is present
const getAuthConfig = (token) => ({
  headers: token ? { Authorization: `Bearer ${token}` } : {},
});

// Format numeric pay values with ₹ and Indian comma grouping
const formatPay = (pay) => {
  if (!pay) return "";
  const digits = Number(String(pay).replace(/[^\d]/g, ""));
  return digits > 0 && !String(pay).includes("₹")
    ? `₹${digits.toLocaleString("en-IN")}`
    : pay;
};

// Format timestamps into a readable Indian date & time string
const formatDateTime = (value) => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const getSavedStorageKey = () => {
  if (typeof window === "undefined") return "savedJobs";
  try {
    const savedUser = JSON.parse(localStorage.getItem("user") || "null");
    const uid = savedUser?._id || savedUser?.id || "";
    return uid ? `savedJobs_${uid}` : "savedJobs";
  } catch (_) {
    return "savedJobs";
  }
};

export default function StudentJobsPage() {
  const router = useRouter();

  // Auth, board data, and filter state
  const [token, setToken] = useState("");
  const [jobs, setJobs] = useState([]);
  const [applications, setApplications] = useState([]);
  const [savedIds, setSavedIds] = useState([]);
  const [activeFilter, setActiveFilter] = useState("all"); // all | Internship | Full-Time | saved | applied
  const [searchTerm, setSearchTerm] = useState("");

  // Split-pane selection, quick cover note, and submission feedback
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [coverNote, setCoverNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [applyingJobId, setApplyingJobId] = useState(null);
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  const loadSeqRef = useRef(0);

  // Require a token before rendering the student board; hydrate bookmarked IDs from localStorage
  useEffect(() => {
    const savedToken = localStorage.getItem("token");
    if (!savedToken) {
      router.replace("/login");
      return;
    }
    setToken(savedToken);

    try {
      const key = getSavedStorageKey();
      const parsedSaved = JSON.parse(
        localStorage.getItem(key) || localStorage.getItem("savedJobs") || "[]"
      );
      if (Array.isArray(parsedSaved)) {
        setSavedIds(parsedSaved.map(String));
      }
    } catch (_) {}
  }, [router]);

  // Fetch all jobs and the current student's submitted applications in parallel
  const loadBoardData = useCallback(
    async (authToken) => {
      if (!authToken) return;
      const seq = ++loadSeqRef.current;
      setLoading(true);
      try {
        const config = getAuthConfig(authToken);
        const [jobsRes, appsRes] = await Promise.all([
          axios.get(`${API_BASE}/jobs`, config),
          axios
            .get(`${API_BASE}/applications/me`, config)
            .catch(() => ({ data: { applications: [] } })),
        ]);
        if (seq !== loadSeqRef.current) return;

        const jobList = jobsRes.data?.jobs || jobsRes.data || [];
        const appList = appsRes.data?.applications || appsRes.data || [];

        setJobs(Array.isArray(jobList) ? jobList : []);
        setApplications(Array.isArray(appList) ? appList : []);
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        if (err?.response?.status === 401) {
          router.replace("/login");
          return;
        }
        setFeedback({ type: "error", text: "Failed to load jobs board." });
      } finally {
        if (seq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [router]
  );

  // Load jobs and applications once the token is ready
  useEffect(() => {
    if (token) {
      loadBoardData(token);
    }
    return () => {
      loadSeqRef.current += 1;
    };
  }, [token, loadBoardData]);

  // Quick lookup: jobId -> application record
  const appliedByJobId = useMemo(() => {
    const map = {};
    applications.forEach((app) => {
      const rawId = app?.jobId?._id ?? app?.jobId;
      if (rawId) {
        map[String(rawId).trim()] = app;
      }
    });
    return map;
  }, [applications]);

  // Split jobs into unapplied (open) and already-applied buckets
  const openJobs = useMemo(
    () => jobs.filter((job) => !appliedByJobId[String(job._id).trim()]),
    [jobs, appliedByJobId]
  );

  const appliedJobs = useMemo(
    () => jobs.filter((job) => Boolean(appliedByJobId[String(job._id).trim()])),
    [jobs, appliedByJobId]
  );

  const savedSet = useMemo(() => new Set(savedIds.map(String)), [savedIds]);

  // Apply search query and active tab filter (All, Internship, Full-Time, Saved, Applied)
  const visibleJobs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch = (job) => {
      if (!q) return true;
      const haystack = [
        job.title,
        job.company,
        job.location,
        job.jobType,
        ...(job.requiredSkills || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    };

    if (activeFilter === "applied") {
      return appliedJobs.filter(matchesSearch);
    }

    if (activeFilter === "saved") {
      return jobs.filter(
        (job) => savedSet.has(String(job._id)) && matchesSearch(job)
      );
    }

    return openJobs.filter((job) => {
      if (activeFilter === "Internship" || activeFilter === "Full-Time") {
        return job.jobType === activeFilter && matchesSearch(job);
      }
      return matchesSearch(job);
    });
  }, [activeFilter, searchTerm, jobs, openJobs, appliedJobs, savedSet]);

  // Keep the selected job in the detail pane, defaulting to the first visible item
  const selectedJob = useMemo(() => {
    if (!visibleJobs.length) return null;
    if (selectedJobId) {
      const found = visibleJobs.find(
        (j) => String(j._id) === String(selectedJobId)
      );
      if (found) return found;
    }
    return visibleJobs[0];
  }, [visibleJobs, selectedJobId]);

  const handleSelectJob = (jobId) => {
    if (String(selectedJobId) !== String(jobId)) {
      setSelectedJobId(String(jobId));
      setCoverNote("");
    }
  };

  // Bookmark or remove a job in localStorage
  const toggleSaveJob = (jobId) => {
    const key = String(jobId);
    setSavedIds((prev) => {
      const exists = prev.includes(key);
      const next = exists ? prev.filter((id) => id !== key) : [...prev, key];
      try {
        localStorage.setItem(getSavedStorageKey(), JSON.stringify(next));
      } catch (_) {}
      return next;
    });
  };

  // Submit an application, switch to the Applied tab, and show confirmation
  const handleApply = async (jobId) => {
    const idStr = String(jobId || "");
    if (!token || !idStr || appliedByJobId[idStr] || applyingJobId) return;

    setApplyingJobId(idStr);
    setFeedback({ type: "", text: "" });
    try {
      const res = await axios.post(
        `${API_BASE}/applications/apply`,
        { jobId: idStr, coverNote: coverNote.trim() },
        getAuthConfig(token)
      );
      const createdApp = res.data?.application || {
        jobId: idStr,
        status: "Applied",
        isRead: false,
        createdAt: new Date().toISOString(),
      };
      setApplications((prev) => [createdApp, ...prev]);
      setCoverNote("");
      setActiveFilter("applied");
      setSelectedJobId(idStr);
      setFeedback({
        type: "success",
        text: "Application submitted and moved to Applied.",
      });
    } catch (err) {
      if (err?.response?.status === 401) {
        router.replace("/login");
        return;
      }
      setFeedback({
        type: "error",
        text: err?.response?.data?.message || "Could not submit application.",
      });
    } finally {
      setApplyingJobId(null);
    }
  };

  const selectedApp = selectedJob ? appliedByJobId[String(selectedJob._id)] : null;

  return (
    <UserLayout>
      <DashboardLayout>
        <div className={styles.page}>
          {/* Board header & open-role count */}
          <div className={styles.banner}>
            <div>
              <span className={styles.pill}>Student Jobs Board</span>
              <h1 className={styles.heading}>Jobs based on your preferences</h1>
              <p className={styles.subtext}>
                Click any role to view skills, description, and apply.
              </p>
            </div>
            <div className={styles.openBadge}>{openJobs.length} Open</div>
          </div>

          {/* Search input + filter tabs */}
          <div className={styles.toolbar}>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search role, company, city, or skill (React, Node, MongoDB)..."
              className={styles.search}
            />

            <div className={styles.tabs} role="group" aria-label="Filter jobs">
              {[
                { id: "all", label: "All" },
                { id: "Internship", label: "Internship" },
                { id: "Full-Time", label: "Full-Time" },
                { id: "saved", label: `Saved (${savedIds.length})` },
                { id: "applied", label: `Applied (${appliedJobs.length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={activeFilter === tab.id}
                  onClick={() => {
                    setActiveFilter(tab.id);
                    setSelectedJobId(null);
                    setCoverNote("");
                    setFeedback({ type: "", text: "" });
                  }}
                  className={`${styles.tab} ${
                    activeFilter === tab.id ? styles.tabActive : ""
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Status or error banner */}
          {feedback.text && (
            <div
              role={feedback.type === "error" ? "alert" : "status"}
              className={
                feedback.type === "error"
                  ? styles.errorBanner
                  : styles.successBanner
              }
            >
              {feedback.text}
            </div>
          )}

          {/* Split-pane job list and detail viewer */}
          {loading ? (
            <div className={styles.empty}>Loading jobs...</div>
          ) : visibleJobs.length === 0 ? (
            <div className={styles.empty}>
              {activeFilter === "applied"
                ? "You haven't applied to any jobs yet."
                : activeFilter === "saved"
                  ? "No saved jobs match your filter."
                  : "No open jobs match your filter."}
            </div>
          ) : (
            <div className={styles.split}>
              {/* Left column: clickable job cards */}
              <div className={styles.list}>
                {visibleJobs.map((job) => {
                  const id = String(job._id);
                  const app = appliedByJobId[id];
                  const isSaved = savedSet.has(id);
                  const isSelected = selectedJob && String(selectedJob._id) === id;
                  const initials = (job.company || "CL").slice(0, 2).toUpperCase();
                  const pay = formatPay(job.stipendOrSalary);

                  return (
                    <div
                      key={id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectJob(id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleSelectJob(id);
                        }
                      }}
                      className={`${styles.card} ${
                        isSelected ? styles.cardSelected : ""
                      }`}
                    >
                      <div className={styles.initials}>{initials}</div>
                      <div className={styles.cardBody}>
                        <div className={styles.cardTitle}>{job.title}</div>
                        <div className={styles.cardMeta}>
                          {job.company} • {job.location || "Remote"}
                          {pay ? ` • ${pay}` : ""}
                        </div>
                        <div className={styles.cardTags}>
                          {app && (
                            <span className={styles.appliedText}>
                              {app.status || "Applied"}
                            </span>
                          )}
                          <span>{job.jobType}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-pressed={isSaved}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSaveJob(id);
                        }}
                        className={styles.saveBtn}
                      >
                        {isSaved ? "Saved" : "Save"}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Right column: selected job details & application form */}
              {selectedJob && (
                <div className={styles.details}>
                  <div className={styles.detailsHeader}>
                    <div className={styles.initialsLg}>
                      {(selectedJob.company || "CL").slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <h2 className={styles.detailsTitle}>{selectedJob.title}</h2>
                      <div className={styles.cardMeta}>
                        {selectedJob.company} •{" "}
                        {selectedJob.location || "Remote"}
                      </div>
                      <div className={styles.dates}>
                        {selectedJob.createdAt && (
                          <span>
                            Posted {formatDateTime(selectedJob.createdAt)}
                          </span>
                        )}
                        {selectedApp?.createdAt && (
                          <span>
                            {" "}
                            - Applied {formatDateTime(selectedApp.createdAt)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className={styles.metaChips}>
                    <span className={styles.chip}>{selectedJob.jobType}</span>
                    <span className={styles.chip}>
                      {selectedJob.experienceLevel || "0–1 yrs (Fresher)"}
                    </span>
                    {selectedJob.batchEligibility && (
                      <span className={styles.chip}>
                        Batch: {selectedJob.batchEligibility}
                      </span>
                    )}
                  </div>

                  {formatPay(selectedJob.stipendOrSalary) && (
                    <div className={styles.pay}>
                      {formatPay(selectedJob.stipendOrSalary)}
                    </div>
                  )}

                  {/* Application status pills or Apply/Save controls */}
                  <div className={styles.actionRow}>
                    {selectedApp ? (
                      <>
                        <span className={styles.statusPill}>
                          {selectedApp.status || "Applied"}
                        </span>
                        {selectedApp.isRead && (
                          <span className={styles.readPill}>
                            Read by Recruiter
                          </span>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={applyingJobId === String(selectedJob._id)}
                        onClick={() => handleApply(selectedJob._id)}
                        className={styles.applyBtn}
                      >
                        {applyingJobId === String(selectedJob._id)
                          ? "Applying..."
                          : "Apply Now"}
                      </button>
                    )}

                    <button
                      type="button"
                      aria-pressed={savedSet.has(String(selectedJob._id))}
                      onClick={() => toggleSaveJob(selectedJob._id)}
                      className={styles.outlineBtn}
                    >
                      {savedSet.has(String(selectedJob._id))
                        ? "Saved"
                        : "Save Job"}
                    </button>
                  </div>

                  {/* Optional note box shown before applying */}
                  {!selectedApp && (
                    <textarea
                      value={coverNote}
                      onChange={(e) => setCoverNote(e.target.value)}
                      placeholder="Optional note for the recruiter..."
                      className={styles.note}
                    />
                  )}

                  {selectedJob.requiredSkills?.length > 0 && (
                    <div className={styles.section}>
                      <div className={styles.sectionLabel}>REQUIRED SKILLS</div>
                      <div className={styles.skills}>
                        {selectedJob.requiredSkills.map((skill, idx) => (
                          <span key={`${skill}-${idx}`} className={styles.skill}>
                            {skill}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className={styles.section}>
                    <div className={styles.sectionLabel}>ABOUT THE ROLE</div>
                    <p className={styles.description}>
                      {selectedJob.description}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </DashboardLayout>
    </UserLayout>
  );
}