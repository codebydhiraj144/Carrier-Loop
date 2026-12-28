import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { useDispatch, useSelector } from 'react-redux';
import {
  getAllposts,
  deletePost,
  incrementLikes,
  getAllComments,
  postComment,
} from '@/config/redux/action/postAction';
import { resetpostId } from '@/config/redux/reducer/postReducer';
import { clientServer, BASE_URL } from '@/config';
import UserLayout from '@/layout/UserLayout';
import DashboardLayout from '@/layout/DashboardLayout';
import styles from './index.module.css';

const DEFAULT_AVATAR =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Ccircle cx='32' cy='32' r='32' fill='%23e2e8f0'/%3E%3Ccircle cx='32' cy='24' r='11' fill='%2394a3b8'/%3E%3Cpath d='M12 55c3.5-10 11.5-15 20-15s16.5 5 20 15' fill='%2394a3b8'/%3E%3C/svg%3E";

const DEFAULT_BANNER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1200 240'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0%25' y1='0%25' x2='100%25' y2='100%25'%3E%3Cstop offset='0%25' stop-color='%230f172a'/%3E%3Cstop offset='100%25' stop-color='%232563eb'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='1200' height='240' fill='url(%23g)'/%3E%3C/svg%3E";

const normalizeAssetCandidate = (assetPath) => {
  if (!assetPath) return '';
  if (typeof assetPath === 'string') return assetPath.trim();
  if (typeof assetPath === 'object') {
    const candidate =
      assetPath.secure_url ||
      assetPath.url ||
      assetPath.path ||
      assetPath.filename ||
      assetPath.fileName ||
      '';
    return typeof candidate === 'string' ? candidate.trim() : '';
  }
  return '';
};

const buildAssetUrl = (assetPath, fallback = '') => {
  const str = normalizeAssetCandidate(assetPath);
  if (!str || str.includes('default.jpg')) return fallback;
  if (/^(https?:\/\/|data:|blob:)/i.test(str)) return str;
  const cleaned = str
    .replace(/\\/g, '/')
    .replace(/^\/?uploads\//i, '')
    .replace(/^\/+/, '');
  if (!cleaned) return fallback;
  const base = String(BASE_URL || '').replace(/\/+$/, '');
  return base ? `${base}/uploads/${encodeURI(cleaned)}` : `/uploads/${encodeURI(cleaned)}`;
};

const getSafeExternalUrl = (rawLink) => {
  const trimmed = String(rawLink || '').trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      ? parsed.toString()
      : '';
  } catch {
    return '';
  }
};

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
    const key = normalizeAssetCandidate(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique;
}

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
    year:
      date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

