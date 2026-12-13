import { BillStatus } from '@prisma/client'
import { prisma } from './prisma.ts'
import { sendPushToUser } from './push-service.ts'

const reminderDays = new Set([7, 3, 1])
const dayMilliseconds = 24 * 60 * 60 * 1000

export function daysUntilDueDate(dueDate: Date, now = new Date()) {
  const dueDay = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate())
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  return Math.round((dueDay - today) / dayMilliseconds)
}

export async function sendDueDateReminders(now = new Date()) {
  const endOfWindow = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 7,
  ))
  const bills = await prisma.bill.findMany({
    where: {
      status: { in: [BillStatus.UNPAID, BillStatus.OVERDUE] },
      dueDate: { gte: now, lte: endOfWindow },
      household: {
        resident: { isActive: true, role: 'RESIDENT' },
      },
    },
    select: {
      id: true,
      billingMonth: true,
      dueDate: true,
      household: {
        select: {
          resident: { select: { id: true } },
        },
      },
    },
  })

  let remindersSent = 0
  for (const bill of bills) {
    const daysLeft = daysUntilDueDate(bill.dueDate, now)
    if (!reminderDays.has(daysLeft)) continue
    const residentId = bill.household.resident?.id
    if (!residentId) continue

    const dayLabel = daysLeft === 1 ? 'day' : 'days'
    const title = `Monthly HOA dues due in ${daysLeft} ${dayLabel} · ${bill.billingMonth}`
    const existing = await prisma.notification.findUnique({
      where: {
        userId_title: { userId: residentId, title },
      },
      select: { id: true },
    })
    if (existing) continue

    const message = `Your monthly HOA dues for ${bill.billingMonth} are due in ${daysLeft} ${dayLabel}. Please pay before ${bill.dueDate.toLocaleDateString('en-PH', { timeZone: 'UTC' })}.`
    await prisma.notification.create({
      data: {
        userId: residentId,
        type: 'PAYMENT_REMINDER',
        title,
        message,
      },
    })
    await sendPushToUser(residentId, {
      title,
      message,
      url: '/bills',
    })
    remindersSent += 1
  }
  return remindersSent
}

export function startDueDateReminderSchedule() {
  const run = () => {
    void sendDueDateReminders().catch((error: unknown) => {
      console.error('Due-date reminder delivery failed.', error)
    })
  }

  run()
  const timer = setInterval(run, 60 * 60 * 1000)
  timer.unref()
}
