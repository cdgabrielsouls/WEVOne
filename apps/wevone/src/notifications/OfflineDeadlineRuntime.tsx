import { useEffect } from 'react'
import { api } from '../auth/api'
import { useAuth } from '../auth/useAuth'
import {
  cacheOfflineDeadlineBills,
  getPendingOfflineDeadlineReminders,
  markOfflineDeadlineReminderSent,
  readOfflineDeadlineSchedule,
} from './offline-deadlines'

type BillStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'OVERDUE'

type ResidentBill = {
  id: string
  billingMonth: string
  dueDate: string
  status: BillStatus
}

export function OfflineDeadlineRuntime() {
  const { user } = useAuth()
  const signedInUserId = user?.id ?? ''
  const residentId = user?.role === 'RESIDENT' ? user.id : ''

  useEffect(() => {
    let active = true
    let checking = false

    async function checkDeadlines() {
      if (checking) return
      checking = true
      try {
        if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
        if (!('serviceWorker' in navigator)) return
        const registration = await navigator.serviceWorker.getRegistration()
        if (!active || !registration) return

        const schedule = readOfflineDeadlineSchedule()
        if (signedInUserId && schedule?.userId !== signedInUserId) return
        if (!signedInUserId && navigator.onLine) return
        for (const reminder of getPendingOfflineDeadlineReminders(schedule)) {
          if (!active) return
          await registration.showNotification(reminder.title, {
            body: reminder.message,
            icon: '/wevone-cat-mascot.png',
            badge: '/wevone-cat-mascot.png',
            tag: reminder.tag,
            data: { url: reminder.url },
          })
          markOfflineDeadlineReminderSent(reminder.key)
        }
      } catch (error) {
        console.error('On-device deadline reminder check failed.', error)
      } finally {
        checking = false
      }
    }

    const check = () => { void checkDeadlines() }
    const interval = window.setInterval(check, 60_000)
    window.addEventListener('focus', check)
    window.addEventListener('online', check)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('wevone:offline-deadline-cache-updated', check)
    check()

    return () => {
      active = false
      window.clearInterval(interval)
      window.removeEventListener('focus', check)
      window.removeEventListener('online', check)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('wevone:offline-deadline-cache-updated', check)
    }
  }, [signedInUserId])

  useEffect(() => {
    if (!residentId) return
    let active = true
    let syncing = false

    async function syncDeadlines() {
      if (syncing) return
      syncing = true
      try {
        const { data } = await api.get<{ bills: ResidentBill[] }>('/billing/mine')
        if (!active) return
        const outstandingBills = data.bills
          .filter((bill) => bill.status === 'UNPAID' || bill.status === 'OVERDUE')
          .map(({ id, billingMonth, dueDate }) => ({ id, billingMonth, dueDate }))
        cacheOfflineDeadlineBills(residentId, outstandingBills)
        window.dispatchEvent(new Event('wevone:offline-deadline-cache-updated'))
      } catch (error) {
        if (active) {
          console.error('Could not refresh the on-device deadline schedule; keeping the last saved schedule.', error)
        }
      } finally {
        syncing = false
      }
    }

    const refresh = () => { void syncDeadlines() }
    const interval = window.setInterval(refresh, 15 * 60_000)
    window.addEventListener('online', refresh)
    window.addEventListener('focus', refresh)
    refresh()

    return () => {
      active = false
      window.clearInterval(interval)
      window.removeEventListener('online', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [residentId])

  return null
}
