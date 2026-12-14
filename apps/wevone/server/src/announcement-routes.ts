import { AnnouncementCategory } from '@prisma/client'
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
const announcementSchema = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(3).max(3000),
  category: z.nativeEnum(AnnouncementCategory),
  isPinned: z.boolean(),
})

router.get('/public', async (_request, response) => {
  const announcements = await prisma.announcement.findMany({
    orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
    take: 5,
    select: {
      id: true,
      slug: true,
      title: true,
      body: true,
      category: true,
      isPinned: true,
      createdAt: true,
    },
  })
  response.json({ announcements })
})

router.get('/mine', requireAuth, requirePasswordUpdated, async (request, response) => {
  const announcements = await prisma.announcement.findMany({
    orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
    select: {
      id: true,
      slug: true,
      title: true,
      body: true,
      category: true,
      isPinned: true,
      createdAt: true,
    },
  })
  response.json({ announcements })
})

router.get('/notifications/mine', requireAuth, requirePasswordUpdated, async (request, response) => {
  const notifications = await prisma.notification.findMany({
    where: { userId: request.authUser!.id },
    orderBy: { createdAt: 'desc' },
  })
  const unreadCount = notifications.filter((notification) => !notification.isRead).length
  response.json({ notifications, unreadCount })
})

router.post('/notifications/read', requireAuth, requirePasswordUpdated, async (request, response) => {
  const parsed = z.object({
    notificationId: z.string().trim().min(1).optional(),
  }).safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Invalid notification request.' })
    return
  }
  if (parsed.data.notificationId) {
    await prisma.notification.updateMany({
      where: { id: parsed.data.notificationId, userId: request.authUser!.id },
      data: { isRead: true },
    })
  } else {
    await prisma.notification.updateMany({
      where: { userId: request.authUser!.id, isRead: false },
      data: { isRead: true },
    })
  }
  response.status(204).end()
})

router.post('/push/subscribe', requireAuth, requirePasswordUpdated, async (request, response) => {
  const parsed = z.object({
    endpoint: z.string().url(),
    keys: z.object({
      p256dh: z.string().min(1),
      auth: z.string().min(1),
    }),
  }).safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Provide a valid push subscription.' })
    return
  }
  await prisma.pushSubscription.upsert({
    where: { endpoint: parsed.data.endpoint },
    update: {
      userId: request.authUser!.id,
      keys: JSON.stringify(parsed.data.keys),
    },
    create: {
      userId: request.authUser!.id,
      endpoint: parsed.data.endpoint,
      keys: JSON.stringify(parsed.data.keys),
    },
  })
  response.status(201).json({ subscribed: true })
})

router.delete('/push/subscribe', requireAuth, requirePasswordUpdated, async (request, response) => {
  const parsed = z.object({ endpoint: z.string().url() }).safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Provide a valid push subscription endpoint.' })
    return
  }
  await prisma.pushSubscription.deleteMany({
    where: { endpoint: parsed.data.endpoint, userId: request.authUser!.id },
  })
  response.status(204).end()
})

router.get('/push/public-key', requireAuth, requirePasswordUpdated, async (_request, response) => {
  const publicKey = (await import('./push-service.ts')).getVapidPublicKey()
  response.json({ publicKey })
})

router.post('/push/test', requireAuth, requirePasswordUpdated, async (request, response) => {
  const result = await sendPushToUser(request.authUser!.id, {
    title: 'WEVOne test notification',
    message: 'Push notifications are working on this device.',
    url: '/notifications',
    tag: 'wevone-push-test',
  })
  if (!result.enabled) {
    response.status(503).json({ error: 'Web Push is not configured on the server.' })
    return
  }
  if (result.attempted === 0) {
    response.status(409).json({ error: 'This account has no saved push subscription. Enable browser notifications on this device first.' })
    return
  }
  if (result.sent === 0 && result.removed > 0 && result.failed === 0) {
    response.status(410).json({ error: 'The saved phone subscription expired. Refresh the phone notification setup and try again.' })
    return
  }
  if (result.sent === 0) {
    const statusCode = result.failureStatusCodes[0]
    if (statusCode === 401 || statusCode === 403) {
      response.status(502).json({ error: `The push provider rejected the API VAPID credentials (HTTP ${statusCode}). Confirm VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are a matching pair on Render.` })
      return
    }
    if (statusCode) {
      response.status(502).json({ error: `The push provider rejected delivery with HTTP ${statusCode}. Check the API logs for its response.` })
      return
    }
    response.status(502).json({ error: 'The push service could not deliver a test notification. Check the API logs for the delivery error.' })
    return
  }
  response.json({ sent: result.sent })
})

