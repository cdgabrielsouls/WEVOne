import { createHmac, timingSafeEqual } from 'node:crypto'
import { BillStatus, PaymentStatus } from '@prisma/client'
import { Router } from 'express'
import type { Request, Response, NextFunction } from 'express'
import { z } from 'zod'
import {
  requireAuth,
  requirePasswordUpdated,
  requireRole,
} from './auth-middleware.ts'
import { config } from './config.ts'
import {
  canOpenNewPaymentAttempt,
  failOnlinePayment,
  succeedOnlinePayment,
} from './payment-service.ts'
import { prisma } from './prisma.ts'

const router = Router()
const checkoutSchema = z.object({
  billId: z.string().trim().min(1).max(100),
  method: z.enum(['GCASH', 'MAYA', 'CARD', 'QRPH']),
})

const paymentMethodTypes: Record<z.infer<typeof checkoutSchema>['method'], string> = {
  GCASH: 'gcash',
  MAYA: 'paymaya',
  CARD: 'card',
  QRPH: 'qrph',
}

router.use(requireAuth, requirePasswordUpdated)

function resultUrl(paymentId: string, outcome: 'success' | 'cancel') {
  return `${config.APP_BASE_URL.replace(/\/$/, '')}/payments/result/${encodeURIComponent(paymentId)}?return=${outcome}`
}

async function setPaymentFailed(paymentId: string) {
  await failOnlinePayment(paymentId)
}

async function createPayMongoCheckout(
  payment: { id: string; method: string; amountCentavos: number; bill: { billingMonth: string } },
) {
  const secretKey = config.PAYMONGO_SECRET_KEY
  if (!secretKey) throw new Error('PayMongo is not configured.')

  const response = await fetch('https://api.paymongo.com/v2/checkout_sessions', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `wevone-payment-${payment.id}`,
    },
    body: JSON.stringify({
      data: {
        attributes: {
          line_items: [{
            name: `WEVOne monthly bill ${payment.bill.billingMonth}`,
            amount: payment.amountCentavos,
            currency: 'PHP',
            quantity: 1,
          }],
          payment_method_types: [paymentMethodTypes[payment.method as keyof typeof paymentMethodTypes]],
          success_url: resultUrl(payment.id, 'success'),
          cancel_url: resultUrl(payment.id, 'cancel'),
          reference_number: `WEV-${payment.id}`,
          metadata: { paymentId: payment.id },
        },
      },
    }),
  })

  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    await setPaymentFailed(payment.id)
    throw new Error('PayMongo could not create the checkout session. Please try again.')
  }
  if (typeof payload !== 'object' || payload === null || !('data' in payload)) {
    throw new Error('PayMongo returned an invalid checkout response.')
  }
  const data = payload.data
  if (typeof data !== 'object' || data === null || !('id' in data) || !('attributes' in data)) {
    throw new Error('PayMongo returned an invalid checkout response.')
  }
  const attributes = data.attributes
  if (
    typeof data.id !== 'string'
    || typeof attributes !== 'object'
    || attributes === null
    || !('checkout_url' in attributes)
    || typeof attributes.checkout_url !== 'string'
  ) {
    throw new Error('PayMongo returned an invalid checkout response.')
  }
  const checkoutUrl = new URL(attributes.checkout_url)
  if (checkoutUrl.protocol !== 'https:' || checkoutUrl.hostname !== 'checkout.paymongo.com') {
    throw new Error('PayMongo returned an unexpected checkout URL.')
  }

  await prisma.payment.update({
    where: { id: payment.id, status: PaymentStatus.PENDING },
    data: { providerReference: data.id, checkoutUrl: checkoutUrl.toString() },
  })
  return checkoutUrl.toString()
}

