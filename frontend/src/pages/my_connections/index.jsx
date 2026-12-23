import React, { useEffect } from 'react'
import { useRouter } from 'next/router'
import { useDispatch, useSelector } from 'react-redux'
import {
  getMyConnectionRequests,
  acceptConnectionRequest,
} from '@/config/redux/action/authAction'
import { BASE_URL } from '@/config'
import UserLayout from '@/layout/UserLayout'
import DashboardLayout from '@/layout/DashboardLayout'
import styles from './index.module.css'

const DEFAULT_AVATAR = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Ccircle cx='32' cy='32' r='32' fill='%23e2e8f0'/%3E%3Ccircle cx='32' cy='24' r='11' fill='%2394a3b8'/%3E%3Cpath d='M12 55c3.5-10 11.5-15 20-15s16.5 5 20 15' fill='%2394a3b8'/%3E%3C/svg%3E"

function resolveAvatarUrl(value) {
  if (!value) return DEFAULT_AVATAR
  const raw = String(value).trim()
  if (!raw) return DEFAULT_AVATAR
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

  useEffect(() => {
    let active = true

    async function loadRequests() {
      const result = await dispatch(getMyConnectionRequests())
      if (!active) return

      if (getMyConnectionRequests.rejected.match(result)) {
        const status =
          result.payload?.status ??
          result.payload?.statusCode ??
          result.error?.status
        if (status === 401) {
          router.replace('/login')
        }
      }
    }

    loadRequests()
    return () => {
      active = false
    }
  }, [dispatch, router])

  const handleAction = async (requestId, action_type) => {
    const result = await dispatch(
      acceptConnectionRequest({
        requestId,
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
      }
    }
  }

  return (
    <UserLayout>
      <DashboardLayout>
        <div className={styles.container}>
          <h1 className={styles.pageTitle}>Connection Requests</h1>

          {authState.connectionRequest && authState.connectionRequest.length > 0 ? (
            <div className={styles.requestList}>
              {authState.connectionRequest.map((request) => {
                const requester = request.userId || {}
                const avatar =
                  requester.profilepicture ||
                  requester.profilePicture ||
                  'default.jpg'

                return (
                  <div key={request._id} className={styles.requestCard}>
                    <div
                      className={styles.userLeft}
                      onClick={() => {
                        if (requester.username) {
                          router.push(`/view_profile/${requester.username.trim()}`)
                        }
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
                        <p className={styles.userHandle}>
                          @{requester.username?.trim()}
                        </p>
                      </div>
                    </div>

                    <div className={styles.actionButtons}>
                      <button
                        type="button"
                        className={styles.acceptBtn}
                        onClick={() => handleAction(request._id, 'accept')}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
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