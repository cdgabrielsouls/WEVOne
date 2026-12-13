import { Router } from 'express'
import type { NextFunction, Request, Response } from 'express'
import rateLimit from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import multer from 'multer'
import { z } from 'zod'
import {
  authCookieMaxAge,
  authCookieName,
  config,
} from './config.ts'
import {
  requireAuth,
  requirePasswordUpdated,
  requireRole,
} from './auth-middleware.ts'
import { prisma } from './prisma.ts'
import { detectProofMimeType, sanitizeProofFileName } from './proof-documents.ts'
import type { ProofMimeType } from './proof-documents.ts'
import {
  createEmailVerificationCode,
  createRegistrationToken,
  createTemporaryPassword,
  hashActivationCode,
  hashEmailVerificationCode,
  hashRegistrationToken,
  isValidHouseNumber,
} from './security.ts'
import { canSubmitWithoutEmailVerification } from './registration-policy.ts'
import {
  EmailDeliveryError,
  isBrevoSmtpConfigured,
  sendVerificationCode,
} from './mail-service.ts'

const router = Router()
const passwordSchema = z.string().min(10).max(128)
const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(128),
})
const activationSchema = z.object({
  houseNumber: z.string().trim().min(1).max(80),
  activationCode: z.string().trim().min(6).max(64),
  password: passwordSchema,
})
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
})
const sendVerificationSchema = z.object({
  email: z.string().trim().email().max(254),
})
const verifyEmailSchema = z.object({
  email: z.string().trim().email().max(254),
  code: z.string().regex(/^\d{6}$/),
})
const residentRegistrationProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(7).max(32).optional().or(z.literal('')),
  houseNumber: z.string().trim().refine(isValidHouseNumber, 'Enter a house number no longer than 80 characters.'),
  password: passwordSchema,
})
const residentRegistrationSchema = residentRegistrationProfileSchema.extend({
  registrationToken: z.string().min(32).max(128),
})
const unverifiedResidentRegistrationSchema = residentRegistrationProfileSchema.extend({
  email: z.string().trim().email().max(254),
})

const registrationProofUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 8 * 1024 * 1024,
    files: 5,
    fields: 8,
    fieldSize: 64 * 1024,
    parts: 13,
  },
}).array('proofs', 5)

function parseRegistrationProofs(request: Request, response: Response, next: NextFunction) {
  registrationProofUpload(request, response, (error) => {
    if (error instanceof multer.MulterError) {
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? 'Each proof file must be 8 MB or smaller.'
        : error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE'
          ? 'Upload no more than 5 proof files.'
          : 'The proof upload could not be processed.'
      response.status(400).json({ error: message })
      return
    }
    if (error) {
      next(error)
      return
    }
    next()
  })
}

type StoredRegistrationProof = {
  fileName: string
  mimeType: ProofMimeType
  data: Buffer
}

function getRegistrationProofs(request: Request): StoredRegistrationProof[] | null {
  const files = Array.isArray(request.files) ? request.files : []
  const proofs: StoredRegistrationProof[] = []
  for (const file of files) {
    const mimeType = detectProofMimeType(file.buffer)
    if (!mimeType) return null
    proofs.push({
      fileName: sanitizeProofFileName(file.originalname),
      mimeType,
      data: file.buffer,
    })
  }
  return proofs
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_request, response) => {
    response.status(429).json({ error: 'Too many sign-in attempts. Please try again later.' })
  },
})
const activationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_request, response) => {
    response.status(429).json({ error: 'Too many activation attempts. Please try again later.' })
  },
})
const verificationSendLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_request, response) => {
    response.status(429).json({ error: 'Too many verification emails requested. Please try again later.' })
  },
})
const verificationCheckLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_request, response) => {
    response.status(429).json({ error: 'Too many verification attempts. Please try again later.' })
  },
})
const registrationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_request, response) => {
    response.status(429).json({ error: 'Too many registration attempts. Please try again later.' })
  },
})

