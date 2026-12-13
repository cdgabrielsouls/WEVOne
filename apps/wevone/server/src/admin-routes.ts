import { BillStatus, PaymentStatus, ResidentApplicationStatus, Role } from '@prisma/client'
import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import {
  requireAuth,
  requirePasswordUpdated,
  requireRole,
} from './auth-middleware.ts'
import {
  EmailConfigurationError,
  EmailDeliveryError,
  sendApplicationDecision,
} from './mail-service.ts'
import { prisma } from './prisma.ts'
import { sanitizeProofFileName } from './proof-documents.ts'
import { createTemporaryPassword } from './security.ts'

const router = Router()
router.use(requireAuth, requirePasswordUpdated, requireRole('ADMIN'))

function csvEscape(value: unknown) {
  const text = value === null || value === undefined ? '' : String(value)
  return `"${text.replaceAll('"', '""')}"`
}

function monthRange(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  const start = new Date(Date.UTC(year, monthNumber - 1, 1))
  const end = new Date(Date.UTC(year, monthNumber, 1))
  return { start, end }
}

function currentMonth() {
  const now = new Date()
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
}

router.get('/dashboard', async (request, response) => {
  const month = typeof request.query.month === 'string' && /^\d{4}-\d{2}$/.test(request.query.month)
    ? request.query.month
    : currentMonth()
  const { start, end } = monthRange(month)

  const [bills, paidPayments, households, residents, activeStaff, auditLogs] = await Promise.all([
    prisma.bill.findMany({
      where: { billingMonth: month },
      select: { id: true, status: true, totalCentavos: true },
    }),
    prisma.payment.findMany({
      where: {
        status: PaymentStatus.SUCCEEDED,
        paidAt: { gte: start, lt: end },
      },
      select: { amountCentavos: true, paidAt: true, method: true },
    }),
    prisma.household.count(),
    prisma.user.count({ where: { role: Role.RESIDENT, isActive: true } }),
    prisma.user.count({ where: { role: { in: [Role.ADMIN, Role.STAFF] }, isActive: true } }),
    prisma.auditLog.count({ where: { createdAt: { gte: start, lt: end } } }),
  ])

  const paidCount = bills.filter((bill) => bill.status === BillStatus.PAID).length
  const unpaidCount = bills.filter((bill) => bill.status !== BillStatus.PAID).length
  const collectionRate = bills.length ? Math.round((paidCount / bills.length) * 100) : 0
  const totalCollected = paidPayments.reduce((sum, payment) => sum + payment.amountCentavos, 0)

  const methodTotals = Object.values([
    'GCASH', 'MAYA', 'CARD', 'QRPH', 'CASH', 'OTHER',
  ] as const).map((method) => ({
    method,
    amountCentavos: paidPayments
      .filter((payment) => payment.method === method)
      .reduce((sum, payment) => sum + payment.amountCentavos, 0),
  }))

  const lastSixMonths: Array<{ month: string; collectedCentavos: number }> = []
  for (let offset = 5; offset >= 0; offset -= 1) {
    const [year, monthNumber] = month.split('-').map(Number)
    const date = new Date(Date.UTC(year, monthNumber - 1 - offset, 1))
    const chartMonth = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
    const range = monthRange(chartMonth)
    const payments = await prisma.payment.aggregate({
      where: {
        status: PaymentStatus.SUCCEEDED,
        paidAt: { gte: range.start, lt: range.end },
      },
      _sum: { amountCentavos: true },
    })
    lastSixMonths.push({
      month: chartMonth,
      collectedCentavos: payments._sum.amountCentavos ?? 0,
    })
  }

  response.json({
    month,
    metrics: {
      collectionRate,
      totalCollected,
      unpaidCount,
      householdCount: households,
      activeResidentCount: residents,
      activeStaffCount: activeStaff,
      auditCount: auditLogs,
    },
    methodTotals,
    chart: lastSixMonths,
  })
})

