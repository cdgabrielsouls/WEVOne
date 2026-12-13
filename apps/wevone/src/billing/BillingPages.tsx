import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Banknote, Check, CircleAlert, FileText, Save } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, getApiErrorMessage } from '../auth/api'
import { ExcelExportButton } from '../components/ExcelExportButton'
import { LoadingState } from '../components/LoadingState'
import { TablePagination } from '../components/TablePagination'
import { isDuesRateSaved } from './rate-state'
import './billing.css'

type BillStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'OVERDUE'
type PaymentMethod = 'GCASH' | 'MAYA' | 'CARD' | 'QRPH' | 'CASH' | 'OTHER'

function isBillStatus(value: string): value is BillStatus {
  return value === 'UNPAID' || value === 'PENDING' || value === 'PAID' || value === 'OVERDUE'
}

type BillLine = {
  id: string
  description: string
  quantity: number
  unitPriceCentavos: number
  amountCentavos: number
}

type BillPayment = {
  amountCentavos: number
  method: PaymentMethod
  receiptNumber: string | null
  status?: string
  paidAt: string | null
}

type Bill = {
  id: string
  billingMonth: string
  dueDate: string
  totalCentavos: number
  status: BillStatus
  lines?: BillLine[]
  payments?: BillPayment[]
}

type BillingStatusBill = Omit<Bill, 'lines' | 'payments'> & {
  payments?: Array<Pick<BillPayment, 'method' | 'receiptNumber' | 'paidAt'>>
}

type Rate = {
  id: string
  name: string
  defaultAmountCentavos: number
  isMetered: boolean
}

type BillingStatusRow = {
  householdId: string
  houseNumber: string
  residentName: string | null
  bill: BillingStatusBill | null
}

const newAssociationDuesRateId = 'new-association-dues'

function formatMoney(centavos: number) {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
  }).format(centavos / 100)
}

function formatMonth(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('en-PH', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)))
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7)
}

function displayDate(value: string) {
  return new Intl.DateTimeFormat('en-PH', {
    dateStyle: 'medium',
  }).format(new Date(value))
}

function StatusBadge({ status }: { status: BillStatus | 'NOT_GENERATED' }) {
  const label = status === 'NOT_GENERATED'
    ? 'Not generated'
    : status.charAt(0) + status.slice(1).toLowerCase()
  return <span className={`billing-status status-${status.toLowerCase()}`}>{label}</span>
}

function BillingFrame({
  children,
}: {
  eyebrow: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <div className="inner-page billing-page">
      {children}
    </div>
  )
}

function BillingFeedback({
  error,
  message,
}: {
  error?: string
  message?: string
}) {
  if (error) {
    return <div className="billing-feedback is-error" role="alert"><CircleAlert size={18} />{error}</div>
  }
  if (message) {
    return <div className="billing-feedback is-success" role="status"><Check size={18} />{message}</div>
  }
  return null
}

function LoadingCard({ label = 'Loading billing information…' }: { label?: string }) {
  return <LoadingState className="billing-panel billing-loading" label={label} />
}

function EmptyCard({ children }: { children: React.ReactNode }) {
  return <div className="billing-panel billing-empty"><FileText size={23} /><p>{children}</p></div>
}