export default function ViewProfile() {
  const router = useRouter();
  const { username } = router.query;

  const dispatch = useDispatch();
  const authState = useSelector((state) => state.auth);
  const postsState = useSelector((state) => state.post);

  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [connectStatus, setConnectStatus] = useState('Connect');
  const [isSending, setIsSending] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [expandedProjects, setExpandedProjects] = useState({});

  const [openMenuPostId, setOpenMenuPostId] = useState(null);
  const [copiedPostId, setCopiedPostId] = useState(null);
  const [pendingDeletePostId, setPendingDeletePostId] = useState(null);
  const [isDeletingPost, setIsDeletingPost] = useState(false);
  const [likingPostIds, setLikingPostIds] = useState({});
  const [brokenMediaKeys, setBrokenMediaKeys] = useState({});
  const [lightbox, setLightbox] = useState(null);
  const [isApplicantOfRecruiter, setIsApplicantOfRecruiter] = useState(false);

  const loggedInUser =
    authState.user?.profile || authState.user || authState.profile;
  const currentLoggedInId =
    loggedInUser?.userId?._id || loggedInUser?._id || loggedInUser?.userId;
  const loggedInRole = String(loggedInUser?.role || authState?.role || '')
    .trim()
    .toLowerCase();

  useEffect(() => {
    if (!router.isReady || !username) return;

    let cancelled = false;

    const fetchUserProfile = async () => {
      try {
        setLoading(true);
        setErrorMsg('');

        dispatch(getAllposts());

        const response = await clientServer.get(
          '/user/get_user_profile_and_user_based_username',
          { params: { username } }
        );
        if (cancelled) return;

        const profileData =
          response.data.profile || response.data.user || response.data;
        if (!profileData) {
          setErrorMsg('Profile not found');
        } else {
          setUserProfile(profileData);
        }
      } catch (err) {
        if (cancelled) return;
        console.error('Error fetching user profile:', err);
        setErrorMsg(err.response?.data?.message || 'Profile not found');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchUserProfile();
    return () => {
      cancelled = true;
    };
  }, [router.isReady, username, dispatch]);

  const user = userProfile?.userId || userProfile?.user || userProfile || {};
  const viewedRole = String(
    user?.role || userProfile?.role || userProfile?.userId?.role || ''
  )
    .trim()
    .toLowerCase();
  const isViewedRecruiter = viewedRole === 'recruiter';
  const viewedCompany = String(
    user?.companyName ||
      userProfile?.companyName ||
      userProfile?.userId?.companyName ||
      ''
  ).trim();

  const rawAvatar = user?.profilepicture || user?.profilePicture;
  const avatarSrc = buildAssetUrl(rawAvatar, DEFAULT_AVATAR);
  const rawBanner = user?.coverPicture || user?.coverpicture;
  const bannerSrc = buildAssetUrl(rawBanner, DEFAULT_BANNER);
  const bioText =
    userProfile?.bio || userProfile?.currentPost || user?.bio || '';

  const targetUserId =
    userProfile?.userId?._id ||
    userProfile?.userId?.id ||
    (typeof userProfile?.userId === 'string' ? userProfile?.userId : null) ||
    userProfile?._id ||
    userProfile?.id ||
    user?._id ||
    user?.id ||
    userProfile?.user?._id ||
    userProfile?.user?.id;

  const isOwnProfile =
    Boolean(currentLoggedInId && targetUserId) &&
    String(currentLoggedInId) === String(targetUserId);

  const canShowDownloadResume =
    !isViewedRecruiter &&
    (isOwnProfile || (loggedInRole === 'recruiter' && isApplicantOfRecruiter));

  useEffect(() => {
    let cancelled = false;

    const checkRecruiterApplicantAccess = async () => {
      const token = localStorage.getItem('token');
      if (
        !token ||
        !targetUserId ||
        isOwnProfile ||
        isViewedRecruiter ||
        loggedInRole !== 'recruiter'
      ) {
        if (!cancelled) setIsApplicantOfRecruiter(false);
        return;
      }

      try {
        const res = await clientServer.get('/applications/recruiter');
        if (cancelled) return;
        const apps = res.data?.applications || [];
        const matched = apps.some((app) => {
          const applicantId =
            app?.applicantId?._id || app?.applicantId?.id || app?.applicantId;
          return String(applicantId) === String(targetUserId);
        });
        setIsApplicantOfRecruiter(matched);
      } catch (e) {
        if (!cancelled) {
          console.error('Could not verify recruiter applicant access', e);
          setIsApplicantOfRecruiter(false);
        }
      }
    };

    checkRecruiterApplicantAccess();
    return () => {
      cancelled = true;
    };
  }, [targetUserId, isOwnProfile, isViewedRecruiter, loggedInRole]);

  useEffect(() => {
    let cancelled = false;

    const checkExistingConnection = async () => {
      const token = localStorage.getItem('token');
      if (!token || !targetUserId || isOwnProfile) return;

      try {
        const sentRes = await clientServer.get('/user/getConnectionRequests');
        if (cancelled) return;
        const sentRequests = sentRes.data?.connections || sentRes.data || [];

        const outgoingReq = sentRequests.find((req) => {
          const connId =
            req.connectionId?._id || req.connectionId?.id || req.connectionId;
          return String(connId) === String(targetUserId);
        });

        if (outgoingReq) {
          setConnectStatus(
            outgoingReq.status_accepted === true ? 'Connected' : 'Pending'
          );
          return;
        }

        const incomingRes = await clientServer.get(
          '/user/user_connection_request'
        );
        if (cancelled) return;
        const incomingRequests =
          incomingRes.data?.connections || incomingRes.data || [];

        const incomingReq = incomingRequests.find((req) => {
          const senderId = req.userId?._id || req.userId?.id || req.userId;
          return String(senderId) === String(targetUserId);
        });

        if (incomingReq) {
          setConnectStatus(
            incomingReq.status_accepted === true
              ? 'Connected'
              : 'Accept Request'
          );
          return;
        }

        setConnectStatus('Connect');
      } catch (e) {
        if (!cancelled) {
          console.error('Could not check connection status', e);
        }
      }
    };

    checkExistingConnection();
    return () => {
      cancelled = true;
    };
  }, [targetUserId, isOwnProfile]);

  useEffect(() => {
    if (!postsState.postId) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !isSubmittingComment) {
        setCommentError('');
        dispatch(resetpostId());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [postsState.postId, isSubmittingComment, dispatch]);

  useEffect(() => {
    if (!openMenuPostId && !pendingDeletePostId) return;
    const onDocClick = (e) => {
      if (!e.target?.closest?.('[data-post-menu-root="true"]')) {
        setOpenMenuPostId(null);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpenMenuPostId(null);
        if (!isDeletingPost) setPendingDeletePostId(null);
      }
    };
    document.addEventListener('click', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuPostId, pendingDeletePostId, isDeletingPost]);

  useEffect(() => {
    if (!lightbox?.urls?.length) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setLightbox(null);
      if (e.key === 'ArrowRight') {
        setLightbox((prev) =>
          prev
            ? { ...prev, index: (prev.index + 1) % prev.urls.length }
            : null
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

  const handleSendConnection = async () => {
    const token = localStorage.getItem('token');
    if (!token || !targetUserId || isSending) {
      if (!token) router.push('/login');
      return;
    }

    if (connectStatus === 'Accept Request') {
      router.push('/my_connections');
      return;
    }

    try {
      setIsSending(true);
      await clientServer.post('/user/send_connection_request', {
        connectionId: targetUserId,
        receiverId: targetUserId,
      });
      setConnectStatus('Pending');
    } catch (err) {
      const msg = err.response?.data?.message;
      if (msg === 'Request already sent' || err.response?.status === 400) {
        setConnectStatus('Pending');
      } else {
        alert(msg || 'Unable to send request');
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleDownloadResume = () => {
    if (!canShowDownloadResume) return;
    const token = localStorage.getItem('token');
    if (!token) {
      router.push('/login');
      return;
    }
    const profileUsername = username || user?.username;
    if (!profileUsername) {
      alert('Username not found');
      return;
    }
    router.push(`/resume-preview/${profileUsername}`);
  };

  const handleDeletePost = async (postId) => {
    await dispatch(deletePost({ post_id: postId }));
    await dispatch(getAllposts());
  };

  const handleConfirmDeletePost = async () => {
    if (!pendingDeletePostId || isDeletingPost) return;
    setIsDeletingPost(true);
    try {
      await handleDeletePost(pendingDeletePostId);
    } finally {
      setIsDeletingPost(false);
      setPendingDeletePostId(null);
    }
  };

  const handleCopyLink = async (postId) => {
    const postUrl = `${window.location.origin}/dashboard?postId=${postId}`;
    try {
      await navigator.clipboard?.writeText(postUrl);
      setCopiedPostId(postId);
      setTimeout(() => {
        setCopiedPostId((prev) => (prev === postId ? null : prev));
      }, 1800);
    } catch (_) {}
    setOpenMenuPostId(null);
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
    setCommentError('');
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
    } catch (err) {
      console.error('Failed to post comment:', err);
      setCommentError('Could not post comment. Please try again.');
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const postsArray = Array.isArray(postsState.posts)
    ? postsState.posts
    : Array.isArray(postsState.posts?.posts)
      ? postsState.posts.posts
      : [];

  const profileUserId = String(
    userProfile?.userId?._id ||
      userProfile?.userId?.id ||
      (typeof userProfile?.userId === 'string' ? userProfile?.userId : '') ||
      userProfile?._id ||
      user?._id ||
      ''
  ).trim();

  const viewedUsername = String(
    username || user?.username || userProfile?.userId?.username || ''
  )
    .trim()
    .toLowerCase();

  const userPosts = postsArray.filter((p) => {
    const postAuthorId = String(
      p?.userId?._id ||
        p?.userId?.id ||
        (typeof p?.userId === 'string' ? p.userId : '') ||
        p?.user?._id ||
        p?.user ||
        ''
    ).trim();

    if (profileUserId && postAuthorId) {
      return postAuthorId === profileUserId;
    }

    const postUsername = String(
      p?.userId?.username || p?.user?.username || ''
    )
      .trim()
      .toLowerCase();
    return Boolean(viewedUsername && postUsername === viewedUsername);
  });

  const renderPostMedia = (post) => {
    const rawMedia = extractPostMedia(post);
    const mediaItems = rawMedia
      .map((item, idx) => {
        const key = `${post._id}-${idx}`;
        const url = buildAssetUrl(item, '');
        return { key, url };
      })
      .filter((m) => Boolean(m.url));

    if (!mediaItems.length) return null;

    const urls = mediaItems.map((m) => m.url);
    const markBroken = (key) => {
      setBrokenMediaKeys((prev) => ({ ...prev, [key]: true }));
    };

    const renderTileImage = (m, alt, extraStyle = {}) => {
      if (brokenMediaKeys[m.key]) {
        return (
          <div
            style={{
              width: '100%',
              height: '100%',
              background: '#1f2937',
              color: '#e5e7eb',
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

    const extraCount = Math.max(0, rawMedia.length - 4);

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
            background: '#1f2937',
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
          background: '#1f2937',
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
                      background: 'rgba(17, 24, 39, 0.58)',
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

  const isDisabled =
    connectStatus === 'Pending' || connectStatus === 'Connected' || isSending;

  const commentsList = Array.isArray(postsState.comments)
    ? postsState.comments
    : [];
  const headlineText =
    userProfile?.currentPost ||
    userProfile?.headline ||
    user?.currentPost ||
    user?.headline ||
    (isViewedRecruiter
      ? viewedCompany
        ? `Recruiter · ${viewedCompany}`
        : 'Recruiter · Hiring Workspace'
      : '');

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
        <div className={styles.profileFeedContainer}>
          {loading ? (
            <div className={styles.profileHeroCard}>
              <p
                style={{
                  textAlign: 'center',
                  color: '#6b7280',
                  padding: '2rem',
                  margin: 0,
                }}
              >
                Loading profile...
              </p>
            </div>
          ) : errorMsg ? (
            <div
              className={styles.profileHeroCard}
              style={{ textAlign: 'center', padding: '2rem' }}
            >
              <p style={{ color: '#dc2626', margin: 0 }}>{errorMsg}</p>
              <button
                type="button"
                onClick={() => router.push('/discover')}
                className={styles.resumeBtn}
                style={{ marginTop: '1rem' }}
              >
                Back to Discover
              </button>
            </div>
          ) : (
            <div className={styles.profileCard}>
              <div className={styles.profileHeroCard}>
                <div className={styles.banner}>
                  <img
                    src={bannerSrc}
                    alt="Banner"
                    className={styles.bannerImg}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_BANNER;
                    }}
                  />
                  <div className={styles.avatarWrapper}>
                    <img
                      src={avatarSrc}
                      alt={user?.name || 'User'}
                      className={styles.avatarImg}
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = DEFAULT_AVATAR;
                      }}
                    />
                  </div>
                </div>

                <div className={styles.profileBody}>
                  <div className={styles.headerRow}>
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <h2 className={styles.name} style={{ margin: 0 }}>
                          {user?.name || 'Member'}
                        </h2>
                        {isViewedRecruiter && (
                          <span
                            style={{
                              background: '#eff6ff',
                              color: '#1d4ed8',
                              border: '1px solid #bfdbfe',
                              borderRadius: '999px',
                              padding: '2px 10px',
                              fontSize: '0.78rem',
                              fontWeight: 600,
                            }}
                          >
                            Recruiter
                          </span>
                        )}
                      </div>
                      {headlineText && (
                        <p className={styles.headline}>{headlineText}</p>
                      )}
                      {user?.username && (
                        <p className={styles.handle}>@{user.username}</p>
                      )}
                    </div>

                    <div className={styles.btnGroup}>
                      {isOwnProfile ? (
                        <button
                          type="button"
                          onClick={() => router.push('/profile')}
                          className={styles.connectBtn}
                        >
                          Edit Profile
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isDisabled}
                          onClick={handleSendConnection}
                          className={
                            connectStatus === 'Pending' ||
                            connectStatus === 'Connected'
                              ? styles.requestedBtn
                              : styles.connectBtn
                          }
                        >
                          {isSending ? 'Sending...' : connectStatus}
                        </button>
                      )}

                      {connectStatus === 'Connected' &&
                        targetUserId &&
                        !isOwnProfile && (
                          <button
                            type="button"
                            onClick={() =>
                              router.push(`/messages?userId=${targetUserId}`)
                            }
                            className={styles.connectBtn}
                          >
                            Message
                          </button>
                        )}

                      {isViewedRecruiter ? (
                        isOwnProfile && (
                          <button
                            type="button"
                            onClick={() => router.push('/recruiter/dashboard')}
                            className={styles.resumeBtn}
                          >
                            Hiring Workspace
                          </button>
                        )
                      ) : (
                        canShowDownloadResume && (
                          <button
                            type="button"
                            onClick={handleDownloadResume}
                            className={styles.resumeBtn}
                          >
                            Download Resume
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div className={styles.aboutBlock}>
                    <h3>About</h3>
                    {(() => {
                      const text =
                        bioText ||
                        (isViewedRecruiter
                          ? 'Recruiter account on CareerLoop.'
                          : 'No bio added yet.');
                      const isLongBio = text.length > 220;
                      const displayedText =
                        isExpanded || !isLongBio
                          ? text
                          : `${text.slice(0, 220)}...`;

                      return (
                        <div>
                          <p
                            style={{
                              margin: 0,
                              color: '#374151',
                              lineHeight: 1.6,
                              fontSize: '0.95rem',
                              whiteSpace: 'pre-line',
                            }}
                          >
                            {displayedText}
                          </p>
                          {isLongBio && (
                            <button
                              type="button"
                              onClick={() => setIsExpanded(!isExpanded)}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: '#2563eb',
                                fontWeight: 600,
                                cursor: 'pointer',
                                padding: 0,
                                marginTop: '6px',
                                fontSize: '0.9rem',
                              }}
                            >
                              {isExpanded ? '...less' : '...more'}
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {isViewedRecruiter ? (
                <div className={styles.section}>
                  <h3>Hiring & Company</h3>
                  <p
                    style={{
                      margin: '4px 0',
                      color: '#374151',
                      fontSize: '0.92rem',
                    }}
                  >
                    <strong>Organization:</strong>{' '}
                    {viewedCompany || 'Verified Recruiter'}
                  </p>
                  <p
                    style={{
                      margin: '4px 0',
                      color: '#6b7280',
                      fontSize: '0.88rem',
                    }}
                  >
                    Candidate sections (resume, projects, education,
                    certifications) are hidden for recruiter profiles.
                  </p>
                </div>
              ) : (
                <>
                  {userProfile?.pastWork &&
                    userProfile.pastWork.length > 0 && (
                      <div className={styles.section}>
                        <h3>Experience</h3>
                        {userProfile.pastWork.map((work, idx) => (
                          <div
                            key={idx}
                            style={{
                              marginBottom:
                                idx < userProfile.pastWork.length - 1
                                  ? '12px'
                                  : 0,
                            }}
                          >
                            <strong>{work.position}</strong>
                            <p
                              style={{
                                margin: '4px 0',
                                color: '#4b5563',
                                fontSize: '0.9rem',
                              }}
                            >
                              {work.company}
                            </p>
                            <div
                              style={{ fontSize: '0.85rem', color: '#6b7280' }}
                            >
                              {work.years ? `${work.years}` : ''}{' '}
                              {work.description
                                ? `• ${work.description}`
                                : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                  {userProfile?.education &&
                    userProfile.education.length > 0 && (
                      <div className={styles.section}>
                        <h3>Education</h3>
                        {userProfile.education.map((edu, idx) => (
                          <div
                            key={idx}
                            style={{
                              marginBottom:
                                idx < userProfile.education.length - 1
                                  ? '12px'
                                  : 0,
                            }}
                          >
                            <strong>{edu.school}</strong>
                            <p
                              style={{
                                margin: '4px 0',
                                color: '#4b5563',
                                fontSize: '0.9rem',
                              }}
                            >
                              {edu.degree}
                            </p>
                            <div
                              style={{ fontSize: '0.85rem', color: '#6b7280' }}
                            >
                              {edu.year ? `${edu.year}` : ''}{' '}
                              {edu.percentage
                                ? `• Grade/Score: ${edu.percentage}`
                                : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                  {userProfile?.certifications &&
                    userProfile.certifications.length > 0 && (
                      <div className={styles.section}>
                        <h3>Certifications & Licenses</h3>
                        {userProfile.certifications.map((cert, idx) => {
                          const isCertObj =
                            typeof cert === 'object' && cert !== null;
                          const certMeta = [
                            isCertObj ? cert.issuer : '',
                            isCertObj ? cert.issueDate || cert.year : '',
                          ]
                            .filter(Boolean)
                            .join(' • ');

                          return (
                            <div
                              key={idx}
                              style={{
                                marginBottom:
                                  idx < userProfile.certifications.length - 1
                                    ? '12px'
                                    : 0,
                              }}
                            >
                              <strong>
                                {isCertObj ? cert.title : cert}
                              </strong>
                              {certMeta && (
                                <div
                                  style={{
                                    fontSize: '0.85rem',
                                    color: '#6b7280',
                                    marginTop: '4px',
                                  }}
                                >
                                  {certMeta}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                  {userProfile?.projects && userProfile.projects.length > 0 && (
                    <div className={styles.section}>
                      <h3>Projects</h3>
                      {userProfile.projects.map((proj, idx) => {
                        const rawDesc = proj.description || '';
                        let descList = [];
                        if (Array.isArray(rawDesc)) {
                          descList = rawDesc.flatMap((item) =>
                            typeof item === 'string'
                              ? item.split(/(?:\r?\n)+|\.\s+/)
                              : [item]
                          );
                        } else if (typeof rawDesc === 'string') {
                          descList = rawDesc.split(/(?:\r?\n)+|\.\s+/);
                        }

                        descList = descList
                          .map((s) => (s != null ? String(s).trim() : ''))
                          .filter(Boolean);

                        const isProjectExpanded =
                          expandedProjects[idx] || false;
                        const hasManyPoints = descList.length > 2;
                        const visiblePoints =
                          isProjectExpanded || !hasManyPoints
                            ? descList
                            : descList.slice(0, 2);

                        const safeLink = getSafeExternalUrl(proj.link);

                        return (
                          <div
                            key={idx}
                            style={{
                              marginBottom:
                                idx < userProfile.projects.length - 1
                                  ? '14px'
                                  : 0,
                            }}
                          >
                            <strong
                              style={{ display: 'block', marginBottom: '4px' }}
                            >
                              {proj.title}
                            </strong>

                            {proj.techStack && (
                              <p
                                style={{
                                  fontSize: '0.85rem',
                                  color: '#4b5563',
                                  margin: '0 0 8px 0',
                                }}
                              >
                                <strong style={{ color: '#1f2937' }}>
                                  Tech Stack:
                                </strong>{' '}
                                {proj.techStack}
                              </p>
                            )}

                            {descList.length > 0 ? (
                              <div>
                                <ul
                                  style={{
                                    margin: '6px 0 6px 20px',
                                    padding: 0,
                                    fontSize: '0.9rem',
                                    color: '#374151',
                                    lineHeight: 1.5,
                                  }}
                                >
                                  {visiblePoints.map((point, pIdx) => {
                                    const cleaned = String(point).replace(
                                      /\.$/,
                                      ''
                                    );
                                    return (
                                      <li
                                        key={pIdx}
                                        style={{ marginBottom: '4px' }}
                                      >
                                        {cleaned}.
                                      </li>
                                    );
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
                                      color: '#2563eb',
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
                                }}
                              >
                                {proj.description || ''}
                              </p>
                            )}

                            {safeLink && (
                              <a
                                href={safeLink}
                                target="_blank"
                                rel="noreferrer noopener"
                                style={{
                                  fontSize: '0.85rem',
                                  display: 'inline-block',
                                  marginTop: '6px',
                                }}
                              >
                                View Project ↗
                              </a>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {userProfile?.skills && userProfile.skills.length > 0 && (
                    <div className={styles.section}>
                      <h3>Skills</h3>
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '0.5rem',
                        }}
                      >
                        {userProfile.skills.map((skill, idx) => (
                          <span
                            key={idx}
                            style={{
                              background: '#f5f4f0',
                              color: '#1f2937',
                              padding: '0.35rem 0.75rem',
                              borderRadius: '16px',
                              fontSize: '0.85rem',
                              fontWeight: 500,
                            }}
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* User posts feed */}
              <div className={`${styles.section} ${styles.postsSection}`}>
                <h3>Posts ({userPosts.length})</h3>

                <div className={styles.postsContainer}>
                  {userPosts.length > 0 ? (
                    userPosts.map((post) => {
                      const postAuthor =
                        typeof post?.userId === 'object' && post?.userId !== null
                          ? post.userId
                          : post?.user || {};
                      const postAuthorId = String(
                        postAuthor?._id || post?.userId || ''
                      ).trim();
                      const isOwner = Boolean(currentLoggedInId && postAuthorId)
                        ? postAuthorId === String(currentLoggedInId).trim()
                        : false;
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
                      const displayAuthorName =
                        postAuthor?.name || user?.name || 'Member';
                      const displayAuthorHandle =
                        postAuthor?.username || user?.username || '';
                      const postSubtitle = String(
                        post?.userProfile?.currentPost ||
                          post?.userProfile?.headline ||
                          postAuthor?.currentPost ||
                          postAuthor?.headline ||
                          headlineText ||
                          ''
                      ).trim();
                      const postAuthorAvatar = buildAssetUrl(
                        postAuthor?.profilepicture || postAuthor?.profilePicture,
                        avatarSrc
                      );

                      return (
                        <div key={post._id} className={styles.singleCard}>
                          <div className={styles.singleCard__profileContainer}>
                            <img
                              className={styles.userProfile}
                              src={postAuthorAvatar}
                              alt="profile"
                              onError={(e) => {
                                e.currentTarget.onerror = null;
                                e.currentTarget.src = DEFAULT_AVATAR;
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
                                    {displayAuthorName}
                                  </p>
                                  {postTimeLabel && (
                                    <span
                                      title={postTimeTitle}
                                      style={{
                                        color: '#6b7280',
                                        fontSize: '0.8rem',
                                      }}
                                    >
                                      {`· ${postTimeLabel}`}
                                    </span>
                                  )}
                                </div>

                                <div
                                  data-post-menu-root="true"
                                  style={{ position: 'relative' }}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    aria-label="More post options"
                                    aria-expanded={openMenuPostId === post._id}
                                    onClick={() =>
                                      setOpenMenuPostId((prev) =>
                                        prev === post._id ? null : post._id
                                      )
                                    }
                                    style={{
                                      width: '32px',
                                      height: '32px',
                                      borderRadius: '50%',
                                      border: 'none',
                                      background:
                                        openMenuPostId === post._id
                                          ? '#f5f4f0'
                                          : 'transparent',
                                      color: '#4b5563',
                                      cursor: 'pointer',
                                      fontSize: '1.15rem',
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
                                        minWidth: '165px',
                                        background: '#ffffff',
                                        border: '1px solid #e9e7e2',
                                        borderRadius: '10px',
                                        boxShadow:
                                          '0 8px 24px rgba(17, 24, 39, 0.12)',
                                        padding: '6px',
                                        zIndex: 20,
                                      }}
                                    >
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => handleCopyLink(post._id)}
                                        style={{
                                          width: '100%',
                                          padding: '8px 12px',
                                          border: 'none',
                                          background: 'transparent',
                                          borderRadius: '7px',
                                          textAlign: 'left',
                                          fontSize: '0.88rem',
                                          color: '#1f2937',
                                          cursor: 'pointer',
                                        }}
                                      >
                                        {copiedPostId === post._id
                                          ? 'Link copied'
                                          : 'Copy link'}
                                      </button>

                                      {isOwner && (
                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() => {
                                            setOpenMenuPostId(null);
                                            setPendingDeletePostId(post._id);
                                          }}
                                          style={{
                                            width: '100%',
                                            padding: '8px 12px',
                                            border: 'none',
                                            background: 'transparent',
                                            borderRadius: '7px',
                                            textAlign: 'left',
                                            fontSize: '0.88rem',
                                            color: '#dc2626',
                                            fontWeight: 600,
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                          }}
                                        >
                                          Delete post
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>

                              {(postSubtitle || displayAuthorHandle) && (
                                <p
                                  style={{
                                    color: '#6b7280',
                                    margin: 0,
                                    fontSize: '0.85rem',
                                  }}
                                >
                                  {postSubtitle || `@${displayAuthorHandle}`}
                                </p>
                              )}
                              <p style={{ paddingTop: '0.8rem', margin: 0 }}>
                                {post.body}
                              </p>
                            </div>
                          </div>

                          {renderPostMedia(post)}

                          <div className={styles.optionsContainer}>
                            <button
                              type="button"
                              disabled={Boolean(likingPostIds[String(post._id)])}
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
                                  color: isLikedByMe ? '#2563eb' : 'inherit',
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
                              <span>{likesCount}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setCommentError('');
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
                              <span>{commentsCount}</span>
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
                                      text: post.body,
                                      url: postUrl,
                                    });
                                    return;
                                  } catch (_) {}
                                }
                                await handleCopyLink(post._id);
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
                    <div className={styles.singleCard}>
                      <p
                        style={{
                          color: '#6b7280',
                          fontSize: '0.9rem',
                          margin: 0,
                        }}
                      >
                        No posts created by this user yet.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => router.back()}
                  className={styles.backBtn}
                >
                  Back
                </button>
              </div>
            </div>
          )}

          {/* Delete post confirmation modal */}
          {pendingDeletePostId && (
            <div
              className={styles.modalOverlay}
              onClick={() => !isDeletingPost && setPendingDeletePostId(null)}
            >
              <div
                className={styles.modalContent}
                style={{ maxWidth: '400px' }}
                onClick={(e) => e.stopPropagation()}
              >
                <h3 style={{ margin: 0 }}>Delete post?</h3>
                <p
                  style={{
                    margin: 0,
                    color: '#4b5563',
                    fontSize: '0.92rem',
                    lineHeight: 1.5,
                  }}
                >
                  Are you sure you want to permanently remove this post? This
                  action cannot be undone.
                </p>
                <div className={styles.modalActions}>
                  <button
                    type="button"
                    className={styles.cancelBtn}
                    disabled={isDeletingPost}
                    onClick={() => setPendingDeletePostId(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isDeletingPost}
                    onClick={handleConfirmDeletePost}
                    style={{
                      background: '#dc2626',
                      border: 'none',
                      color: '#fff',
                      padding: '0.55rem 1.3rem',
                      borderRadius: '8px',
                      fontWeight: 600,
                      cursor: isDeletingPost ? 'not-allowed' : 'pointer',
                      opacity: isDeletingPost ? 0.7 : 1,
                    }}
                  >
                    {isDeletingPost ? 'Deleting...' : 'Delete'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Full-screen photo lightbox with prev/next navigation */}
          {activeLightboxUrl && (
            <div
              onClick={() => setLightbox(null)}
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(17, 24, 39, 0.92)',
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
                  color: '#e5e7eb',
                  fontSize: '0.9rem',
                  fontWeight: 600,
                }}
              >
                {safeLightboxIndex + 1} / {lightboxUrls.length}
              </div>
            </div>
          )}

          {/* Comments drawer/modal */}
          {Boolean(postsState.postId) && (
            <div
              onClick={() => {
                if (!isSubmittingComment) {
                  setCommentError('');
                  dispatch(resetpostId());
                }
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
                    onClick={() => {
                      setCommentError('');
                      dispatch(resetpostId());
                    }}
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
                    onChange={(e) => {
                      setCommentText(e.target.value);
                      if (commentError) setCommentError('');
                    }}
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

                {commentError && (
                  <p
                    role="alert"
                    style={{
                      color: '#dc2626',
                      fontSize: '0.82rem',
                      margin: '0.35rem 0 0',
                    }}
                  >
                    {commentError}
                  </p>
                )}

                <div className={styles.commentsList}>
                  {commentsList.length > 0 ? (
                    commentsList.map((comm, idx) => {
                      const rawPic =
                        comm.userId?.profilepicture ||
                        comm.userId?.profilePicture;
                      const commAvatar = buildAssetUrl(rawPic, DEFAULT_AVATAR);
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
                                  style={{
                                    color: '#6b7280',
                                    fontSize: '0.75rem',
                                  }}
                                >
                                  {`· ${commentTimeLabel}`}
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