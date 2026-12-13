import { randomBytes } from 'node:crypto'
import { BillStatus, PaymentStatus } from '@prisma/client'
import { prisma } from './prisma.ts'
import { sendPushToUser } from './push-service.ts'

export function canOpenNewPaymentAttempt(status: BillStatus) {
  return status === BillStatus.UNPAID || status === BillStatus.OVERDUE
}

export function billStatusAfterFailedPayment(dueDate: Date, now = new Date()) {
  return dueDate < now ? BillStatus.OVERDUE : BillStatus.UNPAID
}

function createReceiptNumber() {
  return `WEV-${Date.now()}-${randomBytes(4).toString('hex').toUpperCase()}`
}

export async function succeedOnlinePayment(
  paymentId: string,
  providerReference: string,
  actorUserId: string | null = null,
) {
  const result = await prisma.$transaction(async (transaction) => {
    const payment = await transaction.payment.findUnique({
      where: { id: paymentId },
      include: {
        bill: {
          include: { household: { select: { residentId: true } } },
        },
      },
    })
    if (!payment) return { kind: 'not-found' as const }
    if (payment.status === PaymentStatus.SUCCEEDED) {
      return { kind: 'already-succeeded' as const, payment, receipt: payment.receiptNumber, residentId: payment.bill.household.residentId }
    }
    if (payment.status !== PaymentStatus.PENDING) {
      return { kind: 'terminal' as const }
    }

    const billUpdate = await transaction.bill.updateMany({
      where: { id: payment.billId, status: BillStatus.PENDING },
      data: { status: BillStatus.PAID },
    })
    if (billUpdate.count !== 1) {
      throw new Error('Cannot finalize payment because the bill is no longer pending.')
    }

    const paidAt = new Date()
    const receipt = createReceiptNumber()
    const paymentUpdate = await transaction.payment.updateMany({
      where: { id: payment.id, status: PaymentStatus.PENDING },
      data: {
        status: PaymentStatus.SUCCEEDED,
        providerReference,
        receiptNumber: receipt,
        paidAt,
      },
    })
    if (paymentUpdate.count !== 1) {
      throw new Error('Cannot finalize payment because its status changed.')
    }

    const residentId = payment.bill.household.residentId
    if (residentId) {
      const title = `Payment received for bill ${payment.billId}`
      const existingNotification = await transaction.notification.findFirst({
        where: { userId: residentId, title },
        select: { id: true },
      })
      if (!existingNotification) {
        await transaction.notification.create({
          data: {
            userId: residentId,
            type: 'PAYMENT_RECEIVED',
            title,
            message: `Your payment of ₱${(payment.amountCentavos / 100).toFixed(2)} was received. Receipt ${receipt}.`,
          },
        })
      }
    }

    await transaction.auditLog.create({
      data: {
        userId: actorUserId,
        action: 'ONLINE_PAYMENT_SUCCEEDED',
        entity: 'Payment',
        entityId: payment.id,
      },
    })
    const result = { kind: 'succeeded' as const, payment, receipt, residentId }
    return result
  })
  if (result.kind === 'succeeded' && result.residentId) {
    await sendPushToUser(result.residentId, {
      title: `Payment received for bill ${result.payment.billId}`,
      message: `Your payment of ₱${(result.payment.amountCentavos / 100).toFixed(2)} was received. Receipt ${result.receipt}.`,
      url: '/bills',
    })
  }
  return result
}

export async function failOnlinePayment(
  paymentId: string,
  actorUserId: string | null = null,
  action = 'ONLINE_PAYMENT_FAILED',
) {
  return prisma.$transaction(async (transaction) => {
    const payment = await transaction.payment.findUnique({
      where: { id: paymentId },
      include: { bill: { select: { dueDate: true } } },
    })
    if (!payment) return { kind: 'not-found' as const }
    if (payment.status === PaymentStatus.FAILED) return { kind: 'failed' as const }
    if (payment.status !== PaymentStatus.PENDING) return { kind: 'conflict' as const }

    const billUpdate = await transaction.bill.updateMany({
      where: { id: payment.billId, status: BillStatus.PENDING },
      data: {
        status: billStatusAfterFailedPayment(payment.bill.dueDate),
      },
    })
    if (billUpdate.count !== 1) return { kind: 'conflict' as const }

    const paymentUpdate = await transaction.payment.updateMany({
      where: { id: payment.id, status: PaymentStatus.PENDING },
      data: { status: PaymentStatus.FAILED },
    })
    if (paymentUpdate.count !== 1) {
      throw new Error('Cannot fail payment because its status changed.')
    }

    await transaction.auditLog.create({
      data: {
        userId: actorUserId,
        action,
        entity: 'Payment',
        entityId: payment.id,
      },
    })
    return { kind: 'failed' as const }
  })
}