async function createPendingResidentApplication(
  profile: z.infer<typeof residentRegistrationProfileSchema>,
  options: { registrationTokenHash?: string; demoEmail?: string },
  proofs: StoredRegistrationProof[],
) {
  const now = new Date()
  return prisma.$transaction(async (transaction) => {
    const verification = options.registrationTokenHash
      ? await transaction.emailVerification.findUnique({
        where: { registrationTokenHash: options.registrationTokenHash },
      })
      : null
    if (
      options.registrationTokenHash
      && (
        !verification
        || !verification.verifiedAt
        || verification.consumedAt
        || !verification.registrationTokenExpiresAt
        || verification.registrationTokenExpiresAt <= now
      )
    ) {
      return { kind: 'invalid-token' as const }
    }

    const email = verification?.email ?? options.demoEmail
    if (!email) return { kind: 'invalid-token' as const }

    if (await transaction.user.findUnique({ where: { email }, select: { id: true } })) {
      return { kind: 'email-used' as const }
    }
    if (await transaction.residentApplication.findUnique({
      where: { pendingEmail: email },
      select: { id: true },
    })) {
      return { kind: 'email-pending' as const }
    }
    if (await transaction.household.findUnique({ where: { houseNumber: profile.houseNumber }, select: { id: true } })) {
      return { kind: 'house-used' as const }
    }
    if (await transaction.residentApplication.findUnique({
      where: { reservedHouseNumber: profile.houseNumber },
      select: { id: true },
    })) {
      return { kind: 'house-pending' as const }
    }

    if (verification && options.registrationTokenHash) {
      const claimed = await transaction.emailVerification.updateMany({
        where: {
          id: verification.id,
          registrationTokenHash: options.registrationTokenHash,
          consumedAt: null,
          registrationTokenExpiresAt: { gt: now },
        },
        data: { consumedAt: now },
      })
      if (claimed.count !== 1) return { kind: 'invalid-token' as const }
    }

    const application = await transaction.residentApplication.create({
      data: {
        email,
        emailVerified: Boolean(verification?.verifiedAt),
        pendingEmail: email,
        fullName: profile.fullName,
        phone: profile.phone || null,
        houseNumber: profile.houseNumber,
        reservedHouseNumber: profile.houseNumber,
        passwordHash: await bcrypt.hash(profile.password, 12),
        proofs: {
          create: proofs.map((proof) => ({
            fileName: proof.fileName,
            mimeType: proof.mimeType,
            data: new Uint8Array(proof.data),
          })),
        },
      },
    })
    return { kind: 'created' as const, application }
  })
}

function respondToRegistration(
  response: Response,
  result: Awaited<ReturnType<typeof createPendingResidentApplication>>,
) {
  if (result.kind === 'invalid-token') {
    response.status(400).json({ error: 'Your verified signup session expired. Please verify your email again.' })
    return
  }
  if (result.kind === 'email-used') {
    response.status(409).json({ error: 'This email already has an account. Please sign in instead.' })
    return
  }
  if (result.kind === 'email-pending') {
    response.status(409).json({ error: 'An application with this email is already waiting for HOA approval.' })
    return
  }
  if (result.kind === 'house-used' || result.kind === 'house-pending') {
    response.status(409).json({ error: 'That house number already has an account or a pending application.' })
    return
  }

  response.status(201).json({
    message: 'Your application has been submitted. You can sign in after the HOA approves it.',
    applicationId: result.application.id,
  })
}

function setAuthCookie(response: Response, userId: string) {
  const token = jwt.sign({ sub: userId }, config.JWT_SECRET, { expiresIn: '8h' })
  response.cookie(authCookieName, token, {
    httpOnly: true,
    secure: config.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: authCookieMaxAge,
  })
}

function clearAuthCookie(response: Response) {
  response.clearCookie(authCookieName, {
    httpOnly: true,
    secure: config.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  })
}