router.post('/checkout', requireRole('RESIDENT'), async (request, response) => {
  const parsed = checkoutSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Choose a bill and a supported online payment method.' })
    return
  }
  const residentId = request.authUser!.id
  const result = await prisma.$transaction(async (transaction) => {
    const bill = await transaction.bill.findFirst({
      where: {
        id: parsed.data.billId,
        household: { residentId },
      },
      include: { payments: { where: { status: PaymentStatus.PENDING }, take: 1 } },
    })
    if (!bill) return { kind: 'not-found' as const }
    if (bill.status === BillStatus.PAID) return { kind: 'paid' as const }
    const existing = bill.payments[0]
    if (bill.status === BillStatus.PENDING) {
      if (existing) return { kind: 'pending' as const, payment: existing, bill }
      return { kind: 'pending-without-payment' as const }
    }
    if (!canOpenNewPaymentAttempt(bill.status)) {
      return { kind: 'conflict' as const }
    }
    if (bill.totalCentavos < 100) return { kind: 'below-minimum' as const }

    const updated = await transaction.bill.updateMany({
      where: {
        id: bill.id,
        status: { in: [BillStatus.UNPAID, BillStatus.OVERDUE] },
      },
      data: { status: BillStatus.PENDING },
    })
    if (updated.count !== 1) return { kind: 'conflict' as const }

    const payment = await transaction.payment.create({
      data: {
        billId: bill.id,
        amountCentavos: bill.totalCentavos,
        method: parsed.data.method,
        provider: config.PAYMONGO_SECRET_KEY ? 'PayMongo test checkout' : 'WEVOne mock checkout',
      },
    })
    return { kind: 'created' as const, payment, bill }
  })

  if (result.kind === 'not-found') {
    response.status(404).json({ error: 'Bill not found.' })
    return
  }
  if (result.kind === 'paid') {
    response.status(409).json({ error: 'This bill is already paid.' })
    return
  }
  if (result.kind === 'pending-without-payment') {
    response.status(409).json({ error: 'This bill has a pending payment that needs staff review.' })
    return
  }
  if (result.kind === 'conflict') {
    response.status(409).json({ error: 'The bill status changed. Refresh and try again.' })
    return
  }
  if (result.kind === 'below-minimum') {
    response.status(400).json({ error: 'Online payments must be at least ₱1.00.' })
    return
  }

  const payment = result.payment
  if (result.kind === 'pending') {
    if (payment.checkoutUrl) {
      if (payment.provider === 'WEVOne mock checkout') {
        response.json({ mode: 'mock', paymentId: payment.id, checkoutUrl: payment.checkoutUrl })
      } else {
        response.json({ mode: 'paymongo', paymentId: payment.id, checkoutUrl: payment.checkoutUrl })
      }
      return
    }
  }

  if (!config.PAYMONGO_SECRET_KEY) {
    const checkoutUrl = `/payments/mock-checkout/${encodeURIComponent(payment.id)}`
    await prisma.payment.update({
      where: { id: payment.id },
      data: { checkoutUrl },
    })
    response.json({ mode: 'mock', paymentId: payment.id, checkoutUrl })
    return
  }

  try {
    const checkoutUrl = await createPayMongoCheckout({
      id: payment.id,
      method: payment.method,
      amountCentavos: payment.amountCentavos,
      bill: { billingMonth: result.bill.billingMonth },
    })
    response.json({ mode: 'paymongo', paymentId: payment.id, checkoutUrl })
  } catch (error) {
    if (error instanceof Error && error.message === 'PayMongo is not configured.') {
      throw error
    }
    response.status(502).json({
      error: error instanceof Error ? error.message : 'Could not start checkout. Please try again.',
    })
  }
})

