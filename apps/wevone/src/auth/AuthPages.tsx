import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import {
  ArrowRight,
  Check,
  CircleAlert,
  CreditCard,
  LogOut,
  Megaphone,
  House,
  MapPin,
  MessageSquareText,
  ReceiptText,
  ShieldCheck,
} from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { LoadingState } from '../components/LoadingState'
import { api, getApiErrorMessage, type UserRole } from './api'
import { useAuth } from './useAuth'

const passwordRules = z.string()
  .min(10, 'Use at least 10 characters.')
  .max(128, 'Password must be 128 characters or fewer.')

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your email or mobile number.'),
  password: z.string().min(1, 'Enter your password.'),
})

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword: passwordRules,
  confirmPassword: z.string().min(1, 'Confirm your new password.'),
}).refine((value) => value.newPassword === value.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match.',
})

const emailSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(254),
})

const verificationCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code from your email.'),
})

const activationSchema = z.object({
  houseNumber: z.string().trim().min(1, 'Enter your house number.'),
  activationCode: z.string().trim().min(6, 'Enter the activation code from the HOA.'),
  password: passwordRules,
  confirmPassword: z.string().min(1, 'Confirm your password.'),
}).refine((value) => value.password === value.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match.',
})

const registrationProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name.').max(100),
  phone: z.string().trim().min(7, 'Enter a valid mobile number.').max(32).or(z.literal('')),
  houseNumber: z.string().trim().min(1, 'Enter your house number.').max(80, 'House number must be 80 characters or fewer.'),
  password: passwordRules,
  confirmPassword: z.string().min(1, 'Confirm your password.'),
}).refine((value) => value.password === value.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match.',
})

type LoginFields = z.infer<typeof loginSchema>
type ChangePasswordFields = z.infer<typeof changePasswordSchema>
type EmailFields = z.infer<typeof emailSchema>
type VerificationCodeFields = z.infer<typeof verificationCodeSchema>
type ActivationFields = z.infer<typeof activationSchema>
type RegistrationProfileFields = z.infer<typeof registrationProfileSchema>

function roleHomePath(role: UserRole) {
  if (role === 'ADMIN') return '/admin/dashboard'
  if (role === 'STAFF') return '/staff'
  return '/portal'
}

function getGreeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function FormField({
  label,
  error,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  const fieldId = props.id ?? props.name
  return (
    <div className="form-field">
      <label htmlFor={fieldId}>{label}</label>
      <input
        {...props}
        aria-describedby={error ? `${fieldId}-error` : undefined}
        aria-invalid={Boolean(error)}
        id={fieldId}
      />
      {error && <span className="form-error" id={`${fieldId}-error`} role="alert">{error}</span>}
    </div>
  )
}

function AuthPageFrame({
  children,
}: {
  eyebrow: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <div className="inner-page">
      {children}
    </div>
  )
}

export function LoginPage() {
  const { user, status, authError, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [serverError, setServerError] = useState('')
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFields>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: '', password: '' },
  })
  const destination = (location.state as { from?: string } | null)?.from

  if (status === 'loading') {
    return <div className="inner-page"><div className="auth-status-card" role="status">Checking your sign-in…</div></div>
  }
  if (user) {
    return (
      <div className="inner-page">
        <div className="auth-status-card">
          <p>You’re already signed in.</p>
          <Link className="button button-primary" to={user.mustChangePassword ? '/change-password' : roleHomePath(user.role)}>
            Continue to your account
          </Link>
        </div>
      </div>
    )
  }

  async function onSubmit(values: LoginFields) {
    setServerError('')
    try {
      const signedInUser = await login(values.identifier, values.password)
      navigate(
        signedInUser.mustChangePassword ? '/change-password' : destination || roleHomePath(signedInUser.role),
        { replace: true },
      )
    } catch (error) {
      setServerError(getApiErrorMessage(error))
    }
  }

  return (
    <AuthPageFrame
      description="Sign in with the email or mobile number from your approved registration."
      eyebrow="RESIDENT ACCESS"
      title="Welcome back, neighbor."
    >
      <form className="auth-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <span className="auth-form-mark"><ShieldCheck size={24} /></span>
        <h2>Log in to WEVOne</h2>
        <p className="auth-form-subtitle">Sign in after the HOA approves your registration.</p>
        {(serverError || authError) && (
          <div className="form-alert" role="alert">{serverError || authError}</div>
        )}
        <FormField
          {...register('identifier')}
          autoComplete="username"
          error={errors.identifier?.message}
          label="Email or mobile number"
          name="identifier"
          placeholder="name@example.com or mobile number"
        />
        <FormField
          {...register('password')}
          autoComplete="current-password"
          error={errors.password?.message}
          label="Password"
          name="password"
          placeholder="Enter your password"
          type="password"
        />
        <button className="button button-primary auth-submit" disabled={isSubmitting} type="submit">
          {isSubmitting ? 'Signing in…' : 'Sign in'} <ArrowRight size={17} />
        </button>
        <div className="auth-form-footer">
          <span>New to WEVOne?</span>
          <Link to="/register">Sign up</Link>
        </div>
      </form>
    </AuthPageFrame>
  )
}

