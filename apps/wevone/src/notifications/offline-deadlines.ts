export type OfflineDeadlineBill = {
  id: string
  billingMonth: string
  dueDate: string
}

export type OfflineDeadlineSchedule = {
  version: 1
  userId: string
  bills: OfflineDeadlineBill[]
  sentReminderKeys: string[]
}

export type OfflineDeadlineReminder = {
  key: string
  title: string
  message: string
  tag: string
  url: string
}

type StorageAdapter = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const storageKey = 'wevone:offline-deadline-schedule'
const dayMilliseconds = 24 * 60 * 60 * 1000
const reminderDays = new Set([7, 3, 1, 0])

function isOfflineDeadlineBill(value: unknown): value is OfflineDeadlineBill {
  if (typeof value !== 'object' || value === null) return false
  const bill = value as Record<string, unknown>
  return typeof bill.id === 'string'
    && typeof bill.billingMonth === 'string'
    && typeof bill.dueDate === 'string'
}

function isOfflineDeadlineSchedule(value: unknown): value is OfflineDeadlineSchedule {
  if (typeof value !== 'object' || value === null) return false
  const schedule = value as Record<string, unknown>
  return schedule.version === 1
    && typeof schedule.userId === 'string'
    && Array.isArray(schedule.bills)
    && schedule.bills.every(isOfflineDeadlineBill)
    && Array.isArray(schedule.sentReminderKeys)
    && schedule.sentReminderKeys.every((key) => typeof key === 'string')
}

export function readOfflineDeadlineSchedule(
  storage: StorageAdapter = window.localStorage,
): OfflineDeadlineSchedule | null {
  const storedValue = storage.getItem(storageKey)
  if (!storedValue) return null

  try {
    const parsed: unknown = JSON.parse(storedValue)
    if (!isOfflineDeadlineSchedule(parsed)) {
      throw new Error('Stored offline deadline schedule has an invalid shape.')
    }
    return parsed
  } catch (error) {
    storage.removeItem(storageKey)
    console.error('Invalid offline deadline schedule was cleared.', error)
    return null
  }
}

export function cacheOfflineDeadlineBills(
  userId: string,
  bills: OfflineDeadlineBill[],
  storage: StorageAdapter = window.localStorage,
) {
  const existing = readOfflineDeadlineSchedule(storage)
  const sentReminderKeys = existing?.userId === userId
    ? existing.sentReminderKeys
    : []
  const schedule: OfflineDeadlineSchedule = {
    version: 1,
    userId,
    bills,
    sentReminderKeys,
  }
  storage.setItem(storageKey, JSON.stringify(schedule))
}

export function clearOfflineDeadlineSchedule(
  userId: string,
  storage: StorageAdapter = window.localStorage,
) {
  const schedule = readOfflineDeadlineSchedule(storage)
  if (schedule?.userId === userId) storage.removeItem(storageKey)
}

export function daysUntilOfflineDeadline(dueDate: Date, now = new Date()) {
  const dueDay = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate())
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  return Math.round((dueDay - today) / dayMilliseconds)
}

function formatDueDate(value: string) {
  return new Intl.DateTimeFormat('en-PH', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(value))
}

function reminderForBill(bill: OfflineDeadlineBill, now: Date): OfflineDeadlineReminder | null {
  const dueDate = new Date(bill.dueDate)
  if (Number.isNaN(dueDate.getTime())) return null

  const daysLeft = daysUntilOfflineDeadline(dueDate, now)
  const keyPart = daysLeft < 0 ? 'overdue' : String(daysLeft)
  const key = `${bill.id}:${keyPart}`
  const url = `/bills/${encodeURIComponent(bill.id)}`
  const dueDateLabel = formatDueDate(bill.dueDate)

  if (daysLeft < 0) {
    return {
      key,
      title: `Monthly HOA dues may be past due · ${bill.billingMonth}`,
      message: `The last saved bill due date was ${dueDateLabel}. Reconnect to confirm the current payment status.`,
      tag: `deadline-${bill.id}-overdue`,
      url,
    }
  }
  if (!reminderDays.has(daysLeft)) return null

  const timing = daysLeft === 0
    ? 'due today'
    : `due in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}`
  return {
    key,
    title: `Monthly HOA dues ${timing} · ${bill.billingMonth}`,
    message: `Your monthly HOA dues for ${bill.billingMonth} are ${timing}. Please pay before ${dueDateLabel}.`,
    tag: `deadline-${bill.id}-${daysLeft}`,
    url,
  }
}

export function getPendingOfflineDeadlineReminders(
  schedule: OfflineDeadlineSchedule | null,
  now = new Date(),
) {
  if (!schedule) return []
  const sentKeys = new Set(schedule.sentReminderKeys)
  return schedule.bills
    .map((bill) => reminderForBill(bill, now))
    .filter((reminder): reminder is OfflineDeadlineReminder => (
      reminder !== null && !sentKeys.has(reminder.key)
    ))
}

export function markOfflineDeadlineReminderSent(
  reminderKey: string,
  storage: StorageAdapter = window.localStorage,
) {
  const schedule = readOfflineDeadlineSchedule(storage)
  if (!schedule || schedule.sentReminderKeys.includes(reminderKey)) return
  storage.setItem(storageKey, JSON.stringify({
    ...schedule,
    sentReminderKeys: [...schedule.sentReminderKeys, reminderKey],
  } satisfies OfflineDeadlineSchedule))
}