router.post('/login', loginLimiter, async (request, response) => {
  const parsed = loginSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter your email or mobile number and password.' })
    return
  }

  const identifier = parsed.data.identifier.trim()
  const normalizedIdentifier = identifier.includes('@')
    ? identifier.toLowerCase()
    : identifier.replace(/[\s()-]/g, '')
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { email: normalizedIdentifier },
        { phone: normalizedIdentifier },
      ],
    },
  })

  if (!user || !user.isActive || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    response.status(401).json({ error: 'The email, mobile number, or password is incorrect.' })
    return
  }

  setAuthCookie(response, user.id)
  response.json({
    user: {
      id: user.id,
      role: user.role,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      mustChangePassword: user.mustChangePassword,
    },
  })
})

router.get('/registration-options', (_request, response) => {
  response.json({
    emailVerificationRequired: !canSubmitWithoutEmailVerification(
      isBrevoSmtpConfigured(),
      config.ALLOW_UNVERIFIED_REGISTRATION,
    ),
  })
})

router.post('/register/send-code', verificationSendLimiter, async (request, response) => {
  const parsed = sendVerificationSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter a valid email address.' })
    return
  }

  const email = parsed.data.email.toLowerCase()
  if (!isBrevoSmtpConfigured()) {
    response.status(503).json({ error: 'Email verification is temporarily unavailable. Please contact the HOA.' })
    return
  }

  const [existingUser, pendingApplication, previousVerification] = await Promise.all([
    prisma.user.findUnique({ where: { email }, select: { id: true } }),
    prisma.residentApplication.findUnique({ where: { pendingEmail: email }, select: { id: true } }),
    prisma.emailVerification.findUnique({ where: { email }, select: { id: true, sentAt: true } }),
  ])
  if (existingUser) {
    response.status(409).json({ error: 'This email already has an account. Please sign in instead.' })
    return
  }
  if (pendingApplication) {
    response.status(409).json({ error: 'An application with this email is already waiting for HOA approval.' })
    return
  }
  if (previousVerification && Date.now() - previousVerification.sentAt.getTime() < 60_000) {
    response.status(429).json({ error: 'Please wait one minute before requesting another code.' })
    return
  }

  const code = createEmailVerificationCode()
  const now = new Date()
  await prisma.emailVerification.upsert({
    where: { email },
    update: {
      codeHash: hashEmailVerificationCode(email, code, config.JWT_SECRET),
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
      attempts: 0,
      sentAt: now,
      verifiedAt: null,
      registrationTokenHash: null,
      registrationTokenExpiresAt: null,
      consumedAt: null,
    },
    create: {
      email,
      codeHash: hashEmailVerificationCode(email, code, config.JWT_SECRET),
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
      sentAt: now,
    },
  })

  try {
    await sendVerificationCode(email, code)
  } catch (error) {
    if (!(error instanceof EmailDeliveryError)) throw error
    console.error('Brevo SMTP failed to send a resident verification email.', error.cause)
    await prisma.emailVerification.update({
      where: { email },
      data: { expiresAt: new Date() },
    })
    response.status(502).json({ error: 'We could not send the verification email. Please try again shortly.' })
    return
  }

  response.json({ message: 'A verification code has been sent to your email.' })
})