export function ResidentBillsPage() {
  const [bills, setBills] = useState<Bill[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | BillStatus>('ALL')

  useEffect(() => {
    let active = true
    api.get<{ bills: Bill[] }>('/billing/mine')
      .then(({ data }) => {
        if (active) setBills(data.bills)
      })
      .catch((requestError: unknown) => {
        if (active) setError(getApiErrorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const outstanding = bills
    .filter((bill) => bill.status !== 'PAID')
    .reduce((sum, bill) => sum + bill.totalCentavos, 0)
  const filteredBills = bills.filter((bill) => statusFilter === 'ALL' || bill.status === statusFilter)

  return (
    <BillingFrame
      description="Review monthly charges and your household’s payment history."
      eyebrow="RESIDENT · BILLING"
      title="My bills."
    >
      {error && <BillingFeedback error={error} />}
      {loading ? <LoadingCard /> : bills.length === 0 ? (
        <EmptyCard>No bills are available for your household yet. Check back after the HOA generates a billing cycle.</EmptyCard>
      ) : (
        <>
          <div className="billing-summary-grid">
            <article className="billing-summary-card">
              <span className="billing-summary-icon"><FileText size={19} /></span>
              <span>Billing history</span>
              <strong>{bills.length} {bills.length === 1 ? 'bill' : 'bills'}</strong>
            </article>
            <article className="billing-summary-card">
              <span className="billing-summary-icon is-sand"><Banknote size={19} /></span>
              <span>Outstanding total</span>
              <strong>{formatMoney(outstanding)}</strong>
            </article>
          </div>
          <div className="table-filter-bar billing-status-filter">
            <label className="table-filter-field">
              Filter bills
              <select onChange={(event) => {
                const nextStatus = event.target.value
                setStatusFilter(nextStatus === 'ALL' || isBillStatus(nextStatus) ? nextStatus : 'ALL')
              }} value={statusFilter}>
                <option value="ALL">All bills</option>
                <option value="PAID">Paid</option>
                <option value="PENDING">Pending</option>
                <option value="UNPAID">Unpaid</option>
                <option value="OVERDUE">Past due</option>
              </select>
            </label>
          </div>
          {filteredBills.length === 0 ? (
            <EmptyCard>No bills match this filter.</EmptyCard>
          ) : (
            <div className="billing-list">
              {filteredBills.map((bill) => (
                <article className="billing-list-card" key={bill.id}>
                  <div className="billing-list-main">
                    <span className="billing-list-icon"><FileText size={20} /></span>
                    <div>
                      <h2>{formatMonth(bill.billingMonth)}</h2>
                      <p>Due {displayDate(bill.dueDate)}</p>
                    </div>
                  </div>
                  <div className="billing-list-amount">
                    <StatusBadge status={bill.status} />
                    <strong>{formatMoney(bill.totalCentavos)}</strong>
                  </div>
                  <Link aria-label={`View ${formatMonth(bill.billingMonth)} bill`} className="button button-outline billing-view-button" to={`/bills/${bill.id}`}>
                    View bill <ArrowRight size={16} />
                  </Link>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </BillingFrame>
  )
}

export function BillDetailPage() {
  const { billId } = useParams()
  const navigate = useNavigate()
  const [bill, setBill] = useState<Bill | null>(null)
  const [loading, setLoading] = useState(Boolean(billId))
  const [error, setError] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'GCASH' | 'MAYA' | 'CARD'>('GCASH')
  const [startingPayment, setStartingPayment] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)

  useEffect(() => {
    let active = true
    if (!billId) return () => { active = false }
    api.get<{ bill: Bill }>(`/billing/mine/${encodeURIComponent(billId)}`)
      .then(({ data }) => {
        if (active) setBill(data.bill)
      })
      .catch((requestError: unknown) => {
        if (active) setError(getApiErrorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [billId])

  const pendingPayment = bill?.payments?.find((payment) => payment.status === 'PENDING')
  const successfulPayments = bill?.payments?.filter((payment) => payment.status !== 'PENDING') ?? []

  async function startPayment() {
    if (!bill) return
    setStartingPayment(true)
    setError('')
    try {
      const { data } = await api.post<{
        mode: 'mock' | 'paymongo'
        checkoutUrl: string
      }>('/payments/checkout', { billId: bill.id, method: paymentMethod })
      if (data.mode === 'mock') {
        navigate(data.checkoutUrl)
      } else {
        window.location.assign(data.checkoutUrl)
      }
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
      setStartingPayment(false)
    }
  }

  return (
    <BillingFrame
      description={bill ? `Charges for ${formatMonth(bill.billingMonth)}.` : 'Review your household bill details.'}
      eyebrow="RESIDENT · BILL DETAIL"
      title="Monthly bill."
    >
      <Link className="billing-back-link" to="/bills"><ArrowLeft size={16} /> Back to my bills</Link>
      {(!billId || error) && <BillingFeedback error={billId ? error : 'Bill not found.'} />}
      {loading ? <LoadingCard /> : bill && (
        <div className="billing-detail-layout">
          <section aria-label="Bill charges" className="billing-panel">
            <div className="billing-panel-heading">
              <div><span className="billing-overline">BILLING PERIOD</span><h2>{formatMonth(bill.billingMonth)}</h2></div>
              <StatusBadge status={bill.status} />
            </div>
            <p className="billing-due-date">Due {displayDate(bill.dueDate)}</p>
            <div className="billing-lines">
              {(bill.lines ?? []).map((line) => (
                <div className="billing-line" key={line.id}>
                  <div>
                    <strong>{line.description}</strong>
                    <small>{line.quantity} × {formatMoney(line.unitPriceCentavos)}</small>
                  </div>
                  <strong>{formatMoney(line.amountCentavos)}</strong>
                </div>
              ))}
            </div>
            <div className="billing-total"><span>Total due</span><strong>{formatMoney(bill.totalCentavos)}</strong></div>
            {error && <BillingFeedback error={error} />}
            {bill.status !== 'PAID' && (
              <>
                <button
                  className="button button-primary billing-pay-button"
                  disabled={startingPayment || Boolean(pendingPayment)}
                  onClick={() => setCheckoutOpen(true)}
                  type="button"
                >
                  {bill.status === 'PENDING' ? 'Continue payment' : 'Pay now'}
                  <ArrowRight size={16} />
                </button>
                <p className="billing-hint">
                  {bill.status === 'PENDING'
                    ? 'A payment attempt is already in progress. Continue the existing checkout to avoid a duplicate charge.'
                    : 'You’ll complete payment on a secure checkout page. WEVOne never stores your card details.'}
                </p>
                {checkoutOpen && (
                  <div className="payment-option-backdrop" role="presentation" onMouseDown={(event) => {
                    if (event.target === event.currentTarget) setCheckoutOpen(false)
                  }}>
                    <section aria-label="Payment options" aria-modal="true" className="payment-option-sheet" role="dialog">
                      <div className="payment-option-top">
                        <button aria-label="Close payment options" className="payment-option-close" onClick={() => setCheckoutOpen(false)} type="button">←</button>
                        <h2>Payment Option</h2>
                        <span aria-hidden="true" />
                      </div>
                      <div className="payment-option-body">
                        <div className="payment-method-heading">
                          <h3>Payment Method</h3>
                          <span>Secure checkout</span>
                        </div>
                        <div className="payment-method-list">
                          {([
                            ['GCASH', 'GCash', 'GCash wallet', '/payment-logos/gcash.jpg'],
                            ['MAYA', 'Maya', 'Maya wallet', '/payment-logos/maya.png'],
                            ['CARD', 'Credit or debit card', 'Visa / Mastercard', '/payment-logos/cards.png'],
                          ] as const).map(([value, label, detail, logo]) => (
                            <button
                              className={`payment-method-option${paymentMethod === value ? ' is-selected' : ''}`}
                              disabled={Boolean(pendingPayment)}
                              key={value}
                              onClick={() => setPaymentMethod(value)}
                              type="button"
                            >
                              <span className={`payment-brand payment-brand-${value.toLowerCase()}`}>
                                <img alt="" src={logo} />
                              </span>
                              <span><strong>{label}</strong><small>{detail}</small></span>
                              <span className="payment-radio" aria-hidden="true" />
                            </button>
                          ))}
                          <button
                            aria-disabled="true"
                            className="payment-method-option is-unavailable"
                            disabled
                            type="button"
                          >
                            <span className="payment-brand payment-brand-maribank">
                              <img alt="" src="/payment-logos/maribank.jpg" />
                            </span>
                            <span><strong>MariBank</strong><small>Coming soon · checkout not yet supported</small></span>
                            <span className="payment-coming-soon">Soon</span>
                          </button>
                        </div>
                        <div className="payment-summary">
                          <h3>Payment Summary</h3>
                          <div><span>Billing period</span><strong>{formatMonth(bill.billingMonth)}</strong></div>
                          <div><span>Household charges</span><strong>{formatMoney(bill.totalCentavos)}</strong></div>
                          <div className="payment-summary-total"><span>Total</span><strong>{formatMoney(bill.totalCentavos)}</strong></div>
                        </div>
                        <button
                          className="button button-primary payment-sheet-submit"
                          disabled={startingPayment}
                          onClick={() => void startPayment()}
                          type="button"
                        >
                          {startingPayment ? 'Opening checkout…' : 'Pay Now'}
                          {!startingPayment && <ArrowRight size={17} />}
                        </button>
                      </div>
                    </section>
                  </div>
                )}
              </>
            )}
          </section>
          <section aria-label="Payment history" className="billing-panel">
            <div className="billing-panel-heading">
              <div><span className="billing-overline">PAYMENT HISTORY</span><h2>Receipts</h2></div>
            </div>
            {successfulPayments.length === 0 ? (
              <p className="billing-muted">No successful payments have been recorded for this bill.</p>
            ) : (
              <div className="billing-payment-list">
                {successfulPayments.map((payment, index) => (
                  <div className="billing-payment-row" key={`${payment.receiptNumber ?? payment.paidAt}-${index}`}>
                    <span><strong>{payment.receiptNumber ?? 'Payment received'}</strong><small>{payment.method} · {payment.paidAt ? displayDate(payment.paidAt) : 'Date unavailable'}</small></span>
                    <strong>{formatMoney(payment.amountCentavos)}</strong>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </BillingFrame>
  )
}

export function AdminBillingPage() {
  const [rates, setRates] = useState<Rate[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [month, setMonth] = useState(currentMonth)
  const [loading, setLoading] = useState(true)
  const [savingRate, setSavingRate] = useState('')
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    api.get<{ rates: Rate[] }>('/billing/rates')
      .then(({ data }) => {
        if (!active) return
        setRates(data.rates)
        setDrafts(Object.fromEntries(data.rates.map((rate) => [
          rate.id,
          String(rate.defaultAmountCentavos / 100),
        ])))
      })
      .catch((requestError: unknown) => {
        if (active) setError(getApiErrorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const configuredRate = rates.find((rate) => rate.name === 'Association Dues')
  const configuredDraft = configuredRate
    ? drafts[configuredRate.id] ?? String(configuredRate.defaultAmountCentavos / 100)
    : ''
  const rateIsSaved = isDuesRateSaved(configuredRate?.defaultAmountCentavos, configuredDraft)
  const rateRows = rates.length > 0
    ? rates
    : [{
        id: newAssociationDuesRateId,
        name: 'Association Dues',
        defaultAmountCentavos: 0,
        isMetered: false,
      }]

  async function saveRate(rate: Rate) {
    const draft = drafts[rate.id] ?? ''
    const amount = Number(draft)
    if (draft.trim() === '' || !Number.isFinite(amount) || amount < 0 || amount > 1_000_000) {
      setError('Enter an amount between ₱0 and ₱1,000,000.')
      return
    }
    setSavingRate(rate.id)
    setError('')
    setMessage('')
    try {
      const persistedRate = rates.find((item) => item.id === rate.id)
      const payload = { defaultAmountCentavos: Math.round(amount * 100) }
      const response = persistedRate
        ? await api.put<{ rate: Rate }>(`/billing/rates/${encodeURIComponent(rate.id)}`, payload)
        : await api.post<{ rate: Rate }>('/billing/rates', payload)
      setRates([response.data.rate])
      setDrafts((current) => ({
        ...current,
        [response.data.rate.id]: String(response.data.rate.defaultAmountCentavos / 100),
      }))
      setMessage(`${rate.name} rate saved. New bills will use this amount.`)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setSavingRate('')
    }
  }

  async function generateBills() {
    if (!rateIsSaved) {
      setError('Save the monthly association dues amount before generating bills.')
      return
    }
    setGenerating(true)
    setError('')
    setMessage('')
    try {
      const response = await api.post<{
        created: number
        skippedExisting: number
      }>('/billing/generate', { month })
      const { created, skippedExisting } = response.data
      setMessage(
        `${created} bill${created === 1 ? '' : 's'} created; `
        + `${skippedExisting} already existed.`,
      )
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setGenerating(false)
    }
  }

  return (
    <BillingFrame
      description="Set the monthly HOA dues amount and generate one flat dues bill for each household."
      eyebrow="ADMIN · BILLING"
      title="Billing and rates."
    >
      <BillingFeedback error={error} message={message} />
      {loading ? <LoadingCard label="Loading bill rates…" /> : (
        <>
          <section aria-labelledby="rates-title" className="billing-panel">
            <div className="billing-panel-heading">
              <div><span className="billing-overline">MONTHLY DUES</span><h2 id="rates-title">Association dues amount</h2></div>
            </div>
            <div className="billing-rate-list">
              {rateRows.map((rate) => (
                <div className="billing-rate-row" key={rate.id}>
                  <div><strong>{rate.name}</strong><small>One flat monthly HOA dues charge</small></div>
                  <label className="billing-rate-input">
                    <span className="sr-only">{rate.name} amount in pesos</span>
                    <span>₱</span>
                    <input
                      aria-label={`${rate.name} amount in pesos`}
                      min="0"
                      max="1000000"
                      onChange={(event) => setDrafts((current) => ({ ...current, [rate.id]: event.target.value }))}
                      step="0.01"
                      type="number"
                      value={drafts[rate.id] ?? ''}
                    />
                  </label>
                  <button
                    className="button button-outline billing-save-button"
                    disabled={savingRate === rate.id}
                    onClick={() => void saveRate(rate)}
                    type="button"
                  >
                    <Save size={15} /> {savingRate === rate.id ? 'Saving…' : 'Save rate'}
                  </button>
                </div>
              ))}
            </div>
            {!rateIsSaved && (
              <p className="billing-rate-notice" id="billing-rate-required" role="status">
                {configuredRate
                  ? 'Save the updated monthly dues amount before generating bills.'
                  : 'Set and save the monthly dues amount before generating bills.'}
              </p>
            )}
          </section>
          <section aria-labelledby="generate-title" className="billing-panel billing-generate-panel">
            <div className="billing-panel-heading">
              <div><span className="billing-overline">MONTHLY RUN</span><h2 id="generate-title">Generate bills</h2></div>
              <span className="billing-summary-icon"><FileText size={20} /></span>
            </div>
            <p>Each household receives one flat monthly HOA dues bill. Existing bills are left unchanged.</p>
            <div className="billing-generate-controls">
              <label className="billing-form-field">
                <span>Billing month</span>
                <input aria-label="Billing month" onChange={(event) => setMonth(event.target.value)} type="month" value={month} />
              </label>
              <button className="button button-primary" disabled={generating || !month || !rateIsSaved || Boolean(savingRate)} onClick={() => void generateBills()} type="button">
                {generating ? 'Generating…' : 'Generate monthly bills'} <ArrowRight size={16} />
              </button>
            </div>
            <div className="billing-page-links">
              <Link className="inline-link" to="/staff/payment-status"><Banknote size={16} /> Review payment status</Link>
            </div>
          </section>
        </>
      )}
    </BillingFrame>
  )
}

export function PaymentStatusPage() {
  const [month, setMonth] = useState(currentMonth)
  const [rows, setRows] = useState<BillingStatusRow[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'NOT_GENERATED' | BillStatus>('ALL')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [savingBill, setSavingBill] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [pageSize, setPageSize] = useState(10)

  useEffect(() => {
    let active = true
    api.get<{ rows: BillingStatusRow[] }>('/billing/status', { params: { month } })
      .then(({ data }) => {
        if (active) setRows(data.rows)
      })
      .catch((requestError: unknown) => {
        if (active) setError(getApiErrorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [month])

  const filteredRows = rows.filter((row) => {
    const query = search.trim().toLowerCase()
    const matchesSearch = !query
      || row.houseNumber.toLowerCase().includes(query)
      || (row.residentName?.toLowerCase().includes(query) ?? false)
    const matchesStatus = statusFilter === 'ALL'
      || (statusFilter === 'NOT_GENERATED'
        ? row.bill === null
        : row.bill?.status === statusFilter)
    return matchesSearch && matchesStatus
  })
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const visibleRows = filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  function changeMonth(value: string) {
    setLoading(true)
    setError('')
    setMessage('')
    setPage(1)
    setMonth(value)
  }

  const recordCashPayment = async (row: BillingStatusRow) => {
    if (!row.bill || !window.confirm(
      `Record a cash payment of ${formatMoney(row.bill.totalCentavos)} for ${row.houseNumber}?`,
    )) return
    setSavingBill(row.bill.id)
    setError('')
    setMessage('')
    try {
      const response = await api.post<{ payment: {
        amountCentavos: number
        receiptNumber: string
        paidAt: string
      } }>('/billing/cash-payments', { billId: row.bill.id })
      setRows((current) => current.map((entry) => (
        entry.householdId === row.householdId && entry.bill
          ? {
            ...entry,
            bill: {
              ...entry.bill,
              status: 'PAID',
              payments: [{
                amountCentavos: response.data.payment.amountCentavos,
                method: 'CASH',
                receiptNumber: response.data.payment.receiptNumber,
                paidAt: response.data.payment.paidAt,
              }],
            }
          }
          : entry
      )))
      setMessage(`Cash payment recorded. Receipt ${response.data.payment.receiptNumber}.`)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setSavingBill('')
    }
  }

  return (
    <BillingFrame
      description="Review household payment status and record cash collected by authorized HOA staff."
      eyebrow="STAFF & ADMIN · PAYMENTS"
      title="Payment status."
    >
      <div className="table-filter-export-bar">
        <div className="table-filter-bar">
          <label className="table-filter-field">
            Billing month
            <input aria-label="Payment status month" onChange={(event) => changeMonth(event.target.value)} type="month" value={month} />
          </label>
          <label className="table-filter-field">
            Search households
            <input
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
              placeholder="House number or resident"
              type="search"
              value={search}
            />
          </label>
          <label className="table-filter-field">
            Bill status
            <select
              onChange={(event) => {
                const nextStatus = event.target.value
                setStatusFilter(
                  nextStatus === 'ALL' || nextStatus === 'NOT_GENERATED'
                    ? nextStatus
                    : isBillStatus(nextStatus)
                      ? nextStatus
                      : 'ALL',
                )
                setPage(1)
              }}
              value={statusFilter}
            >
              <option value="ALL">All statuses</option>
              <option value="NOT_GENERATED">No bill generated</option>
              <option value="UNPAID">Unpaid</option>
              <option value="PENDING">Payment pending</option>
              <option value="OVERDUE">Overdue</option>
              <option value="PAID">Paid</option>
            </select>
          </label>
        </div>
        {!loading && filteredRows.length > 0 && (
          <ExcelExportButton
            filename={`wevone-payment-status-${month}`}
            headers={['Household', 'Resident', 'Bill status', 'Amount (PHP)', 'Paid via']}
            rows={filteredRows.map((row) => [
              row.houseNumber,
              row.residentName,
              row.bill ? row.bill.status : 'Not generated',
              row.bill ? row.bill.totalCentavos / 100 : '',
              row.bill?.payments?.[0]
                ? `${row.bill.payments[0].method}${row.bill.payments[0].receiptNumber ? ` · ${row.bill.payments[0].receiptNumber}` : ''}`
                : '',
            ])}
          />
        )}
      </div>
      <div className="billing-toolbar">
        <span className="billing-toolbar-note">{rows.length} households</span>
      </div>
      <BillingFeedback error={error} message={message} />
      {loading ? <LoadingCard label="Loading payment status…" /> : rows.length === 0 ? (
        <EmptyCard>No households are available.</EmptyCard>
      ) : filteredRows.length === 0 ? (
        <EmptyCard>No households match these filters.</EmptyCard>
      ) : (
        <>
          <div className="billing-panel billing-table-wrap">
            <table className="billing-table">
              <thead>
                <tr><th>Household</th><th>Bill</th><th>Amount</th><th>Paid via</th><th>Action</th></tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.householdId}>
                    <td><strong>{row.houseNumber}</strong><small>{row.residentName ?? 'No resident assigned'}</small></td>
                    <td><StatusBadge status={row.bill?.status ?? 'NOT_GENERATED'} /></td>
                    <td>{row.bill ? formatMoney(row.bill.totalCentavos) : '—'}</td>
                    <td>
                      {row.bill?.payments?.[0]
                        ? `${row.bill.payments[0].method}${row.bill.payments[0].receiptNumber ? ` · ${row.bill.payments[0].receiptNumber}` : ''}`
                        : '—'}
                    </td>
                    <td>
                      {row.bill && row.bill.status !== 'PAID' && row.bill.status !== 'PENDING' ? (
                        <button
                          className="button button-outline billing-save-button"
                          disabled={savingBill === row.bill.id}
                          onClick={() => void recordCashPayment(row)}
                          type="button"
                        >
                          <Banknote size={15} /> {savingBill === row.bill.id ? 'Saving…' : 'Record cash'}
                        </button>
                      ) : row.bill?.status === 'PAID' ? (
                        <span className="billing-inline-note">Paid</span>
                      ) : row.bill?.status === 'PENDING' ? (
                        <span className="billing-inline-note">Payment pending</span>
                      ) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            itemLabel="households"
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            page={currentPage}
            pageSize={pageSize}
            totalItems={filteredRows.length}
          />
        </>
      )}
    </BillingFrame>
  )
}
