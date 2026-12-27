import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/router'
import { useDispatch, useSelector } from 'react-redux'
import * as postActions from '@/config/redux/action/postAction'
import {
  getAllposts,
  createPost,
  deletePost,
  incrementLikes,
  getAllComments,
  postComment,
} from '@/config/redux/action/postAction'
import { resetpostId } from '@/config/redux/reducer/postReducer'
import {
  getAboutUser,
  getAllUsers,
  sendVerificationEmail,
} from '@/config/redux/action/authAction'
import { BASE_URL } from '@/config'
import UserLayout from '@/layout/UserLayout'
import DashboardLayout from '@/layout/DashboardLayout'
import styles from './index.module.css'

const MAX_PHOTOS = 8

const DEFAULT_AVATAR =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Ccircle cx='32' cy='32' r='32' fill='%23e2e8f0'/%3E%3Ccircle cx='32' cy='24' r='11' fill='%2394a3b8'/%3E%3Cpath d='M12 55c3.5-10 11.5-15 20-15s16.5 5 20 15' fill='%2394a3b8'/%3E%3C/svg%3E"

// Normalize relative/Windows upload paths to API URLs while preserving remote/data URIs
function resolveMediaUrl(value, fallback = DEFAULT_AVATAR) {
  if (!value) return fallback
  const raw =
    typeof value === 'string'
      ? value.trim()
      : String(value?.url || value?.path || value?.filename || '').trim()
  if (!raw) return fallback
  if (/^https?:\/\//i.test(raw) || raw.startsWith('data:image/')) return raw

  const base = String(BASE_URL || 'http://localhost:9090').replace(/\/+$/, '')
  const clean = raw.replace(/\\/g, '/').replace(/^\/+/, '')

  if (clean.startsWith('uploads/')) {
    return `${base}/${encodeURI(clean)}`
  }
  return `${base}/uploads/${encodeURI(clean)}`
}

function resolveAvatarUrl(userObj) {
  const raw =
    userObj?.profilepicture ??
    userObj?.profilePicture ??
    userObj?.userId?.profilepicture ??
    userObj?.userId?.profilePicture ??
    ''

  const trimmed = typeof raw === 'string' ? raw.trim() : ''
  if (!trimmed || trimmed === 'default.jpg' || trimmed === 'uploads/default.jpg') {
    return DEFAULT_AVATAR
  }
  return resolveMediaUrl(trimmed, DEFAULT_AVATAR)
}

// Merge legacy/array media fields and deduplicate by path/filename
function extractPostMedia(post) {
  const candidates = [
    post?.mediaList,
    post?.mediaFiles,
    post?.images,
    post?.photos,
    post?.media,
  ]

  const collected = []
  for (const entry of candidates) {
    if (!entry) continue
    if (Array.isArray(entry)) {
      for (const item of entry) {
        if (item) collected.push(item)
      }
    } else {
      collected.push(entry)
    }
  }

  const seen = new Set()
  const unique = []
  for (const item of collected) {
    const key =
      typeof item === 'string'
        ? item.trim()
        : String(item?.filename || item?.url || item?.path || JSON.stringify(item))
    if (!key || seen.has(key)) continue
    seen.add(key)
    unique.push(item)
  }
  return unique
}

function formatPostTime(dateValue) {
  if (!dateValue) return ''
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return ''

  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000)
  if (diffSec < 60) return 'Just now'

  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m`

  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h`

  const diffDays = Math.floor(diffHr / 24)
  if (diffDays < 7) return `${diffDays}d`

  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  })
}

