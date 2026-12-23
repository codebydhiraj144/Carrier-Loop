import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/router'
import { useDispatch, useSelector } from 'react-redux'
import { getAllUsers } from '@/config/redux/action/authAction'
import { clientServer, BASE_URL } from '@/config'
import UserLayout from '@/layout/UserLayout'
import DashboardLayout from '@/layout/DashboardLayout'
import styles from './index.module.css'

const DEFAULT_AVATAR =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Ccircle cx='32' cy='32' r='32' fill='%23e2e8f0'/%3E%3Ccircle cx='32' cy='24' r='11' fill='%2394a3b8'/%3E%3Cpath d='M12 55c3.5-10 11.5-15 20-15s16.5 5 20 15' fill='%2394a3b8'/%3E%3C/svg%3E"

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

  useEffect(() => {
    if (!authState.all_profiles_fetched) {
      dispatch(getAllUsers())
    }
  }, [authState.all_profiles_fetched, dispatch])

  const currentLoggedInId = String(
    authState.user?.userId?._id ||
      authState.user?._id ||
      authState.user?.userId ||
      ''
  ).trim()

  useEffect(() => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null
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
          nextMap[senderId] =
            req.status_accepted === true ? 'Connected' : 'Accept Request'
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
  }, [currentLoggedInId])

  const handleProfileClick = (e, userInfo) => {
    if (e?.stopPropagation) {
      e.stopPropagation()
    }
    if (userInfo?.username) {
      router.push(`/view_profile/${userInfo.username.trim()}`)
    }
  }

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
        alert(msg || 'Unable to send connection request')
      }
    } finally {
      setSendingIds((prev) => ({ ...prev, [cleanTargetId]: false }))
    }
  }

  const allOtherUsers = useMemo(() => {
    return (authState.all_users || []).filter((item) => {
      const userInfo = item.userId || item
      const id = String(userInfo._id || item._id || item.userId || '').trim()
      return id && id !== currentLoggedInId
    })
  }, [authState.all_users, currentLoggedInId])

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

  const peopleYouMayKnow = useMemo(() => {
    const rank = (status) => {
      if (status === 'Accept Request') return 0
      if (!status || status === 'Connect') return 1
      return 2
    }

    return allOtherUsers
      .filter((item) => {
        const userInfo = item.userId || item
        const id = String(userInfo._id || item._id || item.userId || '').trim()
        return connectionMap[id] !== 'Connected'
      })
      .sort((a, b) => {
        const idA = String((a.userId || a)._id || a._id || a.userId || '').trim()
        const idB = String((b.userId || b)._id || b._id || b.userId || '').trim()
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
          {/* 1. Discover People Search + List (Top) */}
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

            <input
              type="text"
              placeholder="Search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={styles.searchInput}
            />

            <div className={styles.allUserProfile}>
              {authState.all_profiles_fetched && filteredUsers.length === 0 ? (
                <p className={styles.emptyState}>
                  No professionals found matching &ldquo;{searchTerm}&rdquo;
                </p>
              ) : (
                visibleDiscoverUsers.map((user) => {
                  const userInfo = user.userId || user
                  const pic =
                    userInfo.profilepicture ||
                    userInfo.profilePicture ||
                    'default.jpg'

                  return (
                    <div
                      key={user._id || userInfo._id}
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

          {/* 2. People You May Know (Below) */}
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
                  const targetId = String(
                    userInfo._id || user._id || user.userId || ''
                  ).trim()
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
                      key={`pymk-${user._id || targetId}`}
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