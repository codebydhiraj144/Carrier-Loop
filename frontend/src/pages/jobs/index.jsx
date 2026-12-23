import React, { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/router";
import { clientServer } from "@/config";
import UserLayout from "@/layout/UserLayout";
import styles from "./jobs.module.css";

const FILTERS = ["All", "Internship", "Full-Time"];
const APP_FILTERS = ["All", "Shortlisted", "Rejected", "Read", "Unread"];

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

const getStatusBadgeStyle = (status) => {
  if (status === "Shortlisted") {
    return { background: "#dcfce7", color: "#15803d" };
  }
  if (status === "Rejected") {
    return { background: "#fee2e2", color: "#b91c1c" };
  }
  return { background: "#f1f5f9", color: "#475569" };
};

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

const formatPay = (pay) => {
  if (!pay) return "";
  const digits = Number(String(pay).replace(/[^\d]/g, ""));
  return digits > 0 && !String(pay).includes("₹")
    ? `₹${digits.toLocaleString("en-IN")}`
    : pay;
};

export default function JobsBoard() {
  const router = useRouter();

  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [jobType, setJobType] = useState("All");
  const [viewMode, setViewMode] = useState("open"); // "open" | "saved" | "applied"
  const [savedJobIds, setSavedJobIds] = useState([]);
  const [dismissedIds, setDismissedIds] = useState([]);
  const [savingJobId, setSavingJobId] = useState(null);
  const [activeJobId, setActiveJobId] = useState(null);
  const [selectedJob, setSelectedJob] = useState(null);
  const [appliedIds, setAppliedIds] = useState([]);
  const [myApplications, setMyApplications] = useState([]);
  const [appFilter, setAppFilter] = useState("All");
  const [coverNote, setCoverNote] = useState("");
  const [resumeFile, setResumeFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState({ type: "", text: "" });

  const fetchJobs = useCallback(async (queryText = "", typeFilter = "All") => {
    setLoading(true);
    try {
      const res = await clientServer.get("/jobs/all", {
        params: {
          search: queryText.trim() || undefined,
          jobType: typeFilter !== "All" ? typeFilter : undefined,
        },
      });
      const list = res.data?.jobs || [];
      setJobs(list);
      setActiveJobId((prev) =>
        prev && list.some((j) => String(j._id) === String(prev)) ? prev : null
      );
    } catch (err) {
      console.error("Failed to load jobs:", err);
      setJobs([]);
      setActiveJobId(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAppliedJobs = useCallback(async () => {
    try {
      const res = await clientServer.get("/applications/my");
      setAppliedIds((res.data?.appliedJobIds || []).map(String));
      setMyApplications(res.data?.applications || []);
    } catch (err) {
      if (err.response?.status === 401) {
        setAppliedIds([]);
        setMyApplications([]);
      }
    }
  }, []);

  const fetchSavedJobs = useCallback(async () => {
    try {
      const res = await clientServer.get("/get_saved_jobs");
      const ids = (res.data?.savedJobs || []).map((item) =>
        String(item?._id || item)
      );
      setSavedJobIds(ids);
    } catch (err) {
      if (err.response?.status === 401) {
        setSavedJobIds([]);
      }
    }
  }, []);

  useEffect(() => {
    fetchAppliedJobs();
    fetchSavedJobs();
  }, [fetchAppliedJobs, fetchSavedJobs]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchJobs(search, jobType);
    }, 200);
    return () => clearTimeout(timer);
  }, [search, jobType, fetchJobs]);

  const handleToggleSaveJob = async (e, jobId) => {
    e?.stopPropagation?.();
    const idStr = String(jobId);
    setSavingJobId(idStr);
    try {
      const res = await clientServer.post("/toggle_saved_job", {
        jobId: idStr,
      });
      if (Array.isArray(res.data?.savedJobs)) {
        setSavedJobIds(res.data.savedJobs.map((id) => String(id)));
      } else {
        setSavedJobIds((prev) =>
          prev.includes(idStr) ? prev.filter((id) => id !== idStr) : [...prev, idStr]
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

  const handleDismissJob = (e, jobId) => {
    e.stopPropagation();
    const idStr = String(jobId);
    setDismissedIds((prev) => (prev.includes(idStr) ? prev : [...prev, idStr]));
    if (String(activeJobId) === idStr) {
      setActiveJobId(null);
    }
  };

  const openApplyModal = (job) => {
    setSelectedJob(job);
    setCoverNote("");
    setResumeFile(null);
    setStatusMessage({ type: "", text: "" });
  };

  const handleApplySubmit = async (e) => {
    e.preventDefault();
    if (!selectedJob) return;

    setSubmitting(true);
    setStatusMessage({ type: "", text: "" });

    try {
      const formData = new FormData();
      formData.append("jobId", selectedJob._id);
      formData.append("coverNote", coverNote);

      if (resumeFile) {
        formData.append("resume", resumeFile);
      }

      await clientServer.post("/applications/apply", formData);

      const appliedId = selectedJob._id.toString();
      setAppliedIds((prev) => (prev.includes(appliedId) ? prev : [...prev, appliedId]));
      await fetchAppliedJobs();
      setStatusMessage({
        type: "success",
        text: `Applied to ${selectedJob.title} at ${selectedJob.company}.`,
      });

      setTimeout(() => {
        setSelectedJob(null);
        setStatusMessage({ type: "", text: "" });
      }, 1000);
    } catch (err) {
      if (err.response?.status === 401) {
        router.push("/login");
        return;
      }
      const msg = err.response?.data?.message || "Could not submit application.";
      if (err.response?.status === 409) {
        const appliedId = selectedJob._id.toString();
        setAppliedIds((prev) => (prev.includes(appliedId) ? prev : [...prev, appliedId]));
        await fetchAppliedJobs();
      }
      setStatusMessage({ type: "error", text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const appByJobId = useMemo(() => {
    const map = {};
    for (const app of myApplications) {
      const jId = app.jobId?._id ? app.jobId._id.toString() : app.jobId?.toString();
      if (jId) map[jId] = app;
    }
    return map;
  }, [myApplications]);

  const appliedSet = useMemo(() => {
    const set = new Set(appliedIds.map(String));
    Object.keys(appByJobId).forEach((id) => set.add(String(id)));
    return set;
  }, [appliedIds, appByJobId]);

  const savedSet = useMemo(() => new Set(savedJobIds.map(String)), [savedJobIds]);
  const dismissedSet = useMemo(() => new Set(dismissedIds.map(String)), [dismissedIds]);

  const openJobs = useMemo(
    () =>
      jobs.filter((job) => {
        const id = String(job._id);
        return !dismissedSet.has(id) && !appliedSet.has(id);
      }),
    [jobs, dismissedSet, appliedSet]
  );

  const appliedJobsFromFeed = useMemo(
    () => jobs.filter((job) => appliedSet.has(String(job._id))),
    [jobs, appliedSet]
  );

  const appliedJobs = useMemo(() => {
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
  }, [appliedJobsFromFeed, myApplications]);

  const savedOpenJobs = useMemo(
    () => openJobs.filter((job) => savedSet.has(String(job._id))),
    [openJobs, savedSet]
  );

  const displayedJobs = useMemo(() => {
    if (viewMode === "applied") return appliedJobs;
    if (viewMode === "saved") return savedOpenJobs;
    return openJobs;
  }, [viewMode, appliedJobs, savedOpenJobs, openJobs]);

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
  const detailApp = detailKey ? appByJobId[detailKey] : null;
  const detailApplied = detailKey ? appliedSet.has(detailKey) : false;
  const detailSaved = detailKey ? savedSet.has(detailKey) : false;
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
            <span className={styles.badge}>Student Jobs Board</span>
            <h1 className={styles.title}>Jobs based on your preferences</h1>
            <p className={styles.subtitle}>
              Click any role to view skills, description, and apply.
            </p>
          </div>
          <div className={styles.countPill}>{openJobs.length} Open</div>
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
                  viewMode === "open" && jobType === type ? styles.filterBtnActive : ""
                }`}
              >
                {type}
              </button>
            ))}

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
                setViewMode((prev) => (prev === "applied" ? "open" : "applied"));
                setActiveJobId(null);
              }}
              className={`${styles.filterBtn} ${
                viewMode === "applied" ? styles.filterBtnActive : ""
              }`}
            >
              Applied ({appliedJobs.length})
            </button>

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
            {viewMode === "applied"
              ? "No applied jobs yet."
              : viewMode === "saved"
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
                const isApplied = appliedSet.has(jobKey);
                const isSaved = savedSet.has(jobKey);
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
                                part === "Applied" || part === "Shortlisted" || part === "Rejected"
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

                    <div className={styles.feedRowActions}>
                      <button
                        type="button"
                        disabled={savingJobId === jobKey}
                        onClick={(e) => handleToggleSaveJob(e, job._id)}
                        className={styles.inlineSaveBtn}
                      >
                        {savingJobId === jobKey ? "..." : isSaved ? "Saved" : "Save"}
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
                  <button
                    type="button"
                    disabled={detailApplied}
                    onClick={() => openApplyModal(detailJob)}
                    className={detailApplied ? styles.appliedBtn : styles.applyBtn}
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
                        {detailRead ? "Read by Recruiter" : "Unread by Recruiter"}
                      </span>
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

        {myApplications.length > 0 && (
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
                          <div className={styles.appliedSubdate}>{appliedAtLabel}</div>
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
                            background: app.isRead ? "#dcfce7" : "#e2e8f0",
                            color: app.isRead ? "#15803d" : "#475569",
                          }}
                        >
                          {app.isRead ? "Read by Recruiter" : "Unread"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {selectedJob && (
          <div className={styles.modalBackdrop} onClick={() => setSelectedJob(null)}>
            <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
              <h3 className={styles.modalTitle}>Apply to {selectedJob.title}</h3>
              <p className={styles.modalSubtitle}>
                {selectedJob.company} • {selectedJob.location || "Remote"} •{" "}
                {selectedJob.jobType}
              </p>

              <form onSubmit={handleApplySubmit}>
                <div className={styles.formField}>
                  <label className={styles.label} htmlFor="resumeUpload">
                    Resume (PDF / DOC / DOCX, max 5MB)
                  </label>
                  <input
                    id="resumeUpload"
                    type="file"
                    accept=".pdf,.doc,.docx"
                    onChange={(e) => setResumeFile(e.target.files?.[0] || null)}
                    className={styles.fileInput}
                  />
                </div>

                <label className={styles.label} htmlFor="coverNote">
                  Why are you a strong fit? (Optional)
                </label>
                <textarea
                  id="coverNote"
                  value={coverNote}
                  onChange={(e) => setCoverNote(e.target.value)}
                  placeholder="Highlight relevant projects, skills, or availability..."
                  className={styles.textarea}
                />

                {statusMessage.text && (
                  <p
                    className={styles.successText}
                    style={{
                      color: statusMessage.type === "error" ? "#b91c1c" : "#15803d",
                    }}
                  >
                    {statusMessage.text}
                  </p>
                )}

                <div className={styles.modalActions}>
                  <button
                    type="button"
                    onClick={() => setSelectedJob(null)}
                    className={styles.cancelBtn}
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={submitting} className={styles.applyBtn}>
                    {submitting ? "Submitting..." : "Submit Application"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </UserLayout>
  );
}