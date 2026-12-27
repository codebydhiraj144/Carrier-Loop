import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import { useDispatch, useSelector } from 'react-redux'
import {
  getMyConnectionRequests,
  acceptConnectionRequest,
  sendVerificationEmail,
} from '@/config/redux/action/authAction'
import { BASE_URL } from '@/config'
import UserLayout from '@/layout/UserLayout'
import DashboardLayout from '@/layout/DashboardLayout'
import styles from './index.module.css'

// Fallback SVG avatar shown when a user has no photo or their image fails to load
const DEFAULT_AVATAR =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Ccircle cx='32' cy='32' r='32' fill='%23e2e8f0'/%3E%3Ccircle cx='32' cy='24' r='11' fill='%2394a3b8'/%3E%3Cpath d='M12 55c3.5-10 11.5-15 20-15s16.5 5 20 15' fill='%2394a3b8'/%3E%3C/svg%3E"

// Turn a stored filename or relative path into a full backend image URL
function resolveAvatarUrl(value) {
  if (!value) return DEFAULT_AVATAR
  const raw = String(value).trim()
  if (!raw || raw === 'default.jpg' || raw === 'uploads/default.jpg') {
    return DEFAULT_AVATAR
  }
  if (/^https?:\/\//i.test(raw)) return raw

  const base = String(BASE_URL || 'http://localhost:9090').replace(/\/+$/, '')
  const clean = raw.replace(/\\/g, '/').replace(/^\/+/, '')

  if (clean.startsWith('uploads/')) {
    return `${base}/${encodeURI(clean)}`
  }
  return `${base}/uploads/${encodeURI(clean)}`
}

export default function MyConnectionPage() {
  const router = useRouter()
  const dispatch = useDispatch()
  const authState = useSelector((state) => state.auth)

  const [loadingRequests, setLoadingRequests] = useState(true)
  const [processingIds, setProcessingIds] = useState({})
  const [actionError, setActionError] = useState('')
  const [needsVerification, setNeedsVerification] = useState(false)

  // Load incoming connection requests when the page opens; redirect to login if unauthorized
  useEffect(() => {
    let active = true

    async function loadRequests() {
      setLoadingRequests(true)
      try {
        const result = await dispatch(getMyConnectionRequests())
        if (!active) return

        if (getMyConnectionRequests.rejected.match(result)) {
          const status =
            result.payload?.status ??
            result.payload?.statusCode ??
            result.error?.status
          if (status === 401) {
            router.replace('/login')
            return
          }
          setActionError(
            result.payload?.message || 'Failed to load connection requests.'
          )
        }
      } finally {
        if (active) setLoadingRequests(false)
      }
    }

    loadRequests()
    return () => {
      active = false
    }
  }, [dispatch, router])

  const handleOpenProfile = (requester) => {
    const username = requester?.username?.trim()
    const userId = requester?._id || requester?.id
    if (username) {
      router.push(`/view_profile/${username}`)
    } else if (userId) {
      router.push(`/view_profile/${userId}`)
    }
  }

  // Accept or ignore a request, and redirect to login if the session expired
  const handleAction = async (requestId, action_type) => {
    const idStr = String(requestId || '')
    if (!idStr || processingIds[idStr]) return

    setProcessingIds((prev) => ({ ...prev, [idStr]: true }))
    setActionError('')
    setNeedsVerification(false)

    try {
      const result = await dispatch(
        acceptConnectionRequest({
          requestId: idStr,
          action_type,
        })
      )

      if (acceptConnectionRequest.rejected.match(result)) {
        const status =
          result.payload?.status ??
          result.payload?.statusCode ??
          result.error?.status
        if (status === 401) {
          router.replace('/login')
          return
        }
        setActionError(
          result.payload?.message ||
            `Could not ${action_type} connection request.`
        )
        if (result.payload?.code === 'EMAIL_NOT_VERIFIED') {
          setNeedsVerification(true)
        }
      }
    } finally {
      setProcessingIds((prev) => {
        const next = { ...prev }
        delete next[idStr]
        return next
      })
    }
  }

  const pendingRequests = Array.isArray(authState.connectionRequest)
    ? authState.connectionRequest
    : []

  return (
    <UserLayout>
      <DashboardLayout>
        <div className={styles.container}>
          <h1 className={styles.pageTitle}>Connection Requests</h1>

          {actionError && (
            <div
              role="alert"
              style={{
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                borderRadius: '10px',
                padding: '10px 14px',
                marginBottom: '14px',
                fontSize: '0.88rem',
                fontWeight: 600,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  flexWrap: 'wrap',
                }}
              >
                <span>{actionError}</span>
                {needsVerification && (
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
                    {authState.verificationLoading
                      ? 'Sending...'
                      : 'Resend verification email'}
                  </button>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => {
                  setActionError('')
                  setNeedsVerification(false)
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

          {loadingRequests && pendingRequests.length === 0 ? (
            <div className={styles.emptyState}>
              <p>Loading connection requests...</p>
            </div>
          ) : pendingRequests.length > 0 ? (
            <div className={styles.requestList}>
              {pendingRequests.map((request) => {
                const requester = request.userId || {}
                const avatar =
                  requester.profilepicture ||
                  requester.profilePicture ||
                  'default.jpg'
                const isBusy = Boolean(processingIds[String(request._id)])
                const handle = requester.username?.trim()

                return (
                  <div key={request._id} className={styles.requestCard}>
                    <button
                      type="button"
                      className={styles.userLeft}
                      onClick={() => handleOpenProfile(requester)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      <img
                        src={resolveAvatarUrl(avatar)}
                        alt={requester.name || 'User'}
                        className={styles.avatar}
                        onError={(e) => {
                          e.currentTarget.onerror = null
                          e.currentTarget.src = DEFAULT_AVATAR
                        }}
                      />
                      <div className={styles.userInfo}>
                        <h3 className={styles.userName}>
                          {requester.name || 'Member'}
                        </h3>
                        {handle && (
                          <p className={styles.userHandle}>@{handle}</p>
                        )}
                      </div>
                    </button>

                    <div className={styles.actionButtons}>
                      <button
                        type="button"
                        disabled={isBusy}
                        className={styles.acceptBtn}
                        onClick={() => handleAction(request._id, 'accept')}
                      >
                        {isBusy ? 'Working...' : 'Accept'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        className={styles.rejectBtn}
                        onClick={() => handleAction(request._id, 'reject')}
                      >
                        Ignore
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className={styles.emptyState}>
              <p>No pending connection requests right now.</p>
            </div>
          )}
        </div>
      </DashboardLayout>
    </UserLayout>
  )
}