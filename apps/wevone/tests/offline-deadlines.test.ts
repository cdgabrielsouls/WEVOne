import { describe, expect, it } from 'vitest'
import {
  cacheOfflineDeadlineBills,
  getPendingOfflineDeadlineReminders,
  markOfflineDeadlineReminderSent,
  readOfflineDeadlineSchedule,
} from '../src/notifications/offline-deadlines.ts'

function createStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
}

describe('offline deadline reminders', () => {
  it('creates local reminders at 7, 3, 1, and 0 UTC calendar days before a due date', () => {
    const storage = createStorage()
    cacheOfflineDeadlineBills('resident-1', [{
      id: 'bill-1',
      billingMonth: '2027-01',
      dueDate: '2027-01-15T00:00:00.000Z',
    }], storage)
    const schedule = readOfflineDeadlineSchedule(storage)

    expect(getPendingOfflineDeadlineReminders(schedule, new Date('2027-01-08T22:00:00.000Z'))[0]?.key)
      .toBe('bill-1:7')
    expect(getPendingOfflineDeadlineReminders(schedule, new Date('2027-01-12T22:00:00.000Z'))[0]?.key)
      .toBe('bill-1:3')
    expect(getPendingOfflineDeadlineReminders(schedule, new Date('2027-01-14T22:00:00.000Z'))[0]?.key)
      .toBe('bill-1:1')
    expect(getPendingOfflineDeadlineReminders(schedule, new Date('2027-01-15T22:00:00.000Z'))[0]?.key)
      .toBe('bill-1:0')
  })

  it('reminds once per bill and milestone and preserves sent milestones when bills refresh', () => {
    const storage = createStorage()
    const bill = {
      id: 'bill-1',
      billingMonth: '2027-01',
      dueDate: '2027-01-15T00:00:00.000Z',
    }
    cacheOfflineDeadlineBills('resident-1', [bill], storage)
    markOfflineDeadlineReminderSent('bill-1:3', storage)
    cacheOfflineDeadlineBills('resident-1', [bill], storage)

    expect(getPendingOfflineDeadlineReminders(
      readOfflineDeadlineSchedule(storage),
      new Date('2027-01-12T12:00:00.000Z'),
    )).toEqual([])
  })

  it('replaces another resident’s schedule rather than sharing its reminder history', () => {
    const storage = createStorage()
    cacheOfflineDeadlineBills('resident-1', [{
      id: 'bill-1',
      billingMonth: '2027-01',
      dueDate: '2027-01-15T00:00:00.000Z',
    }], storage)
    markOfflineDeadlineReminderSent('bill-1:7', storage)
    cacheOfflineDeadlineBills('resident-2', [{
      id: 'bill-2',
      billingMonth: '2027-01',
      dueDate: '2027-01-15T00:00:00.000Z',
    }], storage)

    expect(readOfflineDeadlineSchedule(storage)).toMatchObject({
      userId: 'resident-2',
      sentReminderKeys: [],
    })
  })

  it('creates one cautious overdue reminder from a stale offline schedule', () => {
    const storage = createStorage()
    cacheOfflineDeadlineBills('resident-1', [{
      id: 'bill-1',
      billingMonth: '2027-01',
      dueDate: '2027-01-15T00:00:00.000Z',
    }], storage)
    const schedule = readOfflineDeadlineSchedule(storage)
    const reminder = getPendingOfflineDeadlineReminders(schedule, new Date('2027-01-17T12:00:00.000Z'))[0]

    expect(reminder?.title).toContain('may be past due')
    expect(reminder?.message).toContain('Reconnect to confirm')
    expect(reminder?.tag).toBe('deadline-bill-1-overdue')
  })
})