export function RegisterPage() {
  const [serverError, setServerError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [proofUploadError, setProofUploadError] = useState('')
  const [proofFiles, setProofFiles] = useState<File[]>([])
  const [email, setEmail] = useState('')
  const [registrationToken, setRegistrationToken] = useState('')
  const [emailVerificationRequired, setEmailVerificationRequired] = useState(true)
  const [registrationOptionsLoading, setRegistrationOptionsLoading] = useState(!import.meta.env.DEV)
  const [step, setStep] = useState<'email' | 'code' | 'profile' | 'pending'>('email')
  const [isBusy, setIsBusy] = useState(false)
  const emailForm = useForm<EmailFields>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: '' },
  })
  const codeForm = useForm<VerificationCodeFields>({
    resolver: zodResolver(verificationCodeSchema),
    defaultValues: { code: '' },
  })
  const profileForm = useForm<RegistrationProfileFields>({
    resolver: zodResolver(registrationProfileSchema),
    defaultValues: { fullName: '', phone: '', houseNumber: '', password: '', confirmPassword: '' },
  })
  const { register: registerEmail, handleSubmit: handleEmailSubmit, formState: { errors: emailErrors } } = emailForm
  const { register: registerCode, handleSubmit: handleCodeSubmit, formState: { errors: codeErrors } } = codeForm
  const { register: registerProfile, handleSubmit: handleProfileSubmit, formState: { errors: profileErrors } } = profileForm

  useEffect(() => {
    if (import.meta.env.DEV) return
    let active = true
    api.get<{ emailVerificationRequired: boolean }>('/auth/registration-options')
      .then(({ data }) => {
        if (active) setEmailVerificationRequired(data.emailVerificationRequired)
      })
      .catch((error: unknown) => {
        if (active) setServerError(getApiErrorMessage(error))
      })
      .finally(() => {
        if (active) setRegistrationOptionsLoading(false)
      })
    return () => { active = false }
  }, [])

  async function sendCode(address: string) {
    setServerError('')
    setFeedback('')
    setIsBusy(true)
    const normalizedEmail = address.trim().toLowerCase()
    try {
      if (import.meta.env.DEV) {
        setEmail(normalizedEmail)
        codeForm.reset({ code: '' })
        setStep('code')
        return
      }

      if (!emailVerificationRequired) {
        setEmail(normalizedEmail)
        setStep('profile')
        setFeedback('Email verification is temporarily skipped. Upload proof documents; the HOA must manually confirm your email before approval.')
        return
      }

      await api.post('/auth/register/send-code', { email: normalizedEmail })
      setEmail(normalizedEmail)
      setStep('code')
      codeForm.reset({ code: '' })
      setFeedback('Check your inbox for the 6-digit verification code.')
    } catch (error) {
      setServerError(getApiErrorMessage(error))
    } finally {
      setIsBusy(false)
    }
  }

  async function verifyEmail(values: VerificationCodeFields) {
    setServerError('')
    setFeedback('')
    setIsBusy(true)
    try {
      if (import.meta.env.DEV) {
        setStep('profile')
        return
      }

      const response = await api.post<{ registrationToken: string }>('/auth/register/verify-email', {
        email,
        code: values.code,
      })
      setRegistrationToken(response.data.registrationToken)
      setStep('profile')
    } catch (error) {
      setServerError(getApiErrorMessage(error))
    } finally {
      setIsBusy(false)
    }
  }

  async function submitProfile(values: RegistrationProfileFields) {
    setServerError('')
    if (!import.meta.env.DEV && !emailVerificationRequired && proofFiles.length === 0) {
      setProofUploadError('Upload at least one proof document because email verification is unavailable.')
      return
    }
    setIsBusy(true)
    try {
      const formData = new FormData()
      formData.append('fullName', values.fullName)
      formData.append('phone', values.phone)
      formData.append('houseNumber', values.houseNumber)
      formData.append('password', values.password)
      proofFiles.forEach((file) => formData.append('proofs', file))
      if (import.meta.env.DEV) {
        formData.append('email', email)
        await api.post('/auth/register/demo-submit', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
      } else if (emailVerificationRequired) {
        formData.append('registrationToken', registrationToken)
        await api.post('/auth/register/submit', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
      } else {
        formData.append('email', email)
        await api.post('/auth/register/unverified-submit', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
      }
      setStep('pending')
    } catch (error) {
      setServerError(getApiErrorMessage(error))
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <AuthPageFrame
      description={step === 'pending'
        ? emailVerificationRequired || import.meta.env.DEV
          ? 'The HOA will review your application. You can sign in once it is approved.'
          : 'The HOA will review your application. Since email verification is unavailable, contact the HOA directly to confirm your email and check your application status.'
        : import.meta.env.DEV
          ? 'Enter your email and household details for HOA approval.'
          : emailVerificationRequired
            ? 'Verify your email, enter your household details, and wait for HOA approval.'
            : 'Apply without email verification while SMTP is unavailable. HOA approval and proof documents are still required.'}
      eyebrow="RESIDENT REGISTRATION"
      title={step === 'pending' ? 'Application submitted.' : 'Create your resident account.'}
    >
      {step === 'pending' ? (
        <div className="auth-status-card success-card" role="status">
          <span className="auth-form-mark"><Check size={23} /></span>
          <h2>Thanks, {profileForm.getValues('fullName')}.</h2>
          <p>{emailVerificationRequired || import.meta.env.DEV
            ? 'Your application is waiting for HOA approval. We’ll email you when a decision is made.'
            : 'Your application is waiting for HOA approval. Your email has not been verified, so the HOA must confirm it manually. Email decision notices are unavailable until SMTP is configured.'}</p>
          <Link className="button button-primary" to="/login">Back to sign in <ArrowRight size={16} /></Link>
        </div>
      ) : (
        <div className="auth-form">
          <span className="auth-form-mark"><ShieldCheck size={24} /></span>
          <h2>{step === 'email'
            ? import.meta.env.DEV || !emailVerificationRequired ? 'Start your application' : 'Verify your email'
            : step === 'code' ? 'Enter your code' : 'Your household profile'}</h2>
          {serverError && <div className="form-alert" role="alert">{serverError}</div>}
          {feedback && <p className="form-success" role="status">{feedback}</p>}

          {step === 'email' && (
            <form onSubmit={handleEmailSubmit((values) => void sendCode(values.email))} noValidate>
              {!import.meta.env.DEV && (
                <p className="auth-form-subtitle">
                  {emailVerificationRequired
                    ? 'We’ll send a one-time verification code to this email.'
                    : 'Email verification is temporarily unavailable. The HOA will verify your information and uploaded proof before approval.'}
                </p>
              )}
              <FormField
                {...registerEmail('email')}
                autoComplete="email"
                error={emailErrors.email?.message}
                label="Email address"
                name="email"
                placeholder="name@example.com"
                type="email"
              />
              <button className="button button-primary auth-submit" disabled={isBusy || registrationOptionsLoading} type="submit">
                {isBusy
                  ? emailVerificationRequired || import.meta.env.DEV ? 'Sending code…' : 'Continuing…'
                  : emailVerificationRequired || import.meta.env.DEV
                    ? 'Send verification code'
                    : 'Continue'} <ArrowRight size={17} />
              </button>
            </form>
          )}

          {step === 'code' && (
            <form onSubmit={handleCodeSubmit(verifyEmail)} noValidate>
              <p className="auth-form-subtitle">
                {import.meta.env.DEV
                  ? <>Enter any 6-digit number to verify <strong>{email}</strong>.</>
                  : <>Enter the 6-digit code sent to <strong>{email}</strong>. It expires in 10 minutes.</>}
              </p>
              <FormField
                {...registerCode('code')}
                autoComplete="one-time-code"
                error={codeErrors.code?.message}
                inputMode="numeric"
                label="Verification code"
                name="code"
                placeholder="000000"
              />
              <button className="button button-primary auth-submit" disabled={isBusy} type="submit">
                {isBusy ? 'Verifying…' : 'Verify Email'} <ArrowRight size={17} />
              </button>
              <div className="auth-form-footer">
                <button className="inline-link" disabled={isBusy} onClick={() => void sendCode(email)} type="button">Send a new code</button>
                <button className="inline-link" disabled={isBusy} onClick={() => setStep('email')} type="button">Change email</button>
              </div>
            </form>
          )}

          {step === 'profile' && (
            <form onSubmit={handleProfileSubmit(submitProfile)} noValidate>
             

              <FormField
                {...registerProfile('fullName')}
                autoComplete="name"
                error={profileErrors.fullName?.message}
                label="Full name"
                name="fullName"
                placeholder="Your full name"
              />
              <FormField
                {...registerProfile('phone')}
                autoComplete="tel"
                error={profileErrors.phone?.message}
                label="Mobile number (optional)"
                name="phone"
                placeholder="+63 9XX XXX XXXX"
                type="tel"
              />
              <FormField
                {...registerProfile('houseNumber')}
                autoComplete="off"
                error={profileErrors.houseNumber?.message}
                label="House number"
                maxLength={80}
                name="houseNumber"
                placeholder="House No. 1"
              />
              <FormField
                {...registerProfile('password')}
                autoComplete="new-password"
                error={profileErrors.password?.message}
                label="Create a password"
                name="password"
                placeholder="At least 10 characters"
                type="password"
              />
              <FormField
                {...registerProfile('confirmPassword')}
                autoComplete="new-password"
                error={profileErrors.confirmPassword?.message}
                label="Confirm password"
                name="confirmPassword"
                placeholder="Enter your password again"
                type="password"
              />
              <div className="form-field">
                <label htmlFor="registration-proofs">
                  Proof documents {emailVerificationRequired || import.meta.env.DEV ? '(optional)' : '(required without email verification)'}
                </label>
                <input
                  accept="image/*,.pdf,application/pdf"
                  id="registration-proofs"
                  multiple
                  required={!emailVerificationRequired && !import.meta.env.DEV}
                  onChange={(event) => {
                    const selected = Array.from(event.currentTarget.files ?? [])
                    const invalid = selected.length > 5
                      ? 'Choose no more than 5 proof files.'
                      : selected.some((file) => file.size > 8 * 1024 * 1024)
                        ? 'Each proof file must be 8 MB or smaller.'
                        : ''
                    if (invalid) {
                      event.currentTarget.value = ''
                      setProofFiles([])
                      setProofUploadError(invalid)
                      return
                    }
                    setProofUploadError('')
                    setProofFiles(selected)
                  }}
                  type="file"
                />
                <span className="auth-form-subtitle">
                  {emailVerificationRequired || import.meta.env.DEV
                    ? 'Images or PDFs, up to 5 files and 8 MB each.'
                    : 'At least one image or PDF is required. Upload no more than 5 files, 8 MB each.'}
                </span>
                {proofFiles.length > 0 && (
                  <span className="auth-form-subtitle">{proofFiles.map((file) => file.name).join(', ')}</span>
                )}
                {proofUploadError && <span className="form-error" role="alert">{proofUploadError}</span>}
              </div>
              <button className="button button-primary auth-submit" disabled={isBusy || Boolean(proofUploadError)} type="submit">
                {isBusy ? 'Submitting application…' : 'Submit for HOA approval'} <ArrowRight size={17} />
              </button>
            </form>
          )}

          <div className="auth-form-footer">
            <span>Already have an account?</span>
            <Link to="/login">Sign in</Link>
          </div>
        </div>
      )}
    </AuthPageFrame>
  )
}

export function ActivatePage() {
  const [serverError, setServerError] = useState('')
  const [activated, setActivated] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ActivationFields>({
    resolver: zodResolver(activationSchema),
    defaultValues: { houseNumber: '', activationCode: '', password: '', confirmPassword: '' },
  })

  async function onSubmit(values: ActivationFields) {
    setServerError('')
    try {
      await api.post('/auth/activate', {
        houseNumber: values.houseNumber,
        activationCode: values.activationCode,
        password: values.password,
      })
      setActivated(true)
    } catch (error) {
      setServerError(getApiErrorMessage(error))
    }
  }

  return (
    <AuthPageFrame
      description="Use this page only if the HOA previously created an account and gave you an activation code."
      eyebrow="LEGACY ACCOUNT ACTIVATION"
      title="Activate an existing account."
    >
      {activated ? (
        <div className="auth-status-card success-card" role="status">
          <span className="auth-form-mark"><Check size={23} /></span>
          <h2>Your account is ready.</h2>
          <p>You can now sign in with the password you just created.</p>
          <Link className="button button-primary" to="/login">Go to sign in <ArrowRight size={16} /></Link>
        </div>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit(onSubmit)} noValidate>
          <span className="auth-form-mark"><ShieldCheck size={24} /></span>
          <h2>Activate an existing account</h2>
          {serverError && <div className="form-alert" role="alert">{serverError}</div>}
          <FormField {...register('houseNumber')} autoComplete="off" error={errors.houseNumber?.message} label="House number" name="houseNumber" placeholder="Enter your house number" />
          <FormField {...register('activationCode')} autoComplete="off" error={errors.activationCode?.message} label="One-time activation code" name="activationCode" placeholder="Enter the code from the HOA" />
          <FormField {...register('password')} autoComplete="new-password" error={errors.password?.message} label="Create a password" name="password" placeholder="At least 10 characters" type="password" />
          <FormField {...register('confirmPassword')} autoComplete="new-password" error={errors.confirmPassword?.message} label="Confirm password" name="confirmPassword" placeholder="Enter your password again" type="password" />
          <button className="button button-primary auth-submit" disabled={isSubmitting} type="submit">
            {isSubmitting ? 'Activating…' : 'Activate existing account'} <ArrowRight size={17} />
          </button>
          <div className="auth-form-footer">
            <span>New application?</span>
            <Link to="/register">Sign up</Link>
          </div>
        </form>
      )}
    </AuthPageFrame>
  )
}

export function ChangePasswordPage() {
  const { refresh } = useAuth()
  const [serverError, setServerError] = useState('')
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFields>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  })

  async function onSubmit(values: ChangePasswordFields) {
    setServerError('')
    try {
      await api.post('/auth/change-password', {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      })
      await refresh()
    } catch (error) {
      setServerError(getApiErrorMessage(error))
    }
  }

  return (
    <AuthPageFrame
      description="For your security, update the temporary password before continuing."
      eyebrow="PASSWORD UPDATE REQUIRED"
      title="Choose a new password."
    >
      <form className="auth-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <span className="auth-form-mark"><ShieldCheck size={24} /></span>
        <h2>Update your password</h2>
        {serverError && <div className="form-alert" role="alert">{serverError}</div>}
        <FormField
          {...register('currentPassword')}
          autoComplete="current-password"
          error={errors.currentPassword?.message}
          label="Temporary password"
          name="currentPassword"
          placeholder="Enter your current password"
          type="password"
        />
        <FormField
          {...register('newPassword')}
          autoComplete="new-password"
          error={errors.newPassword?.message}
          label="New password"
          name="newPassword"
          placeholder="At least 10 characters"
          type="password"
        />
        <FormField
          {...register('confirmPassword')}
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          label="Confirm new password"
          name="confirmPassword"
          placeholder="Enter your new password again"
          type="password"
        />
        <button className="button button-primary auth-submit" disabled={isSubmitting} type="submit">
          {isSubmitting ? 'Updating…' : 'Update password'} <ArrowRight size={17} />
        </button>
      </form>
    </AuthPageFrame>
  )
}

