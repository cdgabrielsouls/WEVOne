import { randomBytes } from 'node:crypto'
import { BillStatus, PaymentMethod, PaymentStatus } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import {
  requireAuth,
  requirePasswordUpdated,
  requireRole,
} from './auth-middleware.ts'
import { prisma } from './prisma.ts'

const router = Router()
const monthSchema = z.string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Enter a month in YYYY-MM format.')
  .refine((value) => Number(value.slice(0, 4)) >= 2000, 'Enter a valid billing month.')
const monthQuerySchema = z.object({ month: monthSchema.optional() })
const generateSchema = z.object({ month: monthSchema })
const rateSchema = z.object({
  defaultAmountCentavos: z.number().int().min(0).max(100_000_000),
})

router.use(requireAuth, requirePasswordUpdated)

function currentMonth() {
  const now = new Date()
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
}

function dueDateForMonth(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Date(Date.UTC(year, monthNumber, 15))
}

function receiptNumber() {
  return `WEV-${Date.now()}-${randomBytes(4).toString('hex').toUpperCase()}`
}

router.get('/mine', requireRole('RESIDENT'), async (request, response) => {
  const household = await prisma.household.findUnique({
    where: { residentId: request.authUser!.id },
    select: { id: true },
  })
  if (!household) {
    response.status(404).json({ error: 'No household is linked to this account.' })
    return
  }

  const bills = await prisma.bill.findMany({
    where: { householdId: household.id },
    orderBy: { billingMonth: 'desc' },
    include: {
      lines: { orderBy: { description: 'asc' } },
      payments: {
        where: { status: PaymentStatus.SUCCEEDED },
        orderBy: { paidAt: 'desc' },
        select: {
          amountCentavos: true,
          method: true,
          receiptNumber: true,
          paidAt: true,
        },
      },
    },
  })
  response.json({ bills })
})

router.get('/mine/:billId', requireRole('RESIDENT'), async (request, response) => {
  const billId = request.params.billId
  if (typeof billId !== 'string' || billId.length === 0) {
    response.status(404).json({ error: 'Bill not found.' })
    return
  }

  const bill = await prisma.bill.findFirst({
    where: {
      id: billId,
      household: { residentId: request.authUser!.id },
    },
    include: {
      lines: { orderBy: { description: 'asc' } },
      payments: {
        where: { status: { in: [PaymentStatus.SUCCEEDED, PaymentStatus.PENDING] } },
        orderBy: { createdAt: 'desc' },
        select: {
          amountCentavos: true,
          method: true,
          receiptNumber: true,
          status: true,
          paidAt: true,
        },
      },
    },
  })
  if (!bill) {
    response.status(404).json({ error: 'Bill not found.' })
    return
  }
  response.json({ bill })
})

router.get(
  '/status',
  requireRole('ADMIN', 'STAFF'),
  async (request, response) => {
    const parsed = monthQuerySchema.safeParse(request.query)
    if (!parsed.success) {
      response.status(400).json({ error: 'Enter a month in YYYY-MM format.' })
      return
    }

    const month = parsed.data.month ?? currentMonth()
    const households = await prisma.household.findMany({
      orderBy: { houseNumber: 'asc' },
      select: {
        id: true,
        houseNumber: true,
        resident: { select: { fullName: true } },
        bills: {
          where: { billingMonth: month },
          take: 1,
          include: {
            payments: {
              where: { status: PaymentStatus.SUCCEEDED },
              orderBy: { paidAt: 'desc' },
              take: 1,
              select: { method: true, receiptNumber: true, paidAt: true },
            },
          },
        },
      },
    })

    response.json({
      month,
      rows: households.map((household) => ({
        householdId: household.id,
        houseNumber: household.houseNumber,
        residentName: household.resident?.fullName ?? null,
        bill: household.bills[0] ?? null,
      })),
    })
  },
)

router.get('/rates', requireRole('ADMIN'), async (_request, response) => {
  const rates = await prisma.billItemType.findMany({
    where: { name: 'Association Dues' },
    orderBy: { name: 'asc' },
  })
  response.json({ rates })
})

router.post('/rates', requireRole('ADMIN'), async (request, response) => {
  const parsed = rateSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter a valid non-negative amount.' })
    return
  }

  const rate = await prisma.$transaction(async (transaction) => {
    const configuredRate = await transaction.billItemType.upsert({
      where: { name: 'Association Dues' },
      create: {
        name: 'Association Dues',
        defaultAmountCentavos: parsed.data.defaultAmountCentavos,
        isMetered: false,
      },
      update: { defaultAmountCentavos: parsed.data.defaultAmountCentavos },
    })
    await transaction.auditLog.create({
      data: {
        userId: request.authUser!.id,
        action: 'BILL_RATE_CONFIGURED',
        entity: 'BillItemType',
        entityId: configuredRate.id,
      },
    })
    return configuredRate
  })

  response.status(201).json({ rate })
})