router.post('/register/verify-email', verificationCheckLimiter, async (request, response) => {
  const parsed = verifyEmailSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter your email and the 6-digit verification code.' })
    return
  }

  const email = parsed.data.email.toLowerCase()
  const verification = await prisma.emailVerification.findUnique({ where: { email } })
  const now = new Date()
  if (
    !verification
    || verification.expiresAt <= now
    || verification.consumedAt
    || verification.verifiedAt
    || verification.attempts >= 5
  ) {
    response.status(400).json({ error: 'That code is invalid or expired. Request a new code and try again.' })
    return
  }

  const expectedHash = hashEmailVerificationCode(email, parsed.data.code, config.JWT_SECRET)
  if (verification.codeHash !== expectedHash) {
    await prisma.emailVerification.updateMany({
      where: { id: verification.id, verifiedAt: null, consumedAt: null, attempts: { lt: 5 } },
      data: { attempts: { increment: 1 } },
    })
    response.status(400).json({ error: 'That code is invalid or expired. Request a new code and try again.' })
    return
  }

  const registrationToken = createRegistrationToken()
  const updated = await prisma.emailVerification.updateMany({
    where: {
      id: verification.id,
      verifiedAt: null,
      consumedAt: null,
      expiresAt: { gt: now },
      attempts: { lt: 5 },
      codeHash: expectedHash,
    },
    data: {
      verifiedAt: now,
      registrationTokenHash: hashRegistrationToken(registrationToken, config.JWT_SECRET),
      registrationTokenExpiresAt: new Date(now.getTime() + 60 * 60 * 1000),
    },
  })
  if (updated.count !== 1) {
    response.status(400).json({ error: 'That code is invalid or expired. Request a new code and try again.' })
    return
  }

  response.json({ registrationToken })
})

router.post('/register/demo-submit', registrationLimiter, parseRegistrationProofs, async (request, response) => {
  if (!config.DEMO_REGISTRATION_ENABLED || config.NODE_ENV === 'production') {
    response.status(404).json({ error: 'Not found.' })
    return
  }

  const parsed = unverifiedResidentRegistrationSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter your email, name, house number, and a password of at least 10 characters.' })
    return
  }

  const proofs = getRegistrationProofs(request)
  if (!proofs) {
    response.status(400).json({ error: 'Proofs must be valid image files or PDFs.' })
    return
  }

  const { email, ...profile } = parsed.data
  const result = await createPendingResidentApplication(profile, { demoEmail: email.toLowerCase() }, proofs)
  respondToRegistration(response, result)
})

router.post('/register/unverified-submit', registrationLimiter, parseRegistrationProofs, async (request, response) => {
  if (!canSubmitWithoutEmailVerification(
    isBrevoSmtpConfigured(),
    config.ALLOW_UNVERIFIED_REGISTRATION,
  )) {
    response.status(404).json({ error: 'Not found.' })
    return
  }

  const parsed = unverifiedResidentRegistrationSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter your email, name, house number, and a password of at least 10 characters.' })
    return
  }

  const proofs = getRegistrationProofs(request)
  if (!proofs) {
    response.status(400).json({ error: 'Proofs must be valid image files or PDFs.' })
    return
  }
  if (proofs.length === 0) {
    response.status(400).json({ error: 'Upload at least one proof document because email verification is unavailable.' })
    return
  }

  const { email, ...profile } = parsed.data
  const result = await createPendingResidentApplication(profile, { demoEmail: email.toLowerCase() }, proofs)
  respondToRegistration(response, result)
})

router.post('/register/submit', registrationLimiter, parseRegistrationProofs, async (request, response) => {
  const parsed = residentRegistrationSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter your name, house number, and a password of at least 10 characters.' })
    return
  }

  const proofs = getRegistrationProofs(request)
  if (!proofs) {
    response.status(400).json({ error: 'Proofs must be valid image files or PDFs.' })
    return
  }

  const { registrationToken, ...profile } = parsed.data
  const registrationTokenHash = hashRegistrationToken(registrationToken, config.JWT_SECRET)
  const result = await createPendingResidentApplication(profile, { registrationTokenHash }, proofs)
  respondToRegistration(response, result)
})

