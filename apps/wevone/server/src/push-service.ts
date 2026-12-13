import * as webPush from 'web-push'
import { config } from './config.ts'
import { prisma } from './prisma.ts'

const pushEnabled = Boolean(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY)

if (pushEnabled) {
  webPush.setVapidDetails(
    config.VAPID_SUBJECT,
    config.VAPID_PUBLIC_KEY!,
    config.VAPID_PRIVATE_KEY!,
  )
}

export function getVapidPublicKey() {
  return pushEnabled ? config.VAPID_PUBLIC_KEY! : null
}

export async function sendPushToUser(
  userId: string,
  payload: { title: string; message: string; url?: string },
) {
  if (!pushEnabled) return { sent: 0, removed: 0 }

  const subscriptions = await prisma.pushSubscription.findMany({
    where: { userId },
  })
  let sent = 0
  let removed = 0

  for (const subscription of subscriptions) {
    try {
      const keys = JSON.parse(subscription.keys) as {
        p256dh: string
        auth: string
      }
      await webPush.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys,
        },
        JSON.stringify({
          title: payload.title,
          body: payload.message,
          url: payload.url ?? '/portal',
        }),
      )
      sent += 1
    } catch (error) {
      const statusCode = typeof error === 'object'
        && error !== null
        && 'statusCode' in error
        ? (error as { statusCode?: number }).statusCode
        : null
      if (statusCode === 404 || statusCode === 410) {
        await prisma.pushSubscription.deleteMany({
          where: { id: subscription.id },
        })
        removed += 1
      } else {
        console.error('Web Push delivery failed.', error)
      }
    }
  }
  return { sent, removed }
}