router.use(requireAuth, requirePasswordUpdated, requireRole('ADMIN'))

router.get('/manage', async (_request, response) => {
  const announcements = await prisma.announcement.findMany({
    orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
  })
  response.json({ announcements })
})

router.post('/', async (request, response) => {
  const parsed = announcementSchema.safeParse(request.body)
  if (!parsed.success) {
    response.status(400).json({ error: 'Enter a title, body, category, and pinned status.' })
    return
  }
  const slugBase = parsed.data.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  const slug = `${slugBase || 'announcement'}-${Date.now().toString(36)}`
  const announcement = await prisma.$transaction(async (transaction) => {
    const created = await transaction.announcement.create({
      data: {
        ...parsed.data,
        slug,
        createdById: request.authUser!.id,
      },
    })
    const residents = await transaction.user.findMany({
      where: { role: 'RESIDENT', isActive: true },
      select: { id: true },
    })
    for (const resident of residents) {
      await transaction.notification.upsert({
        where: {
          userId_title: {
            userId: resident.id,
            title: parsed.data.title,
          },
        },
        update: {
          message: parsed.data.body,
          type: 'ANNOUNCEMENT',
          isRead: false,
        },
        create: {
          userId: resident.id,
          type: 'ANNOUNCEMENT',
          title: parsed.data.title,
          message: parsed.data.body,
        },
      })
    }
    await transaction.auditLog.create({
      data: {
        userId: request.authUser!.id,
        action: 'ANNOUNCEMENT_CREATED',
        entity: 'Announcement',
        entityId: created.id,
      },
    })
    return { created, residents }
  })

  let pushSent = 0
  let pushAttempted = 0
  let pushFailed = 0
  let pushEnabled = true
  const pushFailureStatusCodes: number[] = []
  for (const resident of announcement.residents) {
    const result = await sendPushToUser(resident.id, {
      title: parsed.data.title,
      message: parsed.data.body,
      url: '/announcements',
    })
    pushSent += result.sent
    pushAttempted += result.attempted
    pushFailed += result.failed
    pushEnabled = pushEnabled && result.enabled
    for (const statusCode of result.failureStatusCodes) {
      if (!pushFailureStatusCodes.includes(statusCode)) pushFailureStatusCodes.push(statusCode)
    }
  }

  response.status(201).json({
    announcement: announcement.created,
    pushEnabled,
    pushAttempted,
    pushSent,
    pushFailed,
    pushFailureStatusCodes,
  })
})

router.put('/:announcementId', async (request, response) => {
  const announcementId = request.params.announcementId
  const parsed = announcementSchema.safeParse(request.body)
  if (typeof announcementId !== 'string' || !parsed.success) {
    response.status(400).json({ error: 'Enter valid announcement details.' })
    return
  }
  const existing = await prisma.announcement.findUnique({ where: { id: announcementId } })
  if (!existing) {
    response.status(404).json({ error: 'Announcement not found.' })
    return
  }
  const announcement = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.announcement.update({
      where: { id: announcementId },
      data: parsed.data,
    })
    await transaction.auditLog.create({
      data: {
        userId: request.authUser!.id,
        action: 'ANNOUNCEMENT_UPDATED',
        entity: 'Announcement',
        entityId: announcementId,
      },
    })
    return updated
  })
  response.json({ announcement })
})

router.delete('/:announcementId', async (request, response) => {
  const announcementId = request.params.announcementId
  if (typeof announcementId !== 'string') {
    response.status(404).json({ error: 'Announcement not found.' })
    return
  }
  const existing = await prisma.announcement.findUnique({ where: { id: announcementId } })
  if (!existing) {
    response.status(404).json({ error: 'Announcement not found.' })
    return
  }
  await prisma.$transaction(async (transaction) => {
    await transaction.announcement.delete({ where: { id: announcementId } })
    await transaction.auditLog.create({
      data: {
        userId: request.authUser!.id,
        action: 'ANNOUNCEMENT_DELETED',
        entity: 'Announcement',
        entityId: announcementId,
      },
    })
  })
  response.status(204).end()
})

export default router
