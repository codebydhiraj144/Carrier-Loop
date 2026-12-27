import React, { useEffect, useMemo, useRef } from 'react'
import styles from './index.module.css'
import { useRouter } from 'next/router'
import { useDispatch, useSelector } from 'react-redux'
import { BASE_URL } from '@/config'
import {
  getAllUsers,
  getAboutUser,
  sendVerificationEmail,
} from '@/config/redux/action/authAction'

const DEFAULT_AVATAR =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Ccircle cx='32' cy='32' r='32' fill='%23e2e8f0'/%3E%3Ccircle cx='32' cy='24' r='11' fill='%2394a3b8'/%3E%3Cpath d='M12 55c3.5-10 11.5-15 20-15s16.5 5 20 15' fill='%2394a3b8'/%3E%3C/svg%3E"

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Scroll' },
  { href: '/discover', label: 'Discover' },
  { href: '/my_connections', label: 'Connections' },
  { href: '/messages', label: 'Messages' },
  { href: '/jobs', label: 'Jobs', recruiterLabel: 'Jobs Preview' },
]

// Normalize relative/Windows avatar paths to backend /uploads URLs; fall back to inline SVG
function resolveAvatarUrl(value) {
  if (!value) return DEFAULT_AVATAR
  const raw = String(value).trim()
  if (!raw || raw === 'default.jpg') return DEFAULT_AVATAR
  if (/^https?:\/\//i.test(raw)) return raw

  const base = String(BASE_URL || 'http://localhost:9090').replace(/\/+$/, '')
  const clean = raw.replace(/\\/g, '/').replace(/^\/+/, '')

  if (clean.startsWith('uploads/')) {
    return `${base}/${encodeURI(clean)}`
  }
  return `${base}/uploads/${encodeURI(clean)}`
}

function isRouteActive(pathname, href) {
  return pathname === href || pathname.startsWith(`${href}/`)
}

function NavIcon({ href }) {
  if (href === '/dashboard') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" width="20" height="20">
        <path strokeLinecap="round" strokeLinejoin="round" d="m2.25 12 8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
      </svg>
    )
  }
  if (href === '/discover') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" width="20" height="20">
        <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
      </svg>
    )
  }
  if (href === '/my_connections') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" width="20" height="20">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
      </svg>
    )
  }
  if (href === '/messages') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" width="20" height="20">
        <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H8.25m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H12m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 0 1-2.555-.337A5.972 5.972 0 0 1 5.41 20.97a5.969 5.969 0 0 1-.474-.065 4.48 4.48 0 0 0 .978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25Z" />
      </svg>
    )
  }
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" width="20" height="20">
      <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 0 0 .75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 0 0-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0 1 12 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 0 1-.673-.38m0 0A2.18 2.18 0 0 1 3 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 0 1 3.413-.387m7.5 0V5.25A2.25 2.25 0 0 0 13.5 3h-3a2.25 2.25 0 0 0-2.25 2.25v.894m7.5 0a48.667 48.667 0 0 0-7.5 0M12 12.75h.008v.008H12v-.008Z" />
    </svg>
  )
}