router.post('/activate', activationLimiter, async (request, response) => {
  const parsed = activationSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter a house number, activation code, and password of at least 10 characters.' })
    return
  }

  const codeHash = hashActivationCode(parsed.data.activationCode)
  const household = await prisma.household.findUnique({
    where: { houseNumber: parsed.data.houseNumber },
    include: { resident: true },
  })
  const activation = household?.resident
    ? await prisma.activationCode.findUnique({
      where: { userId: household.resident.id },
    })
    : null
  const now = new Date()

  if (
    !household?.resident
    || household.resident.isActive
    || !activation
    || activation.usedAt
    || activation.expiresAt <= now
    || activation.codeHash !== codeHash
  ) {
    response.status(400).json({ error: 'The house number or activation code is invalid or expired.' })
    return
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 12)
  const residentId = household.resident.id
  const activationResult = await prisma.$transaction(async (transaction) => {
    const claimed = await transaction.activationCode.updateMany({
      where: {
        id: activation.id,
        usedAt: null,
        expiresAt: { gt: now },
        codeHash,
      },
      data: { usedAt: now },
    })
    if (claimed.count !== 1) return false

    await transaction.user.update({
      where: { id: residentId },
      data: {
        passwordHash,
        isActive: true,
        mustChangePassword: false,
      },
    })
    await transaction.auditLog.create({
      data: {
        userId: residentId,
        action: 'ACCOUNT_ACTIVATED',
        entity: 'User',
        entityId: residentId,
      },
    })
    return true
  })

  if (!activationResult) {
    response.status(400).json({ error: 'The house number or activation code is invalid or expired.' })
    return
  }

  response.status(201).json({ message: 'Your account is activated. You can now sign in.' })
})

router.get('/me', requireAuth, (request, response) => {
  response.json({ user: request.authUser })
})

router.post('/logout', (_request, response) => {
  clearAuthCookie(response)
  response.status(204).end()
})

router.post('/change-password', requireAuth, async (request, response) => {
  const parsed = changePasswordSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter your current password and a new password of at least 10 characters.' })
    return
  }
  const authUser = request.authUser
  if (!authUser) {
    response.status(401).json({ error: 'Authentication required.' })
    return
  }

  const user = await prisma.user.findUnique({ where: { id: authUser.id } })
  if (!user || !(await bcrypt.compare(parsed.data.currentPassword, user.passwordHash))) {
    response.status(400).json({ error: 'Your current password is incorrect.' })
    return
  }

  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12)
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, mustChangePassword: false },
    }),
    prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'PASSWORD_CHANGED',
        entity: 'User',
        entityId: user.id,
      },
    }),
  ])
  response.json({ message: 'Your password has been updated.' })
})

router.get(
  '/admin/session',
  requireAuth,
  requirePasswordUpdated,
  requireRole('ADMIN'),
  (request, response) => {
    response.json({ role: request.authUser?.role, message: 'Admin access granted.' })
  },
)

router.get(
  '/staff/session',
  requireAuth,
  requirePasswordUpdated,
  requireRole('ADMIN', 'STAFF'),
  (request, response) => {
    response.json({ role: request.authUser?.role, message: 'Staff access granted.' })
  },
)

router.post(
  '/admin/users/:userId/reset-password',
  requireAuth,
  requirePasswordUpdated,
  requireRole('ADMIN'),
  async (request, response) => {
    const admin = request.authUser
    if (!admin) {
      response.status(401).json({ error: 'Authentication required.' })
      return
    }

    const userId = request.params.userId
    if (typeof userId !== 'string' || userId.length === 0) {
      response.status(404).json({ error: 'Account not found.' })
      return
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    })
    if (!user || user.role === 'ADMIN') {
      response.status(404).json({ error: 'Account not found.' })
      return
    }

    const temporaryPassword = createTemporaryPassword()
    const passwordHash = await bcrypt.hash(temporaryPassword, 12)
    const now = new Date()
    await prisma.$transaction(async (transaction) => {
      await transaction.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          mustChangePassword: true,
        },
      })
      await transaction.activationCode.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      })
      await transaction.auditLog.create({
        data: {
          userId: admin.id,
          action: 'PASSWORD_RESET_BY_ADMIN',
          entity: 'User',
          entityId: user.id,
        },
      })
    })

    response.json({ temporaryPassword, mustChangePassword: true })
  },
)

export default router
