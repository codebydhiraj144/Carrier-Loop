import UserLayout from '@/layout/UserLayout'
import React, { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/router'
import { useDispatch, useSelector } from 'react-redux'
import {
  loginUser,
  registerUser,
  googleAuthUser,
} from '@/config/redux/action/authAction'
import { emptyMessage } from '@/config/redux/reducer/AuthReducer'
import styles from './style.module.css'

// Backend URL for direct auth endpoints like forgot-password
const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:9090'
).replace(/\/+$/, '')

// Allow only relative in-app paths so ?next= can't redirect to an external site
function getSafeNextPath(nextQuery) {
  if (typeof nextQuery !== 'string') return ''
  if (!nextQuery.startsWith('/') || nextQuery.startsWith('//')) return ''
  return nextQuery
}

function LoginComponent() {
  const authState = useSelector((state) => state.auth)
  const router = useRouter()
  const dispatch = useDispatch()

  // Refs stop duplicate redirects or accidental redirects before submitting
  const hasRedirectedRef = useRef(false)
  const authSubmittedRef = useRef(false)

  // Screen mode & feedback banners
  const [isLoginMethod, setIsLoginMethod] = useState(true) // false = Sign Up, true = Sign In
  const [errorMessage, setErrorMessage] = useState('')
  const [statusMessage, setStatusMessage] = useState('')

  // Form inputs for registration and login
  const [role, setRole] = useState('student') // 'student' | 'recruiter'
  const [companyName, setCompanyName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [name, setName] = useState('')

  // Link-based forgot-password flow (single step: send reset link)
  const [showForgotPassword, setShowForgotPassword] = useState(false)
  const [resetLoading, setResetLoading] = useState(false)

  const userObj = authState?.user?.user || authState?.user || null

  // Resolve user role from Redux first, then localStorage
  const getUserRole = () => {
    const reduxRole =
      userObj?.role ||
      userObj?.userId?.role ||
      authState?.role

    if (reduxRole) return String(reduxRole).toLowerCase()

    if (typeof window !== 'undefined') {
      try {
        const savedUser = JSON.parse(localStorage.getItem('user') || 'null')
        if (savedUser?.role) return String(savedUser.role).toLowerCase()
      } catch (_) {}

      try {
        const storageRole = localStorage.getItem('role')
        if (storageRole) return String(storageRole).toLowerCase()
      } catch (_) {}
    }

    return 'student'
  }

  // Clear redirect locks whenever navigation completes
  useEffect(() => {
    const handleRouteChange = () => {
      hasRedirectedRef.current = false
      authSubmittedRef.current = false
    }
    router.events?.on('routeChangeComplete', handleRouteChange)
    return () => {
      router.events?.off('routeChangeComplete', handleRouteChange)
    }
  }, [router.events])

  // Unlock redirect ref if Redux reports an auth failure or finishes without a session
  useEffect(() => {
    if (authState?.isError) {
      authSubmittedRef.current = false
    }
  }, [authState?.isError])

  // Redirect after successful Sign In, Sign Up, or Google Sign-In
  useEffect(() => {
    if (!router.isReady || hasRedirectedRef.current) return
    if (!authSubmittedRef.current) return
    if (authState?.isLoading) return

    const hasToken =
      Boolean(authState?.isTokenThere) ||
      (typeof window !== 'undefined' && Boolean(localStorage.getItem('token')))

    if (authState?.loggedIn && hasToken) {
      hasRedirectedRef.current = true
      authSubmittedRef.current = false

      const resolvedRole = getUserRole()
      const safeNext = getSafeNextPath(router.query?.next)
      const defaultTarget =
        resolvedRole === 'recruiter' ? '/recruiter/dashboard' : '/dashboard'
      const target = safeNext || defaultTarget

      if (router.pathname !== target) {
        router.replace(target)
      }
    } else if (authState?.isSuccess && !hasToken) {
      authSubmittedRef.current = false
    }
  }, [
    router.isReady,
    router.pathname,
    router.query?.next,
    authState?.isLoading,
    authState?.isSuccess,
    authState?.loggedIn,
    authState?.isTokenThere,
    authState?.role,
    authState?.user,
    router,
  ])

  // Reset old messages and forgot-password view when toggling Sign In / Sign Up
  useEffect(() => {
    dispatch(emptyMessage())
    setErrorMessage('')
    setStatusMessage('')
    setShowForgotPassword(false)
    authSubmittedRef.current = false
  }, [isLoginMethod, dispatch])

  // Validate and submit a new local account
  const handleRegister = () => {
    if (!name.trim() || !username.trim() || !email.trim() || !password) {
      setErrorMessage('All fields are required')
      return
    }
    if (password.length < 6) {
      setErrorMessage('Password must be at least 6 characters')
      return
    }
    if (role === 'recruiter' && !companyName.trim()) {
      setErrorMessage('Company name is required for recruiters')
      return
    }
    hasRedirectedRef.current = false
    authSubmittedRef.current = true
    setErrorMessage('')
    setStatusMessage('')
    dispatch(
      registerUser({
        name: name.trim(),
        username: username.trim(),
        email: email.trim(),
        password,
        role,
        companyName: role === 'recruiter' ? companyName.trim() : '',
      })
    )
  }

  // Validate and sign in with email + password
  const handleLogin = () => {
    if (!email.trim() || !password) {
      setErrorMessage('All fields are required')
      return
    }
    hasRedirectedRef.current = false
    authSubmittedRef.current = true
    setErrorMessage('')
    setStatusMessage('')
    dispatch(loginUser({ email: email.trim(), password }))
  }

  // Ask backend to email a one-time password reset link
  const handleSendResetLink = async () => {
    if (!email.trim()) {
      setErrorMessage('Enter your email to receive a password reset link')
      return
    }
    setResetLoading(true)
    setErrorMessage('')
    setStatusMessage('')
    try {
      const res = await fetch(`${API_BASE}/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: email.trim() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setErrorMessage(data.message || 'Could not send reset link')
        return
      }
      setStatusMessage(
        data.message ||
          'If an account exists for that email, a reset link has been sent.'
      )
    } catch (_) {
      setErrorMessage('Unable to send reset link right now')
    } finally {
      setResetLoading(false)
    }
  }

  // Normalize Redux error/status text
  const reduxMessage =
    typeof authState?.message === 'string'
      ? authState?.message
      : authState?.message?.message

  const displayError = errorMessage || (authState?.isError ? reduxMessage : '')
  const displayStatus = !displayError ? statusMessage || reduxMessage || '' : ''
  const isSubmittingAuth = Boolean(authState?.isLoading)

  const headingText = showForgotPassword
    ? 'Reset Password'
    : isLoginMethod
      ? 'Sign In'
      : 'Sign Up'

  return (
    <UserLayout>
      <div className={styles.container}>
        <div className={styles.cardContainer}>
          {/* Left column: active auth form */}
          <div className={styles.cardContainer__left}>
            <p className={styles.cardleft__heading}>{headingText}</p>

            {/* Error or confirmation banner */}
            <p
              style={{
                color: displayError ? 'red' : 'green',
                minHeight: '20px',
              }}
            >
              {displayError || displayStatus}
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (showForgotPassword) {
                  handleSendResetLink()
                } else if (isLoginMethod) {
                  handleLogin()
                } else {
                  handleRegister()
                }
              }}
              className={styles.inputContainers}
            >
              {showForgotPassword ? (
                <>
                  <input
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value)
                      if (errorMessage) setErrorMessage('')
                    }}
                    className={styles.inputField}
                    type="email"
                    placeholder="Account Email"
                  />

                  <button
                    type="submit"
                    disabled={resetLoading}
                    className={styles.buttonWithOutline}
                    style={{ opacity: resetLoading ? 0.6 : 1 }}
                  >
                    {resetLoading ? 'Sending link...' : 'Send Reset Link'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      dispatch(emptyMessage())
                      setShowForgotPassword(false)
                      setErrorMessage('')
                      setStatusMessage('')
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#0a66c2',
                      cursor: 'pointer',
                    }}
                  >
                    Back to Sign In
                  </button>
                </>
              ) : (
                <>
                  {/* Extra fields only shown during Sign Up */}
                  {!isLoginMethod && (
                    <>
                      {/* Role switcher: Student vs Recruiter */}
                      <div style={{ display: 'flex', gap: '10px', marginBottom: '4px' }}>
                        <button
                          type="button"
                          onClick={() => setRole('student')}
                          style={{
                            flex: 1,
                            padding: '8px 12px',
                            borderRadius: '8px',
                            border: role === 'student' ? '2px solid #0a66c2' : '1px solid #ccc',
                            background: role === 'student' ? '#eef6ff' : '#fff',
                            color: role === 'student' ? '#0a66c2' : '#333',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Student / Fresher
                        </button>
                        <button
                          type="button"
                          onClick={() => setRole('recruiter')}
                          style={{
                            flex: 1,
                            padding: '8px 12px',
                            borderRadius: '8px',
                            border: role === 'recruiter' ? '2px solid #0a66c2' : '1px solid #ccc',
                            background: role === 'recruiter' ? '#eef6ff' : '#fff',
                            color: role === 'recruiter' ? '#0a66c2' : '#333',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Recruiter
                        </button>
                      </div>

                      <div className={styles.inputRow}>
                        <input
                          value={username}
                          onChange={(e) => {
                            setUsername(e.target.value)
                            if (errorMessage) setErrorMessage('')
                          }}
                          className={styles.inputField}
                          type="text"
                          placeholder="Username"
                        />
                        <input
                          value={name}
                          onChange={(e) => {
                            setName(e.target.value)
                            if (errorMessage) setErrorMessage('')
                          }}
                          className={styles.inputField}
                          type="text"
                          placeholder="Name"
                        />
                      </div>

                      {/* Company name is required only for recruiters */}
                      {role === 'recruiter' && (
                        <input
                          value={companyName}
                          onChange={(e) => {
                            setCompanyName(e.target.value)
                            if (errorMessage) setErrorMessage('')
                          }}
                          className={styles.inputField}
                          type="text"
                          placeholder="Company Name"
                        />
                      )}
                    </>
                  )}

                  {/* Shared email & password fields */}
                  <input
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value)
                      if (errorMessage) setErrorMessage('')
                    }}
                    className={styles.inputField}
                    type="email"
                    placeholder="Email"
                  />
                  <input
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      if (errorMessage) setErrorMessage('')
                    }}
                    className={styles.inputField}
                    type="password"
                    placeholder="Password"
                  />

                  <button
                    type="submit"
                    disabled={isSubmittingAuth}
                    className={styles.buttonWithOutline}
                    style={{ opacity: isSubmittingAuth ? 0.65 : 1 }}
                  >
                    {isSubmittingAuth
                      ? 'Please wait...'
                      : isLoginMethod
                        ? 'Sign In'
                        : 'Sign Up'}
                  </button>

                  {/* Link to open the forgot-password flow */}
                  {isLoginMethod && (
                    <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                      <button
                        type="button"
                        onClick={() => {
                          dispatch(emptyMessage())
                          setShowForgotPassword(true)
                          setErrorMessage('')
                          setStatusMessage('')
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#0a66c2',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}
                </>
              )}
            </form>
          </div>

          {/* Right column: switch between Sign In and Sign Up */}
          <div className={styles.cardContainer__right}>
            <div>
              {isLoginMethod ? (
                <p>Don&apos;t have an account?</p>
              ) : (
                <p>Already Have an Account?</p>
              )}

              <button
                type="button"
                onClick={() => {
                  dispatch(emptyMessage())
                  setShowForgotPassword(false)
                  setIsLoginMethod(!isLoginMethod)
                }}
                style={{ color: 'black', cursor: 'pointer' }}
                className={styles.buttonWithOutline}
              >
                {isLoginMethod ? 'Sign Up' : 'Sign In'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </UserLayout>
  )
}

export default LoginComponent