router.get('/:paymentId/status', requireRole('RESIDENT'), async (request, response) => {
  const paymentId = request.params.paymentId
  if (typeof paymentId !== 'string' || paymentId.length === 0) {
    response.status(404).json({ error: 'Payment not found.' })
    return
  }
  const payment = await prisma.payment.findFirst({
    where: {
      id: paymentId,
      bill: { household: { residentId: request.authUser!.id } },
    },
    select: {
      id: true,
      method: true,
      provider: true,
      providerReference: true,
      amountCentavos: true,
      receiptNumber: true,
      paidAt: true,
      status: true,
    },
  })
  if (!payment) {
    response.status(404).json({ error: 'Payment not found.' })
    return
  }

  if (
    payment.status === PaymentStatus.PENDING
    && payment.provider === 'PayMongo test checkout'
    && payment.providerReference
    && config.PAYMONGO_SECRET_KEY
  ) {
    const remoteResponse = await fetch(
      `https://api.paymongo.com/v2/checkout_sessions/${encodeURIComponent(payment.providerReference)}`,
      {
        headers: {
          Authorization: `Basic ${Buffer.from(`${config.PAYMONGO_SECRET_KEY}:`).toString('base64')}`,
        },
      },
    )
    if (!remoteResponse.ok) {
      response.status(502).json({ error: 'Could not check payment status with PayMongo. Please try again.' })
      return
    }
    const remotePayload: unknown = await remoteResponse.json()
    if (typeof remotePayload !== 'object' || remotePayload === null || !('data' in remotePayload)) {
      throw new Error('PayMongo returned an invalid status response.')
    }
    const session = remotePayload.data
    if (
      typeof session !== 'object'
      || session === null
      || !('id' in session)
      || session.id !== payment.providerReference
      || !('attributes' in session)
    ) {
      throw new Error('PayMongo returned an invalid status response.')
    }
    const attributes = session.attributes
    if (typeof attributes !== 'object' || attributes === null) {
      throw new Error('PayMongo returned an invalid status response.')
    }
    if (
      !('reference_number' in attributes)
      || attributes.reference_number !== `WEV-${payment.id}`
      || ('livemode' in attributes && attributes.livemode === true)
    ) {
      throw new Error('PayMongo returned a checkout session that does not match this payment.')
    }
    const payments = 'payments' in attributes && Array.isArray(attributes.payments)
      ? attributes.payments
      : []
    const paidPayment = payments.find((item) => {
      if (typeof item !== 'object' || item === null || !('attributes' in item)) return false
      const itemAttributes = item.attributes
      return typeof itemAttributes === 'object'
        && itemAttributes !== null
        && 'status' in itemAttributes
        && itemAttributes.status === 'paid'
        && 'amount' in itemAttributes
        && itemAttributes.amount === payment.amountCentavos
        && 'currency' in itemAttributes
        && itemAttributes.currency === 'PHP'
    })
    if (paidPayment) {
      await succeedOnlinePayment(payment.id, payment.providerReference)
      const refreshed = await prisma.payment.findUniqueOrThrow({
        where: { id: payment.id },
        select: { status: true, receiptNumber: true, paidAt: true },
      })
      response.json({ payment: { ...payment, ...refreshed } })
      return
    }
  }

  response.json({ payment })
})

router.post('/:paymentId/mock-result', requireRole('RESIDENT'), async (request, response) => {
  const paymentId = request.params.paymentId
  const parsed = z.object({
    outcome: z.enum(['authorize', 'cancel']),
  }).safeParse(request.body)
  if (typeof paymentId !== 'string' || !parsed.success) {
    response.status(400).json({ error: 'Choose whether to proceed or cancel this payment.' })
    return
  }
  const payment = await prisma.payment.findFirst({
    where: {
      id: paymentId,
      provider: 'WEVOne mock checkout',
      bill: { household: { residentId: request.authUser!.id } },
    },
    select: { id: true, status: true },
  })
  if (!payment) {
    response.status(404).json({ error: 'Mock payment not found.' })
    return
  }
  if (payment.status !== PaymentStatus.PENDING) {
    response.status(409).json({ error: 'This mock payment has already been completed.' })
    return
  }
  if (parsed.data.outcome === 'authorize') {
    await succeedOnlinePayment(payment.id, `mock-${payment.id}`, request.authUser!.id)
  } else {
    await failOnlinePayment(
      payment.id,
      request.authUser!.id,
      'ONLINE_PAYMENT_CANCELLED',
    )
  }
  response.json({ ok: true })
})