router.put(
  '/rates/:itemTypeId',
  requireRole('ADMIN'),
  async (request, response) => {
    const parsed = rateSchema.safeParse(request.body)
    if (!parsed.success) {
      response.status(400).json({ error: 'Enter a valid non-negative amount.' })
      return
    }
    const itemTypeId = request.params.itemTypeId
    if (typeof itemTypeId !== 'string' || itemTypeId.length === 0) {
      response.status(404).json({ error: 'Bill item not found.' })
      return
    }
    const item = await prisma.billItemType.findFirst({
      where: { id: itemTypeId, name: 'Association Dues' },
    })
    if (!item) {
      response.status(404).json({ error: 'Bill item not found.' })
      return
    }

    const rate = await prisma.$transaction(async (transaction) => {
      const updated = await transaction.billItemType.update({
        where: { id: itemTypeId },
        data: { defaultAmountCentavos: parsed.data.defaultAmountCentavos },
      })
      await transaction.auditLog.create({
        data: {
          userId: request.authUser!.id,
          action: 'BILL_RATE_UPDATED',
          entity: 'BillItemType',
          entityId: itemTypeId,
        },
      })
      return updated
    })
    response.json({ rate })
  },
)

router.post(
  '/generate',
  requireRole('ADMIN'),
  async (request, response) => {
    const parsed = generateSchema.safeParse(request.body)
    if (!parsed.success) {
      response.status(400).json({ error: 'Enter a billing month in YYYY-MM format.' })
      return
    }
    const month = parsed.data.month
    const [households, rates] = await Promise.all([
      prisma.household.findMany({
        orderBy: { houseNumber: 'asc' },
        select: { id: true },
      }),
      prisma.billItemType.findMany({ orderBy: { name: 'asc' } }),
    ])
    const associationDues = rates.find((rate) => rate.name === 'Association Dues')
    if (!associationDues) {
      response.status(400).json({ error: 'Configure the monthly association dues rate before generating bills.' })
      return
    }

    const dueDate = dueDateForMonth(month)
    let created = 0
    let skippedExisting = 0
    for (const household of households) {
      const result = await prisma.$transaction(async (transaction) => {
        const existing = await transaction.bill.findUnique({
          where: {
            householdId_billingMonth: {
              householdId: household.id,
              billingMonth: month,
            },
          },
          select: { id: true },
        })
        if (existing) return 'existing' as const

        const lines = [{
          itemTypeId: associationDues.id,
          description: 'Monthly HOA dues',
          quantity: 1,
          unitPriceCentavos: associationDues.defaultAmountCentavos,
          amountCentavos: associationDues.defaultAmountCentavos,
        }]
        const totalCentavos = lines.reduce((total, line) => total + line.amountCentavos, 0)
        const status = dueDate < new Date() ? BillStatus.OVERDUE : BillStatus.UNPAID
        const bill = await transaction.bill.create({
          data: {
            householdId: household.id,
            billingMonth: month,
            dueDate,
            totalCentavos,
            status,
            lines: { create: lines },
          },
        })
        await transaction.auditLog.create({
          data: {
            userId: request.authUser!.id,
            action: 'MONTHLY_BILL_GENERATED',
            entity: 'Bill',
            entityId: bill.id,
          },
        })
        return 'created' as const
      })

      if (result === 'created') created += 1
      else if (result === 'existing') skippedExisting += 1
    }

    response.status(201).json({
      month,
      dueDate: dueDate.toISOString(),
      created,
      skippedExisting,
    })
  },
)

router.post(
  '/cash-payments',
  requireRole('ADMIN', 'STAFF'),
  async (request, response) => {
    const parsed = z.object({ billId: z.string().trim().min(1).max(100) }).safeParse(request.body)
    if (!parsed.success) {
      response.status(400).json({ error: 'Select a bill to record a cash payment.' })
      return
    }

    const result = await prisma.$transaction(async (transaction) => {
      const bill = await transaction.bill.findUnique({
        where: { id: parsed.data.billId },
        select: { id: true, totalCentavos: true, status: true },
      })
      if (!bill) return { kind: 'not-found' as const }
      if (bill.status === BillStatus.PAID) return { kind: 'already-paid' as const }
      if (bill.status === BillStatus.PENDING) return { kind: 'pending' as const }

      const updated = await transaction.bill.updateMany({
        where: {
          id: bill.id,
          status: { in: [BillStatus.UNPAID, BillStatus.OVERDUE] },
        },
        data: { status: BillStatus.PAID },
      })
      if (updated.count !== 1) return { kind: 'conflict' as const }

      const payment = await transaction.payment.create({
        data: {
          billId: bill.id,
          amountCentavos: bill.totalCentavos,
          method: PaymentMethod.CASH,
          provider: 'WEVOne cash payment',
          receiptNumber: receiptNumber(),
          status: PaymentStatus.SUCCEEDED,
          paidAt: new Date(),
          recordedById: request.authUser!.id,
        },
        select: {
          id: true,
          billId: true,
          amountCentavos: true,
          receiptNumber: true,
          paidAt: true,
        },
      })
      await transaction.auditLog.create({
        data: {
          userId: request.authUser!.id,
          action: 'CASH_PAYMENT_RECORDED',
          entity: 'Payment',
          entityId: payment.id,
        },
      })
      return { kind: 'recorded' as const, payment }
    })

    if (result.kind === 'not-found') {
      response.status(404).json({ error: 'Bill not found.' })
      return
    }
    if (result.kind === 'already-paid') {
      response.status(409).json({ error: 'This bill is already paid.' })
      return
    }
    if (result.kind === 'pending') {
      response.status(409).json({ error: 'This bill has a pending payment attempt and cannot be recorded as cash.' })
      return
    }
    if (result.kind === 'conflict') {
      response.status(409).json({ error: 'The bill status changed. Refresh and try again.' })
      return
    }
    response.status(201).json({ payment: result.payment })
  },
)

export default router
