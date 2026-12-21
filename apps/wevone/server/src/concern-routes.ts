import { ConcernStatus } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import {
  requireAuth,
  requirePasswordUpdated,
  requireRole,
} from './auth-middleware.ts'
import { prisma } from './prisma.ts'
import { sendPushToUser } from './push-service.ts'

const router = Router()

router.use(requireAuth, requirePasswordUpdated)

router.post('/', requireRole('RESIDENT'), async (request, response) => {
  const parsed = z.object({
    subject: z.string().trim().min(3).max(120),
    message: z.string().trim().min(10).max(4000),
  }).safeParse(request.body)

  if (!parsed.success) {
    response.status(400).json({ error: 'Enter a subject and a message of at least 10 characters.' })
    return
  }

  const concern = await prisma.$transaction(async (transaction) => {
    const createdConcern = await transaction.concern.create({
      data: {
        userId: request.authUser!.id,
        ...parsed.data,
      },
      select: {
        id: true,
        subject: true,
        message: true,
        status: true,
        createdAt: true,
      },
    })
    const hoaUsers = await transaction.user.findMany({
      where: { role: { in: ['ADMIN', 'STAFF'] }, isActive: true },
      select: { id: true },
    })
    for (const hoaUser of hoaUsers) {
      await transaction.notification.create({
        data: {
          userId: hoaUser.id,
          type: 'RESIDENT_CONCERN',
          title: `New concern: ${createdConcern.id}`,
          message: parsed.data.subject,
        },
      })
    }
    await transaction.auditLog.create({
      data: {
        userId: request.authUser!.id,
        action: 'RESIDENT_CONCERN_SUBMITTED',
        entity: 'Concern',
        entityId: createdConcern.id,
      },
    })
    return createdConcern
  })

  response.status(201).json({ concern })
})

router.get('/mine', requireRole('RESIDENT'), async (request, response) => {
  const concerns = await prisma.concern.findMany({
    where: { userId: request.authUser!.id },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      subject: true,
      message: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  })
  response.json({ concerns })
})

router.get('/', requireRole('ADMIN', 'STAFF'), async (_request, response) => {
  const concerns = await prisma.concern.findMany({
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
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
  })
  response.json({ concerns })
})

router.patch('/:concernId/status', requireRole('ADMIN', 'STAFF'), async (request, response) => {
  const concernId = request.params.concernId
  const parsed = z.object({ status: z.nativeEnum(ConcernStatus) }).safeParse(request.body)
  if (typeof concernId !== 'string' || !parsed.success) {
    response.status(400).json({ error: 'Choose a valid concern status.' })
    return
  }

  const result = await prisma.$transaction(async (transaction) => {
    const existing = await transaction.concern.findUnique({
      where: { id: concernId },
      select: { id: true, userId: true, subject: true, status: true },
    })
    if (!existing) return null
    if (existing.status === parsed.data.status) {
      const concern = await transaction.concern.update({
        where: { id: concernId },
        data: { status: parsed.data.status },
        select: { id: true, status: true, updatedAt: true },
      })
      await transaction.auditLog.create({
        data: {
          userId: request.authUser!.id,
          action: 'CONCERN_STATUS_UPDATED',
          entity: 'Concern',
          entityId: concern.id,
        },
      })
      return {
        concern,
        recipientId: existing.userId,
        subject: existing.subject,
        changed: false,
      }
    }

    const concern = await transaction.concern.update({
      where: { id: concernId },
      data: { status: parsed.data.status },
      select: { id: true, status: true, updatedAt: true },
    })
    const statusLabel = parsed.data.status.replace('_', ' ').toLowerCase()
    const title = `Concern status · ${existing.id}`
    const message = `The status of your concern "${existing.subject}" is now ${statusLabel}.`
    await transaction.notification.upsert({
      where: {
        userId_title: {
          userId: existing.userId,
          title,
        },
      },
      update: { type: 'CONCERN_STATUS', message, isRead: false },
      create: {
        userId: existing.userId,
        type: 'CONCERN_STATUS',
        title,
        message,
      },
    })
    await transaction.auditLog.create({
      data: {
        userId: request.authUser!.id,
        action: 'CONCERN_STATUS_UPDATED',
        entity: 'Concern',
        entityId: concern.id,
      },
    })
    return {
      concern,
      recipientId: existing.userId,
      subject: existing.subject,
      changed: true,
    }
  })

  if (!result) {
    response.status(404).json({ error: 'Concern not found.' })
    return
  }

  if (result.changed) {
    const statusLabel = parsed.data.status.replace('_', ' ').toLowerCase()
    await sendPushToUser(result.recipientId, {
      title: 'Your concern was updated',
      message: `The status of your concern "${result.subject}" is now ${statusLabel}.`,
      url: '/concerns',
      tag: `concern-${concernId}-${parsed.data.status}`,
    }).catch((error: unknown) => {
      console.error('Concern status push delivery failed.', error)
    })
  }
  response.json({ concern: result.concern })
})

export default router