function verifyWebhookSignature(rawBody: Buffer, signatureHeader: string, secret: string) {
  const parts = new Map(
    signatureHeader.split(',').map((part) => {
      const [key, value] = part.trim().split('=', 2)
      return [key, value]
    }),
  )
  const timestamp = parts.get('t')
  const signature = parts.get('te')
  if (!timestamp || !signature || !/^[a-f0-9]{64}$/i.test(signature)) return false
  const expected = createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody.toString('utf8')}`)
    .digest()
  const received = Buffer.from(signature, 'hex')
  return received.length === expected.length && timingSafeEqual(received, expected)
}

function parseCheckoutPaidEvent(payload: unknown) {
  if (typeof payload !== 'object' || payload === null || !('data' in payload)) return null
  const envelope = payload.data
  if (typeof envelope !== 'object' || envelope === null) return null
  const envelopeRecord = envelope as Record<string, unknown>
  const attributes = typeof envelopeRecord.attributes === 'object' && envelopeRecord.attributes !== null
    ? envelopeRecord.attributes as Record<string, unknown>
    : null
  const eventType = typeof envelopeRecord.type === 'string' && envelopeRecord.type !== 'event'
    ? envelopeRecord.type
    : attributes?.type
  if (eventType !== 'checkout_session.payment.paid') return { kind: 'ignored' as const }

  const session = attributes?.data ?? envelopeRecord.data
  if (typeof session !== 'object' || session === null) return null
  const sessionRecord = session as Record<string, unknown>
  const sessionAttributes = typeof sessionRecord.attributes === 'object' && sessionRecord.attributes !== null
    ? sessionRecord.attributes as Record<string, unknown>
    : null
  if (typeof sessionRecord.id !== 'string' || !sessionAttributes) return null
  const metadata = typeof sessionAttributes.metadata === 'object' && sessionAttributes.metadata !== null
    ? sessionAttributes.metadata as Record<string, unknown>
    : {}
  const referenceNumber = typeof sessionAttributes.reference_number === 'string'
    ? sessionAttributes.reference_number
    : null
  const payments = Array.isArray(sessionAttributes.payments) ? sessionAttributes.payments : []
  const paidPayment = payments.find((item) => {
    if (typeof item !== 'object' || item === null || !('attributes' in item)) return false
    const paymentAttributes = item.attributes
    return typeof paymentAttributes === 'object'
      && paymentAttributes !== null
      && 'status' in paymentAttributes
      && paymentAttributes.status === 'paid'
      && 'amount' in paymentAttributes
      && 'currency' in paymentAttributes
  })
  if (!paidPayment || typeof paidPayment !== 'object' || !('attributes' in paidPayment)) return null
  const paidAttributes = paidPayment.attributes as Record<string, unknown>
  const liveMode = typeof envelopeRecord.livemode === 'boolean'
    ? envelopeRecord.livemode
    : attributes?.livemode

  return {
    kind: 'paid' as const,
    sessionId: sessionRecord.id,
    paymentId: typeof metadata.paymentId === 'string'
      ? metadata.paymentId
      : referenceNumber?.startsWith('WEV-') ? referenceNumber.slice(4) : null,
    amount: paidAttributes.amount,
    currency: paidAttributes.currency,
    liveMode,
  }
}

export async function paymongoWebhook(
  request: Request,
  response: Response,
  next: NextFunction,
) {
  try {
    if (!Buffer.isBuffer(request.body)) {
      response.status(400).json({ error: 'Expected a raw webhook request body.' })
      return
    }
    const secret = config.PAYMONGO_WEBHOOK_SECRET
    const signature = request.get('Paymongo-Signature')
    if (!secret || !signature) {
      response.status(503).json({ error: 'PayMongo webhook verification is not configured.' })
      return
    }
    if (!verifyWebhookSignature(request.body, signature, secret)) {
      response.status(401).json({ error: 'Invalid PayMongo webhook signature.' })
      return
    }

    const event = parseCheckoutPaidEvent(JSON.parse(request.body.toString('utf8')) as unknown)
    if (!event) {
      response.status(400).json({ error: 'Invalid PayMongo checkout event.' })
      return
    }
    if (event.kind === 'ignored') {
      response.status(200).json({ received: true })
      return
    }
    if (event.liveMode === true) {
      response.status(400).json({ error: 'Live PayMongo events are not accepted in this local test integration.' })
      return
    }
    const payment = event.paymentId
      ? await prisma.payment.findUnique({ where: { id: event.paymentId } })
      : await prisma.payment.findUnique({ where: { providerReference: event.sessionId } })
    if (
      !payment
      || payment.provider !== 'PayMongo test checkout'
      || (payment.providerReference !== null && payment.providerReference !== event.sessionId)
      || payment.amountCentavos !== event.amount
      || event.currency !== 'PHP'
    ) {
      response.status(200).json({ received: true })
      return
    }

    await succeedOnlinePayment(payment.id, event.sessionId)
    response.status(200).json({ received: true })
  } catch (error) {
    next(error)
  }
}

export default router