export default function Dashboard() {
  const router = useRouter()
  const dispatch = useDispatch()
  const authState = useSelector((state) => state.auth)
  const postsState = useSelector((state) => state.post)

  const [authChecked, setAuthChecked] = useState(false)
  const [postContent, setPostContent] = useState('')
  const [selectedFiles, setSelectedFiles] = useState([])
  const [filePreviews, setFilePreviews] = useState([])
  const [commentText, setCommentText] = useState('')
  const [replyTarget, setReplyTarget] = useState(null)
  const [replyText, setReplyText] = useState('')
  const [brokenMediaKeys, setBrokenMediaKeys] = useState({})
  const [lightbox, setLightbox] = useState(null)

  const [openMenuPostId, setOpenMenuPostId] = useState(null)
  const [copiedPostId, setCopiedPostId] = useState(null)
  const [deleteTargetPost, setDeleteTargetPost] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [editingPost, setEditingPost] = useState(null)
  const [editBody, setEditBody] = useState('')
  const [isSavingEdit, setIsSavingEdit] = useState(false)
  const [localEditedBodies, setLocalEditedBodies] = useState({})
  const [actionError, setActionError] = useState('')
  const [needsEmailVerification, setNeedsEmailVerification] = useState(false)
  const [isLikingPostId, setIsLikingPostId] = useState(null)
  const [isLoadingCommentsPostId, setIsLoadingCommentsPostId] = useState(null)
  const [isSubmittingComment, setIsSubmittingComment] = useState(false)

  // Refs guard one-time feed bootstrap and deep-linked post focus
  const loadedRef = useRef(false)
  const handledPostIdRef = useRef('')
  const postRefs = useRef({})
  const replyInputRef = useRef(null)
  const fileInputRef = useRef(null)

  const targetPostId = router.query.postId ? String(router.query.postId) : ''
  const openComments = router.query.openComments === '1'

  // Revoke object URLs on cleanup to avoid memory leaks during multi-photo selection
  useEffect(() => {
    if (!selectedFiles.length) {
      setFilePreviews([])
      return
    }
    const urls = selectedFiles.map((file) => URL.createObjectURL(file))
    setFilePreviews(urls)
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [selectedFiles])

  const handleSelectFiles = (e) => {
    const incoming = Array.from(e.target.files || [])
    if (!incoming.length) return

    setSelectedFiles((prev) => {
      const merged = [...prev, ...incoming]
      return merged.slice(0, MAX_PHOTOS)
    })

    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleRemoveSelectedFile = (indexToRemove) => {
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== indexToRemove))
  }

  const handleClearFiles = () => {
    setSelectedFiles([])
    setFilePreviews([])
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  // Bootstrap feed, directory, and session profile once; redirect to /login on 401
  useEffect(() => {
    if (loadedRef.current) return
    loadedRef.current = true

    let active = true

    async function loadDashboard() {
      dispatch(getAllposts())
      if (!authState.all_profiles_fetched) {
        dispatch(getAllUsers())
      }

      const result = await dispatch(getAboutUser())
      if (!active) return

      if (getAboutUser.rejected.match(result)) {
        const status =
          result.payload?.status ??
          result.payload?.statusCode ??
          result.error?.status
        if (status === 401 && router.pathname !== '/login') {
          router.replace('/login')
          return
        }
      }

      setAuthChecked(true)
    }

    loadDashboard()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch])

  // Deep-link support: scroll to ?postId=, optionally open comments, then clear query params
  useEffect(() => {
    if (!router.isReady || !targetPostId || !postsState.posts?.length) return
    if (handledPostIdRef.current === targetPostId) return

    const exists = postsState.posts.some((p) => String(p._id) === targetPostId)
    if (!exists) return

    handledPostIdRef.current = targetPostId

    if (openComments) {
      dispatch(getAllComments({ post_id: targetPostId }))
    }

    const scrollTimer = setTimeout(() => {
      const el = postRefs.current[targetPostId]
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }, 150)

    const cleanUrlTimer = setTimeout(() => {
      const nextQuery = { ...router.query }
      delete nextQuery.postId
      delete nextQuery.openComments
      router.replace(
        { pathname: router.pathname, query: nextQuery },
        undefined,
        { shallow: true }
      )
    }, 1800)

    return () => {
      clearTimeout(scrollTimer)
      clearTimeout(cleanUrlTimer)
    }
  }, [router.isReady, targetPostId, openComments, postsState.posts, dispatch, router])

  useEffect(() => {
    if (replyTarget && replyInputRef.current) {
      replyInputRef.current.focus()
    }
  }, [replyTarget])

  // Dismiss post overflow menus on outside click or Escape
  useEffect(() => {
    if (!openMenuPostId) return
    const onDocClick = (e) => {
      if (!e.target.closest('[data-post-menu-root="true"]')) {
        setOpenMenuPostId(null)
      }
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpenMenuPostId(null)
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [openMenuPostId])

  const closeCommentsModal = () => {
    setCommentText('')
    setReplyTarget(null)
    setReplyText('')
    dispatch(resetpostId())
  }

  // Unified Escape & ArrowLeft/ArrowRight navigation across open overlays
  useEffect(() => {
    const hasOpenModal =
      Boolean(lightbox) ||
      Boolean(deleteTargetPost) ||
      Boolean(editingPost) ||
      postsState.postId !== ''

    if (!hasOpenModal) return

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (lightbox) {
          setLightbox(null)
          return
        }
        if (deleteTargetPost && !isDeleting) {
          setDeleteTargetPost(null)
          return
        }
        if (editingPost && !isSavingEdit) {
          setEditingPost(null)
          setEditBody('')
          return
        }
        if (postsState.postId !== '') {
          closeCommentsModal()
        }
        return
      }

      if (lightbox && lightbox.urls.length > 1) {
        if (e.key === 'ArrowRight') {
          setLightbox((prev) =>
            prev ? { ...prev, index: (prev.index + 1) % prev.urls.length } : null
          )
        }
        if (e.key === 'ArrowLeft') {
          setLightbox((prev) =>
            prev
              ? { ...prev, index: (prev.index - 1 + prev.urls.length) % prev.urls.length }
              : null
          )
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lightbox, deleteTargetPost, isDeleting, editingPost, isSavingEdit, postsState.postId])

  const handleOpenProfile = (user) => {
    const username = user?.username?.trim()
    const userId = user?._id || user?.id

    if (username) {
      router.push(`/view_profile/${username}`)
    } else if (userId) {
      router.push(`/view_profile/${userId}`)
    }
  }

  const handleUpload = async () => {
    if ((!postContent.trim() && !selectedFiles.length) || postsState.isSubmitting) return
    setActionError('')
    setNeedsEmailVerification(false)

    const res = await dispatch(
      createPost({
        file: selectedFiles[0] || null,
        files: selectedFiles,
        body: postContent,
      })
    )

    if (createPost.rejected.match(res)) {
      const code = res.payload?.code
      setActionError(res.payload?.message || 'Could not publish post.')
      if (code === 'EMAIL_NOT_VERIFIED') {
        setNeedsEmailVerification(true)
      }
      return
    }

    setPostContent('')
    handleClearFiles()
  }

  const handleDeletePost = async (postId) => {
    const res = await dispatch(deletePost({ post_id: postId }))
    if (deletePost.rejected.match(res)) {
      setActionError(res.payload?.message || 'Could not delete post.')
      return false
    }
    return true
  }

  const handleConfirmDeletePost = async () => {
    if (!deleteTargetPost?._id || isDeleting) return
    setIsDeleting(true)
    try {
      const ok = await handleDeletePost(deleteTargetPost._id)
      if (ok) setDeleteTargetPost(null)
    } finally {
      setIsDeleting(false)
    }
  }

  const handleCopyPostLink = async (post) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const postUrl = `${origin}/dashboard?postId=${post._id}`
    try {
      await navigator.clipboard.writeText(postUrl)
      setCopiedPostId(post._id)
      setTimeout(() => {
        setCopiedPostId((prev) => (prev === post._id ? null : prev))
      }, 1800)
    } catch {
      // Clipboard blocked in current context
    }
    setOpenMenuPostId(null)
  }

  const handleSaveEditedPost = async () => {
    if (!editingPost?._id || isSavingEdit) return
    const trimmed = editBody.trim()
    if (!trimmed) return

    setIsSavingEdit(true)
    setActionError('')
    try {
      if (typeof postActions.updatePost === 'function') {
        const res = await dispatch(
          postActions.updatePost({ post_id: editingPost._id, body: trimmed })
        )
        if (postActions.updatePost.rejected?.match(res)) {
          setActionError(res.payload?.message || 'Could not update post.')
          return
        }
      } else {
        setLocalEditedBodies((prev) => ({ ...prev, [editingPost._id]: trimmed }))
      }
      setEditingPost(null)
      setEditBody('')
    } finally {
      setIsSavingEdit(false)
    }
  }

  const handleToggleLike = async (postId) => {
    if (!postId || isLikingPostId) return
    setIsLikingPostId(postId)
    try {
      const res = await dispatch(incrementLikes({ post_id: postId }))
      if (incrementLikes.rejected.match(res)) {
        setActionError(res.payload?.message || 'Could not update like.')
      }
    } finally {
      setIsLikingPostId(null)
    }
  }

  const handleOpenComments = async (postId) => {
    if (!postId || isLoadingCommentsPostId) return
    setIsLoadingCommentsPostId(postId)
    try {
      await dispatch(getAllComments({ post_id: postId }))
    } finally {
      setIsLoadingCommentsPostId(null)
    }
  }

  const handleAddComment = async () => {
    if (!commentText.trim() || !postsState.postId || isSubmittingComment) return
    setIsSubmittingComment(true)
    setActionError('')
    try {
      const res = await dispatch(
        postComment({ post_id: postsState.postId, commentBody: commentText })
      )
      if (postComment.rejected.match(res)) {
        setActionError(res.payload?.message || 'Could not add comment.')
        return
      }
      setCommentText('')
      dispatch(getAllComments({ post_id: postsState.postId }))
    } finally {
      setIsSubmittingComment(false)
    }
  }

  const handleAddReply = async () => {
    if (
      !replyText.trim() ||
      !postsState.postId ||
      !replyTarget?.commentId ||
      isSubmittingComment
    ) {
      return
    }
    setIsSubmittingComment(true)
    setActionError('')
    try {
      const res = await dispatch(
        postComment({
          post_id: postsState.postId,
          commentBody: replyText.trim(),
          parentCommentId: replyTarget.commentId,
        })
      )
      if (postComment.rejected.match(res)) {
        setActionError(res.payload?.message || 'Could not post reply.')
        return
      }
      setReplyText('')
      setReplyTarget(null)
      dispatch(getAllComments({ post_id: postsState.postId }))
    } finally {
      setIsSubmittingComment(false)
    }
  }

  // Group comments into top-level threads and nested replies
  const { topLevelComments, repliesByParent, orphanReplies } = useMemo(() => {
    const list = Array.isArray(postsState.comments) ? postsState.comments : []
    const idSet = new Set(list.map((c) => String(c._id)))
    const topLevel = []
    const repliesMap = {}
    const orphans = []

    for (const comm of list) {
      const parentId = comm?.parentCommentId ? String(comm.parentCommentId) : ''
      if (!parentId) {
        topLevel.push(comm)
      } else if (idSet.has(parentId)) {
        if (!repliesMap[parentId]) repliesMap[parentId] = []
        repliesMap[parentId].push(comm)
      } else {
        orphans.push(comm)
      }
    }

    return {
      topLevelComments: topLevel,
      repliesByParent: repliesMap,
      orphanReplies: orphans,
    }
  }, [postsState.comments])

  const renderCommentItem = (comm, isReply = false) => {
    const commenter = comm.userId || {}
    const commenterName = commenter.name || 'User'
    const commenterHeadline =
      comm.userProfile?.currentPost ||
      comm.userProfile?.headline ||
      commenter.currentPost ||
      commenter.headline ||
      ''
    const commentTimeLabel = formatPostTime(comm.createdAt)
    const commentTimeTitle = comm.createdAt
      ? new Date(comm.createdAt).toLocaleString('en-IN')
      : ''
    const isSelectedForReply =
      replyTarget && String(replyTarget.commentId) === String(comm._id)

    return (
      <div
        key={comm._id}
        className={styles.singleCommentItem}
        style={
          isReply
            ? {
                marginLeft: '36px',
                paddingLeft: '12px',
                borderLeft: '2px solid #cbd5e1',
              }
            : undefined
        }
      >
        <img
          src={resolveAvatarUrl(commenter)}
          alt={commenterName}
          className={styles.commentUserAvatar}
          onClick={() => handleOpenProfile(commenter)}
          onError={(e) => {
            e.currentTarget.onerror = null
            e.currentTarget.src = DEFAULT_AVATAR
          }}
          style={{ cursor: 'pointer' }}
        />
        <div className={styles.commentContentBubble} style={{ flex: 1, minWidth: 0 }}>
          <div
            className={styles.commentUserInfo}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: '1px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => handleOpenProfile(commenter)}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  margin: 0,
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  color: '#0f172a',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                {commenterName}
              </button>
              {commentTimeLabel && (
                <span
                  title={commentTimeTitle}
                  style={{ color: '#6b7280', fontSize: '0.75rem' }}
                >
                  - {commentTimeLabel}
                </span>
              )}
            </div>
            {commenterHeadline && (
              <span
                className={styles.commentUserHandle}
                style={{
                  fontSize: '0.75rem',
                  color: '#6b7280',
                  maxWidth: '100%',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
                title={commenterHeadline}
              >
                {commenterHeadline}
              </span>
            )}
          </div>

          <p className={styles.commentBodyText} style={{ marginTop: '0.35rem' }}>
            {comm.comment || comm.body}
          </p>

          <div style={{ marginTop: '0.35rem' }}>
            <button
              type="button"
              onClick={() => {
                if (isSelectedForReply) {
                  setReplyTarget(null)
                  setReplyText('')
                } else {
                  setReplyTarget({ commentId: comm._id, name: commenterName })
                  setReplyText('')
                }
              }}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                fontSize: '0.78rem',
                fontWeight: 600,
                color: isSelectedForReply ? '#0a66c2' : '#475569',
                cursor: 'pointer',
              }}
            >
              Reply
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Adaptive photo grid (1, 2, 3, or 4+ with +N overflow tile) and broken-image filtering
  const renderPostMediaCollage = (post) => {
    const rawMedia = extractPostMedia(post)
    const validMedia = rawMedia
      .map((item, i) => {
        const rawKey =
          typeof item === 'string'
            ? item.trim()
            : String(item?.filename || item?.url || item?.path || i)
        const key = `${post._id}-${rawKey}`
        const url = resolveMediaUrl(item, '')
        return { key, url }
      })
      .filter((m) => m.url && !brokenMediaKeys[m.key])

    if (!validMedia.length) return null

    const urls = validMedia.map((m) => m.url)
    const count = validMedia.length

    const markBroken = (key) => {
      setBrokenMediaKeys((prev) => ({ ...prev, [key]: true }))
    }

    const tileImgStyle = {
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      display: 'block',
      cursor: 'pointer',
    }

    if (count === 1) {
      return (
        <div className={styles.singleCard__image}>
          <img
            src={validMedia[0].url}
            alt="post-media"
            style={{ cursor: 'pointer' }}
            onClick={() => setLightbox({ urls, index: 0 })}
            onError={() => markBroken(validMedia[0].key)}
          />
        </div>
      )
    }

    if (count === 2) {
      return (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '3px',
            marginTop: '0.65rem',
            borderRadius: '10px',
            overflow: 'hidden',
            height: '320px',
            background: '#0f172a',
          }}
        >
          {validMedia.map((m, idx) => (
            <img
              key={m.key}
              src={m.url}
              alt={`post-media-${idx + 1}`}
              style={tileImgStyle}
              onClick={() => setLightbox({ urls, index: idx })}
              onError={() => markBroken(m.key)}
            />
          ))}
        </div>
      )
    }

    if (count === 3) {
      return (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gridTemplateRows: '280px 135px',
            gap: '3px',
            marginTop: '0.65rem',
            borderRadius: '10px',
            overflow: 'hidden',
            background: '#0f172a',
          }}
        >
          <img
            src={validMedia[0].url}
            alt="post-media-1"
            style={{ ...tileImgStyle, gridColumn: '1 / -1' }}
            onClick={() => setLightbox({ urls, index: 0 })}
            onError={() => markBroken(validMedia[0].key)}
          />
          {validMedia.slice(1, 3).map((m, idx) => (
            <img
              key={m.key}
              src={m.url}
              alt={`post-media-${idx + 2}`}
              style={tileImgStyle}
              onClick={() => setLightbox({ urls, index: idx + 1 })}
              onError={() => markBroken(m.key)}
            />
          ))}
        </div>
      )
    }

    const extraCount = count - 4
    const bottomThree = validMedia.slice(1, 4)

    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gridTemplateRows: '290px 122px',
          gap: '3px',
          marginTop: '0.65rem',
          borderRadius: '10px',
          overflow: 'hidden',
          background: '#0f172a',
        }}
      >
        <img
          src={validMedia[0].url}
          alt="post-media-1"
          style={{ ...tileImgStyle, gridColumn: '1 / -1' }}
          onClick={() => setLightbox({ urls, index: 0 })}
          onError={() => markBroken(validMedia[0].key)}
        />

        {bottomThree.map((m, idx) => {
          const realIndex = idx + 1
          const isLastTile = idx === 2 && extraCount > 0

          return (
            <div
              key={m.key}
              style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}
              onClick={() => setLightbox({ urls, index: realIndex })}
            >
              <img
                src={m.url}
                alt={`post-media-${realIndex + 1}`}
                style={tileImgStyle}
                onError={() => markBroken(m.key)}
              />
              {isLastTile && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'rgba(15, 23, 42, 0.62)',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.75rem',
                    fontWeight: 600,
                    letterSpacing: '-0.02em',
                    pointerEvents: 'none',
                  }}
                >
                  +{extraCount}
                </div>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  const currentUser =
    authState.user?.profile || authState.user || authState.profile

  if (currentUser) {
    const userAvatar = resolveAvatarUrl(currentUser)
    const currentLoggedInId =
      currentUser?.userId?._id || currentUser?._id || currentUser?.userId

    return (
      <UserLayout>
        <DashboardLayout>
          {actionError && (
            <div
              role="alert"
              style={{
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                borderRadius: '10px',
                padding: '10px 14px',
                marginBottom: '12px',
                fontSize: '0.88rem',
                fontWeight: 600,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span>{actionError}</span>
                {needsEmailVerification && (
                  <button
                    type="button"
                    disabled={authState.verificationLoading}
                    onClick={() => dispatch(sendVerificationEmail())}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '6px',
                      border: '1px solid #dc2626',
                      background: '#fff',
                      color: '#b91c1c',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {authState.verificationLoading ? 'Sending...' : 'Resend verification email'}
                  </button>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => {
                  setActionError('')
                  setNeedsEmailVerification(false)
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#b91c1c',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
          )}

          <div className={styles.scrollComponent}>
            {/* Composer: supports text and up to 8 photo attachments */}
            <div
              className={styles.createPostContainer}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                background: '#fff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '16px',
              }}
            >
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                <img
                  className={styles.userprofile}
                  src={userAvatar}
                  alt="profile"
                  onError={(e) => {
                    e.currentTarget.onerror = null
                    e.currentTarget.src = DEFAULT_AVATAR
                  }}
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '50%',
                    objectFit: 'cover',
                    flexShrink: 0,
                  }}
                />

                <textarea
                  onChange={(e) => setPostContent(e.target.value)}
                  value={postContent}
                  placeholder="What's in your mind ?"
                  className={styles.textArea}
                  rows={filePreviews.length ? 2 : 3}
                  style={{
                    width: '100%',
                    resize: 'none',
                    border: '1px solid #e2e8f0',
                    borderRadius: '10px',
                    padding: '10px 12px',
                    fontSize: '0.95rem',
                    outline: 'none',
                  }}
                />
              </div>

              {filePreviews.length > 0 && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
                    gap: '8px',
                    padding: '8px',
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                  }}
                >
                  {filePreviews.map((src, idx) => (
                    <div
                      key={`${src}-${idx}`}
                      style={{
                        position: 'relative',
                        borderRadius: '8px',
                        overflow: 'hidden',
                        height: '105px',
                        border: '1px solid #cbd5e1',
                      }}
                    >
                      <img
                        src={src}
                        alt={`Selected preview ${idx + 1}`}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          display: 'block',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveSelectedFile(idx)}
                        aria-label={`Remove image ${idx + 1}`}
                        style={{
                          position: 'absolute',
                          top: '6px',
                          right: '6px',
                          width: '24px',
                          height: '24px',
                          borderRadius: '50%',
                          border: 'none',
                          background: 'rgba(15, 23, 42, 0.78)',
                          color: '#fff',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  borderTop: '1px solid #f1f5f9',
                  paddingTop: '10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <label
                    htmlFor="fileUpload"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      cursor: 'pointer',
                      color: '#0a66c2',
                      fontWeight: 600,
                      fontSize: '0.9rem',
                      padding: '6px 12px',
                      borderRadius: '8px',
                      background: '#f0f7ff',
                    }}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth={1.5}
                      stroke="currentColor"
                      width="20"
                      height="20"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z"
                      />
                    </svg>
                    <span>
                      {selectedFiles.length
                        ? `Add Photos (${selectedFiles.length}/${MAX_PHOTOS})`
                        : 'Photos'}
                    </span>
                  </label>

                  {selectedFiles.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearFiles}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#64748b',
                        fontSize: '0.82rem',
                        cursor: 'pointer',
                        fontWeight: 600,
                      }}
                    >
                      Clear all
                    </button>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  onChange={handleSelectFiles}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  id="fileUpload"
                />

                {(postContent.trim().length > 0 || selectedFiles.length > 0) && (
                  <button
                    type="button"
                    disabled={postsState.isSubmitting}
                    onClick={handleUpload}
                    className={styles.uploadButton}
                    style={{
                      background: '#0a66c2',
                      color: '#fff',
                      border: 'none',
                      padding: '8px 20px',
                      borderRadius: '20px',
                      fontWeight: 600,
                      cursor: postsState.isSubmitting ? 'not-allowed' : 'pointer',
                      opacity: postsState.isSubmitting ? 0.65 : 1,
                    }}
                  >
                    {postsState.isSubmitting ? 'Posting...' : 'Post'}
                  </button>
                )}
              </div>
            </div>

            <div className={styles.postsContainer}>
              {postsState.posts?.map((post) => {
                const pic = resolveAvatarUrl(post.userId)
                const postOwnerId = post.userId?._id || post.userId
                const isOwner = Boolean(
                  postOwnerId &&
                    currentLoggedInId &&
                    String(postOwnerId) === String(currentLoggedInId)
                )
                const isHighlighted = targetPostId && String(post._id) === targetPostId
                const displayBody =
                  localEditedBodies[post._id] !== undefined
                    ? localEditedBodies[post._id]
                    : post.body

                const isLikedByMe =
                  Array.isArray(post.likes) &&
                  post.likes.some((id) => String(id) === String(currentLoggedInId))

                const likesCount = Array.isArray(post.likes)
                  ? post.likes.length
                  : post.likes || 0

                const commentsCount =
                  typeof post.comments === 'number'
                    ? post.comments
                    : Array.isArray(post.comments)
                      ? post.comments.length
                      : 0

                const postTimeLabel = formatPostTime(post.createdAt)
                const postTimeTitle = post.createdAt
                  ? new Date(post.createdAt).toLocaleString('en-IN')
                  : ''

                return (
                  <div
                    key={post._id}
                    id={`post-${post._id}`}
                    ref={(node) => {
                      if (node) {
                        postRefs.current[String(post._id)] = node
                      }
                    }}
                    className={styles.singleCard}
                    style={
                      isHighlighted
                        ? {
                            outline: '2px solid #0a66c2',
                            boxShadow: '0 0 0 4px rgba(10, 102, 194, 0.12)',
                          }
                        : undefined
                    }
                  >
                    <div className={styles.singleCard__profileContainer}>
                      <img
                        className={styles.userProfile}
                        src={pic}
                        alt="profile"
                        onClick={() => handleOpenProfile(post.userId)}
                        onError={(e) => {
                          e.currentTarget.onerror = null
                          e.currentTarget.src = DEFAULT_AVATAR
                        }}
                        style={{ cursor: 'pointer' }}
                      />

                      <div style={{ width: '100%' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <p
                              style={{ fontWeight: 'bold', margin: 0, cursor: 'pointer' }}
                              onClick={() => handleOpenProfile(post.userId)}
                            >
                              {post.userId?.name}
                            </p>
                            {postTimeLabel && (
                              <span
                                title={postTimeTitle}
                                style={{ color: '#6b7280', fontSize: '0.8rem' }}
                              >
                                - {postTimeLabel}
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
                                e.stopPropagation()
                                setOpenMenuPostId((prev) =>
                                  prev === post._id ? null : post._id
                                )
                              }}
                              style={{
                                width: '32px',
                                height: '32px',
                                borderRadius: '50%',
                                border: 'none',
                                background:
                                  openMenuPostId === post._id ? '#f1f5f9' : 'transparent',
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

                                {isOwner && (
                                  <>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuPostId(null)
                                        setEditingPost(post)
                                        setEditBody(displayBody || '')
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
                                        setOpenMenuPostId(null)
                                        setDeleteTargetPost(post)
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

                        <p style={{ color: '#4b5563', margin: '2px 0 0 0', fontSize: '0.85rem', fontWeight: '400' }}>
                          {post.userProfile?.currentPost ||
                            post.userProfile?.bio ||
                            post.userProfile?.headline ||
                            post.userId?.currentPost ||
                            post.userId?.bio ||
                            post.userId?.headline ||
                            ''}
                        </p>
                        <p style={{ paddingTop: '0.8rem', margin: 0 }}>{displayBody}</p>
                      </div>
                    </div>

                    {renderPostMediaCollage(post)}

                    <div className={styles.optionsContainer}>
                      <button
                        type="button"
                        disabled={isLikingPostId === post._id}
                        onClick={() => handleToggleLike(post._id)}
                        className={styles.singleoption__optioncontainer}
                        style={{ background: 'none', border: 'none' }}
                      >
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          fill={isLikedByMe ? 'currentColor' : 'none'}
                          viewBox="0 0 24 24"
                          strokeWidth={1.5}
                          stroke="currentColor"
                          style={{ color: isLikedByMe ? '#0a66c2' : 'inherit' }}
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6.633 10.25c.806 0 1.533-.446 2.031-1.08a9.041 9.041 0 0 1 2.861-2.4c.723-.384 1.35-.956 1.653-1.715a4.498 4.498 0 0 0 .322-1.672V2.75a.75.75 0 0 1 .75-.75 2.25 2.25 0 0 1 2.25 2.25c0 1.152-.26 2.243-.723 3.218-.266.558.107 1.282.725 1.282m0 0h3.126c1.026 0 1.945.694 2.054 1.715.045.422.068.85.068 1.285a11.95 11.95 0 0 1-2.649 7.521c-.388.482-.987.729-1.605.729H13.48c-.483 0-.964-.078-1.423-.23l-3.114-1.04a4.501 4.501 0 0 0-1.423-.23H5.904m10.598-9.75H14.25M5.904 18.5c.083.205.173.405.27.602.197.4-.078.898-.523.898h-.908c-.889 0-1.713-.518-1.972-1.368a12 12 0 0 1-.521-3.507c0-1.553.295-3.036.831-4.398C3.387 9.953 4.167 9.5 5 9.5h1.053c.472 0 .745.556.5.96a8.958 8.958 0 0 0-1.302 4.665c0 1.194.232 2.333.654 3.375Z" />
                        </svg>
                        <p>{likesCount}</p>
                      </button>

                      <button
                        type="button"
                        disabled={isLoadingCommentsPostId === post._id}
                        onClick={() => handleOpenComments(post._id)}
                        className={styles.singleoption__optioncontainer}
                        style={{ background: 'none', border: 'none' }}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 20.25c4.97 0 9-3.694 9-8.25s-4.03-8.25-9-8.25S3 7.444 3 12c0 2.104.859 4.023 2.273 5.48.432.447.74 1.04.586 1.641a4.483 4.483 0 0 1-.923 1.785A5.969 5.969 0 0 0 6 21c1.282 0 2.47-.402 3.445-1.087.81.22 1.668.337 2.555.337Z" />
                        </svg>
                        <p>{commentsCount}</p>
                      </button>

                      <button
                        type="button"
                        aria-label="Share post"
                        onClick={async () => {
                          const origin =
                            typeof window !== 'undefined' ? window.location.origin : ''
                          const postUrl = `${origin}/dashboard?postId=${post._id}`
                          if (typeof navigator !== 'undefined' && navigator.share) {
                            try {
                              await navigator.share({
                                title: 'CareerLoop Post',
                                text: displayBody,
                                url: postUrl,
                              })
                            } catch (_) {}
                          } else {
                            try {
                              await navigator.clipboard.writeText(postUrl)
                              setCopiedPostId(post._id)
                              setTimeout(() => {
                                setCopiedPostId((prev) =>
                                  prev === post._id ? null : prev
                                )
                              }, 1800)
                            } catch (_) {}
                          }
                        }}
                        className={styles.singleoption__optioncontainer}
                        style={{ background: 'none', border: 'none' }}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M7.217 10.907a2.25 2.25 0 1 0 0 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186 9.566-5.314m-9.566 7.5 9.566 5.314m0 0a2.25 2.25 0 1 0 3.935 2.186 2.25 2.25 0 0 0-3.935-2.186Zm0-12.814a2.25 2.25 0 1 0 3.933-2.185 2.25 2.25 0 0 0-3.933 2.185Z" />
                        </svg>
                        {copiedPostId === post._id && (
                          <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                            Copied
                          </span>
                        )}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {editingPost && (
            <div
              onClick={() => {
                if (!isSavingEdit) {
                  setEditingPost(null)
                  setEditBody('')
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
                      setEditingPost(null)
                      setEditBody('')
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

          {deleteTargetPost && (
            <div
              onClick={() => {
                if (!isDeleting) setDeleteTargetPost(null)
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

          {lightbox && (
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

              {lightbox.urls.length > 1 && (
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={(e) => {
                    e.stopPropagation()
                    setLightbox((prev) => ({
                      ...prev,
                      index: (prev.index - 1 + prev.urls.length) % prev.urls.length,
                    }))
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
                src={lightbox.urls[lightbox.index]}
                alt={`Photo ${lightbox.index + 1}`}
                onClick={(e) => e.stopPropagation()}
                style={{
                  maxWidth: '90vw',
                  maxHeight: '86vh',
                  objectFit: 'contain',
                  borderRadius: '8px',
                }}
              />

              {lightbox.urls.length > 1 && (
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={(e) => {
                    e.stopPropagation()
                    setLightbox((prev) => ({
                      ...prev,
                      index: (prev.index + 1) % prev.urls.length,
                    }))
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
                {lightbox.index + 1} / {lightbox.urls.length}
              </div>
            </div>
          )}

          {postsState.postId !== '' && (
            <div onClick={closeCommentsModal} className={styles.commentsContainer}>
              <div
                onClick={(e) => e.stopPropagation()}
                className={styles.allCommentsContainer}
              >
                <div className={styles.commentsHeader}>
                  <h3>Comments</h3>
                  <button
                    type="button"
                    aria-label="Close comments"
                    onClick={closeCommentsModal}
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
                      if (e.key === 'Enter') handleAddComment()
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

                {replyTarget && (
                  <div
                    style={{
                      backgroundColor: '#f0f7ff',
                      border: '1px solid #bfdbfe',
                      borderRadius: '10px',
                      padding: '0.55rem 0.7rem',
                      marginBottom: '0.75rem',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: '0.4rem',
                        fontSize: '0.8rem',
                        color: '#1e40af',
                        fontWeight: 600,
                      }}
                    >
                      <span>Replying to {replyTarget.name}</span>
                      <button
                        type="button"
                        aria-label="Cancel reply"
                        onClick={() => {
                          setReplyTarget(null)
                          setReplyText('')
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#1e40af',
                          cursor: 'pointer',
                          fontWeight: 700,
                          padding: 0,
                        }}
                      >
                        ✕
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                      <input
                        ref={replyInputRef}
                        type="text"
                        placeholder={`Write a reply to ${replyTarget.name}...`}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAddReply()
                        }}
                        className={styles.commentInputField}
                        style={{ padding: '0.45rem 0.7rem', fontSize: '0.85rem' }}
                      />
                      <button
                        type="button"
                        disabled={isSubmittingComment}
                        onClick={handleAddReply}
                        className={styles.commentSubmitBtn}
                        style={{ padding: '0.45rem 0.85rem', fontSize: '0.85rem' }}
                      >
                        {isSubmittingComment ? 'Replying...' : 'Reply'}
                      </button>
                    </div>
                  </div>
                )}

                <div className={styles.commentsList}>
                  {topLevelComments.length > 0 || orphanReplies.length > 0 ? (
                    <>
                      {topLevelComments.map((comm) => (
                        <React.Fragment key={comm._id}>
                          {renderCommentItem(comm, false)}
                          {(repliesByParent[String(comm._id)] || []).map((reply) =>
                            renderCommentItem(reply, true)
                          )}
                        </React.Fragment>
                      ))}
                      {orphanReplies.map((comm) => renderCommentItem(comm, true))}
                    </>
                  ) : (
                    <p className={styles.noCommentsText}>No comments yet. Be the first to comment!</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </DashboardLayout>
      </UserLayout>
    )
  }

  return (
    <UserLayout>
      <DashboardLayout>
        <h2>{authChecked ? 'Redirecting...' : 'Loading...'}</h2>
      </DashboardLayout>
    </UserLayout>
  )
}