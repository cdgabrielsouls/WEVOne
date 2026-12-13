import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, CircleAlert, CreditCard, LoaderCircle, ShieldCheck } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, getApiErrorMessage } from '../auth/api'
import { LoadingState } from '../components/LoadingState'
import './billing.css'

type OnlinePayment = {
  id: string
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED'
  method: 'GCASH' | 'MAYA' | 'CARD' | 'QRPH'
  amountCentavos: number
  receiptNumber: string | null
  paidAt: string | null
  provider?: string
}

function formatMoney(centavos: number) {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
  }).format(centavos / 100)
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function PaymentFrame({
  children,
  eyebrow,
  title,
  description,
  showHeading = true,
}: {
  eyebrow: string
  title: string
  description: string
  children: React.ReactNode
  showHeading?: boolean
}) {
  return (
    <div className="inner-page billing-page">
      {showHeading && (
        <header className="payment-page-heading">
          <span className="payment-page-eyebrow">{eyebrow}</span>
          <h1>{title}</h1>
          <p>{description}</p>
        </header>
      )}
      {children}
    </div>
  )
}

export function MockCheckoutPage() {
  const { paymentId } = useParams()
  const navigate = useNavigate()
  const [payment, setPayment] = useState<OnlinePayment | null>(null)
  const [loading, setLoading] = useState(Boolean(paymentId))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const paymentError = error || (!paymentId ? 'Payment not found.' : '')

  useEffect(() => {
    let active = true
    if (!paymentId) {
      return () => { active = false }
    }

    api.get<{ payment: OnlinePayment }>(`/payments/${encodeURIComponent(paymentId)}/status`)
      .then(({ data }) => {
        if (!active) return
        if (data.payment.provider !== 'WEVOne mock checkout') {
          setError('This payment does not use the local mock checkout.')
          return
        }
        setPayment(data.payment)
      })
      .catch((requestError: unknown) => {
        if (active) setError(getApiErrorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [paymentId])

  async function completeMockPayment(outcome: 'authorize' | 'cancel') {
    if (!paymentId) return
    setSubmitting(true)
    setError('')
    try {
      await api.post(`/payments/${encodeURIComponent(paymentId)}/mock-result`, { outcome })
      navigate(`/payments/result/${encodeURIComponent(paymentId)}`)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
      setSubmitting(false)
    }
  }

  return (
    <PaymentFrame
      description="Review your payment details before continuing."
      eyebrow="PAYMENT"
      showHeading={false}
      title="Complete your payment"
    >
      <Link className="billing-back-link" to="/bills"><ArrowLeft size={16} /> Back to bills</Link>
      {paymentError && <div className="billing-feedback is-error" role="alert"><CircleAlert size={18} />{paymentError}</div>}
      {loading ? (
        <LoadingState className="billing-panel billing-loading" label="Loading mock payment" />
      ) : payment ? (
        <section aria-label="Payment details" className="billing-panel payment-checkout-panel">
          <div className="payment-checkout-method">
            <span className="payment-checkout-method-icon"><CreditCard size={21} /></span>
            <div className="payment-checkout-method-copy">
              <span>Payment method</span>
              <strong>{payment.method}</strong>
            </div>
            <span className={`payment-checkout-status${payment.status === 'FAILED' ? ' is-failed' : ''}`}>
              {payment.status === 'PENDING'
                ? 'Ready to pay'
                : payment.status === 'SUCCEEDED' ? 'Payment complete' : 'Not completed'}
            </span>
          </div>
          <div className="payment-checkout-total">
            <span>Amount due</span>
            <strong>{formatMoney(payment.amountCentavos)}</strong>
            <small>Paying with {payment.method}</small>
          </div>
          {payment.status === 'PENDING' ? (
            <div className="payment-checkout-actions">
              <button
                className="button button-primary payment-checkout-primary"
                disabled={submitting}
                onClick={() => void completeMockPayment('authorize')}
                type="button"
              >
                {submitting ? 'Processing payment…' : 'Proceed to payment'}
                {submitting ? <LoaderCircle size={17} /> : <ArrowRight size={17} />}
              </button>
              <button
                className="payment-checkout-cancel"
                disabled={submitting}
                onClick={() => void completeMockPayment('cancel')}
                type="button"
              >
                Cancel checkout
              </button>
            </div>
          ) : (
            <Link className="button button-primary payment-result-link" to={`/payments/result/${encodeURIComponent(payment.id)}`}>
              View payment result <ArrowRight size={17} />
            </Link>
          )}
          <div className="payment-checkout-note">
            <ShieldCheck size={18} />
            <span>Your bill updates after the payment is confirmed.</span>
          </div>
        </section>
      ) : null}
    </PaymentFrame>
  )
}

export function PaymentResultPage() {
  const { paymentId } = useParams()
  const [payment, setPayment] = useState<OnlinePayment | null>(null)
  const [loading, setLoading] = useState(Boolean(paymentId))
  const [error, setError] = useState('')
  const [checkNumber, setCheckNumber] = useState(0)
  const [searchParams] = useSearchParams()
  const wasCancelled = searchParams.get('return') === 'cancel'

  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let attempts = 0

    async function checkStatus() {
      if (!paymentId) {
        return
      }
      try {
        const { data } = await api.get<{ payment: OnlinePayment }>(
          `/payments/${encodeURIComponent(paymentId)}/status`,
        )
        if (!active) return
        setPayment(data.payment)
        setError('')
        setLoading(false)
        attempts += 1
        if (data.payment.status === 'PENDING' && attempts < 8) {
          timer = setTimeout(() => void checkStatus(), 2500)
        }
      } catch (requestError) {
        if (!active) return
        setError(getApiErrorMessage(requestError))
        setLoading(false)
      }
    }

    void checkStatus()
    return () => {
      active = false
      if (timer) clearTimeout(timer)
    }
  }, [paymentId, checkNumber])

  return (
    <PaymentFrame
      description="We verify the payment with the server before updating your bill."
      eyebrow="RESIDENT · PAYMENT"
      title="Payment status."
    >
      <Link className="billing-back-link" to="/bills"><ArrowLeft size={16} /> Back to my bills</Link>
      {loading ? (
        <LoadingState className="billing-panel billing-loading" label="Checking payment status" />
      ) : error || !paymentId ? (
        <div className="billing-feedback is-error" role="alert"><CircleAlert size={18} />{error || 'Payment not found.'}</div>
      ) : payment ? (
        <section aria-live="polite" className="billing-panel payment-result-panel">
          {payment.status === 'SUCCEEDED' ? (
            <>
              <span className="payment-result-icon is-success"><Check size={23} /></span>
              <h2>Payment received</h2>
              <p>Your bill has been marked paid. Keep this receipt number for your records.</p>
              <dl className="payment-result-details">
                <div><dt>Amount</dt><dd>{formatMoney(payment.amountCentavos)}</dd></div>
                <div><dt>Method</dt><dd>{payment.method}</dd></div>
                <div><dt>Receipt</dt><dd>{payment.receiptNumber ?? 'Receipt is being prepared'}</dd></div>
                <div><dt>Paid</dt><dd>{payment.paidAt ? formatDate(payment.paidAt) : 'Just now'}</dd></div>
              </dl>
            </>
          ) : payment.status === 'FAILED' ? (
            <>
              <span className="payment-result-icon is-error"><CircleAlert size={23} /></span>
              <h2>Payment was not completed</h2>
              <p>Your bill remains available to pay. You can try the same or another payment method.</p>
              <Link className="button button-primary payment-result-link" to="/bills">Return to my bills <ArrowRight size={17} /></Link>
            </>
          ) : (
            <>
              <span className="payment-result-icon is-pending"><LoaderCircle size={23} /></span>
              <h2>{wasCancelled ? 'Checkout cancelled' : 'Payment is still processing'}</h2>
              <p>{wasCancelled
                ? 'You left the checkout page. The payment attempt remains pending until the provider confirms its final status, so the existing checkout can be safely resumed.'
                : 'If you just returned from checkout, allow a little time for confirmation. Your bill will not be marked paid until WEVOne verifies it.'}</p>
              <button
                className="button button-outline payment-result-link"
                onClick={() => {
                  setLoading(true)
                  setCheckNumber((current) => current + 1)
                }}
                type="button"
              >
                Check payment status <LoaderCircle size={17} />
              </button>
            </>
          )}
        </section>
      ) : null}
    </PaymentFrame>
  )
}
