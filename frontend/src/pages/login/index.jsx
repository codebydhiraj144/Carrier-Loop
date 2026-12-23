import UserLayout from '@/layout/UserLayout'
import React, { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/router'
import { useDispatch, useSelector } from 'react-redux'
import { loginUser, registerUser } from '@/config/redux/action/authAction'
import { emptyMessage } from '@/config/redux/reducer/AuthReducer'
import styles from './style.module.css'

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:9090'

function LoginComponent() {
  const authState = useSelector((state) => state.auth)
  const router = useRouter()
  const dispatch = useDispatch()
  const hasRedirectedRef = useRef(false)

  const [isLoginMethod, setIsLoginMethod] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [statusMessage, setStatusMessage] = useState('')

  // Sign-up & sign-in fields
  const [role, setRole] = useState('student') // 'student' | 'recruiter'
  const [companyName, setCompanyName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [name, setName] = useState('')

  // Email OTP verification state
  const [showVerifyOtp, setShowVerifyOtp] = useState(false)
  const [verifyCode, setVerifyCode] = useState('')
  const [otpLoading, setOtpLoading] = useState(false)

  // Forgot-password state
  const [showForgotPassword, setShowForgotPassword] = useState(false)
  const [resetStep, setResetStep] = useState('request') // 'request' | 'confirm'
  const [resetCode, setResetCode] = useState('')
  const [newPassword, setNewPassword] = useState('')

  const userObj = authState?.user?.user || authState?.user || null
  const isVerified = userObj?.isVerified !== false

  const getUserRole = () => {
    const reduxRole =
      userObj?.role ||
      userObj?.userId?.role ||
      authState?.role

    if (reduxRole) return reduxRole

    if (typeof window !== 'undefined') {
      try {
        const savedUser = JSON.parse(localStorage.getItem('user') || 'null')
        if (savedUser?.role) return savedUser.role
      } catch (_) {}

      return localStorage.getItem('role') || 'student'
    }

    return 'student'
  }

  const activeRole = getUserRole()

  // Reset redirect guard when leaving or returning to /login
  useEffect(() => {
    const handleRouteChange = () => {
      hasRedirectedRef.current = false
    }
    router.events?.on('routeChangeComplete', handleRouteChange)
    return () => {
      router.events?.off('routeChangeComplete', handleRouteChange)
    }
  }, [router.events])

  // Open the 6-digit email verification box right after registration
  useEffect(() => {
    if (
      !isLoginMethod &&
      !authState?.isError &&
      userObj?.email &&
      userObj?.isVerified === false
    ) {
      setEmail((prev) => prev || userObj.email)
      setShowVerifyOtp(true)
    }
  }, [isLoginMethod, authState?.isError, userObj?.email, userObj?.isVerified])

  // Open the OTP box if an unverified user signs in
  useEffect(() => {
    if (
      isLoginMethod &&
      !authState?.isError &&
      authState?.loggedIn &&
      userObj?.isVerified === false
    ) {
      if (userObj.email) {
        setEmail((prev) => prev || userObj.email)
      }
      setShowVerifyOtp(true)
    }
  }, [isLoginMethod, authState?.isError, authState?.loggedIn, userObj?.email, userObj?.isVerified])

  // Auto-redirect only on sign-in when authenticated with a token and verified
  useEffect(() => {
    if (!router.isReady || hasRedirectedRef.current) return
    if (!isLoginMethod) return

    const hasToken =
      Boolean(authState?.token) ||
      (typeof window !== 'undefined' && Boolean(localStorage.getItem('token')))

    const explicitlyVerified =
      userObj?.isVerified === true || userObj?.isVerified === undefined

    if (authState?.loggedIn && hasToken && explicitlyVerified && isVerified) {
      hasRedirectedRef.current = true
      const target =
        activeRole === 'recruiter' ? '/recruiter/dashboard' : '/dashboard'
      if (router.pathname !== target) {
        router.replace(target)
      }
    }
  }, [
    router.isReady,
    router.pathname,
    isLoginMethod,
    authState?.loggedIn,
    authState?.token,
    userObj?.isVerified,
    isVerified,
    activeRole,
    router,
  ])

  // Clear feedback and sub-flows when switching between Sign In and Sign Up
  useEffect(() => {
    dispatch(emptyMessage())
    setErrorMessage('')
    setStatusMessage('')
    setShowForgotPassword(false)
    setResetStep('request')
  }, [isLoginMethod, dispatch])

  const handleRegister = () => {
    if (!name.trim() || !username.trim() || !email.trim() || !password) {
      setErrorMessage('All fields are required')
      return
    }
    if (role === 'recruiter' && !companyName.trim()) {
      setErrorMessage('Company name is required for recruiters')
      return
    }
    hasRedirectedRef.current = false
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

  const handleLogin = () => {
    if (!email.trim() || !password) {
      setErrorMessage('All fields are required')
      return
    }
    hasRedirectedRef.current = false
    setErrorMessage('')
    setStatusMessage('')
    dispatch(loginUser({ email: email.trim(), password }))
  }

  const postAuthJson = async (endpoint, payload) => {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => ({}))
    return { ok: res.ok, data }
  }

  const handleVerifyEmailOtp = async () => {
    const targetEmail = (email || userObj?.email || '').trim()
    if (!targetEmail || !verifyCode.trim()) {
      setErrorMessage('Enter your email and 6-digit verification code')
      return
    }

    setOtpLoading(true)
    setErrorMessage('')
    setStatusMessage('')
    try {
      const { ok, data } = await postAuthJson('/verify-email', {
        email: targetEmail,
        code: verifyCode.trim(),
      })
      if (!ok) {
        setErrorMessage(data.message || 'Verification failed')
        return
      }

      setStatusMessage('Email verified! You can now sign in.')
      setShowVerifyOtp(false)
      setVerifyCode('')
      setIsLoginMethod(true)
    } catch (_) {
      setErrorMessage('Unable to verify email right now')
    } finally {
      setOtpLoading(false)
    }
  }

  const handleResendOtp = async () => {
    const targetEmail = (email || userObj?.email || '').trim()
    if (!targetEmail) {
      setErrorMessage('Enter your email first')
      return
    }

    setOtpLoading(true)
    setErrorMessage('')
    setStatusMessage('')
    try {
      const { ok, data } = await postAuthJson('/send-verification-code', {
        email: targetEmail,
      })
      if (!ok) {
        setErrorMessage(data.message || 'Could not resend code')
        return
      }
      setStatusMessage(data.message || 'Verification code sent')
    } catch (_) {
      setErrorMessage('Unable to resend code right now')
    } finally {
      setOtpLoading(false)
    }
  }

  const handleSendResetCode = async () => {
    if (!email.trim()) {
      setErrorMessage('Enter your email to receive a reset code')
      return
    }
    setOtpLoading(true)
    setErrorMessage('')
    setStatusMessage('')
    try {
      const { ok, data } = await postAuthJson('/forgot-password', {
        email: email.trim(),
      })
      if (!ok) {
        setErrorMessage(data.message || 'Could not send reset code')
        return
      }
      setStatusMessage(data.message || 'Reset code sent if email exists.')
      setResetStep('confirm')
    } catch (_) {
      setErrorMessage('Unable to send reset code right now')
    } finally {
      setOtpLoading(false)
    }
  }

  const handleResetPassword = async () => {
    if (!email.trim() || !resetCode.trim() || !newPassword) {
      setErrorMessage('Email, code, and new password are required')
      return
    }
    setOtpLoading(true)
    setErrorMessage('')
    setStatusMessage('')
    try {
      const { ok, data } = await postAuthJson('/reset-password', {
        email: email.trim(),
        code: resetCode.trim(),
        newPassword,
      })
      if (!ok) {
        setErrorMessage(data.message || 'Password reset failed')
        return
      }
      setStatusMessage('Password reset successful. Please sign in.')
      setShowForgotPassword(false)
      setResetStep('request')
      setResetCode('')
      setNewPassword('')
      setPassword('')
    } catch (_) {
      setErrorMessage('Unable to reset password right now')
    } finally {
      setOtpLoading(false)
    }
  }

  const reduxMessage =
    typeof authState?.message === 'string'
      ? authState?.message
      : authState?.message?.message

  const displayError = errorMessage || (authState?.isError ? reduxMessage : '')
  const displayStatus = !displayError ? (statusMessage || reduxMessage || '') : ''

  const headingText = showForgotPassword
    ? 'Reset Password'
    : showVerifyOtp
      ? 'Verify Email'
      : isLoginMethod
        ? 'Sign In'
        : 'Sign Up'

  return (
    <UserLayout>
      <div className={styles.container}>
        <div className={styles.cardContainer}>
          <div className={styles.cardContainer__left}>
            <p className={styles.cardleft__heading}>{headingText}</p>

            {/* Error / Feedback display area */}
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
                  if (resetStep === 'request') handleSendResetCode()
                  else handleResetPassword()
                } else if (showVerifyOtp) {
                  handleVerifyEmailOtp()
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

                  {resetStep === 'confirm' && (
                    <>
                      <input
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        className={styles.inputField}
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        placeholder="6-digit Reset Code"
                      />
                      <input
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className={styles.inputField}
                        type="password"
                        placeholder="New Password"
                      />
                    </>
                  )}

                  <button
                    type="submit"
                    disabled={otpLoading}
                    className={styles.buttonWithOutline}
                    style={{ opacity: otpLoading ? 0.6 : 1 }}
                  >
                    {otpLoading
                      ? 'Please wait...'
                      : resetStep === 'request'
                        ? 'Send Reset Code'
                        : 'Confirm New Password'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowForgotPassword(false)
                      setResetStep('request')
                      setErrorMessage('')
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
              ) : showVerifyOtp ? (
                <>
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
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value)}
                    className={styles.inputField}
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="Enter 6-digit Verification Code"
                  />
                  <button
                    type="submit"
                    disabled={otpLoading}
                    className={styles.buttonWithOutline}
                    style={{ opacity: otpLoading ? 0.6 : 1 }}
                  >
                    {otpLoading ? 'Verifying...' : 'Verify Email'}
                  </button>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                    <button
                      type="button"
                      disabled={otpLoading}
                      onClick={handleResendOtp}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#0a66c2',
                        cursor: 'pointer',
                      }}
                    >
                      Resend Code
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowVerifyOtp(false)
                        setIsLoginMethod(true)
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#555',
                        cursor: 'pointer',
                      }}
                    >
                      Skip to Sign In
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {!isLoginMethod && (
                    <>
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
                    className={styles.buttonWithOutline}
                  >
                    {isLoginMethod ? 'Sign In' : 'Sign Up'}
                  </button>

                  {isLoginMethod && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setShowForgotPassword(true)
                          setResetStep('request')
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

                      <button
                        type="button"
                        onClick={() => {
                          setShowVerifyOtp(true)
                          setErrorMessage('')
                          setStatusMessage('')
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#555',
                          cursor: 'pointer',
                        }}
                      >
                        Verify email
                      </button>
                    </div>
                  )}
                </>
              )}
            </form>
          </div>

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
                  setShowVerifyOtp(false)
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