export default function DashboardLayout({ children }) {
  const router = useRouter()
  const dispatch = useDispatch()
  const authState = useSelector((state) => state.auth)

  // Guards prevent duplicate redirects or repeated bootstrap fetches across re-renders
  const redirectedRef = useRef(false)
  const fetchedUsersRef = useRef(false)
  const fetchedAboutRef = useRef(false)

  // Reset fetch guards when session state clears so re-login re-hydrates cleanly
  useEffect(() => {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('token') : null
    if (!authState.loggedIn && !token) {
      fetchedUsersRef.current = false
      fetchedAboutRef.current = false
    }
  }, [authState.loggedIn, authState.user])

  // Handle 401/unauthorized events emitted by the Axios response interceptor
  useEffect(() => {
    const handleUnauthorized = () => {
      fetchedUsersRef.current = false
      fetchedAboutRef.current = false
      if (!redirectedRef.current && router.pathname !== '/login') {
        redirectedRef.current = true
        router.replace('/login')
      }
    }

    window.addEventListener('auth:unauthorized', handleUnauthorized)
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized)
  }, [router])

  // Gate protected routes on token/auth state and lazily hydrate directory + profile data
  useEffect(() => {
    if (!router.isReady) return

    const token =
      typeof window !== 'undefined' ? localStorage.getItem('token') : null

    if (!token && !authState.loggedIn) {
      fetchedAboutRef.current = false
      fetchedUsersRef.current = false
      if (!redirectedRef.current && router.pathname !== '/login') {
        redirectedRef.current = true
        router.replace('/login')
      }
      return
    }

    redirectedRef.current = false

    if (!fetchedUsersRef.current && !authState.all_profiles_fetched) {
      fetchedUsersRef.current = true
      dispatch(getAllUsers())
    }

    if (!authState.user && !authState.profileFetched && !fetchedAboutRef.current) {
      fetchedAboutRef.current = true
      dispatch(getAboutUser())
    }
  }, [
    router.isReady,
    router.pathname,
    router,
    dispatch,
    authState.loggedIn,
    authState.user,
    authState.profileFetched,
    authState.all_profiles_fetched,
  ])

  // Unwrap nested profile/user shapes returned by different auth endpoints
  const resolvedAuth = useMemo(() => {
    const raw = authState.user || authState.profile || {}
    const profileObj =
      raw?.profile && typeof raw.profile === 'object' ? raw.profile : raw
    const userObj =
      profileObj?.userId && typeof profileObj.userId === 'object'
        ? profileObj.userId
        : raw?.user && typeof raw.user === 'object'
          ? raw.user
          : profileObj

    return { raw, profileObj, userObj }
  }, [authState.user, authState.profile])

  const isEmailVerified = useMemo(() => {
    const { raw, userObj } = resolvedAuth
    if (typeof authState?.user?.isVerified === 'boolean') {
      return authState.user.isVerified
    }
    if (typeof userObj?.isVerified === 'boolean') {
      return userObj.isVerified
    }
    if (typeof raw?.isVerified === 'boolean') {
      return raw.isVerified
    }
    return true
  }, [authState?.user?.isVerified, resolvedAuth])

  // Prefer Redux auth state; only fall back to localStorage when an active session exists
  const isRecruiter = useMemo(() => {
    const { raw, profileObj, userObj } = resolvedAuth
    const hasSession =
      authState?.loggedIn ||
      Boolean(authState?.user) ||
      (typeof window !== 'undefined' && Boolean(localStorage.getItem('token')))
    const storageRole =
      hasSession && typeof window !== 'undefined'
        ? localStorage.getItem('role')
        : ''

    return (
      String(
        userObj?.role ||
          profileObj?.role ||
          raw?.role ||
          authState?.role ||
          storageRole ||
          ''
      ).toLowerCase() === 'recruiter'
    )
  }, [resolvedAuth, authState?.role, authState?.loggedIn, authState?.user])

  // Assemble sidebar identity fields and role-aware headlines
  const profileInfo = useMemo(() => {
    const { raw, profileObj, userObj } = resolvedAuth
    const rawAvatar =
      userObj?.profilepicture ||
      userObj?.profilePicture ||
      profileObj?.profilepicture ||
      profileObj?.profilePicture ||
      raw?.profilepicture ||
      raw?.profilePicture ||
      ''

    const companyName = String(
      userObj?.companyName || profileObj?.companyName || ''
    ).trim()

    return {
      name: userObj?.name || userObj?.username || 'Member',
      username: userObj?.username || '',
      headline: isRecruiter
        ? companyName
          ? `Recruiter · ${companyName}`
          : 'Recruiter · Hiring Workspace'
        : profileObj?.currentPost ||
          profileObj?.headline ||
          userObj?.currentPost ||
          userObj?.headline ||
          'Computer Science • MERN Stack',
      avatar: resolveAvatarUrl(rawAvatar),
    }
  }, [resolvedAuth, isRecruiter])

  const handleResendVerification = () => {
    if (authState.verificationLoading) return
    dispatch(sendVerificationEmail())
  }

  return (
    <div className={styles.container}>
      <div className={styles.homecontainer}>
        {/* Left Rail: Profile Card + Nav */}
        <aside className={styles.homecontainer__leftBar}>
          <button
            type="button"
            onClick={() => router.push('/profile')}
            className={styles.profileCard}
            style={{
              width: '100%',
              textAlign: 'left',
              background: 'transparent',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
            }}
          >
            <div className={styles.profileCover} />
            <div className={styles.profileBody}>
              <img
                src={profileInfo.avatar}
                alt={profileInfo.name}
                className={styles.profileAvatar}
                onError={(e) => {
                  e.currentTarget.onerror = null
                  e.currentTarget.src = DEFAULT_AVATAR
                }}
              />
              <div className={styles.profileName}>{profileInfo.name}</div>
              <div className={styles.profileHeadline}>{profileInfo.headline}</div>
            </div>
          </button>

          <nav className={styles.navCard} aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const isActive = isRouteActive(router.pathname, item.href)
              const label =
                isRecruiter && item.recruiterLabel ? item.recruiterLabel : item.label
              return (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => router.push(item.href)}
                  className={`${styles.sidebaroption} ${
                    isActive ? styles.sidebaroptionActive : ''
                  }`}
                >
                  <NavIcon href={item.href} />
                  <span>{label}</span>
                </button>
              )
            })}

            {/* Expose Recruiter Studio only for recruiter accounts */}
            {isRecruiter && (
              <button
                type="button"
                onClick={() => router.push('/recruiter/dashboard')}
                className={`${styles.sidebaroption} ${
                  isRouteActive(router.pathname, '/recruiter')
                    ? styles.sidebaroptionActive
                    : ''
                }`}
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.6} stroke="currentColor" width="20" height="20">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 0 0 6 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0 1 18 16.5h-2.25m-7.5 0h7.5m-7.5 0-1 3m8.5-3 1 3m0 0 .5 1.5m-.5-1.5h-9.5m0 0-.5 1.5" />
                </svg>
                <span>Recruiter Studio</span>
              </button>
            )}
          </nav>
        </aside>

        {/* Central Feed Section */}
        <main className={styles.homecontainer__feedcontainer}>
          {(authState.loggedIn || authState.user) && !isEmailVerified && (
            <div
              role="status"
              aria-live="polite"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                padding: '12px 16px',
                marginBottom: '14px',
                borderRadius: '12px',
                border: '1px solid #f59e0b',
                background: '#fffbeb',
                color: '#78350f',
                fontSize: '0.9rem',
              }}
            >
              <div>
                <strong>Verify your email</strong> to create or share posts.
                Browsing, likes, comments, and messages remain open.
                {authState.verificationMessage && (
                  <div style={{ marginTop: '4px', color: '#065f46' }}>
                    {authState.verificationMessage}
                  </div>
                )}
                {authState.verificationError && (
                  <div style={{ marginTop: '4px', color: '#991b1b' }}>
                    {authState.verificationError}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={authState.verificationLoading}
                style={{
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#d97706',
                  color: '#ffffff',
                  fontWeight: 600,
                  cursor: authState.verificationLoading ? 'not-allowed' : 'pointer',
                  opacity: authState.verificationLoading ? 0.7 : 1,
                }}
              >
                {authState.verificationLoading
                  ? 'Sending...'
                  : authState.verificationSent
                  ? 'Resend Link'
                  : 'Verify Email'}
              </button>
            </div>
          )}
          {children}
        </main>

        {/* Right Rail: CareerLoop Shortcuts */}
        <aside className={styles.homecontainer__extracontainer}>
          <div className={styles.widgetCard}>
            <div className={styles.widgetTitle}>CareerLoop Pulse</div>
            <p className={styles.widgetText}>
              {isRecruiter
                ? 'Jump back to Recruiter Dashboard to manage job postings, applicants, and match scores.'
                : 'Keep your profile skills updated and check open internships before applying.'}
            </p>
            <div className={styles.widgetActions}>
              {isRecruiter ? (
                <button
                  type="button"
                  onClick={() => router.push('/recruiter/dashboard')}
                  className={styles.widgetPrimaryBtn}
                >
                  Recruiter Dashboard
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => router.push('/jobs')}
                  className={styles.widgetPrimaryBtn}
                >
                  Explore Jobs
                </button>
              )}
              <button
                type="button"
                onClick={() => router.push('/discover')}
                className={styles.widgetSecondaryBtn}
              >
                Discover
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}