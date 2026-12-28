import React, { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/router';
import { useDispatch, useSelector } from 'react-redux';
import * as postActions from '@/config/redux/action/postAction';
import {
  getAllposts,
  deletePost,
  incrementLikes,
  getAllComments,
  postComment,
} from '@/config/redux/action/postAction';
import { resetpostId } from '@/config/redux/reducer/postReducer';
import { getAboutUser } from '@/config/redux/action/authAction';
import { clientServer, buildAssetUrl } from '@/config';
import UserLayout from '@/layout/UserLayout';
import DashboardLayout from '@/layout/DashboardLayout';
import styles from './index.module.css';

// Fallback SVG and cover images when uploads are missing or default
const DEFAULT_AVATAR =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Ccircle cx='32' cy='32' r='32' fill='%23e2e8f0'/%3E%3Ccircle cx='32' cy='24' r='11' fill='%2394a3b8'/%3E%3Cpath d='M12 55c3.5-10 11.5-15 20-15s16.5 5 20 15' fill='%2394a3b8'/%3E%3C/svg%3E";
const DEFAULT_BANNER =
  'https://images.unsplash.com/photo-1579546929518-9e396f3cc809?auto=format&fit=crop&w=1000&q=80';

// Turns a filename, object, or full URL into a working image URL (or fallback)
function resolveUploadUrl(raw, fallback) {
  if (!raw || raw === 'default.jpg' || String(raw).includes('default.jpg')) {
    return fallback;
  }
  const str =
    typeof raw === 'string'
      ? raw.trim()
      : String(raw?.secure_url || raw?.url || raw?.path || raw?.filename || '').trim();
  if (!str) return fallback;
  if (/^https?:\/\//i.test(str) || str.startsWith('data:image/')) {
    return str;
  }
  return buildAssetUrl(str, fallback);
}

// Allows only http(s) URLs for external project links
function getSafeExternalUrl(rawLink) {
  const trimmed = String(rawLink || '').trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
      ? parsed.toString()
      : '';
  } catch {
    return '';
  }
}

