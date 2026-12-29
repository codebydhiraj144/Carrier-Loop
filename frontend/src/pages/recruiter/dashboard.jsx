import React, { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/router";
import { useDispatch } from "react-redux";
import axios from "axios";
import UserLayout from "@/layout/UserLayout";
import { reset } from "@/config/redux/reducer/AuthReducer";
import styles from "./recruiterDashboard.module.css";

const API_BASE = String(
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:9090"
).replace(/\/+$/, "");

const getAuthConfig = (authToken) => ({
  headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
});

const resolveResumeHref = (resumeUrl, username) => {
  if (resumeUrl) {
    const raw = String(resumeUrl).trim();
    if (/^https?:\/\//i.test(raw)) return raw;
    const clean = raw.replace(/\\/g, "/").replace(/^\/+/, "");
    const normalized = clean.startsWith("uploads/") ? clean : `uploads/${clean}`;
    return `${API_BASE}/${encodeURI(normalized)}`;
  }
  return username ? `/resume-preview/${encodeURIComponent(username)}` : "";
};

const getStatusBadgeStyle = (status) => {
  if (status === "Shortlisted") {
    return { background: "#dcfce7", color: "#15803d" };
  }
  if (status === "Rejected") {
    return { background: "#fee2e2", color: "#b91c1c" };
  }
  return { background: "#f1f5f9", color: "#475569" };
};

const getScoreBadgeStyle = (score) => {
  if (score >= 75) return { background: "#dcfce7", color: "#15803d" };
  if (score >= 45) return { background: "#fef3c7", color: "#92400e" };
  return { background: "#fee2e2", color: "#b91c1c" };
};

export default function RecruiterDashboard() {
  const router = useRouter();
  const dispatch = useDispatch();

  const redirectingRef = useRef(false);
  const fetchSeqRef = useRef(0);

  const [user, setUser] = useState(null);
  const [token, setToken] = useState("");
  const [jobs, setJobs] = useState([]);
  const [applicantsByJob, setApplicantsByJob] = useState({});
  const [sortByScoreByJob, setSortByScoreByJob] = useState({});
  const [expandedJobId, setExpandedJobId] = useState(null);
  const [expandedDescByJob, setExpandedDescByJob] = useState({});
  const [updatingAppId, setUpdatingAppId] = useState(null);
  const [updatingStatusAppId, setUpdatingStatusAppId] = useState(null);
  const [analyzingAppId, setAnalyzingAppId] = useState(null);
  const [deletingJobId, setDeletingJobId] = useState(null);

  const [loadingJobs, setLoadingJobs] = useState(false);
  const [jobsError, setJobsError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  const [formData, setFormData] = useState({
    title: "",
    company: "",
    location: "",
    jobType: "Internship",
    experienceLevel: "0–1 yrs (Fresher)",
    batchEligibility: "",
    stipendOrSalary: "",
    requiredSkills: "",
    description: "",
  });

  const handleUnauthorized = useCallback(() => {
    dispatch(reset());
    if (!redirectingRef.current && router.pathname !== "/login") {
      redirectingRef.current = true;
      router.replace("/login");
    }
  }, [dispatch, router]);

  const fetchRecruiterData = useCallback(
    async (authToken) => {
      if (!authToken) return;
      const seq = ++fetchSeqRef.current;
      setLoadingJobs(true);
      setJobsError("");
      try {
        const config = getAuthConfig(authToken);
        const [jobsRes, appsRes] = await Promise.all([
          axios.get(`${API_BASE}/jobs/recruiter`, config),
          axios.get(`${API_BASE}/applications/recruiter`, config),
        ]);
        if (seq !== fetchSeqRef.current) return;

        setJobs(Array.isArray(jobsRes.data?.jobs) ? jobsRes.data.jobs : []);
        setApplicantsByJob(appsRes.data?.groupedByJob || {});
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        if (err?.response?.status === 401) {
          handleUnauthorized();
          return;
        }
        console.error("Failed to fetch recruiter data:", err);
        setJobsError(
          err?.response?.data?.message || "Could not load jobs or applicants."
        );
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoadingJobs(false);
        }
      }
    },
    [handleUnauthorized]
  );

  useEffect(() => {
    if (!router.isReady) return;

    const savedToken = localStorage.getItem("token");
    const role = localStorage.getItem("role");

    if (!savedToken) {
      if (!redirectingRef.current && router.pathname !== "/login") {
        redirectingRef.current = true;
        router.replace("/login");
      }
      return;
    }

    if (role && role !== "recruiter") {
      if (!redirectingRef.current && router.pathname !== "/dashboard") {
        redirectingRef.current = true;
        router.replace("/dashboard");
      }
      return;
    }

    setToken(savedToken);

    let parsedUser = null;
    try {
      parsedUser = JSON.parse(localStorage.getItem("user") || "null");
      setUser(parsedUser);
    } catch (_) {}

    if (parsedUser?.companyName) {
      setFormData((prev) => ({ ...prev, company: parsedUser.companyName }));
    }

    fetchRecruiterData(savedToken);
  }, [router.isReady, router, fetchRecruiterData]);

  useEffect(() => {
    return () => {
      fetchSeqRef.current += 1;
    };
  }, []);

  const handleLogout = () => {
    dispatch(reset());
    try {
      localStorage.removeItem("token");
      localStorage.removeItem("role");
      localStorage.removeItem("user");
    } catch (_) {}
    if (!redirectingRef.current) {
      redirectingRef.current = true;
      router.replace("/login");
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (feedback.text) setFeedback({ type: "", text: "" });
  };

  const handleCreateJob = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (
      !formData.title.trim() ||
      !formData.company.trim() ||
      !formData.description.trim()
    ) {
      setFeedback({
        type: "error",
        text: "Role title, company, and description are required.",
      });
      return;
    }

    setSubmitting(true);
    setFeedback({ type: "", text: "" });

    try {
      const res = await axios.post(
        `${API_BASE}/jobs/create`,
        {
          ...formData,
          location: formData.location.trim() || "Remote",
          batchEligibility: formData.batchEligibility.trim() || "2026, 2027",
        },
        getAuthConfig(token)
      );

      const createdJob = res.data?.job || res.data?.data;
      if (createdJob) {
        setJobs((prev) => [createdJob, ...prev]);
      }
      setFeedback({ type: "success", text: "Job published." });
      setFormData((prev) => ({
        ...prev,
        title: "",
        location: "",
        batchEligibility: "",
        stipendOrSalary: "",
        requiredSkills: "",
        description: "",
      }));
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
        return;
      }
      const code = err?.response?.data?.code;
      setFeedback({
        type: "error",
        text:
          code === "EMAIL_NOT_VERIFIED"
            ? err.response?.data?.message ||
              "Please verify your email address before publishing jobs."
            : err.response?.data?.message || "Could not post job.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteJob = async (jobId) => {
    const idStr = String(jobId || "");
    if (!idStr || deletingJobId === idStr) return;

    setDeletingJobId(idStr);
    try {
      await axios.delete(`${API_BASE}/jobs/${idStr}`, getAuthConfig(token));
      setJobs((prev) => prev.filter((job) => String(job._id) !== idStr));
      setApplicantsByJob((prev) => {
        const next = { ...prev };
        delete next[idStr];
        delete next[jobId];
        return next;
      });
      if (String(expandedJobId) === idStr) {
        setExpandedJobId(null);
      }
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
        return;
      }
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Failed to delete job.",
      });
    } finally {
      setDeletingJobId(null);
    }
  };

  const handleMarkAsRead = async (jobId, applicationId) => {
    if (!token || !applicationId) return;
    const jobKey = String(jobId);
    setUpdatingAppId(applicationId);
    try {
      await axios.patch(
        `${API_BASE}/applications/${applicationId}/read`,
        {},
        getAuthConfig(token)
      );

      setApplicantsByJob((prev) => ({
        ...prev,
        [jobKey]: (prev[jobKey] || prev[jobId] || []).map((app) =>
          app._id === applicationId ? { ...app, isRead: true } : app
        ),
      }));
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
        return;
      }
      console.error("Failed to mark as read:", err);
    } finally {
      setUpdatingAppId(null);
    }
  };

  const handleStatusChange = async (jobId, applicationId, nextStatus) => {
    if (!token || !applicationId || !nextStatus) return;
    const jobKey = String(jobId);
    setUpdatingStatusAppId(applicationId);
    try {
      const res = await axios.patch(
        `${API_BASE}/applications/${applicationId}/status`,
        { status: nextStatus },
        getAuthConfig(token)
      );
      const updatedApp = res.data?.application;

      setApplicantsByJob((prev) => ({
        ...prev,
        [jobKey]: (prev[jobKey] || prev[jobId] || []).map((app) =>
          app._id === applicationId
            ? {
                ...app,
                status: updatedApp?.status || nextStatus,
                isRead: updatedApp?.isRead ?? true,
              }
            : app
        ),
      }));
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
        return;
      }
      console.error("Failed to update application status:", err);
    } finally {
      setUpdatingStatusAppId(null);
    }
  };

  const handleAnalyzeResume = async (jobId, applicationId) => {
    if (!token || !applicationId) return;
    const jobKey = String(jobId);
    setAnalyzingAppId(applicationId);
    try {
      const res = await axios.post(
        `${API_BASE}/applications/${applicationId}/analyze`,
        {},
        getAuthConfig(token)
      );
      const updatedAnalysis = res.data?.analysis;

      setApplicantsByJob((prev) => ({
        ...prev,
        [jobKey]: (prev[jobKey] || prev[jobId] || []).map((app) =>
          app._id === applicationId ? { ...app, analysis: updatedAnalysis } : app
        ),
      }));
    } catch (err) {
      if (err?.response?.status === 401) {
        handleUnauthorized();
        return;
      }
      setFeedback({
        type: "error",
        text: err.response?.data?.message || "Failed to analyze resume.",
      });
    } finally {
      setAnalyzingAppId(null);
    }
  };

  const totalApplicants = Object.values(applicantsByJob).reduce(
    (sum, list) => sum + (list?.length || 0),
    0
  );
  const totalUnread = Object.values(applicantsByJob).reduce(
    (sum, list) => sum + (list || []).filter((a) => !a.isRead).length,
    0
  );

  return (
    <UserLayout>
      <div className={styles.container}>
        <div className={styles.header}>
          <div>
            <div className={styles.headerMeta}>
              <span className={styles.roleBadge}>Recruiter</span>
            </div>
            <h1 className={styles.title}>Recruiter Dashboard</h1>
            <p className={styles.subtitle}>
              {user?.companyName ? `${user.companyName} • ` : ""}
              {user?.name || user?.username || "Recruiter"}
            </p>
          </div>
          <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => router.push("/recruiter/jobs")}
              className={styles.logoutBtn}
            >
              View Jobs & Applicants ({totalUnread} Unread)
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className={styles.logoutBtn}
            >
              Logout
            </button>
          </div>
        </div>

        <div className={styles.grid}>
          <div className={styles.statCard}>
            <p className={styles.statLabel}>Active Jobs</p>
            <p className={styles.statValue}>{jobs.length}</p>
          </div>
          <div className={styles.statCard}>
            <p className={styles.statLabel}>Total Applicants</p>
            <p className={styles.statValue}>{totalApplicants}</p>
          </div>
          <div className={styles.statCard}>
            <p className={styles.statLabel}>Unread Applications</p>
            <p className={styles.statValue}>{totalUnread}</p>
          </div>
        </div>

        <div className={styles.card}>
          <h2 className={styles.cardTitle}>Post a Job</h2>

          {feedback.text && (
            <p
              role={feedback.type === "error" ? "alert" : "status"}
              style={{
                marginTop: "0.6rem",
                marginBottom: 0,
                fontWeight: 600,
                color: feedback.type === "error" ? "#b91c1c" : "#15803d",
              }}
            >
              {feedback.text}
            </p>
          )}

          <form onSubmit={handleCreateJob}>
            <div className={styles.formGrid}>
              <input
                type="text"
                name="title"
                value={formData.title}
                onChange={handleChange}
                placeholder="Role title (e.g. Full-Stack Intern)"
                className={styles.input}
              />
              <input
                type="text"
                name="company"
                value={formData.company}
                onChange={handleChange}
                placeholder="Company"
                className={styles.input}
              />
              <input
                type="text"
                name="location"
                value={formData.location}
                onChange={handleChange}
                placeholder="Location (e.g. Remote)"
                className={styles.input}
              />
              <select
                name="jobType"
                value={formData.jobType}
                onChange={handleChange}
                className={styles.select}
              >
                <option value="Internship">Internship</option>
                <option value="Full-Time">Full-Time</option>
              </select>
              <input
                type="text"
                name="batchEligibility"
                value={formData.batchEligibility}
                onChange={handleChange}
                placeholder="Batches (e.g. 2026, 2027)"
                className={styles.input}
              />
              <input
                type="text"
                name="stipendOrSalary"
                value={formData.stipendOrSalary}
                onChange={handleChange}
                placeholder="Stipend / CTC"
                className={styles.input}
              />
            </div>

            <div style={{ marginTop: "1rem" }}>
              <input
                type="text"
                name="requiredSkills"
                value={formData.requiredSkills}
                onChange={handleChange}
                placeholder="Skills: React, Node.js, MongoDB"
                className={styles.input}
              />
            </div>

            <div style={{ marginTop: "1rem" }}>
              <textarea
                name="description"
                value={formData.description}
                onChange={handleChange}
                placeholder="Job description..."
                className={styles.textarea}
              />
            </div>

            <div style={{ marginTop: "1rem" }}>
              <button
                type="submit"
                disabled={submitting}
                className={styles.primaryBtn}
              >
                {submitting ? "Publishing..." : "Publish Job"}
              </button>
            </div>
          </form>
        </div>

        <div className={styles.card}>
          <h2 className={styles.cardTitle}>Posted Jobs</h2>
          {loadingJobs ? (
            <p className={styles.cardText}>Loading...</p>
          ) : jobsError ? (
            <p className={styles.cardText} style={{ color: "#b91c1c" }}>
              {jobsError}
            </p>
          ) : jobs.length === 0 ? (
            <p className={styles.cardText}>No jobs posted yet.</p>
          ) : (
            <div className={styles.jobList}>
              {jobs.map((job) => {
                const jobKey = String(job._id);
                const initials = (job.company || "CL")
                  .slice(0, 2)
                  .toUpperCase();
                const numericPay = Number(
                  String(job.stipendOrSalary || "").replace(/[^\d]/g, "")
                );
                const formattedPay =
                  numericPay > 0 && !String(job.stipendOrSalary).includes("₹")
                    ? `₹${numericPay.toLocaleString("en-IN")}`
                    : job.stipendOrSalary;

                const rawApplicants =
                  applicantsByJob[jobKey] || applicantsByJob[job._id] || [];
                const sortByScore = Boolean(sortByScoreByJob[jobKey]);
                const jobApplicants = sortByScore
                  ? [...rawApplicants].sort(
                      (a, b) =>
                        (b.analysis?.matchScore ?? -1) -
                        (a.analysis?.matchScore ?? -1)
                    )
                  : rawApplicants;
                const jobUnreadCount = rawApplicants.filter(
                  (a) => !a.isRead
                ).length;
                const isExpanded = String(expandedJobId) === jobKey;
                const isDeletingJob = deletingJobId === jobKey;

                const descText = String(job.description || "").trim();
                const isDescExpanded = Boolean(expandedDescByJob[jobKey]);
                const isDescLong =
                  descText.length > 190 || descText.split(/\r?\n/).length > 3;

                return (
                  <div key={jobKey} className={styles.jobCard}>
                    <div className={styles.jobCardLeft}>
                      <div className={styles.companyBadge}>{initials}</div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <h3 className={styles.jobTitle}>{job.title}</h3>
                        <p className={styles.jobCompanyLine}>
                          {job.company} •{" "}
                          <span style={{ textTransform: "capitalize" }}>
                            {job.location}
                          </span>
                        </p>

                        <div className={styles.jobMetaRow}>
                          <span className={styles.metaPill}>{job.jobType}</span>
                          <span className={styles.metaPill}>
                            {job.experienceLevel || "Fresher (0–1 Yrs)"}
                          </span>
                          {job.batchEligibility && (
                            <span className={styles.metaPill}>
                              Batch: {job.batchEligibility}
                            </span>
                          )}
                        </div>

                        {formattedPay && (
                          <div className={styles.salaryText}>{formattedPay}</div>
                        )}

                        {job.requiredSkills?.length > 0 && (
                          <div className={styles.skillsBlock}>
                            <span className={styles.skillsLabel}>Skills</span>
                            <div className={styles.skillsRow}>
                              {job.requiredSkills.map((skill, idx) => (
                                <span
                                  key={`${skill}-${idx}`}
                                  className={styles.skillChip}
                                >
                                  {skill}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {descText && (
                          <div className={styles.jobDescWrap}>
                            <div
                              className={`${styles.jobDesc} ${
                                !isDescExpanded && isDescLong
                                  ? styles.jobDescClamped
                                  : ""
                              }`}
                            >
                              {job.description}
                            </div>
                            {isDescLong && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedDescByJob((prev) => ({
                                    ...prev,
                                    [jobKey]: !prev[jobKey],
                                  }))
                                }
                                className={styles.seeMoreBtn}
                              >
                                {isDescExpanded ? "Show less" : "See more"}
                              </button>
                            )}
                          </div>
                        )}

                        {isExpanded && (
                          <div
                            style={{
                              marginTop: "1rem",
                              paddingTop: "0.9rem",
                              borderTop: "1px solid #e2e8f0",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: "0.5rem",
                                flexWrap: "wrap",
                                marginBottom: "0.6rem",
                              }}
                            >
                              <p
                                style={{
                                  margin: 0,
                                  fontSize: "0.9rem",
                                  fontWeight: 700,
                                  color: "#0f172a",
                                }}
                              >
                                Applicants ({rawApplicants.length})
                              </p>

                              {rawApplicants.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSortByScoreByJob((prev) => ({
                                      ...prev,
                                      [jobKey]: !prev[jobKey],
                                    }))
                                  }
                                  style={{
                                    padding: "4px 10px",
                                    borderRadius: "7px",
                                    border: "1px solid #cbd5e1",
                                    background: sortByScore
                                      ? "#e0f2fe"
                                      : "#ffffff",
                                    color: "#0f172a",
                                    fontSize: "0.78rem",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                  }}
                                >
                                  {sortByScore
                                    ? "Sorted: Highest Match"
                                    : "Sort by Match Score"}
                                </button>
                              )}
                            </div>

                            {jobApplicants.length === 0 ? (
                              <p
                                style={{
                                  margin: 0,
                                  fontSize: "0.85rem",
                                  color: "#64748b",
                                }}
                              >
                                No applicants yet.
                              </p>
                            ) : (
                              <div
                                style={{
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: "0.6rem",
                                }}
                              >
                                {jobApplicants.map((app) => {
                                  const applicant = app.applicantId || {};
                                  const isUnread = !app.isRead;
                                  const appStatus = app.status || "Applied";
                                  const statusStyle =
                                    getStatusBadgeStyle(appStatus);
                                  const isBusy =
                                    updatingAppId === app._id ||
                                    updatingStatusAppId === app._id;
                                  const isAnalyzing = analyzingAppId === app._id;
                                  const resumeHref = resolveResumeHref(
                                    app.resumeUrl,
                                    applicant.username
                                  );
                                  const analysis = app.analysis;
                                  const hasScore =
                                    analysis?.matchScore !== null &&
                                    analysis?.matchScore !== undefined;
                                  const scoreStyle = hasScore
                                    ? getScoreBadgeStyle(analysis.matchScore)
                                    : null;

                                  return (
                                    <div
                                      key={app._id}
                                      style={{
                                        padding: "0.8rem 0.95rem",
                                        borderRadius: "10px",
                                        background: isUnread
                                          ? "#f0f7ff"
                                          : "#f8fafc",
                                        border: isUnread
                                          ? "1px solid #93c5fd"
                                          : "1px solid #e2e8f0",
                                      }}
                                    >
                                      <div
                                        style={{
                                          display: "flex",
                                          justifyContent: "space-between",
                                          alignItems: "center",
                                          gap: "0.5rem",
                                          flexWrap: "wrap",
                                        }}
                                      >
                                        <div
                                          style={{
                                            display: "flex",
                                            alignItems: "center",
                                            gap: "0.45rem",
                                            flexWrap: "wrap",
                                          }}
                                        >
                                          <strong
                                            style={{
                                              fontSize: "0.94rem",
                                              color: "#0f172a",
                                            }}
                                          >
                                            {applicant.name ||
                                              applicant.username ||
                                              "Student"}
                                          </strong>
                                          {applicant.username && (
                                            <span
                                              style={{
                                                fontSize: "0.82rem",
                                                color: "#64748b",
                                              }}
                                            >
                                              @{applicant.username}
                                            </span>
                                          )}
                                          <span
                                            style={{
                                              padding: "2px 8px",
                                              borderRadius: "999px",
                                              fontSize: "0.72rem",
                                              fontWeight: 700,
                                              background: statusStyle.background,
                                              color: statusStyle.color,
                                            }}
                                          >
                                            {appStatus}
                                          </span>
                                          <span
                                            style={{
                                              padding: "2px 8px",
                                              borderRadius: "999px",
                                              fontSize: "0.72rem",
                                              fontWeight: 700,
                                              background: isUnread
                                                ? "#dbeafe"
                                                : "#e2e8f0",
                                              color: isUnread
                                                ? "#0a66c2"
                                                : "#475569",
                                            }}
                                          >
                                            {isUnread ? "Unread" : "Read"}
                                          </span>
                                          {hasScore && (
                                            <span
                                              style={{
                                                padding: "2px 8px",
                                                borderRadius: "999px",
                                                fontSize: "0.72rem",
                                                fontWeight: 700,
                                                background: scoreStyle.background,
                                                color: scoreStyle.color,
                                              }}
                                            >
                                              {analysis.matchScore}% Match
                                            </span>
                                          )}
                                        </div>

                                        <div
                                          style={{
                                            display: "flex",
                                            alignItems: "center",
                                            gap: "0.5rem",
                                            flexWrap: "wrap",
                                          }}
                                        >
                                          {resumeHref && (
                                            <a
                                              href={resumeHref}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              style={{
                                                padding: "6px 12px",
                                                borderRadius: "7px",
                                                border: "1px solid #0a66c2",
                                                background: "#ffffff",
                                                color: "#0a66c2",
                                                fontSize: "0.8rem",
                                                fontWeight: 600,
                                                textDecoration: "none",
                                                whiteSpace: "nowrap",
                                              }}
                                            >
                                              {app.resumeUrl
                                                ? `View Resume (${
                                                    app.resumeName || "Attached"
                                                  })`
                                                : "View Profile Resume"}
                                            </a>
                                          )}

                                          {app.resumeUrl && (
                                            <button
                                              type="button"
                                              disabled={isAnalyzing || isBusy}
                                              onClick={() =>
                                                handleAnalyzeResume(
                                                  job._id,
                                                  app._id
                                                )
                                              }
                                              style={{
                                                padding: "6px 11px",
                                                borderRadius: "7px",
                                                border: "1px solid #1d4ed8",
                                                background: "#eff6ff",
                                                color: "#1d4ed8",
                                                fontSize: "0.8rem",
                                                fontWeight: 600,
                                                whiteSpace: "nowrap",
                                                cursor:
                                                  isAnalyzing || isBusy
                                                    ? "default"
                                                    : "pointer",
                                              }}
                                            >
                                              {isAnalyzing
                                                ? "Analyzing..."
                                                : analysis?.analyzedAt
                                                ? "Re-analyze"
                                                : "Analyze Resume"}
                                            </button>
                                          )}

                                          <button
                                            type="button"
                                            disabled={
                                              isBusy ||
                                              appStatus === "Shortlisted"
                                            }
                                            onClick={() =>
                                              handleStatusChange(
                                                job._id,
                                                app._id,
                                                "Shortlisted"
                                              )
                                            }
                                            style={{
                                              padding: "6px 11px",
                                              borderRadius: "7px",
                                              border: "1px solid #15803d",
                                              background:
                                                appStatus === "Shortlisted"
                                                  ? "#dcfce7"
                                                  : "#ffffff",
                                              color: "#15803d",
                                              fontSize: "0.8rem",
                                              fontWeight: 600,
                                              whiteSpace: "nowrap",
                                              cursor:
                                                isBusy ||
                                                appStatus === "Shortlisted"
                                                  ? "default"
                                                  : "pointer",
                                            }}
                                          >
                                            {appStatus === "Shortlisted"
                                              ? "Shortlisted"
                                              : "Shortlist"}
                                          </button>

                                          <button
                                            type="button"
                                            disabled={
                                              isBusy || appStatus === "Rejected"
                                            }
                                            onClick={() =>
                                              handleStatusChange(
                                                job._id,
                                                app._id,
                                                "Rejected"
                                              )
                                            }
                                            style={{
                                              padding: "6px 11px",
                                              borderRadius: "7px",
                                              border: "1px solid #b91c1c",
                                              background:
                                                appStatus === "Rejected"
                                                  ? "#fee2e2"
                                                  : "#ffffff",
                                              color: "#b91c1c",
                                              fontSize: "0.8rem",
                                              fontWeight: 600,
                                              whiteSpace: "nowrap",
                                              cursor:
                                                isBusy ||
                                                appStatus === "Rejected"
                                                  ? "default"
                                                  : "pointer",
                                            }}
                                          >
                                            {appStatus === "Rejected"
                                              ? "Rejected"
                                              : "Reject"}
                                          </button>

                                          {isUnread && (
                                            <button
                                              type="button"
                                              disabled={isBusy}
                                              onClick={() =>
                                                handleMarkAsRead(job._id, app._id)
                                              }
                                              style={{
                                                padding: "6px 12px",
                                                borderRadius: "7px",
                                                border: "none",
                                                background: "#0a66c2",
                                                color: "#ffffff",
                                                fontSize: "0.8rem",
                                                fontWeight: 600,
                                                whiteSpace: "nowrap",
                                                cursor: isBusy
                                                  ? "default"
                                                  : "pointer",
                                              }}
                                            >
                                              {updatingAppId === app._id
                                                ? "Saving..."
                                                : "Mark as Read"}
                                            </button>
                                          )}
                                        </div>
                                      </div>

                                      {applicant.email && (
                                        <p
                                          style={{
                                            margin: "0.2rem 0 0",
                                            fontSize: "0.83rem",
                                            color: "#334155",
                                          }}
                                        >
                                          {applicant.email}
                                        </p>
                                      )}

                                      {app.coverNote && (
                                        <p
                                          style={{
                                            margin: "0.45rem 0 0",
                                            fontSize: "0.87rem",
                                            color: "#1e293b",
                                          }}
                                        >
                                          <strong>Note:</strong> {app.coverNote}
                                        </p>
                                      )}

                                      {hasScore && (
                                        <div
                                          style={{
                                            marginTop: "0.55rem",
                                            padding: "0.55rem 0.7rem",
                                            borderRadius: "8px",
                                            background: "#ffffff",
                                            border: "1px solid #e2e8f0",
                                            fontSize: "0.8rem",
                                          }}
                                        >
                                          <div
                                            style={{
                                              display: "flex",
                                              gap: "0.65rem",
                                              flexWrap: "wrap",
                                              color: "#0f172a",
                                            }}
                                          >
                                            <strong>
                                              Score: {analysis.matchScore}%
                                            </strong>
                                            <span>
                                              {analysis.hasLinks ||
                                              (analysis.hasGithub &&
                                                analysis.hasLinkedin)
                                                ? "GitHub/LinkedIn found"
                                                : analysis.hasGithub
                                                ? "GitHub found (No LinkedIn)"
                                                : analysis.hasLinkedin
                                                ? "LinkedIn found (No GitHub)"
                                                : "No GitHub/LinkedIn link"}
                                            </span>
                                            {(
                                              analysis.foundSections ||
                                              analysis.sections
                                            )?.length > 0 && (
                                              <span style={{ color: "#475569" }}>
                                                Sections:{" "}
                                                {(
                                                  analysis.foundSections ||
                                                  analysis.sections
                                                ).join(", ")}
                                              </span>
                                            )}
                                          </div>
                                          {analysis.matchedSkills?.length >
                                            0 && (
                                            <div
                                              style={{
                                                marginTop: "0.3rem",
                                                color: "#15803d",
                                              }}
                                            >
                                              <strong>Matched:</strong>{" "}
                                              {analysis.matchedSkills.join(", ")}
                                            </div>
                                          )}
                                          {analysis.missingSkills?.length >
                                            0 && (
                                            <div
                                              style={{
                                                marginTop: "0.2rem",
                                                color: "#b91c1c",
                                              }}
                                            >
                                              <strong>Missing:</strong>{" "}
                                              {analysis.missingSkills.join(", ")}
                                            </div>
                                          )}
                                          {analysis.note && (
                                            <div
                                              style={{
                                                marginTop: "0.2rem",
                                                color: "#64748b",
                                              }}
                                            >
                                              {analysis.note}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className={styles.jobActions}>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedJobId((prev) =>
                            String(prev) === jobKey ? null : job._id
                          )
                        }
                        className={styles.logoutBtn}
                      >
                        {isExpanded
                          ? "Hide Applicants"
                          : `Applicants (${rawApplicants.length})`}
                        {jobUnreadCount > 0
                          ? ` • ${jobUnreadCount} Unread`
                          : ""}
                      </button>
                      <button
                        type="button"
                        disabled={isDeletingJob}
                        onClick={() => handleDeleteJob(job._id)}
                        className={styles.logoutBtn}
                      >
                        {isDeletingJob ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </UserLayout>
  );
}