export function PortalPage() {
  const { user, logout } = useAuth()
  const [residentHome, setResidentHome] = useState<{
    bills: Array<{
      id: string
      billingMonth: string
      totalCentavos: number
      status: string
      payments: Array<{
        amountCentavos: number
        method: string
        receiptNumber: string | null
        paidAt: string | null
      }>
    }>
    announcements: Array<{
      id: string
      title: string
      body: string
      category: string
      isPinned: boolean
      createdAt: string
    }>
  } | null>(null)
  const [residentHomeError, setResidentHomeError] = useState('')

  useEffect(() => {
    if (user?.role !== 'RESIDENT') return
    let active = true
    Promise.all([
      api.get<{ bills: Array<{
        id: string
        billingMonth: string
        totalCentavos: number
        status: string
        payments: Array<{
          amountCentavos: number
          method: string
          receiptNumber: string | null
          paidAt: string | null
        }>
      }> }>('/billing/mine'),
      api.get<{ announcements: Array<{
        id: string
        title: string
        body: string
        category: string
        isPinned: boolean
        createdAt: string
      }> }>('/announcements/mine'),
    ]).then(([billsResponse, announcementsResponse]) => {
      if (!active) return
      setResidentHome({
        bills: billsResponse.data.bills,
        announcements: announcementsResponse.data.announcements,
      })
    }).catch((requestError: unknown) => {
      if (active) setResidentHomeError(getApiErrorMessage(requestError))
    })
    return () => { active = false }
  }, [user])

  const outstandingBills = residentHome?.bills.filter((bill) => bill.status !== 'PAID') ?? []
  const outstandingCentavos = outstandingBills.reduce((sum, bill) => sum + bill.totalCentavos, 0)
  const recentAnnouncements = [...(residentHome?.announcements ?? [])]
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
    .slice(0, 3)
  const recentTransactions = (residentHome?.bills ?? [])
    .flatMap((bill) => bill.payments.map((payment) => ({
      ...payment,
      billingMonth: bill.billingMonth,
    })))
    .sort((left, right) => new Date(right.paidAt ?? 0).getTime() - new Date(left.paidAt ?? 0).getTime())
    .slice(0, 5)

  if (user?.role === 'ADMIN') return <Navigate replace to="/admin/dashboard" />

  async function signOut() {
    await logout()
  }

  const roleTitle = user?.role === 'STAFF' ? 'Staff workspace' : 'Resident account'

  if (user?.role === 'RESIDENT' && !residentHome && !residentHomeError) {
    return <LoadingState label="Loading your dashboard" variant="page" />
  }

  return (
    <div className="resident-dashboard inner-page">
      {user?.role === 'RESIDENT' ? (
        <>
          <div className="resident-dashboard-heading">
            <div>
              <span className="section-kicker">RESIDENT DASHBOARD</span>
              <h1><span>{getGreeting()},</span> <strong>{user.fullName.split(' ')[0]}.</strong></h1>
              <p>Everything for your household in one place.</p>
            </div>
          </div>
          <section className="resident-balance-card">
            <div className="resident-balance-copy">
              <span>Monthly HOA dues outstanding</span>
              <strong>{residentHome
                ? `₱${(outstandingCentavos / 100).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`
                : residentHomeError ? 'Unavailable' : 'Loading…'}</strong>
              <small>{residentHome
                ? `${outstandingBills.length} unpaid ${outstandingBills.length === 1 ? 'dues bill' : 'dues bills'}`
                : residentHomeError ? 'Unable to load your dues right now' : 'Checking your dues'}</small>
              <Link className="button button-primary" to="/bills">
                View and pay dues <CreditCard size={17} />
              </Link>
            </div>
            <div className="resident-balance-mascot">
              <p className="resident-mascot-bubble">Meow! Don’t forget to pay your monthly HOA dues.</p>
              <img alt="WEVOne cat mascot reminding you to pay your monthly dues" src="/wevone-cat-mascot.png" />
            </div>
          </section>
          {residentHomeError && <p className="resident-home-error" role="alert">{residentHomeError}</p>}

          <section className="resident-home-section">
            <div className="resident-home-section-heading">
              <div><h2>Recent announcements</h2></div>
              <Link className="inline-link" to="/announcements">View all <ArrowRight size={15} /></Link>
            </div>
            {!residentHome ? (
              <div className="resident-home-empty">{residentHomeError ? 'Unable to load announcements right now.' : 'Loading announcements…'}</div>
            ) : recentAnnouncements.length === 0 ? (
              <div className="resident-home-empty">No announcements yet.</div>
            ) : (
              <div className="resident-recent-announcements">
                {recentAnnouncements.map((announcement) => (
                  <article className="resident-recent-announcement" key={announcement.id}>
                    <span className="resident-recent-announcement-icon"><Megaphone size={18} /></span>
                    <div>
                      <div className="resident-announcement-meta">
                        <span>{announcement.category.replace('_', ' ')}</span>
                        {announcement.isPinned && <span>Pinned</span>}
                      </div>
                      <h3>{announcement.title}</h3>
                      <p>{announcement.body}</p>
                      <time dateTime={announcement.createdAt}>{new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium' }).format(new Date(announcement.createdAt))}</time>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="resident-home-section">
            <div className="resident-home-section-heading">
              <div><span className="section-kicker">PAYMENT HISTORY</span><h2>Recent transactions</h2></div>
              <Link className="inline-link" to="/bills">View all bills <ArrowRight size={15} /></Link>
            </div>
            {!residentHome ? (
              <div className="resident-home-empty">{residentHomeError ? 'Unable to load transactions right now.' : 'Loading transactions…'}</div>
            ) : recentTransactions.length === 0 ? (
              <div className="resident-home-empty">Your payment receipts will appear here after a payment is recorded.</div>
            ) : (
              <div className="resident-recent-transactions">
                {recentTransactions.map((payment, index) => (
                  <div className="resident-recent-transaction" key={`${payment.receiptNumber ?? payment.paidAt}-${index}`}>
                    <span className="resident-transaction-check"><Check size={16} /></span>
                    <div>
                      <strong>{payment.receiptNumber ?? 'Payment received'}</strong>
                      <small>{payment.billingMonth} · {payment.method} · {payment.paidAt ? new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium' }).format(new Date(payment.paidAt)) : 'Date unavailable'}</small>
                    </div>
                    <strong>₱{(payment.amountCentavos / 100).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</strong>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="resident-dashboard-grid">
            <Link className="resident-dashboard-card" to="/bills">
              <span className="resident-card-icon"><ReceiptText size={20} /></span>
              <div><h2>My dues</h2><p>{outstandingBills.length} outstanding</p></div>
              <ArrowRight size={17} />
            </Link>
            <Link className="resident-dashboard-card" to="/concerns">
              <span className="resident-card-icon sand"><MessageSquareText size={20} /></span>
              <div><h2>Submit a concern</h2><p>Privately reach HOA staff</p></div>
              <ArrowRight size={17} />
            </Link>
          </div>
          <nav className="resident-bottom-nav" aria-label="Resident navigation">
            <Link className="is-active" to="/portal"><House size={19} /><span>Home</span></Link>
            <Link to="/bills"><ReceiptText size={19} /><span>Bills</span></Link>
            <Link to="/announcements"><Megaphone size={19} /><span>Announcements</span></Link>
            <Link to="/map"><MapPin size={19} /><span>Map</span></Link>
          </nav>
        </>
      ) : (
        <AuthPageFrame
          description="Choose the tools available for your role."
          eyebrow={user?.role.replace('_', ' ') ?? 'STAFF ACCESS'}
          title={`Hello, ${user?.fullName.split(' ')[0] ?? 'team member'}.`}
        >
          <div className="portal-card">
            <div className="portal-card-header">
              <span className="auth-form-mark"><ShieldCheck size={23} /></span>
              <div><h2>{roleTitle}</h2><p>{user?.email || user?.phone}</p></div>
              <button aria-label="Sign out" className="icon-button" onClick={() => void signOut()} type="button"><LogOut size={18} /></button>
            </div>
            <p className="portal-note">Your account is active. Use the links below to open available community services.</p>
        {user?.role === 'STAFF' && (
          <div className="portal-actions">
            <Link className="button button-primary" to="/staff">Staff access <ArrowRight size={16} /></Link>
            <Link className="button button-outline" to="/staff/payment-status">Outstanding dues and receipts <ArrowRight size={16} /></Link>
            <Link className="button button-outline" to="/map">Locate homes on map <ArrowRight size={16} /></Link>
            <Link className="button button-outline" to="/staff/concerns">Resident concerns <ArrowRight size={16} /></Link>
          </div>
        )}
          </div>
        </AuthPageFrame>
      )}
    </div>
  )
}

export function AdminPage() {
  const [serverError, setServerError] = useState('')
  const [serverMessage, setServerMessage] = useState('')

  async function checkAdminAccess() {
    setServerError('')
    setServerMessage('')
    try {
      const response = await api.get<{ message: string }>('/auth/admin/session')
      setServerMessage(response.data.message)
    } catch (error) {
      setServerError(getApiErrorMessage(error))
    }
  }

  return (
    <AuthPageFrame
      description="Review resident applications, monthly charges, and village map information."
      eyebrow="ADMIN"
      title="Admin workspace."
    >
      <div className="portal-card">
        <h2>Account administration</h2>
        <p className="portal-note">Approve resident applications, configure bill rates, and maintain the village map.</p>
        <div className="portal-actions">
          <Link className="button button-primary" to="/admin/applications">Review applications <ArrowRight size={16} /></Link>
          <Link className="button button-outline" to="/admin/dashboard">Dashboard <ArrowRight size={16} /></Link>
          <Link className="button button-outline" to="/admin/residents">Resident accounts <ArrowRight size={16} /></Link>
          <Link className="button button-outline" to="/admin/reports">Reports <ArrowRight size={16} /></Link>
          <Link className="button button-outline" to="/admin/audit">Audit log <ArrowRight size={16} /></Link>
          <Link className="button button-outline" to="/admin/billing">Billing and rates <ArrowRight size={16} /></Link>
          <Link className="button button-outline" to="/admin/map">Edit village map <ArrowRight size={16} /></Link>
          <Link className="button button-outline" to="/staff/payment-status">Payment status / cash <ArrowRight size={16} /></Link>
          <Link className="button button-outline" to="/announcements/manage">Post announcements <ArrowRight size={16} /></Link>
          <Link className="button button-outline" to="/staff/concerns">Resident concerns <ArrowRight size={16} /></Link>
          <button className="button button-outline" onClick={() => void checkAdminAccess()} type="button">Verify server role</button>
        </div>
        {serverMessage && <p className="form-success" role="status">{serverMessage}</p>}
        {serverError && <p className="form-error" role="alert">{serverError}</p>}
      </div>
    </AuthPageFrame>
  )
}

export function StaffPage() {
  const { user } = useAuth()
  const [dashboard, setDashboard] = useState<{
    outstandingBills: number
    outstandingCentavos: number
    openConcerns: number
  } | null>(null)
  const [loading, setLoading] = useState(true)
  const [dashboardError, setDashboardError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([
      api.get<{ rows: Array<{ bill: { status: string; totalCentavos: number } | null }> }>('/billing/status'),
      api.get<{ concerns: Array<{ status: string }> }>('/concerns'),
    ]).then(([billingResponse, concernsResponse]) => {
      if (!active) return
      const outstandingBills = billingResponse.data.rows
        .filter((row) => row.bill && row.bill.status !== 'PAID')
      setDashboard({
        outstandingBills: outstandingBills.length,
        outstandingCentavos: outstandingBills.reduce(
          (total, row) => total + (row.bill?.totalCentavos ?? 0),
          0,
        ),
        openConcerns: concernsResponse.data.concerns
          .filter((concern) => concern.status !== 'RESOLVED').length,
      })
    }).catch((requestError: unknown) => {
      if (active) setDashboardError(getApiErrorMessage(requestError))
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [])

  return (
    <AuthPageFrame
      description={`Welcome, ${user?.fullName.split(' ')[0] ?? 'team member'}. Here is the current operations overview.`}
      eyebrow="STAFF DASHBOARD"
      title="Your dashboard."
    >
      {dashboardError && (
        <div className="admin-feedback is-error" role="alert">
          <CircleAlert size={18} />{dashboardError}
        </div>
      )}
      {loading ? (
        <LoadingState className="admin-panel admin-loading" label="Loading staff dashboard" />
      ) : (
        <div className="admin-metric-grid staff-dashboard-metric-grid">
          <section className="admin-metric">
            <span>Outstanding monthly dues</span>
            <strong>{dashboard?.outstandingBills ?? '—'}</strong>
            <small>Households with an unpaid bill</small>
          </section>
          <section className="admin-metric">
            <span>Outstanding amount</span>
            <strong>{dashboard
              ? new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
                .format(dashboard.outstandingCentavos / 100)
              : '—'}</strong>
            <small>Current month’s unpaid bills</small>
          </section>
          <section className="admin-metric">
            <span>Resident concerns</span>
            <strong>{dashboard?.openConcerns ?? '—'}</strong>
            <small>Open or in-progress concerns</small>
          </section>
        </div>
      )}
      <div className="admin-panel staff-dashboard-note">
        <ShieldCheck size={20} />
        <p>
          Staff tools are available in the sidebar: issue dues receipts, locate homes,
          and review resident concerns. Account approvals, announcements, and reports
          are managed by administrators.
        </p>
      </div>
    </AuthPageFrame>
  )
}

