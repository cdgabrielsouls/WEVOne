import { useCallback, useEffect, useState } from 'react'
import { Check, CircleAlert, MessageSquareText, RefreshCw, Send } from 'lucide-react'
import { api, getApiErrorMessage } from '../auth/api'
import { useAuth } from '../auth/useAuth'
import { LoadingState } from '../components/LoadingState'
import './concerns.css'

type ConcernStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED'

type Concern = {
  id: string
  subject: string
  message: string
  status: ConcernStatus
  createdAt: string
  updatedAt?: string
  user?: {
    fullName: string
    email: string | null
    phone: string | null
    household: { houseNumber: string } | null
  }
}

function displayDate(value: string) {
  return new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export function ConcernPages() {
  const { user } = useAuth()
  const isResident = user?.role === 'RESIDENT'
  const [concerns, setConcerns] = useState<Concern[]>([])
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')

  const loadConcerns = useCallback(async () => {
    try {
      const { data } = await api.get<{ concerns: Concern[] }>(isResident ? '/concerns/mine' : '/concerns')
      setConcerns(data.concerns)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [isResident])

  async function refreshConcerns() {
    setLoading(true)
    setError('')
    await loadConcerns()
  }

  useEffect(() => {
    let active = true
    api.get<{ concerns: Concern[] }>(isResident ? '/concerns/mine' : '/concerns')
      .then(({ data }) => {
        if (active) setConcerns(data.concerns)
      })
      .catch((requestError: unknown) => {
        if (active) setError(getApiErrorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [isResident])

  async function submitConcern(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setFeedback('')
    try {
      await api.post('/concerns', { subject, message })
      setSubject('')
      setMessage('')
      setFeedback('Your concern was sent privately to HOA staff and administrators.')
      await loadConcerns()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  async function updateStatus(concernId: string, status: ConcernStatus) {
    setError('')
    setFeedback('')
    try {
      await api.patch(`/concerns/${encodeURIComponent(concernId)}/status`, { status })
      setConcerns((current) => current.map((concern) => (
        concern.id === concernId ? { ...concern, status } : concern
      )))
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    }
  }

  return (
    <div className="inner-page concern-page">
      {error && <div className="concern-feedback is-error" role="alert"><CircleAlert size={18} />{error}</div>}
      {feedback && <div className="concern-feedback" role="status"><Check size={18} />{feedback}</div>}

      {isResident && (
        <form className="concern-form concern-panel" onSubmit={(event) => void submitConcern(event)}>
          <label>
            Subject
            <input maxLength={120} minLength={3} onChange={(event) => setSubject(event.target.value)} required value={subject} />
          </label>
          <label>
            Your message
            <textarea maxLength={4000} minLength={10} onChange={(event) => setMessage(event.target.value)} required rows={6} value={message} />
          </label>
          <button className="button button-primary" disabled={saving} type="submit">
            {saving ? 'Sending…' : 'Send privately'} <Send size={16} />
          </button>
        </form>
      )}

      <section className="concern-list-section" aria-label={isResident ? 'Your submitted concerns' : 'Concern inbox'}>
        <div className="concern-list-heading">
          <div>
            <span className="concern-overline">{isResident ? 'YOUR MESSAGES' : 'INBOX'}</span>
            <h2>{isResident ? 'Submitted concerns' : 'Concern inbox'}</h2>
          </div>
          <button className="button button-outline" disabled={loading} onClick={() => void refreshConcerns()} type="button">
            <RefreshCw size={16} /> Refresh
          </button>
        </div>
        {loading ? (
          <LoadingState className="concern-panel concern-empty" label="Loading concerns" />
        ) : concerns.length === 0 ? (
          <div className="concern-panel concern-empty"><MessageSquareText size={22} /><p>No concerns have been submitted.</p></div>
        ) : (
          <div className="concern-list">
            {concerns.map((concern) => (
              <article className="concern-panel concern-card" key={concern.id}>
                <div className="concern-card-heading">
                  <div>
                    <span className={`concern-status status-${concern.status.toLowerCase()}`}>
                      {concern.status.replace('_', ' ')}
                    </span>
                    <h3>{concern.subject}</h3>
                  </div>
                  <time dateTime={concern.createdAt}>{displayDate(concern.createdAt)}</time>
                </div>
                {!isResident && concern.user && (
                  <p className="concern-author">
                    {concern.user.fullName}
                    {concern.user.household ? ` · House ${concern.user.household.houseNumber}` : ''}
                    {concern.user.email ? ` · ${concern.user.email}` : ''}
                    {concern.user.phone ? ` · ${concern.user.phone}` : ''}
                  </p>
                )}
                <p className="concern-message">{concern.message}</p>
                {!isResident && (
                  <label className="concern-status-field">
                    Status
                    <select onChange={(event) => void updateStatus(concern.id, event.target.value as ConcernStatus)} value={concern.status}>
                      <option value="OPEN">Open</option>
                      <option value="IN_PROGRESS">In progress</option>
                      <option value="RESOLVED">Resolved</option>
                    </select>
                  </label>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
