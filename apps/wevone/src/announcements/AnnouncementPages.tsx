import { useEffect, useState } from 'react'
import { Bell, Check, CircleAlert, Megaphone, Pin, Trash2 } from 'lucide-react'
import axios from 'axios'
import { api, getApiErrorMessage } from '../auth/api'
import { LoadingState } from '../components/LoadingState'
import './announcements.css'

type AnnouncementCategory = 'GENERAL' | 'MAINTENANCE' | 'EVENT' | 'PAYMENT_REMINDER' | 'EMERGENCY'

type Announcement = {
  id: string
  title: string
  body: string
  category: AnnouncementCategory
  isPinned: boolean
  createdAt: string
}

type Notification = {
  id: string
  type: string
  title: string
  message: string
  isRead: boolean
  createdAt: string
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function Frame({
  children,
}: {
  eyebrow: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <div className="inner-page announcement-page">
      {children}
    </div>
  )
}

export function AnnouncementsPage() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api.get<{ announcements: Announcement[] }>('/announcements/mine')
      .then(({ data }) => {
        if (active) setAnnouncements(data.announcements)
      })
      .catch((requestError: unknown) => {
        if (active) setError(getApiErrorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  return (
    <Frame
      eyebrow="COMMUNITY"
      title="Announcements."
      description="Read the latest notices, reminders, and events from the HOA."
    >
      {error && <div className="announcement-feedback is-error" role="alert"><CircleAlert size={18} />{error}</div>}
      {loading ? (
        <LoadingState className="announcement-panel announcement-loading" label="Loading announcements" />
      ) : announcements.length === 0 ? (
        <div className="announcement-panel announcement-empty"><Megaphone size={23} /><p>No announcements have been posted yet.</p></div>
      ) : (
        <div className="announcement-list">
          {announcements.map((announcement) => (
            <article className="announcement-panel announcement-card" key={announcement.id}>
              <div className="announcement-card-heading">
                <span className={`announcement-category category-${announcement.category.toLowerCase()}`}>
                  {announcement.category.replace('_', ' ')}
                </span>
                {announcement.isPinned && <span className="announcement-pinned"><Pin size={14} /> Pinned</span>}
              </div>
              <h2>{announcement.title}</h2>
              <p>{announcement.body}</p>
              <time dateTime={announcement.createdAt}>{formatDate(announcement.createdAt)}</time>
            </article>
          ))}
        </div>
      )}
    </Frame>
  )
}

export function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [marking, setMarking] = useState(false)
  const [pushMessage, setPushMessage] = useState('')
  const [pushBusy, setPushBusy] = useState(false)
  const [testPushBusy, setTestPushBusy] = useState(false)
  const [pushSubscribed, setPushSubscribed] = useState(false)
  const [forceResubscribe, setForceResubscribe] = useState(false)

  function urlBase64ToUint8Array(base64String: string) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
    const raw = window.atob(base64)
    return Uint8Array.from([...raw].map((character) => character.charCodeAt(0)))
  }

  function hasMatchingApplicationServerKey(currentKey: ArrayBuffer | null, expectedKey: Uint8Array) {
    if (!currentKey || currentKey.byteLength !== expectedKey.byteLength) return false
    const currentBytes = new Uint8Array(currentKey)
    return expectedKey.every((byte, index) => byte === currentBytes[index])
  }

  async function enablePush() {
    setPushBusy(true)
    setPushMessage('')
    setError('')
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        throw new Error('Web Push is not supported in this browser.')
      }
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        throw new Error('Notification permission was not granted.')
      }
      const keyResponse = await api.get<{ publicKey: string | null }>('/announcements/push/public-key')
      if (!keyResponse.data.publicKey) {
        throw new Error('Web Push has not been configured by the HOA. In-app notifications will still work.')
      }
      const registration = await navigator.serviceWorker.ready
      const applicationServerKey = urlBase64ToUint8Array(keyResponse.data.publicKey)
      let subscription = await registration.pushManager.getSubscription()
      if (subscription && (forceResubscribe || !hasMatchingApplicationServerKey(
        subscription.options.applicationServerKey,
        applicationServerKey,
      ))) {
        const oldEndpoint = subscription.endpoint
        await subscription.unsubscribe()
        await api.delete('/announcements/push/subscribe', { data: { endpoint: oldEndpoint } })
        subscription = null
      }
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationServerKey.buffer,
        })
      }
      const subscriptionJson = subscription.toJSON()
      await api.post('/announcements/push/subscribe', {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscriptionJson.keys?.p256dh,
          auth: subscriptionJson.keys?.auth,
        },
      })
      setPushSubscribed(true)
      setForceResubscribe(false)
      setPushMessage('Phone notifications are enabled on this device.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : getApiErrorMessage(requestError))
    } finally {
      setPushBusy(false)
    }
  }

  async function sendTestPush() {
    setTestPushBusy(true)
    setPushMessage('')
    setError('')
    try {
      const { data } = await api.post<{ sent: number }>('/announcements/push/test')
      setPushMessage(`Test push sent to ${data.sent} subscription${data.sent === 1 ? '' : 's'}. Check your phone notification banner.`)
    } catch (requestError) {
      setPushSubscribed(false)
      if (axios.isAxiosError(requestError) && requestError.response?.status === 410) {
        setForceResubscribe(true)
      }
      setError(getApiErrorMessage(requestError))
    } finally {
      setTestPushBusy(false)
    }
  }

  async function loadNotifications() {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get<{ notifications: Notification[] }>('/announcements/notifications/mine')
      setNotifications(data.notifications)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadNotifications()
  }, [])

  useEffect(() => {
    let active = true
    async function checkSubscription() {
      if (
        typeof Notification === 'undefined'
        || Notification.permission !== 'granted'
        || !('serviceWorker' in navigator)
        || !('PushManager' in window)
      ) return
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.getSubscription()
      if (active && subscription) setPushSubscribed(true)
    }
    void checkSubscription().catch((requestError: unknown) => {
      console.error('Could not check the browser push subscription.', requestError)
    })
    return () => { active = false }
  }, [])

  async function markRead(notificationId?: string) {
    setMarking(true)
    setError('')
    try {
      await api.post('/announcements/notifications/read', notificationId ? { notificationId } : {})
      if (notificationId) {
        setNotifications((current) => current.map((item) => item.id === notificationId ? { ...item, isRead: true } : item))
      } else {
        setNotifications((current) => current.map((item) => ({ ...item, isRead: true })))
      }
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setMarking(false)
    }
  }

  return (
    <Frame
      eyebrow="ACCOUNT"
      title="Notifications."
      description="Review payment confirmations, bill notices, and community updates."
    >
      {error && <div className="announcement-feedback is-error" role="alert"><CircleAlert size={18} />{error}</div>}
      {pushMessage && <div className="announcement-feedback" role="status"><Check size={18} />{pushMessage}</div>}
      {!pushSubscribed && (
        <button className="button button-outline announcement-mark-all" disabled={pushBusy} onClick={() => void enablePush()} type="button">
          <Bell size={17} /> {pushBusy ? 'Setting up…' : 'Set up phone notifications'}
        </button>
      )}
      <button className="button button-outline announcement-mark-all" disabled={testPushBusy} onClick={() => void sendTestPush()} type="button">
        <Bell size={17} /> {testPushBusy ? 'Sending test…' : 'Send test notification'}
      </button>
      {!loading && notifications.some((notification) => !notification.isRead) && (
        <button className="button button-outline announcement-mark-all" disabled={marking} onClick={() => void markRead()} type="button">
          <Check size={17} /> Mark all as read
        </button>
      )}
      {loading ? (
        <LoadingState className="announcement-panel announcement-loading" label="Loading notifications" />
      ) : notifications.length === 0 ? (
        <div className="announcement-panel announcement-empty"><Bell size={23} /><p>You have no notifications yet.</p></div>
      ) : (
        <div className="notification-list">
          {notifications.map((notification) => (
            <article className={`announcement-panel notification-card${notification.isRead ? '' : ' is-unread'}`} key={notification.id}>
              <div>
                <span className="notification-type">{notification.type.replace('_', ' ')}</span>
                <h2>{notification.title}</h2>
                <p>{notification.message}</p>
                <time dateTime={notification.createdAt}>{formatDate(notification.createdAt)}</time>
              </div>
              {!notification.isRead && (
                <button className="button button-text" disabled={marking} onClick={() => void markRead(notification.id)} type="button">
                  Mark read
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </Frame>
  )
}

export function AnnouncementManagerPage() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [category, setCategory] = useState<AnnouncementCategory>('GENERAL')
  const [isPinned, setIsPinned] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get<{ announcements: Announcement[] }>('/announcements/manage')
      setAnnouncements(data.announcements)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function createAnnouncement(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const { data } = await api.post<{
        pushEnabled: boolean
        pushAttempted: number
        pushSent: number
        pushFailed: number
        pushFailureStatusCodes: number[]
      }>('/announcements', { title, body, category, isPinned })
      setTitle('')
      setBody('')
      setCategory('GENERAL')
      setIsPinned(false)
      const pushSummary = !data.pushEnabled
        ? 'Server push is not configured.'
        : data.pushAttempted === 0
          ? 'No resident devices are subscribed to push yet.'
          : data.pushFailed > 0
            ? data.pushFailureStatusCodes.some((statusCode) => statusCode === 401 || statusCode === 403)
              ? `${data.pushSent} of ${data.pushAttempted} push notifications sent; the provider rejected the VAPID credentials. Check that both VAPID keys on Render are a matching pair.`
              : `${data.pushSent} of ${data.pushAttempted} push notifications sent; ${data.pushFailed} failed (HTTP ${data.pushFailureStatusCodes.join(', ') || 'unknown'}).`
            : `${data.pushSent} push notification${data.pushSent === 1 ? '' : 's'} sent.`
      setMessage(`Announcement posted. Active residents received an in-app notification. ${pushSummary}`)
      await load()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  async function deleteAnnouncement(id: string) {
    setError('')
    setMessage('')
    try {
      await api.delete(`/announcements/${encodeURIComponent(id)}`)
      setAnnouncements((current) => current.filter((item) => item.id !== id))
      setMessage('Announcement deleted.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    }
  }

  return (
    <Frame
      eyebrow="ADMIN · COMMUNITY"
      title="Manage announcements."
      description="Post updates that appear to residents and send in-app and Web Push notifications."
    >
      {error && <div className="announcement-feedback is-error" role="alert"><CircleAlert size={18} />{error}</div>}
      {message && <div className="announcement-feedback" role="status"><Check size={18} />{message}</div>}
      <div className="announcement-manager-layout">
        <form className="announcement-panel announcement-form" onSubmit={createAnnouncement}>
          <label>
            Title
            <input maxLength={120} minLength={3} onChange={(event) => setTitle(event.target.value)} required value={title} />
          </label>
          <label>
            Category
            <select onChange={(event) => setCategory(event.target.value as AnnouncementCategory)} value={category}>
              <option value="GENERAL">General</option>
              <option value="MAINTENANCE">Maintenance</option>
              <option value="EVENT">Event</option>
              <option value="PAYMENT_REMINDER">Payment reminder</option>
              <option value="EMERGENCY">Emergency</option>
            </select>
          </label>
          <label>
            Message
            <textarea maxLength={3000} minLength={3} onChange={(event) => setBody(event.target.value)} required rows={6} value={body} />
          </label>
          <label className="announcement-pin-field">
            <input checked={isPinned} onChange={(event) => setIsPinned(event.target.checked)} type="checkbox" />
            Pin this announcement
          </label>
          <button className="button button-primary" disabled={saving} type="submit">
            {saving ? 'Posting…' : 'Post announcement'} <Megaphone size={17} />
          </button>
        </form>
        <section className="announcement-manager-list" aria-label="Existing announcements">
          {loading ? (
            <LoadingState className="announcement-panel announcement-loading" label="Loading announcements" />
          ) : announcements.length === 0 ? (
            <div className="announcement-panel announcement-empty"><Megaphone size={23} /><p>No announcements have been posted.</p></div>
          ) : announcements.map((announcement) => (
            <article className="announcement-panel manager-card" key={announcement.id}>
              <div>
                <span className="notification-type">{announcement.category.replace('_', ' ')}</span>
                <h2>{announcement.title}</h2>
                <p>{announcement.body}</p>
              </div>
              <button aria-label={`Delete ${announcement.title}`} className="button button-text manager-delete" onClick={() => void deleteAnnouncement(announcement.id)} type="button">
                <Trash2 size={16} /> Delete
              </button>
            </article>
          ))}
        </section>
      </div>
    </Frame>
  )
}