router.get('/reports/payments.csv', async (request, response) => {
  const month = typeof request.query.month === 'string' && /^\d{4}-\d{2}$/.test(request.query.month)
    ? request.query.month
    : currentMonth()
  const payments = await prisma.payment.findMany({
    where: {
      OR: [
        { status: PaymentStatus.SUCCEEDED, bill: { billingMonth: month } },
        { status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED] }, bill: { billingMonth: month } },
      ],
    },
    include: {
      bill: {
        include: {
          household: {
            select: { houseNumber: true, resident: { select: { fullName: true } } },
          },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  })
  const rows = [
    ['House Number', 'Resident', 'Billing Month', 'Amount (PHP)', 'Method', 'Provider', 'Status', 'Receipt', 'Paid At'],
    ...payments.map((payment) => [
      payment.bill.household.houseNumber,
      payment.bill.household.resident?.fullName ?? '',
      payment.bill.billingMonth,
      (payment.amountCentavos / 100).toFixed(2),
      payment.method,
      payment.provider ?? '',
      payment.status,
      payment.receiptNumber ?? '',
      payment.paidAt?.toISOString() ?? '',
    ]),
  ]
  const csv = rows.map((row) => row.map(csvEscape).join(',')).join('\r\n')
  response.setHeader('Content-Type', 'text/csv; charset=utf-8')
  response.setHeader('Content-Disposition', `attachment; filename="wevone-payments-${month}.csv"`)
  response.send(`\uFEFF${csv}`)
})

router.get('/reports/concerns.csv', async (_request, response) => {
  const concerns = await prisma.concern.findMany({
    include: {
      user: {
        select: {
          fullName: true,
          email: true,
          phone: true,
          household: { select: { houseNumber: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  })
  const rows = [
    ['Submitted At', 'Resident', 'House Number', 'Email', 'Phone', 'Status', 'Subject', 'Message'],
    ...concerns.map((concern) => [
      concern.createdAt.toISOString(),
      concern.user.fullName,
      concern.user.household?.houseNumber ?? '',
      concern.user.email ?? '',
      concern.user.phone ?? '',
      concern.status,
      concern.subject,
      concern.message,
    ]),
  ]
  const csv = rows.map((row) => row.map(csvEscape).join(',')).join('\r\n')
  response.setHeader('Content-Type', 'text/csv; charset=utf-8')
  response.setHeader('Content-Disposition', 'attachment; filename="wevone-concerns.csv"')
  response.send(`\uFEFF${csv}`)
})

router.get('/audit', async (request, response) => {
  const limit = typeof request.query.limit === 'string'
    ? Math.max(1, Math.min(200, Number(request.query.limit) || 100))
    : 100
  const logs = await prisma.auditLog.findMany({
    take: limit,
    orderBy: { createdAt: 'desc' },
    include: { user: { select: { fullName: true, role: true } } },
  })
  response.json({ logs })
})

router.get('/residents', async (_request, response) => {
  const users = await prisma.user.findMany({
    where: { role: Role.RESIDENT },
    orderBy: { fullName: 'asc' },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      isActive: true,
      createdAt: true,
      household: { select: { id: true, houseNumber: true } },
    },
  })
  response.json({ users })
})

router.post('/staff', async (request, response) => {
  const parsed = z.object({
    email: z.string().trim().toLowerCase().email().max(254),
    fullName: z.string().trim().min(2).max(100),
  }).safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter a valid staff name and email address.' })
    return
  }

  const admin = request.authUser
  if (!admin) {
    response.status(401).json({ error: 'Authentication required.' })
    return
  }

  const temporaryPassword = createTemporaryPassword()
  const passwordHash = await bcrypt.hash(temporaryPassword, 12)
  const staff = await prisma.$transaction(async (transaction) => {
    const user = await transaction.user.create({
      data: {
        email: parsed.data.email,
        fullName: parsed.data.fullName,
        passwordHash,
        role: Role.STAFF,
        isActive: true,
        mustChangePassword: true,
      },
      select: { id: true, email: true, fullName: true },
    })
    await transaction.auditLog.create({
      data: {
        userId: admin.id,
        action: 'STAFF_ACCOUNT_CREATED',
        entity: 'User',
        entityId: user.id,
      },
    })
    return user
  })

  response.status(201).json({
    message: 'Staff account created. Share the temporary password securely; it must be changed at first sign-in.',
    staff,
    temporaryPassword,
  })
})

router.patch('/residents/:residentId/status', async (request, response) => {
  const parsed = z.object({ isActive: z.boolean() }).safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Choose whether to activate or disable this resident account.' })
    return
  }
  const residentId = request.params.residentId
  if (typeof residentId !== 'string' || !residentId) {
    response.status(404).json({ error: 'Resident account not found.' })
    return
  }
  const admin = request.authUser
  if (!admin) {
    response.status(401).json({ error: 'Authentication required.' })
    return
  }

  const result = await prisma.$transaction(async (transaction) => {
    const resident = await transaction.user.findFirst({
      where: { id: residentId, role: Role.RESIDENT },
      select: { id: true, isActive: true },
    })
    if (!resident) return { kind: 'not-found' as const }
    if (resident.isActive === parsed.data.isActive) {
      return { kind: 'unchanged' as const, isActive: resident.isActive }
    }

    await transaction.user.update({
      where: { id: resident.id },
      data: { isActive: parsed.data.isActive },
    })
    await transaction.auditLog.create({
      data: {
        userId: admin.id,
        action: parsed.data.isActive ? 'RESIDENT_ACCOUNT_ACTIVATED' : 'RESIDENT_ACCOUNT_DISABLED',
        entity: 'User',
        entityId: resident.id,
      },
    })
    return { kind: 'updated' as const, isActive: parsed.data.isActive }
  })

  if (result.kind === 'not-found') {
    response.status(404).json({ error: 'Resident account not found.' })
    return
  }

  response.json({
    message: result.kind === 'unchanged'
      ? `This resident account is already ${result.isActive ? 'active' : 'disabled'}.`
      : `Resident account ${result.isActive ? 'activated' : 'disabled'}.`,
    isActive: result.isActive,
  })
})

router.delete('/residents/:residentId', async (request, response) => {
  const residentId = request.params.residentId
  if (typeof residentId !== 'string' || !residentId) {
    response.status(404).json({ error: 'Resident account not found.' })
    return
  }
  const admin = request.authUser
  if (!admin) {
    response.status(401).json({ error: 'Authentication required.' })
    return
  }

  const deleted = await prisma.$transaction(async (transaction) => {
    const resident = await transaction.user.findFirst({
      where: { id: residentId, role: Role.RESIDENT },
      select: {
        id: true,
        email: true,
        household: { select: { id: true } },
      },
    })
    if (!resident) return false

    if (resident.household) {
      await transaction.mapMarker.deleteMany({
        where: { householdId: resident.household.id },
      })
    }
    if (resident.email) {
      await transaction.residentApplication.deleteMany({
        where: { email: resident.email },
      })
      await transaction.emailVerification.deleteMany({
        where: { email: resident.email },
      })
    }
    await transaction.user.delete({ where: { id: resident.id } })
    await transaction.auditLog.create({
      data: {
        userId: admin.id,
        action: 'RESIDENT_ACCOUNT_DELETED',
        entity: 'User',
        entityId: resident.id,
      },
    })
    return true
  })

  if (!deleted) {
    response.status(404).json({ error: 'Resident account not found.' })
    return
  }
  response.json({
    message: 'Resident account deleted. Household and dues/payment history were retained.',
  })
})

router.get('/applications', async (_request, response) => {
  const applications = await prisma.residentApplication.findMany({
    where: { status: ResidentApplicationStatus.PENDING },
    select: {
      id: true,
      email: true,
      emailVerified: true,
      fullName: true,
      phone: true,
      houseNumber: true,
      createdAt: true,
      proofs: {
        select: {
          id: true,
          fileName: true,
          mimeType: true,
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  })
  response.json({ applications })
})

router.get('/applications/:applicationId/proofs/:proofId', async (request, response) => {
  const { applicationId, proofId } = request.params
  if (typeof applicationId !== 'string' || typeof proofId !== 'string') {
    response.status(404).json({ error: 'Proof document not found.' })
    return
  }

  const proof = await prisma.residentApplicationProof.findFirst({
    where: { id: proofId, applicationId },
    select: { fileName: true, mimeType: true, data: true },
  })
  if (!proof) {
    response.status(404).json({ error: 'Proof document not found.' })
    return
  }

  const fileName = sanitizeProofFileName(proof.fileName)
  response
    .setHeader('Content-Type', proof.mimeType)
    .setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
    .setHeader('Content-Length', proof.data.byteLength)
    .setHeader('X-Content-Type-Options', 'nosniff')
    .setHeader('Cache-Control', 'private, no-store')
    .send(Buffer.from(proof.data))
})

router.post('/applications/:applicationId/decision', async (request, response) => {
  const parsed = z.object({
    decision: z.enum(['APPROVE', 'REJECT']),
    confirmUnverifiedEmail: z.boolean().optional(),
  }).safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Choose whether to approve or reject this application.' })
    return
  }

  const admin = request.authUser
  if (!admin) {
    response.status(401).json({ error: 'Authentication required.' })
    return
  }
  const applicationId = request.params.applicationId
  if (typeof applicationId !== 'string' || !applicationId) {
    response.status(404).json({ error: 'Application not found.' })
    return
  }

  const result = await prisma.$transaction(async (transaction) => {
    const application = await transaction.residentApplication.findUnique({
      where: { id: applicationId },
    })
    if (!application) return { kind: 'not-found' as const }
    if (application.status !== ResidentApplicationStatus.PENDING) {
      return { kind: 'already-reviewed' as const }
    }

    const now = new Date()
    if (parsed.data.decision === 'APPROVE') {
      if (!application.emailVerified && !parsed.data.confirmUnverifiedEmail) {
        return { kind: 'email-unverified' as const }
      }
      if (!application.passwordHash) return { kind: 'missing-password' as const }
      if (await transaction.user.findUnique({ where: { email: application.email }, select: { id: true } })) {
        return { kind: 'email-conflict' as const }
      }
      if (application.phone && await transaction.user.findUnique({
        where: { phone: application.phone },
        select: { id: true },
      })) {
        return { kind: 'phone-conflict' as const }
      }
      if (await transaction.household.findUnique({
        where: { houseNumber: application.houseNumber },
        select: { id: true },
      })) {
        return { kind: 'house-conflict' as const }
      }

      const user = await transaction.user.create({
        data: {
          role: Role.RESIDENT,
          fullName: application.fullName,
          email: application.email,
          phone: application.phone,
          passwordHash: application.passwordHash,
          isActive: true,
          mustChangePassword: false,
          household: {
            create: {
              houseNumber: application.houseNumber,
              block: null,
              lot: null,
            },
          },
        },
      })
      await transaction.residentApplication.update({
        where: { id: application.id },
        data: {
          status: ResidentApplicationStatus.APPROVED,
          passwordHash: null,
          pendingEmail: null,
          reservedHouseNumber: null,
          reviewedAt: now,
          reviewedById: admin.id,
        },
      })
      await transaction.auditLog.create({
        data: {
          userId: admin.id,
          action: 'RESIDENT_APPLICATION_APPROVED',
          entity: 'ResidentApplication',
          entityId: application.id,
        },
      })
      return { kind: 'approved' as const, email: application.email, userId: user.id }
    }

    await transaction.residentApplication.update({
      where: { id: application.id },
      data: {
        status: ResidentApplicationStatus.REJECTED,
        passwordHash: null,
        pendingEmail: null,
        reservedHouseNumber: null,
        reviewedAt: now,
        reviewedById: admin.id,
      },
    })
    await transaction.auditLog.create({
      data: {
        userId: admin.id,
        action: 'RESIDENT_APPLICATION_REJECTED',
        entity: 'ResidentApplication',
        entityId: application.id,
      },
    })
    return { kind: 'rejected' as const, email: application.email }
  })

  if (result.kind === 'not-found') {
    response.status(404).json({ error: 'Application not found.' })
    return
  }
  if (result.kind === 'already-reviewed') {
    response.status(409).json({ error: 'This application has already been reviewed.' })
    return
  }
  if (result.kind === 'email-unverified') {
    response.status(409).json({ error: 'Confirm the applicant’s identity and email directly with the HOA before approving.' })
    return
  }
  if (result.kind === 'missing-password') {
    response.status(409).json({ error: 'This application is missing account credentials and cannot be approved.' })
    return
  }
  if (result.kind === 'email-conflict') {
    response.status(409).json({ error: 'This email is already associated with an account.' })
    return
  }
  if (result.kind === 'phone-conflict') {
    response.status(409).json({ error: 'This mobile number is already associated with an account.' })
    return
  }
  if (result.kind === 'house-conflict') {
    response.status(409).json({ error: 'This house number is already assigned to an account.' })
    return
  }

  let notificationWarning: string | null = null
  try {
    await sendApplicationDecision(result.email, result.kind === 'approved')
  } catch (error) {
    if (!(error instanceof EmailDeliveryError || error instanceof EmailConfigurationError)) throw error
    console.error('Could not send resident application decision email.', error.cause ?? error)
    notificationWarning = 'The decision was saved, but its email notification could not be sent.'
  }

  response.json({
    message: result.kind === 'approved' ? 'Resident application approved.' : 'Resident application rejected.',
    notificationWarning,
  })
})

export default router