// Gathers images/media from whichever field name the backend used and removes duplicates
function extractPostMedia(post) {
  const candidates = [
    post?.mediaList,
    post?.mediaFiles,
    post?.images,
    post?.photos,
    post?.attachments,
    post?.media,
  ];

  const collected = [];
  for (const entry of candidates) {
    if (!entry) continue;
    if (Array.isArray(entry)) {
      for (const item of entry) {
        if (item) collected.push(item);
      }
    } else {
      collected.push(entry);
    }
  }

  const seen = new Set();
  const unique = [];
  for (const item of collected) {
    const key =
      typeof item === 'string'
        ? item.trim()
        : String(
            item?.secure_url || item?.filename || item?.url || item?.path || JSON.stringify(item)
          );
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique;
}

// Formats timestamps as short relative labels (Just now, 5m, 2h, 3d) or a date
function formatPostTime(dateValue) {
  if (!dateValue) return '';
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '';

  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;

  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d`;

  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

function ProfileModal({ title, isOpen, busy, onClose, children }) {
  if (!isOpen) return null;
  return (
    <div
      className={styles.modalOverlay}
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className={styles.modalContent}
        onClick={(e) => e.stopPropagation()}
      >
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const router = useRouter();
  const dispatch = useDispatch();

  const fileInputRef = useRef(null);
  const bannerInputRef = useRef(null);

  const authState = useSelector((state) => state.auth);
  const postsState = useSelector((state) => state.post);

  // Core profile fields & resume sections
  const [name, setName] = useState('');
  const [headline, setHeadline] = useState('');
  const [aboutBio, setAboutBio] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [github, setGithub] = useState('');
  const [pastWork, setPastWork] = useState([]);
  const [education, setEducation] = useState([]);
  const [skills, setSkills] = useState([]);
  const [projects, setProjects] = useState([]);
  const [certifications, setCertifications] = useState([]);
  const [profileHydrated, setProfileHydrated] = useState(false);

  // Instant local previews while uploading images + lightbox state
  const [localAvatarPreview, setLocalAvatarPreview] = useState(null);
  const [localBannerPreview, setLocalBannerPreview] = useState(null);
  const [commentText, setCommentText] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [brokenMediaKeys, setBrokenMediaKeys] = useState({});
  const [lightbox, setLightbox] = useState(null);

  // Post overflow menu, copy feedback, edit/delete modals, and in-flight locks
  const [openMenuPostId, setOpenMenuPostId] = useState(null);
  const [copiedPostId, setCopiedPostId] = useState(null);
  const [deleteTargetPost, setDeleteTargetPost] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [editingPost, setEditingPost] = useState(null);
  const [editBody, setEditBody] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [localEditedBodies, setLocalEditedBodies] = useState({});
  const [likingPostIds, setLikingPostIds] = useState({});
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Profile section modals and draft form states
  const [isEditIntroOpen, setIsEditIntroOpen] = useState(false);
  const [editFormData, setEditFormData] = useState({
    name: '',
    headline: '',
    phone: '',
    location: '',
    github: '',
  });

  const [isAddAboutOpen, setIsAddAboutOpen] = useState(false);
  const [aboutFormText, setAboutFormText] = useState('');

  const [isAddWorkOpen, setIsAddWorkOpen] = useState(false);
  const [workForm, setWorkForm] = useState({ company: '', position: '', years: '' });

  const [isAddEduOpen, setIsAddEduOpen] = useState(false);
  const [eduForm, setEduForm] = useState({
    school: '',
    degree: '',
    year: '',
    percentage: '',
  });

  const [isAddProjectOpen, setIsAddProjectOpen] = useState(false);
  const [projectForm, setProjectForm] = useState({
    title: '',
    techStack: '',
    description: '',
    link: '',
  });
  const [expandedProjects, setExpandedProjects] = useState({});
  const [isAddSkillOpen, setIsAddSkillOpen] = useState(false);
  const [skillInput, setSkillInput] = useState('');

  const [isAddCertOpen, setIsAddCertOpen] = useState(false);
  const [certForm, setCertForm] = useState({ title: '', issuer: '', issueDate: '' });

  const handleAuthError = (err) => {
    if (err?.response?.status === 401) {
      router.replace('/login');
      return true;
    }
    return false;
  };

  const refreshProfile = async () => {
    const result = await dispatch(getAboutUser());
    if (getAboutUser.rejected.match(result)) {
      const status =
        result.payload?.status ??
        result.payload?.statusCode ??
        result.error?.status;
      if (status === 401) {
        router.replace('/login');
      }
    }
  };

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      dispatch(getAllposts());
      const result = await dispatch(getAboutUser());
      if (!active) return;

      if (getAboutUser.rejected.match(result)) {
        const status =
          result.payload?.status ??
          result.payload?.statusCode ??
          result.error?.status;
        if (status === 401) {
          router.replace('/login');
        }
      }
    }

    loadProfile();
    return () => {
      active = false;
    };
  }, [dispatch, router]);

  useEffect(() => {
    if (!openMenuPostId) return;
    const onDocClick = (e) => {
      if (!e.target.closest('[data-post-menu-root="true"]')) {
        setOpenMenuPostId(null);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpenMenuPostId(null);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuPostId]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (lightbox) {
        setLightbox(null);
        return;
      }
      if (openMenuPostId) {
        setOpenMenuPostId(null);
        return;
      }
      if (isSavingProfile || isSavingEdit || isDeleting || isSubmittingComment) return;
      if (editingPost) {
        setEditingPost(null);
        setEditBody('');
      } else if (deleteTargetPost) {
        setDeleteTargetPost(null);
      } else if (isEditIntroOpen) {
        setIsEditIntroOpen(false);
      } else if (isAddAboutOpen) {
        setIsAddAboutOpen(false);
      } else if (isAddWorkOpen) {
        setIsAddWorkOpen(false);
      } else if (isAddEduOpen) {
        setIsAddEduOpen(false);
      } else if (isAddProjectOpen) {
        setIsAddProjectOpen(false);
      } else if (isAddSkillOpen) {
        setIsAddSkillOpen(false);
      } else if (isAddCertOpen) {
        setIsAddCertOpen(false);
      } else if (postsState.postId) {
        dispatch(resetpostId());
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    lightbox,
    openMenuPostId,
    isSavingProfile,
    isSavingEdit,
    isDeleting,
    isSubmittingComment,
    editingPost,
    deleteTargetPost,
    isEditIntroOpen,
    isAddAboutOpen,
    isAddWorkOpen,
    isAddEduOpen,
    isAddProjectOpen,
    isAddSkillOpen,
    isAddCertOpen,
    postsState.postId,
    dispatch,
  ]);

  useEffect(() => {
    if (!lightbox?.urls?.length) return;
    const onKeyDown = (e) => {
      if (e.key === 'ArrowRight') {
        setLightbox((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.urls.length } : null
        );
      }
      if (e.key === 'ArrowLeft') {
        setLightbox((prev) =>
          prev
            ? {
                ...prev,
                index: (prev.index - 1 + prev.urls.length) % prev.urls.length,
              }
            : null
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox?.urls?.length]);

  const rawAuth = authState.user || authState.profile || {};
  const profile =
    rawAuth?.profile && typeof rawAuth.profile === 'object'
      ? rawAuth.profile
      : authState.profile && typeof authState.profile === 'object'
        ? authState.profile
        : rawAuth;
  const user =
    profile?.userId && typeof profile.userId === 'object'
      ? profile.userId
      : rawAuth?.user && typeof rawAuth.user === 'object'
        ? rawAuth.user
        : profile?.email || profile?.username
          ? profile
          : {};

  const currentLoggedInId = String(
    user?._id ||
      user?.id ||
      (typeof profile?.userId === 'string' ? profile.userId : '') ||
      rawAuth?.userId ||
      rawAuth?._id ||
      ''
  ).trim();

  const currentUsername = String(user?.username || profile?.username || '')
    .trim()
    .toLowerCase();

  const role = String(
    user?.role || profile?.role || authState?.role || 'student'
  ).toLowerCase();

  const isRecruiter = role === 'recruiter';
  const companyName = String(user?.companyName || profile?.companyName || '').trim();

  const getAvatarUrl = () => {
    if (localAvatarPreview) return localAvatarPreview;
    const raw =
      user.profilepicture ||
      user.profilePicture ||
      profile.profilepicture ||
      profile.profilePicture;
    return resolveUploadUrl(raw, DEFAULT_AVATAR);
  };

  const getBannerUrl = () => {
    if (localBannerPreview) return localBannerPreview;
    const raw =
      user.coverPicture ||
      user.coverpicture ||
      profile.coverPicture ||
      profile.coverpicture;
    return resolveUploadUrl(raw, DEFAULT_BANNER);
  };

  useEffect(() => {
    if (profile && (user._id || profile._id)) {
      setName(user.name || profile.name || '');
      setHeadline(profile.currentPost || user.currentPost || '');
      setAboutBio(profile.bio || user.bio || '');
      setPhone(profile.phone || '');
      setLocation(profile.location || '');
      setGithub(profile.github || '');
      setPastWork(Array.isArray(profile.pastWork) ? profile.pastWork : []);
      setEducation(Array.isArray(profile.education) ? profile.education : []);
      setSkills(Array.isArray(profile.skills) ? profile.skills : []);
      setProjects(Array.isArray(profile.projects) ? profile.projects : []);
      setCertifications(
        Array.isArray(profile.certifications) ? profile.certifications : []
      );
      setProfileHydrated(true);
    }
  }, [profile?._id, user?._id, user?.role, user?.companyName]);

  useEffect(() => {
    return () => {
      if (localAvatarPreview?.startsWith('blob:')) {
        URL.revokeObjectURL(localAvatarPreview);
      }
      if (localBannerPreview?.startsWith('blob:')) {
        URL.revokeObjectURL(localBannerPreview);
      }
    };
  }, [localAvatarPreview, localBannerPreview]);

  // Only include array sections once hydrated so partial edits cannot overwrite saved lists
  const saveProfileData = async (overrides = {}) => {
    const payload = {
      bio: aboutBio,
      currentPost: headline,
      phone,
      location,
      github,
    };

    if (profileHydrated) {
      payload.pastWork = pastWork;
      payload.education = education;
      payload.skills = skills;
      payload.projects = projects;
      payload.certifications = certifications;
    }

    await clientServer.post('/update_profile_data', {
      ...payload,
      ...overrides,
    });
  };

  const runProfileSave = async (fn, closeModal) => {
    if (isSavingProfile) return;
    setIsSavingProfile(true);
    try {
      await fn();
      closeModal?.();
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (localAvatarPreview?.startsWith('blob:')) {
      URL.revokeObjectURL(localAvatarPreview);
    }
    const previewUrl = URL.createObjectURL(file);
    setLocalAvatarPreview(previewUrl);

    const data = new FormData();
    data.append('profile_picture', file);

    try {
      await clientServer.post('/update_profile_picture', data);
      await refreshProfile();
      setLocalAvatarPreview(null);
    } catch (err) {
      setLocalAvatarPreview(null);
      if (!handleAuthError(err)) {
        alert(err.response?.data?.message || 'Failed to update avatar');
      }
    } finally {
      e.target.value = '';
    }
  };

  const handleBannerChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (localBannerPreview?.startsWith('blob:')) {
      URL.revokeObjectURL(localBannerPreview);
    }
    const previewUrl = URL.createObjectURL(file);
    setLocalBannerPreview(previewUrl);

    const data = new FormData();
    data.append('cover_picture', file);

    try {
      await clientServer.post('/update_cover_picture', data);
      await refreshProfile();
      setLocalBannerPreview(null);
    } catch (err) {
      setLocalBannerPreview(null);
      if (!handleAuthError(err)) {
        alert(err.response?.data?.message || 'Failed to update cover picture');
      }
    } finally {
      e.target.value = '';
    }
  };

  const handleDownloadResume = () => {
    const profileIdentifier = user.username || currentLoggedInId;
    if (!profileIdentifier) {
      alert('Profile identifier not found');
      return;
    }
    router.push(`/resume-preview/${profileIdentifier}`);
  };

  const handleSaveIntro = async (e) => {
    e.preventDefault();
    await runProfileSave(async () => {
      try {
        if (editFormData.name !== name) {
          await clientServer.post('/user_update', {
            name: editFormData.name,
          });
        }

        await saveProfileData({
          currentPost: editFormData.headline,
          bio: aboutBio,
          phone: editFormData.phone,
          location: editFormData.location,
          github: editFormData.github,
        });

        setName(editFormData.name);
        setHeadline(editFormData.headline);
        setPhone(editFormData.phone);
        setLocation(editFormData.location);
        setGithub(editFormData.github);
        setIsEditIntroOpen(false);
        await refreshProfile();
      } catch (err) {
        if (!handleAuthError(err)) {
          alert(err.response?.data?.message || 'Error updating profile');
        }
      }
    });
  };

  const handleAddAbout = async (e) => {
    e.preventDefault();
    await runProfileSave(async () => {
      try {
        await saveProfileData({
          bio: aboutFormText,
          currentPost: headline,
        });
        setAboutBio(aboutFormText);
        setIsAddAboutOpen(false);
        await refreshProfile();
      } catch (err) {
        if (!handleAuthError(err)) {
          alert('Error updating bio');
        }
      }
    });
  };

  const handleAddWork = async (e) => {
    e.preventDefault();
    if (!workForm.company || !workForm.position || !workForm.years) return;
    const updated = [...pastWork, workForm];
    await runProfileSave(async () => {
      try {
        await saveProfileData({ pastWork: updated });
        setPastWork(updated);
        setWorkForm({ company: '', position: '', years: '' });
        setIsAddWorkOpen(false);
        await refreshProfile();
      } catch (err) {
        if (!handleAuthError(err)) {
          alert('Error adding experience');
        }
      }
    });
  };

  const handleDeleteWork = async (index) => {
    const updated = pastWork.filter((_, idx) => idx !== index);
    try {
      await saveProfileData({ pastWork: updated });
      setPastWork(updated);
      await refreshProfile();
    } catch (err) {
      if (!handleAuthError(err)) {
        alert('Error deleting experience');
      }
    }
  };

  const handleAddEducation = async (e) => {
    e.preventDefault();
    if (!eduForm.school || !eduForm.degree) return;
    const updated = [...education, eduForm];
    await runProfileSave(async () => {
      try {
        await saveProfileData({ education: updated });
        setEducation(updated);
        setEduForm({ school: '', degree: '', year: '', percentage: '' });
        setIsAddEduOpen(false);
        await refreshProfile();
      } catch (err) {
        if (!handleAuthError(err)) {
          alert('Error adding education');
        }
      }
    });
  };

  const handleDeleteEducation = async (index) => {
    const updated = education.filter((_, idx) => idx !== index);
    try {
      await saveProfileData({ education: updated });
      setEducation(updated);
      await refreshProfile();
    } catch (err) {
      if (!handleAuthError(err)) {
        alert('Error deleting education');
      }
    }
  };

  const handleAddProject = async (e) => {
    e.preventDefault();
    if (!projectForm.title) return;
    const updated = [...projects, projectForm];
    await runProfileSave(async () => {
      try {
        await saveProfileData({ projects: updated });
        setProjects(updated);
        setProjectForm({ title: '', techStack: '', description: '', link: '' });
        setIsAddProjectOpen(false);
        await refreshProfile();
      } catch (err) {
        if (!handleAuthError(err)) {
          alert('Error adding project');
        }
      }
    });
  };

  const handleDeleteProject = async (index) => {
    const updated = projects.filter((_, idx) => idx !== index);
    try {
      await saveProfileData({ projects: updated });
      setProjects(updated);
      await refreshProfile();
    } catch (err) {
      if (!handleAuthError(err)) {
        alert('Error deleting project');
      }
    }
  };

  const handleAddCertification = async (e) => {
    e.preventDefault();
    if (!certForm.title) return;
    const updated = [...certifications, certForm];
    await runProfileSave(async () => {
      try {
        await saveProfileData({ certifications: updated });
        setCertifications(updated);
        setCertForm({ title: '', issuer: '', issueDate: '' });
        setIsAddCertOpen(false);
        await refreshProfile();
      } catch (err) {
        if (!handleAuthError(err)) {
          alert('Error adding certification');
        }
      }
    });
  };

  const handleDeleteCertification = async (index) => {
    const updated = certifications.filter((_, idx) => idx !== index);
    try {
      await saveProfileData({ certifications: updated });
      setCertifications(updated);
      await refreshProfile();
    } catch (err) {
      if (!handleAuthError(err)) {
        alert('Error deleting certification');
      }
    }
  };

  const handleAddSkill = async (e) => {
    e.preventDefault();
    if (!skillInput.trim()) return;
    const updated = [...skills, skillInput.trim()];
    await runProfileSave(async () => {
      try {
        await saveProfileData({ skills: updated });
        setSkills(updated);
        setSkillInput('');
        setIsAddSkillOpen(false);
        await refreshProfile();
      } catch (err) {
        if (!handleAuthError(err)) {
          alert('Error adding skill');
        }
      }
    });
  };

  const handleDeleteSkill = async (skillToRemove) => {
    const updated = skills.filter((s) => s !== skillToRemove);
    try {
      await saveProfileData({ skills: updated });
      setSkills(updated);
      await refreshProfile();
    } catch (err) {
      if (!handleAuthError(err)) {
        alert('Error removing skill');
      }
    }
  };

  const postsArray = Array.isArray(postsState.posts)
    ? postsState.posts
    : Array.isArray(postsState.posts?.posts)
      ? postsState.posts.posts
      : [];

  const userPosts = postsArray.filter((p) => {
    const postAuthorId = String(
      p?.userId?._id ||
        p?.userId?.id ||
        (typeof p?.userId === 'string' ? p.userId : '') ||
        p?.user?._id ||
        p?.user ||
        ''
    ).trim();

    if (currentLoggedInId && postAuthorId) {
      return postAuthorId === currentLoggedInId;
    }

    const postUsername = String(p?.userId?.username || '')
      .trim()
      .toLowerCase();
    return Boolean(currentUsername && postUsername === currentUsername);
  });

  const handleDeletePost = async (postId) => {
    await dispatch(deletePost({ post_id: postId }));
    dispatch(getAllposts());
  };

  const handleConfirmDeletePost = async () => {
    if (!deleteTargetPost?._id || isDeleting) return;
    setIsDeleting(true);
    try {
      await handleDeletePost(deleteTargetPost._id);
      setDeleteTargetPost(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCopyPostLink = async (post) => {
    const postUrl = `${window.location.origin}/dashboard?postId=${post._id}`;
    try {
      await navigator.clipboard.writeText(postUrl);
      setCopiedPostId(post._id);
      setTimeout(() => {
        setCopiedPostId((prev) => (prev === post._id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard blocked
    }
    setOpenMenuPostId(null);
  };

  const handleSaveEditedPost = async () => {
    if (!editingPost?._id || isSavingEdit) return;
    const trimmed = editBody.trim();
    if (!trimmed) return;

    setIsSavingEdit(true);
    try {
      if (typeof postActions.updatePost === 'function') {
        await dispatch(
          postActions.updatePost({ post_id: editingPost._id, body: trimmed })
        );
        await dispatch(getAllposts());
      } else {
        setLocalEditedBodies((prev) => ({ ...prev, [editingPost._id]: trimmed }));
      }
      setEditingPost(null);
      setEditBody('');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggleLike = async (postId) => {
    const idStr = String(postId || '');
    if (!idStr || likingPostIds[idStr]) return;
    setLikingPostIds((prev) => ({ ...prev, [idStr]: true }));
    try {
      await dispatch(incrementLikes({ post_id: idStr }));
      await dispatch(getAllposts());
    } finally {
      setLikingPostIds((prev) => {
        const next = { ...prev };
        delete next[idStr];
        return next;
      });
    }
  };

  const handleAddComment = async () => {
    if (!commentText.trim() || !postsState.postId || isSubmittingComment) return;
    setIsSubmittingComment(true);
    try {
      await dispatch(
        postComment({
          post_id: postsState.postId,
          commentBody: commentText.trim(),
        })
      );
      setCommentText('');
      await Promise.all([
        dispatch(getAllComments({ post_id: postsState.postId })),
        dispatch(getAllposts()),
      ]);
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const commentsList = Array.isArray(postsState.comments)
    ? postsState.comments
    : [];

  const renderPostMedia = (post) => {
    const rawMedia = extractPostMedia(post);

    const mediaItems = rawMedia
      .map((item, idx) => {
        const key = `${post._id}-${idx}`;
        const url = resolveUploadUrl(item, '');
        return { key, url };
      })
      .filter((m) => Boolean(m.url));

    if (!mediaItems.length) return null;

    const urls = mediaItems.map((m) => m.url);
    const markBroken = (key) => {
      setBrokenMediaKeys((prev) => ({ ...prev, [key]: true }));
    };

    const renderTileImage = (m, alt, extraStyle = {}) => {
      const isBroken = Boolean(brokenMediaKeys[m.key]);
      if (isBroken) {
        return (
          <div
            style={{
              width: '100%',
              height: '100%',
              background: '#1e293b',
              color: '#cbd5e1',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '0.8rem',
              ...extraStyle,
            }}
          >
            Image unavailable
          </div>
        );
      }
      return (
        <img
          src={m.url}
          alt={alt}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
            ...extraStyle,
          }}
          onError={() => markBroken(m.key)}
        />
      );
    };

    if (mediaItems.length === 1) {
      return (
        <div
          className={styles.singleCard__image}
          onClick={() => setLightbox({ urls, index: 0 })}
        >
          {renderTileImage(mediaItems[0], 'post-media', {
            cursor: 'pointer',
            width: 'auto',
            maxWidth: '100%',
            maxHeight: '380px',
            objectFit: 'contain',
          })}
        </div>
      );
    }

    const totalCount = rawMedia.length;
    const extraCount = Math.max(0, totalCount - 4);

    if (mediaItems.length === 2) {
      return (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '3px',
            marginTop: '0.65rem',
            borderRadius: '10px',
            overflow: 'hidden',
            background: '#0f172a',
          }}
        >
          {mediaItems.map((m, idx) => (
            <div
              key={m.key}
              style={{ height: '220px', overflow: 'hidden', cursor: 'pointer' }}
              onClick={() => setLightbox({ urls, index: idx })}
            >
              {renderTileImage(m, `post-media-${idx + 1}`)}
            </div>
          ))}
        </div>
      );
    }

    const bottomItems = mediaItems.slice(1, 4);
    const bottomCols = mediaItems.length === 3 ? '1fr 1fr' : 'repeat(3, 1fr)';
    const bottomHeight = mediaItems.length === 3 ? '145px' : '135px';

    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '3px',
          marginTop: '0.65rem',
          borderRadius: '10px',
          overflow: 'hidden',
          background: '#0f172a',
        }}
      >
        <div
          style={{ height: '240px', overflow: 'hidden', cursor: 'pointer' }}
          onClick={() => setLightbox({ urls, index: 0 })}
        >
          {renderTileImage(mediaItems[0], 'post-media-1')}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: bottomCols,
            gap: '3px',
          }}
        >
          {bottomItems.map((m, idx) => {
            const actualIndex = idx + 1;
            const showPlusOverlay = actualIndex === 3 && extraCount > 0;
            return (
              <div
                key={m.key}
                style={{
                  position: 'relative',
                  height: bottomHeight,
                  overflow: 'hidden',
                  cursor: 'pointer',
                }}
                onClick={() => setLightbox({ urls, index: actualIndex })}
              >
                {renderTileImage(m, `post-media-${actualIndex + 1}`)}
                {showPlusOverlay && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'rgba(15, 23, 42, 0.58)',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.5rem',
                      fontWeight: 600,
                      pointerEvents: 'none',
                    }}
                  >
                    +{extraCount}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const lightboxUrls = Array.isArray(lightbox?.urls) ? lightbox.urls : [];
  const safeLightboxIndex =
    lightboxUrls.length > 0
      ? ((lightbox.index % lightboxUrls.length) + lightboxUrls.length) %
        lightboxUrls.length
      : 0;
  const activeLightboxUrl = lightboxUrls[safeLightboxIndex] || '';

  return (
    <UserLayout>
      <DashboardLayout>
        <div className={styles.container}>
          {/* Banner & Avatar Section */}
          <div className={styles.bannerContainer} style={{ position: 'relative' }}>
            <img
              src={getBannerUrl()}
              alt="Banner"
              className={styles.bannerImg}
              onClick={() => bannerInputRef.current?.click()}
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = DEFAULT_BANNER;
              }}
              style={{
                cursor: 'pointer',
                width: '100%',
                height: '200px',
                objectFit: 'cover',
              }}
              title="Click to change cover photo"
            />
            <input
              type="file"
              ref={bannerInputRef}
              style={{ display: 'none' }}
              accept="image/*"
              onChange={handleBannerChange}
            />
            <button
              type="button"
              onClick={() => bannerInputRef.current?.click()}
              style={{
                position: 'absolute',
                top: '16px',
                right: '16px',
                cursor: 'pointer',
                background: 'rgba(0, 0, 0, 0.6)',
                color: '#fff',
                border: 'none',
                padding: '6px 12px',
                borderRadius: '6px',
                fontSize: '0.85rem',
                fontWeight: 500,
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              Change Cover
            </button>

            <input
              type="file"
              ref={fileInputRef}
              style={{ display: 'none' }}
              accept="image/*"
              onChange={handleAvatarChange}
            />
            <button
              type="button"
              aria-label="Change profile picture"
              className={styles.avatarWrapper}
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              style={{
                cursor: 'pointer',
                background: 'transparent',
                border: 'none',
                padding: 0,
              }}
              title="Click to change profile picture"
            >
              <img
                src={getAvatarUrl()}
                alt={name || 'Profile'}
                className={styles.avatarImg}
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = DEFAULT_AVATAR;
                }}
              />
              <div className={styles.avatarOverlay}>Change</div>
            </button>
          </div>

          {/* Profile Header Details */}
          <div className={styles.profileHeader}>
            <div className={styles.mainDetails}>
              <div className={styles.nameRow}>
                <h2 className={styles.name}>{name || user.name || 'User'}</h2>
                {isRecruiter && (
                  <span
                    style={{
                      marginLeft: '10px',
                      padding: '3px 10px',
                      borderRadius: '999px',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      background: '#eef6ff',
                      color: '#0a66c2',
                      border: '1px solid #bfdbfe',
                    }}
                  >
                    Recruiter{companyName ? ` · ${companyName}` : ''}
                  </span>
                )}
              </div>

              {headline && (
                <p
                  style={{
                    fontSize: '0.95rem',
                    color: '#4b5563',
                    margin: '4px 0 6px 0',
                    fontWeight: '500',
                  }}
                >
                  {headline}
                </p>
              )}

              <div className={styles.networkStats}>
                {authState.connections?.length || 0} Connections
              </div>
            </div>

            <div className={styles.headerActions}>
              <button
                type="button"
                aria-label="Edit Intro"
                className={styles.editPencilBtn}
                onClick={() => {
                  setEditFormData({
                    name: name || user.name || '',
                    headline: headline || '',
                    phone: phone || '',
                    location: location || '',
                    github: github || '',
                  });
                  setIsEditIntroOpen(true);
                }}
                title="Edit Intro"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
                </svg>
              </button>

              {isRecruiter ? (
                <button
                  type="button"
                  className={styles.resumeBtn}
                  onClick={() => router.push('/recruiter/dashboard')}
                >
                  Recruiter Studio
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.resumeBtn}
                  onClick={handleDownloadResume}
                >
                  Download Resume
                </button>
              )}
            </div>
          </div>

          {/* --- RECRUITER HIRING WORKSPACE CARD --- */}
          {isRecruiter && (
            <div className={styles.sectionBlock}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <h3 style={{ margin: 0 }}>Hiring Workspace</h3>
                  <p style={{ margin: '4px 0 0', color: '#4b5563', fontSize: '0.9rem' }}>
                    Post jobs, review applicants, and run AI resume scoring for{' '}
                    <strong>{companyName || 'your company'}</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  className={styles.addBtn}
                  onClick={() => router.push('/recruiter/dashboard')}
                >
                  Open Recruiter Studio
                </button>
              </div>
            </div>
          )}

          {/* --- ABOUT SECTION --- */}
          <div className={styles.sectionBlock}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <h3>About</h3>
              {aboutBio && (
                <button
                  type="button"
                  onClick={() => {
                    setAboutFormText(aboutBio);
                    setIsAddAboutOpen(true);
                  }}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    fontSize: '0.9rem',
                    color: '#0a66c2',
                    fontWeight: '500',
                  }}
                >
                  Edit Bio
                </button>
              )}
            </div>

            <div className={styles.cardRow}>
              {aboutBio &&
                (() => {
                  const isLongText = aboutBio.length > 220;
                  const displayedText =
                    isExpanded || !isLongText
                      ? aboutBio
                      : aboutBio.slice(0, 220) + '...';

                  return (
                    <div
                      className={styles.itemCard}
                      style={{ position: 'relative' }}
                    >
                      <button
                        type="button"
                        aria-label="Remove Bio"
                        className={styles.deleteBtn}
                        onClick={async () => {
                          try {
                            await saveProfileData({ bio: '' });
                            setAboutBio('');
                            await refreshProfile();
                          } catch (err) {
                            if (!handleAuthError(err)) {
                              alert('Error clearing bio');
                            }
                          }
                        }}
                        title="Remove Bio"
                      >
                        ×
                      </button>

                      <div
                        className={styles.cardSubtitle}
                        style={{
                          marginTop: '0.4rem',
                          whiteSpace: 'pre-line',
                          lineHeight: '1.5',
                          color: '#374151',
                        }}
                      >
                        {displayedText}
                      </div>

                      {isLongText && (
                        <button
                          type="button"
                          onClick={() => setIsExpanded(!isExpanded)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#6b7280',
                            fontWeight: '600',
                            cursor: 'pointer',
                            padding: '4px 0 0 0',
                            fontSize: '0.85rem',
                            marginTop: '4px',
                          }}
                        >
                          {isExpanded ? '...less' : '...more'}
                        </button>
                      )}
                    </div>
                  );
                })()}
            </div>

            {!aboutBio && (
              <button
                type="button"
                className={styles.addBtn}
                onClick={() => {
                  setAboutFormText('');
                  setIsAddAboutOpen(true);
                }}
              >
                + Add Bio
              </button>
            )}
          </div>

          {/* --- CANDIDATE-ONLY SECTIONS (HIDDEN FOR RECRUITERS) --- */}
          {!isRecruiter && (
            <>
              {/* --- PROJECTS SECTION --- */}
              <div className={styles.sectionBlock}>
                <h3>Projects</h3>
                <div className={styles.cardRow}>
                  {projects &&
                    projects.map((proj, idx) => {
                      const rawDesc = proj.description || '';
                      let descriptionList = [];

                      if (Array.isArray(rawDesc)) {
                        descriptionList = rawDesc.flatMap((item) =>
                          typeof item === 'string'
                            ? item.split(/(?:\r?\n)+|\.\s+/)
                            : [item]
                        );
                      } else if (typeof rawDesc === 'string') {
                        descriptionList = rawDesc.split(/(?:\r?\n)+|\.\s+/);
                      }

                      descriptionList = descriptionList
                        .map((s) => (s != null ? String(s).trim() : ''))
                        .filter(Boolean);

                      const isProjectExpanded = expandedProjects[idx] || false;
                      const hasManyPoints = descriptionList.length > 2;
                      const visiblePoints =
                        isProjectExpanded || !hasManyPoints
                          ? descriptionList
                          : descriptionList.slice(0, 2);

                      const safeLink = getSafeExternalUrl(proj.link);

                      return (
                        <div
                          key={idx}
                          className={styles.itemCard}
                          style={{ position: 'relative', paddingRight: '2rem' }}
                        >
                          <button
                            type="button"
                            aria-label="Remove Project"
                            className={styles.deleteBtn}
                            onClick={() => handleDeleteProject(idx)}
                            title="Remove Project"
                          >
                            ×
                          </button>

                          <h4
                            className={styles.cardTitle}
                            style={{
                              fontWeight: '600',
                              fontSize: '1rem',
                              color: '#1f2937',
                            }}
                          >
                            {proj.title}
                          </h4>

                          {proj.techStack && (
                            <p
                              style={{
                                fontSize: '0.85rem',
                                color: '#4b5563',
                                margin: '2px 0 6px 0',
                              }}
                            >
                              <strong>Tech Stack:</strong> {proj.techStack}
                            </p>
                          )}

                          {descriptionList.length > 0 ? (
                            <div>
                              <ul
                                style={{
                                  paddingLeft: '1.2rem',
                                  margin: '4px 0',
                                  fontSize: '0.9rem',
                                  color: '#374151',
                                  listStyleType: 'disc',
                                }}
                              >
                                {visiblePoints.map((point, i) => {
                                  const cleaned = String(point).replace(/\.$/, '');
                                  return cleaned ? (
                                    <li
                                      key={i}
                                      style={{
                                        marginBottom: '4px',
                                        lineHeight: '1.4',
                                        display: 'list-item',
                                      }}
                                    >
                                      {cleaned}.
                                    </li>
                                  ) : null;
                                })}
                              </ul>

                              {hasManyPoints && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedProjects((prev) => ({
                                      ...prev,
                                      [idx]: !isProjectExpanded,
                                    }))
                                  }
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    color: '#0a66c2',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    padding: 0,
                                    marginTop: '2px',
                                    fontSize: '0.85rem',
                                  }}
                                >
                                  {isProjectExpanded ? '...less' : '...more'}
                                </button>
                              )}
                            </div>
                          ) : (
                            <p
                              style={{
                                margin: '6px 0',
                                fontSize: '0.9rem',
                                color: '#374151',
                                lineHeight: '1.5',
                              }}
                            >
                              {proj.description || ''}
                            </p>
                          )}

                          {safeLink && (
                            <a
                              href={safeLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                fontSize: '0.85rem',
                                color: '#0a66c2',
                                textDecoration: 'none',
                                display: 'inline-block',
                                marginTop: '4px',
                              }}
                            >
                              View Project ↗
                            </a>
                          )}
                        </div>
                      );
                    })}
                </div>
                <button
                  type="button"
                  className={styles.addBtn}
                  onClick={() => {
                    setProjectForm({
                      title: '',
                      techStack: '',
                      description: '',
                      link: '',
                    });
                    setIsAddProjectOpen(true);
                  }}
                >
                  + Add Project
                </button>
              </div>

              {/* --- EXPERIENCE SECTION --- */}
              <div className={styles.sectionBlock}>
                <h3>Experience</h3>
                <div className={styles.cardRow}>
                  {pastWork &&
                    pastWork.map((work, idx) => (
                      <div
                        key={idx}
                        className={styles.itemCard}
                        style={{ position: 'relative' }}
                      >
                        <button
                          type="button"
                          aria-label="Remove Experience"
                          className={styles.deleteBtn}
                          onClick={() => handleDeleteWork(idx)}
                          title="Remove Experience"
                        >
                          ×
                        </button>
                        <h4 className={styles.cardTitle}>{work.position}</h4>
                        <p className={styles.cardSubtitle}>
                          {work.company} {work.years ? `• ${work.years}` : ''}
                        </p>
                      </div>
                    ))}
                </div>
                <button
                  type="button"
                  className={styles.addBtn}
                  onClick={() => setIsAddWorkOpen(true)}
                >
                  + Add Experience
                </button>
              </div>

              {/* --- EDUCATION SECTION --- */}
              <div className={styles.sectionBlock}>
                <h3>Education</h3>
                <div className={styles.cardRow}>
                  {education &&
                    education.map((edu, idx) => (
                      <div
                        key={idx}
                        className={styles.itemCard}
                        style={{ position: 'relative' }}
                      >
                        <button
                          type="button"
                          aria-label="Remove Education"
                          className={styles.deleteBtn}
                          onClick={() => handleDeleteEducation(idx)}
                          title="Remove Education"
                        >
                          ×
                        </button>
                        <h4 className={styles.cardTitle}>{edu.school}</h4>
                        <p className={styles.cardSubtitle}>
                          {edu.degree} {edu.year ? `• ${edu.year}` : ''}{' '}
                          {edu.percentage ? `• Grade/Score: ${edu.percentage}` : ''}
                        </p>
                      </div>
                    ))}
                </div>
                <button
                  type="button"
                  className={styles.addBtn}
                  onClick={() => setIsAddEduOpen(true)}
                >
                  + Add Education
                </button>
              </div>

              {/* --- CERTIFICATIONS SECTION --- */}
              <div className={styles.sectionBlock}>
                <h3>Certifications</h3>
                <div className={styles.cardRow}>
                  {certifications &&
                    certifications.map((cert, idx) => (
                      <div
                        key={idx}
                        className={styles.itemCard}
                        style={{ position: 'relative' }}
                      >
                        <button
                          type="button"
                          aria-label="Remove Certification"
                          className={styles.deleteBtn}
                          onClick={() => handleDeleteCertification(idx)}
                          title="Remove Certification"
                        >
                          ×
                        </button>
                        <h4 className={styles.cardTitle}>
                          {typeof cert === 'string' ? cert : cert.title}
                        </h4>
                        {typeof cert === 'object' && cert && (
                          <p className={styles.cardSubtitle}>
                            {cert.issuer ? `${cert.issuer}` : ''}{' '}
                            {cert.issueDate ? `(${cert.issueDate})` : ''}
                          </p>
                        )}
                      </div>
                    ))}
                </div>
                <button
                  type="button"
                  className={styles.addBtn}
                  onClick={() => setIsAddCertOpen(true)}
                >
                  + Add Certification
                </button>
              </div>
            </>
          )}

          {/* --- SKILLS SECTION --- */}
          <div className={styles.sectionBlock}>
            <h3>Skills</h3>
            <div
              className={styles.cardRow}
              style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}
            >
              {skills &&
                skills.map((skill, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: '#f3f4f6',
                      padding: '6px 12px',
                      borderRadius: '20px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '0.9rem',
                    }}
                  >
                    <span>{skill}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${skill}`}
                      onClick={() => handleDeleteSkill(skill)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        fontWeight: 'bold',
                        color: '#ef4444',
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
            </div>
            <button
              type="button"
              className={styles.addBtn}
              style={{ marginTop: '10px' }}
              onClick={() => setIsAddSkillOpen(true)}
            >
              + Add Skill
            </button>
          </div>

          {/* --- POSTS SECTION --- */}
          <div className={styles.sectionBlock}>
            <h3>Posts ({userPosts.length})</h3>

            <div className={styles.postsContainer}>
              {userPosts.length > 0 ? (
                userPosts.map((post) => {
                  const isLikedByMe =
                    Array.isArray(post.likes) &&
                    post.likes.some(
                      (id) => String(id) === String(currentLoggedInId)
                    );

                  const likesCount = Array.isArray(post.likes)
                    ? post.likes.length
                    : post.likes || 0;
                  const commentsCount =
                    typeof post.comments === 'number'
                      ? post.comments
                      : Array.isArray(post.comments)
                        ? post.comments.length
                        : 0;

                  const postTimeLabel = formatPostTime(post.createdAt);
                  const postTimeTitle = post.createdAt
                    ? new Date(post.createdAt).toLocaleString('en-IN')
                    : '';

                  const displayBody =
                    localEditedBodies[post._id] !== undefined
                      ? localEditedBodies[post._id]
                      : post.body;

                  const postAuthorId = String(
                    post?.userId?._id ||
                      post?.userId?.id ||
                      (typeof post?.userId === 'string' ? post.userId : '') ||
                      post?.user?._id ||
                      post?.user ||
                      ''
                  ).trim();
                  const isOwnPost =
                    Boolean(currentLoggedInId && postAuthorId)
                      ? postAuthorId === currentLoggedInId
                      : true;

                  const postSubtitle = String(
                    post?.userProfile?.currentPost ||
                      post?.userProfile?.headline ||
                      post?.userId?.currentPost ||
                      post?.userId?.headline ||
                      headline ||
                      ''
                  ).trim();

                  return (
                    <div key={post._id} className={styles.singleCard}>
                      <div className={styles.singleCard__profileContainer}>
                        <img
                          className={styles.userProfile}
                          src={getAvatarUrl()}
                          alt="profile"
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = DEFAULT_AVATAR;
                          }}
                          style={{
                            borderRadius: '50%',
                            width: '48px',
                            height: '48px',
                            objectFit: 'cover',
                          }}
                        />

                        <div style={{ width: '100%' }}>
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              width: '100%',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                flexWrap: 'wrap',
                              }}
                            >
                              <p style={{ fontWeight: 'bold', margin: 0 }}>
                                {name || user.name}
                              </p>
                              {postTimeLabel && (
                                <span
                                  title={postTimeTitle}
                                  style={{ color: '#6b7280', fontSize: '0.8rem' }}
                                >
                                  · {postTimeLabel}
                                </span>
                              )}
                            </div>

                            <div
                              data-post-menu-root="true"
                              style={{ position: 'relative', flexShrink: 0 }}
                            >
                              <button
                                type="button"
                                aria-label="More post options"
                                aria-expanded={openMenuPostId === post._id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuPostId((prev) =>
                                    prev === post._id ? null : post._id
                                  );
                                }}
                                style={{
                                  width: '32px',
                                  height: '32px',
                                  borderRadius: '50%',
                                  border: 'none',
                                  background:
                                    openMenuPostId === post._id
                                      ? '#f1f5f9'
                                      : 'transparent',
                                  color: '#475569',
                                  fontSize: '18px',
                                  lineHeight: 1,
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                •••
                              </button>

                              {openMenuPostId === post._id && (
                                <div
                                  role="menu"
                                  style={{
                                    position: 'absolute',
                                    top: '36px',
                                    right: 0,
                                    minWidth: '198px',
                                    background: '#fff',
                                    border: '1px solid #e2e8f0',
                                    borderRadius: '10px',
                                    boxShadow: '0 10px 25px rgba(15, 23, 42, 0.14)',
                                    padding: '6px 0',
                                    zIndex: 50,
                                  }}
                                >
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => handleCopyPostLink(post)}
                                    style={{
                                      width: '100%',
                                      padding: '9px 14px',
                                      border: 'none',
                                      background: 'transparent',
                                      color: '#0f172a',
                                      fontSize: '0.88rem',
                                      textAlign: 'left',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    {copiedPostId === post._id
                                      ? 'Link copied'
                                      : 'Copy link to post'}
                                  </button>

                                  {isOwnPost && (
                                    <>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setOpenMenuPostId(null);
                                          setEditingPost(post);
                                          setEditBody(displayBody || '');
                                        }}
                                        style={{
                                          width: '100%',
                                          padding: '9px 14px',
                                          border: 'none',
                                          background: 'transparent',
                                          color: '#0f172a',
                                          fontSize: '0.88rem',
                                          textAlign: 'left',
                                          cursor: 'pointer',
                                        }}
                                      >
                                        Edit post
                                      </button>

                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setOpenMenuPostId(null);
                                          setDeleteTargetPost(post);
                                        }}
                                        style={{
                                          width: '100%',
                                          padding: '9px 14px',
                                          border: 'none',
                                          background: 'transparent',
                                          color: '#dc2626',
                                          fontWeight: 600,
                                          fontSize: '0.88rem',
                                          textAlign: 'left',
                                          cursor: 'pointer',
                                        }}
                                      >
                                        Delete post
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          <p
                            style={{
                              color: 'grey',
                              margin: 0,
                              fontSize: '0.85rem',
                            }}
                          >
                            {postSubtitle ||
                              `@${post?.userId?.username || user.username || 'username'}`}
                          </p>
                          <p style={{ paddingTop: '0.8rem', margin: 0 }}>
                            {displayBody}
                          </p>
                        </div>
                      </div>

                      {renderPostMedia(post)}

                      <div className={styles.optionsContainer}>
                        <button
                          type="button"
                          onClick={() => handleToggleLike(post._id)}
                          className={styles.singleoption__optioncontainer}
                          style={{
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                          }}
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            fill={isLikedByMe ? 'currentColor' : 'none'}
                            viewBox="0 0 24 24"
                            strokeWidth={1.5}
                            stroke="currentColor"
                            style={{
                              color: isLikedByMe ? '#0a66c2' : 'inherit',
                              height: '20px',
                              width: '20px',
                            }}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M6.633 10.25c.806 0 1.533-.446 2.031-1.08a9.041 9.041 0 0 1 2.861-2.4c.723-.384 1.35-.956 1.653-1.715a4.498 4.498 0 0 0 .322-1.672V2.75a.75.75 0 0 1 .75-.75 2.25 2.25 0 0 1 2.25 2.25c0 1.152-.26 2.243-.723 3.218-.266.558.107 1.282.725 1.282m0 0h3.126c1.026 0 1.945.694 2.054 1.715.045.422.068.85.068 1.285a11.95 11.95 0 0 1-2.649 7.521c-.388.482-.987.729-1.605.729H13.48c-.483 0-.964-.078-1.423-.23l-3.114-1.04a4.501 4.501 0 0 0-1.423-.23H5.904m10.598-9.75H14.25M5.904 18.5c.083.205.173.405.27.602.197.4-.078.898-.523.898h-.908c-.889 0-1.713-.518-1.972-1.368a12 12 0 0 1-.521-3.507c0-1.553.295-3.036.831-4.398C3.387 9.953 4.167 9.5 5 9.5h1.053c.472 0 .745.556.5.96a8.958 8.958 0 0 0-1.302 4.665c0 1.194.232 2.333.654 3.375Z"
                            />
                          </svg>
                          <p>{likesCount}</p>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            dispatch(getAllComments({ post_id: post._id }));
                          }}
                          className={styles.singleoption__optioncontainer}
                          style={{
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                          }}
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            fill="none"
                            viewBox="0 0 24 24"
                            strokeWidth={1.5}
                            stroke="currentColor"
                            style={{ height: '20px', width: '20px' }}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M12 20.25c4.97 0 9-3.694 9-8.25s-4.03-8.25-9-8.25S3 7.444 3 12c0 2.104.859 4.023 2.273 5.48.432.447.74 1.04.586 1.641a4.483 4.483 0 0 1-.923 1.785A5.969 5.969 0 0 0 6 21c1.282 0 2.47-.402 3.445-1.087.81.22 1.668.337 2.555.337Z"
                            />
                          </svg>
                          <p>{commentsCount}</p>
                        </button>

                        <button
                          type="button"
                          aria-label="Share post"
                          onClick={async () => {
                            const postUrl = `${window.location.origin}/dashboard?postId=${post._id}`;
                            if (navigator.share) {
                              try {
                                await navigator.share({
                                  title: 'CareerLoop Post',
                                  text: displayBody,
                                  url: postUrl,
                                });
                                return;
                              } catch {}
                            }
                            try {
                              await navigator.clipboard.writeText(postUrl);
                              setCopiedPostId(post._id);
                              setTimeout(() => {
                                setCopiedPostId((prev) =>
                                  prev === post._id ? null : prev
                                );
                              }, 2000);
                            } catch {}
                          }}
                          className={styles.singleoption__optioncontainer}
                          style={{
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                          }}
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            fill="none"
                            viewBox="0 0 24 24"
                            strokeWidth={1.5}
                            stroke="currentColor"
                            style={{ height: '20px', width: '20px' }}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M7.217 10.907a2.25 2.25 0 1 0 0 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186 9.566-5.314m-9.566 7.5 9.566 5.314m0 0a2.25 2.25 0 1 0 3.935 2.186 2.25 2.25 0 0 0-3.935-2.186Zm0-12.814a2.25 2.25 0 1 0 3.933-2.185 2.25 2.25 0 0 0-3.933 2.185Z"
                            />
                          </svg>
                        </button>
                      </div>
                    </div>
                  );
                })
              ) : (
                <p style={{ color: '#64748b', fontSize: '0.9rem' }}>
                  No posts created by this user yet.
                </p>
              )}
            </div>
          </div>

          {/* --- EDIT POST MODAL --- */}
          {editingPost && (
            <div
              onClick={() => {
                if (!isSavingEdit) {
                  setEditingPost(null);
                  setEditBody('');
                }
              }}
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(15, 23, 42, 0.55)',
                zIndex: 9998,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '16px',
              }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: '100%',
                  maxWidth: '480px',
                  background: '#fff',
                  borderRadius: '12px',
                  padding: '20px',
                  boxShadow: '0 20px 40px rgba(0, 0, 0, 0.2)',
                }}
              >
                <h3 style={{ margin: '0 0 10px', fontSize: '1.05rem', color: '#0f172a' }}>
                  Edit post
                </h3>
                <textarea
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  rows={4}
                  style={{
                    width: '100%',
                    resize: 'vertical',
                    border: '1px solid #cbd5e1',
                    borderRadius: '10px',
                    padding: '10px 12px',
                    fontSize: '0.95rem',
                    outline: 'none',
                    marginBottom: '14px',
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                  <button
                    type="button"
                    disabled={isSavingEdit}
                    onClick={() => {
                      setEditingPost(null);
                      setEditBody('');
                    }}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '999px',
                      border: '1px solid #cbd5e1',
                      background: '#fff',
                      color: '#334155',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSavingEdit || !editBody.trim()}
                    onClick={handleSaveEditedPost}
                    style={{
                      padding: '8px 18px',
                      borderRadius: '999px',
                      border: 'none',
                      background: '#0a66c2',
                      color: '#fff',
                      fontWeight: 600,
                      cursor: 'pointer',
                      opacity: isSavingEdit || !editBody.trim() ? 0.65 : 1,
                    }}
                  >
                    {isSavingEdit ? 'Saving...' : 'Save changes'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* --- DELETE POST CONFIRMATION MODAL --- */}
          {deleteTargetPost && (
            <div
              onClick={() => {
                if (!isDeleting) setDeleteTargetPost(null);
              }}
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(15, 23, 42, 0.55)',
                zIndex: 9998,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '16px',
              }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: '100%',
                  maxWidth: '400px',
                  background: '#fff',
                  borderRadius: '12px',
                  padding: '20px',
                  boxShadow: '0 20px 40px rgba(0, 0, 0, 0.2)',
                }}
              >
                <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', color: '#0f172a' }}>
                  Delete post?
                </h3>
                <p style={{ margin: '0 0 18px', fontSize: '0.9rem', color: '#475569', lineHeight: 1.45 }}>
                  Are you sure you want to delete this post? This action cannot be undone.
                </p>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => setDeleteTargetPost(null)}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '999px',
                      border: '1px solid #cbd5e1',
                      background: '#fff',
                      color: '#334155',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={handleConfirmDeletePost}
                    style={{
                      padding: '8px 18px',
                      borderRadius: '999px',
                      border: 'none',
                      background: '#dc2626',
                      color: '#fff',
                      fontWeight: 600,
                      cursor: 'pointer',
                      opacity: isDeleting ? 0.65 : 1,
                    }}
                  >
                    {isDeleting ? 'Deleting...' : 'Delete post'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* --- LIGHTBOX MODAL --- */}
          {lightbox && activeLightboxUrl && (
            <div
              onClick={() => setLightbox(null)}
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(2, 6, 23, 0.92)',
                zIndex: 9999,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '24px',
              }}
            >
              <button
                type="button"
                aria-label="Close photo viewer"
                onClick={() => setLightbox(null)}
                style={{
                  position: 'fixed',
                  top: '18px',
                  right: '22px',
                  width: '40px',
                  height: '40px',
                  borderRadius: '50%',
                  border: 'none',
                  background: 'rgba(255,255,255,0.16)',
                  color: '#fff',
                  fontSize: '20px',
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>

              {lightboxUrls.length > 1 && (
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightbox((prev) => ({
                      ...prev,
                      index:
                        (prev.index - 1 + lightboxUrls.length) %
                        lightboxUrls.length,
                    }));
                  }}
                  style={{
                    position: 'fixed',
                    left: '20px',
                    width: '44px',
                    height: '44px',
                    borderRadius: '50%',
                    border: 'none',
                    background: 'rgba(255,255,255,0.16)',
                    color: '#fff',
                    fontSize: '22px',
                    cursor: 'pointer',
                  }}
                >
                  ‹
                </button>
              )}

              <img
                src={activeLightboxUrl}
                alt={`Photo ${safeLightboxIndex + 1}`}
                onClick={(e) => e.stopPropagation()}
                style={{
                  maxWidth: '90vw',
                  maxHeight: '86vh',
                  objectFit: 'contain',
                  borderRadius: '8px',
                }}
              />

              {lightboxUrls.length > 1 && (
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightbox((prev) => ({
                      ...prev,
                      index: (prev.index + 1) % lightboxUrls.length,
                    }));
                  }}
                  style={{
                    position: 'fixed',
                    right: '20px',
                    width: '44px',
                    height: '44px',
                    borderRadius: '50%',
                    border: 'none',
                    background: 'rgba(255,255,255,0.16)',
                    color: '#fff',
                    fontSize: '22px',
                    cursor: 'pointer',
                  }}
                >
                  ›
                </button>
              )}

              <div
                style={{
                  position: 'fixed',
                  bottom: '18px',
                  color: '#e2e8f0',
                  fontSize: '0.9rem',
                  fontWeight: 600,
                }}
              >
                {safeLightboxIndex + 1} / {lightboxUrls.length}
              </div>
            </div>
          )}

          {/* --- EDIT INTRO MODAL --- */}
          <ProfileModal
            title="Edit Profile & Resume Info"
            isOpen={isEditIntroOpen}
            busy={isSavingProfile}
            onClose={() => setIsEditIntroOpen(false)}
          >
            <form onSubmit={handleSaveIntro}>
              <div className={styles.formGroup}>
                <label>Name</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={editFormData.name}
                  onChange={(e) =>
                    setEditFormData({ ...editFormData, name: e.target.value })
                  }
                />
              </div>
              <div className={styles.formGroup}>
                <label>Headline</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={editFormData.headline}
                  onChange={(e) =>
                    setEditFormData({ ...editFormData, headline: e.target.value })
                  }
                />
              </div>
              <div className={styles.formGroup}>
                <label>Phone Number</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={editFormData.phone}
                  onChange={(e) =>
                    setEditFormData({ ...editFormData, phone: e.target.value })
                  }
                />
              </div>
              <div className={styles.formGroup}>
                <label>Location</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={editFormData.location}
                  onChange={(e) =>
                    setEditFormData({ ...editFormData, location: e.target.value })
                  }
                />
              </div>
              <div className={styles.formGroup}>
                <label>GitHub URL</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={editFormData.github}
                  onChange={(e) =>
                    setEditFormData({ ...editFormData, github: e.target.value })
                  }
                />
              </div>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  disabled={isSavingProfile}
                  className={styles.cancelBtn}
                  onClick={() => setIsEditIntroOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className={styles.saveBtn}
                >
                  {isSavingProfile ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </ProfileModal>

          {/* --- DEDICATED ABOUT MODAL --- */}
          <ProfileModal
            title="Edit About"
            isOpen={isAddAboutOpen}
            busy={isSavingProfile}
            onClose={() => setIsAddAboutOpen(false)}
          >
            <form onSubmit={handleAddAbout}>
              <div className={styles.formGroup}>
                <label>About</label>
                <textarea
                  rows={6}
                  className={styles.modalInput}
                  value={aboutFormText}
                  onChange={(e) => setAboutFormText(e.target.value)}
                  placeholder="Write a comprehensive paragraph about your background..."
                />
              </div>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  disabled={isSavingProfile}
                  className={styles.cancelBtn}
                  onClick={() => setIsAddAboutOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className={styles.saveBtn}
                >
                  {isSavingProfile ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </ProfileModal>

          {/* --- ADD EXPERIENCE MODAL --- */}
          <ProfileModal
            title="Add Experience"
            isOpen={isAddWorkOpen}
            busy={isSavingProfile}
            onClose={() => setIsAddWorkOpen(false)}
          >
            <form onSubmit={handleAddWork}>
              <div className={styles.formGroup}>
                <label>Company</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={workForm.company}
                  onChange={(e) =>
                    setWorkForm({ ...workForm, company: e.target.value })
                  }
                  required
                />
              </div>
              <div className={styles.formGroup}>
                <label>Position</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={workForm.position}
                  onChange={(e) =>
                    setWorkForm({ ...workForm, position: e.target.value })
                  }
                  required
                />
              </div>
              <div className={styles.formGroup}>
                <label>Duration / Years</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={workForm.years}
                  onChange={(e) =>
                    setWorkForm({ ...workForm, years: e.target.value })
                  }
                  placeholder="e.g. 2024 - Present"
                  required
                />
              </div>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  disabled={isSavingProfile}
                  className={styles.cancelBtn}
                  onClick={() => setIsAddWorkOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className={styles.saveBtn}
                >
                  {isSavingProfile ? 'Adding...' : 'Add'}
                </button>
              </div>
            </form>
          </ProfileModal>

          {/* --- ADD EDUCATION MODAL --- */}
          <ProfileModal
            title="Add Education"
            isOpen={isAddEduOpen}
            busy={isSavingProfile}
            onClose={() => setIsAddEduOpen(false)}
          >
            <form onSubmit={handleAddEducation}>
              <div className={styles.formGroup}>
                <label>School / University</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={eduForm.school}
                  onChange={(e) =>
                    setEduForm({ ...eduForm, school: e.target.value })
                  }
                  required
                />
              </div>
              <div className={styles.formGroup}>
                <label>Degree / Field of Study</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={eduForm.degree}
                  onChange={(e) =>
                    setEduForm({ ...eduForm, degree: e.target.value })
                  }
                  required
                />
              </div>
              <div className={styles.formGroup}>
                <label>Year</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={eduForm.year}
                  onChange={(e) =>
                    setEduForm({ ...eduForm, year: e.target.value })
                  }
                  placeholder="e.g. 2023 - 2027"
                />
              </div>
              <div className={styles.formGroup}>
                <label>Percentage / Grade</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={eduForm.percentage}
                  onChange={(e) =>
                    setEduForm({ ...eduForm, percentage: e.target.value })
                  }
                  placeholder="e.g. 85%"
                />
              </div>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  disabled={isSavingProfile}
                  className={styles.cancelBtn}
                  onClick={() => setIsAddEduOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className={styles.saveBtn}
                >
                  {isSavingProfile ? 'Adding...' : 'Add'}
                </button>
              </div>
            </form>
          </ProfileModal>

          {/* --- ADD PROJECT MODAL --- */}
          <ProfileModal
            title="Add Project"
            isOpen={isAddProjectOpen}
            busy={isSavingProfile}
            onClose={() => setIsAddProjectOpen(false)}
          >
            <form onSubmit={handleAddProject}>
              <div className={styles.formGroup}>
                <label>Project Title</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={projectForm.title}
                  onChange={(e) =>
                    setProjectForm({ ...projectForm, title: e.target.value })
                  }
                  required
                />
              </div>
              <div className={styles.formGroup}>
                <label>Tech Stack</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={projectForm.techStack}
                  onChange={(e) =>
                    setProjectForm({ ...projectForm, techStack: e.target.value })
                  }
                  placeholder="React, Node.js, MongoDB"
                />
              </div>
              <div className={styles.formGroup}>
                <label>Description / Bullet Points</label>
                <textarea
                  className={styles.modalInput}
                  rows={3}
                  value={projectForm.description}
                  onChange={(e) =>
                    setProjectForm({
                      ...projectForm,
                      description: e.target.value,
                    })
                  }
                />
              </div>
              <div className={styles.formGroup}>
                <label>Project Link</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={projectForm.link}
                  onChange={(e) =>
                    setProjectForm({ ...projectForm, link: e.target.value })
                  }
                  placeholder="https://..."
                />
              </div>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  disabled={isSavingProfile}
                  className={styles.cancelBtn}
                  onClick={() => setIsAddProjectOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className={styles.saveBtn}
                >
                  {isSavingProfile ? 'Adding...' : 'Add'}
                </button>
              </div>
            </form>
          </ProfileModal>

          {/* --- ADD SKILL MODAL --- */}
          <ProfileModal
            title="Add Skill"
            isOpen={isAddSkillOpen}
            busy={isSavingProfile}
            onClose={() => setIsAddSkillOpen(false)}
          >
            <form onSubmit={handleAddSkill}>
              <div className={styles.formGroup}>
                <label>Skill Name</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  required
                />
              </div>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  disabled={isSavingProfile}
                  className={styles.cancelBtn}
                  onClick={() => setIsAddSkillOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className={styles.saveBtn}
                >
                  {isSavingProfile ? 'Adding...' : 'Add'}
                </button>
              </div>
            </form>
          </ProfileModal>

          {/* --- ADD CERTIFICATION MODAL --- */}
          <ProfileModal
            title="Add Certification"
            isOpen={isAddCertOpen}
            busy={isSavingProfile}
            onClose={() => setIsAddCertOpen(false)}
          >
            <form onSubmit={handleAddCertification}>
              <div className={styles.formGroup}>
                <label>Certification Title</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={certForm.title}
                  onChange={(e) =>
                    setCertForm({ ...certForm, title: e.target.value })
                  }
                  required
                />
              </div>
              <div className={styles.formGroup}>
                <label>Issuer</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={certForm.issuer}
                  onChange={(e) =>
                    setCertForm({ ...certForm, issuer: e.target.value })
                  }
                />
              </div>
              <div className={styles.formGroup}>
                <label>Issue Date</label>
                <input
                  type="text"
                  className={styles.modalInput}
                  value={certForm.issueDate}
                  onChange={(e) =>
                    setCertForm({ ...certForm, issueDate: e.target.value })
                  }
                  placeholder="e.g. 2025"
                />
              </div>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  disabled={isSavingProfile}
                  className={styles.cancelBtn}
                  onClick={() => setIsAddCertOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className={styles.saveBtn}
                >
                  {isSavingProfile ? 'Adding...' : 'Add'}
                </button>
              </div>
            </form>
          </ProfileModal>

          {/* Comments Modal Overlay */}
          {Boolean(postsState.postId) && (
            <div
              onClick={() => {
                if (!isSubmittingComment) dispatch(resetpostId());
              }}
              className={styles.commentsContainer}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className={styles.allCommentsContainer}
              >
                <div className={styles.commentsHeader}>
                  <h3>Comments</h3>
                  <button
                    type="button"
                    aria-label="Close comments"
                    disabled={isSubmittingComment}
                    onClick={() => dispatch(resetpostId())}
                    className={styles.closeCommentBtn}
                  >
                    ✕
                  </button>
                </div>

                <div className={styles.commentInputRow}>
                  <input
                    type="text"
                    placeholder="Add a comment..."
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddComment();
                      }
                    }}
                    className={styles.commentInputField}
                  />
                  <button
                    type="button"
                    disabled={isSubmittingComment}
                    onClick={handleAddComment}
                    className={styles.commentSubmitBtn}
                  >
                    {isSubmittingComment ? 'Posting...' : 'Post'}
                  </button>
                </div>

                <div className={styles.commentsList}>
                  {commentsList.length > 0 ? (
                    commentsList.map((comm, idx) => {
                      const rawPic =
                        comm.userId?.profilepicture || comm.userId?.profilePicture;
                      const commAvatar = rawPic
                        ? resolveUploadUrl(rawPic, DEFAULT_AVATAR)
                        : DEFAULT_AVATAR;
                      const commentTimeLabel = formatPostTime(comm.createdAt);
                      const commentTimeTitle = comm.createdAt
                        ? new Date(comm.createdAt).toLocaleString('en-IN')
                        : '';

                      return (
                        <div
                          key={comm._id || idx}
                          className={styles.singleCommentItem}
                        >
                          <img
                            src={commAvatar}
                            alt="avatar"
                            className={styles.commentUserAvatar}
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = DEFAULT_AVATAR;
                            }}
                          />
                          <div className={styles.commentContentBubble}>
                            <div className={styles.commentUserInfo}>
                              <span className={styles.commentUserName}>
                                {comm.userId?.name || 'User'}
                              </span>
                              {comm.userId?.username && (
                                <span className={styles.commentUserHandle}>
                                  @{comm.userId.username.trim()}
                                </span>
                              )}
                              {commentTimeLabel && (
                                <span
                                  title={commentTimeTitle}
                                  style={{ color: '#6b7280', fontSize: '0.75rem' }}
                                >
                                  · {commentTimeLabel}
                                </span>
                              )}
                            </div>
                            <p className={styles.commentBodyText}>
                              {comm.comment || comm.commentBody || comm.body}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <p className={styles.noCommentsText}>No comments yet.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </DashboardLayout>
    </UserLayout>
  );
}