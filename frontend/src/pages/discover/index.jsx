import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/router'
import { useDispatch, useSelector } from 'react-redux'
import { getAllUsers } from '@/config/redux/action/authAction'
import { clientServer, BASE_URL } from '@/config'
import UserLayout from '@/layout/UserLayout'
import DashboardLayout from '@/layout/DashboardLayout'
import styles from './index.module.css'

// Fallback SVG avatar so broken or missing profile photos still look clean
const DEFAULT_AVATAR =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Ccircle cx='32' cy='32' r='32' fill='%23e2e8f0'/%3E%3Ccircle cx='32' cy='24' r='11' fill='%2394a3b8'/%3E%3Cpath d='M12 55c3.5-10 11.5-15 20-15s16.5 5 20 15' fill='%2394a3b8'/%3E%3C/svg%3E"

// Turns a filename or relative path into a full image URL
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

function resolveUserId(entry) {
  const userInfo = entry?.userId || entry || {}
  return String(
    userInfo._id || userInfo.id || entry?._id || entry?.userId || ''
  ).trim()
}

// Show only 4 cards at first so the page stays compact
const PREVIEW_LIMIT = 4

export default function Discoverpage() {
  const router = useRouter()
  const dispatch = useDispatch()
  const authState = useSelector((state) => state.auth)

  const [searchTerm, setSearchTerm] = useState('')
  const [showAllDiscover, setShowAllDiscover] = useState(false)
  const [showAllSuggestions, setShowAllSuggestions] = useState(false)
  const [connectionMap, setConnectionMap] = useState({})
  const [sendingIds, setSendingIds] = useState({})
  const [feedbackError, setFeedbackError] = useState('')

  // Load all users once when the page opens
  useEffect(() => {
    if (!authState.all_profiles_fetched) {
      dispatch(getAllUsers())
    }
  }, [authState.all_profiles_fetched, dispatch])

  // Get the logged-in user's ID across user/profile shapes so we can hide them from lists
  const currentLoggedInId = useMemo(() => {
    const candidate =
      authState.user?.userId?._id ||
      authState.user?._id ||
      authState.user?.id ||
      authState.user?.userId ||
      authState.profile?.userId?._id ||
      authState.profile?.userId ||
      ''
    return String(candidate).trim()
  }, [authState.user, authState.profile])

  // Fetch sent and incoming requests to label buttons (Pending, Connected, Accept Request)
  useEffect(() => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('token') : null
    if (!token || !currentLoggedInId) return

    let active = true

    async function loadConnectionStatuses() {
      try {
        const [sentRes, incomingRes] = await Promise.all([
          clientServer.get('/user/getConnectionRequests'),
          clientServer.get('/user/user_connection_request'),
        ])

        if (!active) return

        const nextMap = {}
        const sentList = sentRes.data?.connections || sentRes.data || []
        sentList.forEach((req) => {
          const targetId = String(
            req.connectionId?._id || req.connectionId?.id || req.connectionId || ''
          ).trim()
          if (!targetId) return
          nextMap[targetId] = req.status_accepted === true ? 'Connected' : 'Pending'
        })

        const incomingList = incomingRes.data?.connections || incomingRes.data || []
        incomingList.forEach((req) => {
          const senderId = String(
            req.userId?._id || req.userId?.id || req.userId || ''
          ).trim()
          if (!senderId) return
          if (req.status_accepted === true) {
            nextMap[senderId] = 'Connected'
          } else if (nextMap[senderId] !== 'Connected') {
            nextMap[senderId] = 'Accept Request'
          }
        })

        setConnectionMap(nextMap)
      } catch (err) {
        console.error('Could not load connection statuses:', err)
      }
    }

    loadConnectionStatuses()
    return () => {
      active = false
    }
  }, [currentLoggedInId, router.asPath])

  // Open a member's public profile without triggering parent card clicks
  const handleProfileClick = (e, userInfo) => {
    if (e?.stopPropagation) {
      e.stopPropagation()
    }
    const username = userInfo?.username?.trim()
    const userId = userInfo?._id || userInfo?.id
    if (username) {
      router.push(`/view_profile/${username}`)
    } else if (userId) {
      router.push(`/view_profile/${userId}`)
    }
  }

  // Send a connection request, or jump to Connections if they already invited you
  const handleConnect = async (e, targetId) => {
    if (e?.stopPropagation) {
      e.stopPropagation()
    }
    const cleanTargetId = String(targetId || '').trim()
    if (!cleanTargetId || sendingIds[cleanTargetId]) return

    const currentStatus = connectionMap[cleanTargetId]
    if (currentStatus === 'Accept Request') {
      router.push('/my_connections')
      return
    }
    if (currentStatus === 'Pending' || currentStatus === 'Connected') {
      return
    }

    setFeedbackError('')
    try {
      setSendingIds((prev) => ({ ...prev, [cleanTargetId]: true }))
      await clientServer.post('/user/send_connection_request', {
        connectionId: cleanTargetId,
        receiverId: cleanTargetId,
      })
      setConnectionMap((prev) => ({ ...prev, [cleanTargetId]: 'Pending' }))
    } catch (err) {
      const msg = err.response?.data?.message
      if (msg === 'Request already sent' || err.response?.status === 400) {
        setConnectionMap((prev) => ({ ...prev, [cleanTargetId]: 'Pending' }))
      } else {
        setFeedbackError(msg || 'Unable to send connection request')
      }
    } finally {
      setSendingIds((prev) => ({ ...prev, [cleanTargetId]: false }))
    }
  }

  // Deduplicated members excluding the currently logged-in user
  const allOtherUsers = useMemo(() => {
    const seen = new Set()
    const unique = []

    for (const item of authState.all_users || []) {
      const id = resolveUserId(item)
      if (!id || id === currentLoggedInId || seen.has(id)) continue
      seen.add(id)
      unique.push(item)
    }
    return unique
  }, [authState.all_users, currentLoggedInId])

  // Filter users by name, username, headline/bio, or skills
  const filteredUsers = useMemo(() => {
    const query = searchTerm.toLowerCase().trim()
    if (!query) return allOtherUsers

    return allOtherUsers.filter((user) => {
      const userInfo = user.userId || user
      const nameMatch = userInfo.name?.toLowerCase().includes(query)
      const usernameMatch = userInfo.username?.toLowerCase().includes(query)
      const headlineMatch = (
        user.currentPost ||
        user.headline ||
        userInfo.currentPost ||
        userInfo.headline ||
        user.bio ||
        userInfo.bio ||
        ''
      )
        .toLowerCase()
        .includes(query)

      let skillsMatch = false
      if (Array.isArray(userInfo.skills)) {
        skillsMatch = userInfo.skills.some((skill) =>
          (typeof skill === 'string' ? skill : skill.name || '')
            .toLowerCase()
            .includes(query)
        )
      } else if (typeof userInfo.skills === 'string') {
        skillsMatch = userInfo.skills.toLowerCase().includes(query)
      }

      return nameMatch || usernameMatch || headlineMatch || skillsMatch
    })
  }, [allOtherUsers, searchTerm])

  const isSearching = searchTerm.trim().length > 0
  const visibleDiscoverUsers =
    isSearching || showAllDiscover
      ? filteredUsers
      : filteredUsers.slice(0, PREVIEW_LIMIT)

  // Hide already-connected users and put incoming requests at the top
  const peopleYouMayKnow = useMemo(() => {
    const rank = (status) => {
      if (status === 'Accept Request') return 0
      if (!status || status === 'Connect') return 1
      return 2
    }

    return allOtherUsers
      .filter((item) => connectionMap[resolveUserId(item)] !== 'Connected')
      .sort((a, b) => {
        const idA = resolveUserId(a)
        const idB = resolveUserId(b)
        return rank(connectionMap[idA]) - rank(connectionMap[idB])
      })
  }, [allOtherUsers, connectionMap])

  const visibleSuggestions = showAllSuggestions
    ? peopleYouMayKnow
    : peopleYouMayKnow.slice(0, PREVIEW_LIMIT)

  return (
    <UserLayout>
      <DashboardLayout>
        <div className={styles.discoverContainer}>
          {feedbackError && (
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
              }}
            >
              <span>{feedbackError}</span>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setFeedbackError('')}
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

          {/* Searchable directory of members */}
          <section className={styles.sectionBlock}>
            <div className={styles.sectionHeader}>
              <h1 className={styles.pageTitle}>Discover People</h1>

              {!isSearching && filteredUsers.length > PREVIEW_LIMIT && (
                <button
                  type="button"
                  className={styles.toggleBtn}
                  onClick={() => setShowAllDiscover((prev) => !prev)}
                >
                  {showAllDiscover
                    ? 'Show less'
                    : `Show all (${filteredUsers.length})`}
                </button>
              )}
            </div>

            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                type="text"
                aria-label="Search members by name, role, or skills"
                placeholder="Search by name, role, or skills..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className={styles.searchInput}
                style={searchTerm ? { paddingRight: '38px' } : undefined}
              />
              {searchTerm && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchTerm('')}
                  style={{
                    position: 'absolute',
                    right: '12px',
                    background: 'none',
                    border: 'none',
                    color: '#64748b',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              )}
            </div>

            <div className={styles.allUserProfile}>
              {!authState.all_profiles_fetched && allOtherUsers.length === 0 ? (
                <p className={styles.emptyState}>Loading professionals...</p>
              ) : filteredUsers.length === 0 ? (
                <p className={styles.emptyState}>
                  No professionals found matching &ldquo;{searchTerm}&rdquo;
                </p>
              ) : (
                visibleDiscoverUsers.map((user) => {
                  const userInfo = user.userId || user
                  const userId = resolveUserId(user)
                  const pic =
                    userInfo.profilepicture ||
                    userInfo.profilePicture ||
                    'default.jpg'

                  return (
                    <div
                      key={userId}
                      className={styles.userCard}
                      onClick={(e) => handleProfileClick(e, userInfo)}
                    >
                      <div className={styles.userLeft}>
                        <img
                          src={resolveAvatarUrl(pic)}
                          alt={userInfo.name || 'profile'}
                          onError={(e) => {
                            e.currentTarget.onerror = null
                            e.currentTarget.src = DEFAULT_AVATAR
                          }}
                        />
                        <div className={styles.userInfo}>
                          <h3>{userInfo.name || user.name || 'Member'}</h3>
                          <p className={styles.userHeadline}>
                            {user.currentPost ||
                              user.headline ||
                              userInfo.currentPost ||
                              userInfo.headline ||
                              user.bio ||
                              userInfo.bio ||
                              'Member'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        className={styles.connectBtn}
                        onClick={(e) => handleProfileClick(e, userInfo)}
                      >
                        View Profile
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </section>

          {/* Suggested connections with live request state */}
          {peopleYouMayKnow.length > 0 && (
            <section>
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>People You May Know</h2>
                {peopleYouMayKnow.length > PREVIEW_LIMIT && (
                  <button
                    type="button"
                    className={styles.toggleBtn}
                    onClick={() => setShowAllSuggestions((prev) => !prev)}
                  >
                    {showAllSuggestions
                      ? 'Show less'
                      : `Show all (${peopleYouMayKnow.length})`}
                  </button>
                )}
              </div>

              <div className={styles.allUserProfile}>
                {visibleSuggestions.map((user) => {
                  const userInfo = user.userId || user
                  const targetId = resolveUserId(user)
                  const pic =
                    userInfo.profilepicture ||
                    userInfo.profilePicture ||
                    'default.jpg'
                  const status = connectionMap[targetId] || 'Connect'
                  const isSending = Boolean(sendingIds[targetId])
                  const isDisabled =
                    status === 'Pending' || status === 'Connected' || isSending

                  return (
                    <div
                      key={`pymk-${targetId}`}
                      className={styles.userCard}
                      onClick={(e) => handleProfileClick(e, userInfo)}
                    >
                      <div className={styles.userLeft}>
                        <img
                          src={resolveAvatarUrl(pic)}
                          alt={userInfo.name || 'profile'}
                          onError={(e) => {
                            e.currentTarget.onerror = null
                            e.currentTarget.src = DEFAULT_AVATAR
                          }}
                        />
                        <div className={styles.userInfo}>
                          <h3>{userInfo.name || user.name || 'Member'}</h3>
                          <p className={styles.userHeadline}>
                            {user.currentPost ||
                              user.headline ||
                              userInfo.currentPost ||
                              userInfo.headline ||
                              user.bio ||
                              userInfo.bio ||
                              'Member'}
                          </p>
                        </div>
                      </div>

                      <div className={styles.actionGroup}>
                        <button
                          type="button"
                          disabled={isDisabled}
                          aria-disabled={isDisabled}
                          className={
                            status === 'Connect' || status === 'Accept Request'
                              ? styles.connectBtn
                              : styles.requestedBtn
                          }
                          onClick={(e) => handleConnect(e, targetId)}
                        >
                          {isSending
                            ? 'Sending...'
                            : status === 'Connect'
                            ? '+ Connect'
                            : status}
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}
        </div>
      </DashboardLayout>
    </UserLayout>
  )
}