import { useEffect, useState } from 'react'
import { BarChart3, Download, FileText, RefreshCw, Users, CircleAlert, Check } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, getApiErrorMessage } from '../auth/api'
import { ExcelExportButton } from '../components/ExcelExportButton'
import { LoadingState } from '../components/LoadingState'
import { TablePagination } from '../components/TablePagination'
import './admin.css'

type DashboardData = {
  month: string
  metrics: {
    collectionRate: number
    totalCollected: number
    unpaidCount: number
    householdCount: number
    activeResidentCount: number
    activeStaffCount: number
    auditCount: number
  }
  methodTotals: Array<{ method: string; amountCentavos: number }>
  chart: Array<{ month: string; collectedCentavos: number }>
}

type AuditLog = {
  id: string
  action: string
  entity: string
  entityId: string
  createdAt: string
  user: { fullName: string; role: string } | null
}

type ResidentApplication = {
  id: string
  email: string
  emailVerified: boolean
  fullName: string
  phone: string | null
  houseNumber: string
  createdAt: string
  proofs: Array<{ id: string; fileName: string; mimeType: string }>
}

function formatMoney(centavos: number) {
  return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(centavos / 100)
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7)
}

function formatMonth(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('en-PH', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, monthNumber - 1, 1)))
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
    <div className="inner-page admin-page">
      {children}
    </div>
  )
}

export function AdminDashboardPage() {
  const [month, setMonth] = useState(currentMonth)
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [staffName, setStaffName] = useState('')
  const [staffEmail, setStaffEmail] = useState('')
  const [staffCreating, setStaffCreating] = useState(false)
  const [staffError, setStaffError] = useState('')
  const [createdStaff, setCreatedStaff] = useState<{ email: string; temporaryPassword: string } | null>(null)

  async function load() {
    setLoading(true)
    setError('')
    try {
      const response = await api.get<DashboardData>(`/admin/dashboard?month=${encodeURIComponent(month)}`)
      setData(response.data)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [month])

  async function createStaffAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setStaffCreating(true)
    setStaffError('')
    setCreatedStaff(null)
    try {
      const response = await api.post<{
        staff: { email: string }
        temporaryPassword: string
      }>('/admin/staff', { fullName: staffName, email: staffEmail })
      setCreatedStaff({
        email: response.data.staff.email,
        temporaryPassword: response.data.temporaryPassword,
      })
      setStaffName('')
      setStaffEmail('')
      void load()
    } catch (requestError) {
      setStaffError(getApiErrorMessage(requestError))
    } finally {
      setStaffCreating(false)
    }
  }

  const maxChart = data ? Math.max(...data.chart.map((item) => item.collectedCentavos), 1) : 1

  return (
    <Frame
      eyebrow="ADMIN · OVERVIEW"
      title="Collection dashboard."
      description="Monitor monthly collections, balances, households, and account activity."
    >
      <div className="admin-toolbar">
        <label className="admin-month-field">
          Reporting month
          <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
        </label>
        <Link className="button button-outline" to="/admin/residents"><Users size={16} /> Resident accounts</Link>
        <button className="button button-outline" disabled={loading} onClick={() => void load()} type="button">
          <RefreshCw size={16} /> Refresh
        </button>
      </div>
      {error && <div className="admin-feedback is-error" role="alert"><CircleAlert size={18} />{error}</div>}
      {loading ? (
        <LoadingState className="admin-panel admin-loading" label="Loading dashboard" />
      ) : data ? (
        <>
          <div className="admin-metric-grid">
            <article className="admin-panel admin-metric">
              <span>Collection rate</span><strong>{data.metrics.collectionRate}%</strong><small>{formatMonth(month)} bills</small>
            </article>
            <article className="admin-panel admin-metric">
              <span>Total collected</span><strong>{formatMoney(data.metrics.totalCollected)}</strong><small>successful payments</small>
            </article>
            <article className="admin-panel admin-metric">
              <span>Unpaid bills</span><strong>{data.metrics.unpaidCount}</strong><small>unpaid or overdue</small>
            </article>
            <article className="admin-panel admin-metric">
              <span>Households</span><strong>{data.metrics.householdCount}</strong><small>{data.metrics.activeResidentCount} active residents</small>
            </article>
          </div>
          <div className="admin-dashboard-layout">
            <section className="admin-panel admin-chart">
              <div className="admin-panel-heading"><div><span>COLLECTION TREND</span><h2>Last six months</h2></div><BarChart3 size={20} /></div>
              <div className="admin-bars" aria-label="Six month collection chart">
                {data.chart.map((item) => (
                  <div className="admin-bar-column" key={item.month}>
                    <span className="admin-bar-value">{formatMoney(item.collectedCentavos)}</span>
                    <div
                      aria-label={`${formatMonth(item.month)}: ${formatMoney(item.collectedCentavos)}`}
                      className="admin-bar"
                      style={{ height: `${Math.max(8, (item.collectedCentavos / maxChart) * 160)}px` }}
                    />
                    <small>{formatMonth(item.month)}</small>
                  </div>
                ))}
              </div>
            </section>
            <section className="admin-panel admin-methods">
              <div className="admin-panel-heading"><div><span>PAYMENT METHODS</span><h2>Collection mix</h2></div></div>
              {data.methodTotals.map((item) => (
                <div className="admin-method-row" key={item.method}>
                  <span>{item.method}</span>
                  <strong>{formatMoney(item.amountCentavos)}</strong>
                </div>
              ))}
              <div className="admin-method-row">
                <span>Admin / staff accounts</span>
                <strong>{data.metrics.activeStaffCount}</strong>
              </div>
              <div className="admin-method-row">
                <span>Audit entries this month</span>
                <strong>{data.metrics.auditCount}</strong>
              </div>
            </section>
          </div>
        </>
      ) : null}
      <section className="admin-panel report-card">
        <h2>Create a staff account</h2>
        <p>Generate a staff login with a one-time password. The staff member must choose a new password after signing in.</p>
        {staffError && <div className="admin-feedback is-error" role="alert"><CircleAlert size={18} />{staffError}</div>}
        {createdStaff && (
          <div className="admin-feedback" role="status">
            <Check size={18} />
            <span>
              Account created for <strong>{createdStaff.email}</strong>. Temporary password:
              {' '}<code>{createdStaff.temporaryPassword}</code>. Share it securely; it will not be shown again.
            </span>
          </div>
        )}
        <form className="staff-account-form" onSubmit={(event) => void createStaffAccount(event)}>
          <div className="form-field">
            <label htmlFor="staff-account-name">Full name</label>
            <input
              autoComplete="name"
              id="staff-account-name"
              maxLength={100}
              onChange={(event) => setStaffName(event.target.value)}
              required
              value={staffName}
            />
          </div>
          <div className="form-field">
            <label htmlFor="staff-account-email">Email address</label>
            <input
              autoComplete="email"
              id="staff-account-email"
              maxLength={254}
              onChange={(event) => setStaffEmail(event.target.value)}
              required
              type="email"
              value={staffEmail}
            />
          </div>
          <button className="button button-primary" disabled={staffCreating} type="submit">
            {staffCreating ? 'Creating account…' : 'Create staff account'}
          </button>
        </form>
      </section>
    </Frame>
  )
}

export function ReportsPage() {
  const [month, setMonth] = useState(currentMonth)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function downloadPayments() {
    setError('')
    setMessage('')
    try {
      const response = await api.get(`/admin/reports/payments.csv?month=${encodeURIComponent(month)}`, {
        responseType: 'blob',
      })
      const url = window.URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = `wevone-payments-${month}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
      setMessage('Payment report downloaded.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    }
  }

  async function downloadConcerns() {
    setError('')
    setMessage('')
    try {
      const response = await api.get('/admin/reports/concerns.csv', { responseType: 'blob' })
      const url = window.URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = url
      link.download = 'wevone-concerns.csv'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
      setMessage('Operational report downloaded.')
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    }
  }

  return (
    <Frame
      eyebrow="ADMIN · REPORTS"
      title="Export reports."
      description="Download financial and operational records for HOA reporting."
    >
      {error && <div className="admin-feedback is-error" role="alert"><CircleAlert size={18} />{error}</div>}
      {message && <div className="admin-feedback" role="status"><Check size={18} />{message}</div>}
      <div className="admin-report-grid">
        <section className="admin-panel report-card">
          <span className="report-icon"><FileText size={20} /></span>
          <h2>Payment activity CSV</h2>
          <p>Includes household, resident name, amount, method, provider, status, receipt, and paid date.</p>
          <label className="admin-month-field">
            Billing month
            <input type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
          </label>
          <button className="button button-primary" onClick={() => void downloadPayments()} type="button">
            <Download size={16} /> Download CSV
          </button>
        </section>
        <section className="admin-panel report-card">
          <span className="report-icon"><Users size={20} /></span>
          <h2>Resident concerns CSV</h2>
          <p>Operational log of privately submitted resident concerns, contact details, and current status.</p>
          <button className="button button-outline" onClick={() => void downloadConcerns()} type="button">
            <Download size={16} /> Download operational report
          </button>
        </section>
      </div>
    </Frame>
  )
}

type ResidentAccount = {
  id: string
  fullName: string
  email: string | null
  phone: string | null
  isActive: boolean
  createdAt: string
  household: { id: string; houseNumber: string } | null
}

export function ResidentAccountsPage() {
  const [accounts, setAccounts] = useState<ResidentAccount[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [actionId, setActionId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DISABLED'>('ALL')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(8)

  useEffect(() => {
    let active = true
    api.get<{ users: ResidentAccount[] }>('/admin/residents')
      .then(({ data }) => {
        if (active) setAccounts(data.users)
      })
      .catch((requestError: unknown) => {
        if (active) setError(getApiErrorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const filteredAccounts = accounts.filter((account) => {
    const query = search.trim().toLowerCase()
    const matchesSearch = !query || [
      account.fullName,
      account.email,
      account.phone,
      account.household?.houseNumber,
    ].some((value) => value?.toLowerCase().includes(query))
    const matchesStatus = statusFilter === 'ALL'
      || (statusFilter === 'ACTIVE' ? account.isActive : !account.isActive)
    return matchesSearch && matchesStatus
  })
  const pageCount = Math.max(1, Math.ceil(filteredAccounts.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const visibleAccounts = filteredAccounts.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  async function setAccountActive(account: ResidentAccount, isActive: boolean) {
    setError('')
    setMessage('')
    setActionId(account.id)
    try {
      const response = await api.patch<{ message: string; isActive: boolean }>(
        `/admin/residents/${encodeURIComponent(account.id)}/status`,
        { isActive },
      )
      setAccounts((current) => current.map((item) => (
        item.id === account.id ? { ...item, isActive: response.data.isActive } : item
      )))
      setMessage(response.data.message)
    } catch (requestError: unknown) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setActionId(null)
    }
  }

  async function deleteAccount(account: ResidentAccount) {
    const household = account.household?.houseNumber
      ? ` for house ${account.household.houseNumber}`
      : ''
    if (!window.confirm(
      `Permanently delete ${account.fullName}'s account${household}? Their profile, concerns, and notifications will be removed. Household and dues/payment history will be retained.`,
    )) return

    setError('')
    setMessage('')
    setActionId(account.id)
    try {
      const response = await api.delete<{ message: string }>(
        `/admin/residents/${encodeURIComponent(account.id)}`,
      )
      setAccounts((current) => current.filter((item) => item.id !== account.id))
      setMessage(response.data.message)
    } catch (requestError: unknown) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setActionId(null)
    }
  }

  return (
    <Frame
      eyebrow="ADMIN · RESIDENTS"
      title="Resident accounts."
      description="Manage resident access. Deleting an account retains the household and its dues/payment history."
    >
      {error && <div className="admin-feedback is-error" role="alert"><CircleAlert size={18} />{error}</div>}
      {message && <div className="admin-feedback" role="status"><Check size={18} />{message}</div>}
      {!loading && accounts.length > 0 && (
        <div className="table-filter-export-bar">
          <div className="table-filter-bar">
            <label className="table-filter-field">
              Search residents
              <input
                onChange={(event) => {
                  setSearch(event.target.value)
                  setPage(1)
                }}
                placeholder="Name, email, phone, or house"
                type="search"
                value={search}
              />
            </label>
            <label className="table-filter-field">
              Account status
              <select
                onChange={(event) => {
                  setStatusFilter(event.target.value === 'ACTIVE'
                    ? 'ACTIVE'
                    : event.target.value === 'DISABLED'
                      ? 'DISABLED'
                      : 'ALL')
                  setPage(1)
                }}
                value={statusFilter}
              >
                <option value="ALL">All accounts</option>
                <option value="ACTIVE">Active</option>
                <option value="DISABLED">Disabled</option>
              </select>
            </label>
          </div>
          <ExcelExportButton
            filename="wevone-resident-accounts"
            headers={['Resident', 'Email', 'Phone', 'House number', 'Account status', 'Created']}
            rows={filteredAccounts.map((account) => [
              account.fullName,
              account.email,
              account.phone,
              account.household?.houseNumber,
              account.isActive ? 'Active' : 'Disabled',
              new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium' }).format(new Date(account.createdAt)),
            ])}
          />
        </div>
      )}
      {loading ? (
        <LoadingState className="admin-panel admin-loading" label="Loading resident accounts" />
      ) : accounts.length === 0 ? (
        <div className="admin-panel admin-empty"><Users size={23} /><p>No resident accounts are available.</p></div>
      ) : filteredAccounts.length === 0 ? (
        <div className="admin-panel admin-empty"><Users size={23} /><p>No accounts match these filters.</p></div>
      ) : (
        <>
          <div className="admin-panel admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Resident</th><th>Email</th><th>Phone</th><th>House number</th><th>Account</th><th>Created</th><th>Actions</th></tr></thead>
              <tbody>
                {visibleAccounts.map((account) => (
                  <tr key={account.id}>
                    <td>{account.fullName}</td>
                    <td>{account.email || '—'}</td>
                    <td>{account.phone || '—'}</td>
                    <td>{account.household?.houseNumber ?? '—'}</td>
                    <td>{account.isActive ? 'Active' : 'Disabled'}</td>
                    <td>{new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium' }).format(new Date(account.createdAt))}</td>
                    <td>
                      <div className="resident-account-actions">
                        <button
                          className="button button-outline"
                          disabled={actionId !== null}
                          onClick={() => void setAccountActive(account, !account.isActive)}
                          type="button"
                        >
                          {account.isActive ? 'Disable' : 'Activate'}
                        </button>
                        <button
                          className="button button-outline resident-account-delete"
                          disabled={actionId !== null}
                          onClick={() => void deleteAccount(account)}
                          type="button"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            itemLabel="residents"
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            page={currentPage}
            pageSize={pageSize}
            totalItems={filteredAccounts.length}
          />
        </>
      )}
    </Frame>
  )
}

export function ResidentApplicationsPage() {
  const [applications, setApplications] = useState<ResidentApplication[]>([])
  const [loading, setLoading] = useState(true)
  const [actionId, setActionId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [submittedFrom, setSubmittedFrom] = useState('')
  const [submittedTo, setSubmittedTo] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  async function loadApplications() {
    setLoading(true)
    setError('')
    try {
      const response = await api.get<{ applications: ResidentApplication[] }>('/admin/applications')
      setApplications(response.data.applications)
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    api.get<{ applications: ResidentApplication[] }>('/admin/applications')
      .then(({ data }) => {
        if (active) setApplications(data.applications)
      })
      .catch((requestError: unknown) => {
        if (active) setError(getApiErrorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const filteredApplications = applications.filter((application) => {
    const query = search.trim().toLowerCase()
    const matchesSearch = !query || [
      application.fullName,
      application.email,
      application.phone,
      application.houseNumber,
    ].some((value) => value?.toLowerCase().includes(query))
    const submittedDate = application.createdAt.slice(0, 10)
    return matchesSearch
      && (!submittedFrom || submittedDate >= submittedFrom)
      && (!submittedTo || submittedDate <= submittedTo)
  })
  const pageCount = Math.max(1, Math.ceil(filteredApplications.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const visibleApplications = filteredApplications.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  async function decide(application: ResidentApplication, decision: 'APPROVE' | 'REJECT') {
    if (
      decision === 'APPROVE'
      && !application.emailVerified
      && !window.confirm('This applicant has not verified their email. Confirm their identity and email directly with the HOA before approving?')
    ) return
    if (
      decision === 'REJECT'
      && !window.confirm(`Reject the account application for house ${application.houseNumber}?`)
    ) return

    setError('')
    setMessage('')
    setActionId(application.id)
    try {
      const response = await api.post<{ message: string; notificationWarning: string | null }>(
        `/admin/applications/${encodeURIComponent(application.id)}/decision`,
        {
          decision,
          confirmUnverifiedEmail: decision === 'APPROVE' && !application.emailVerified,
        },
      )
      setMessage([response.data.message, response.data.notificationWarning].filter(Boolean).join(' '))
      await loadApplications()
    } catch (requestError) {
      setError(getApiErrorMessage(requestError))
    } finally {
      setActionId(null)
    }
  }

  return (
    <Frame
      eyebrow="ADMIN · RESIDENTS"
      title="Resident applications."
      description="Review resident applications, inspect submitted proof documents, and approve accounts."
    >
      <div className="admin-toolbar">
        <span>{filteredApplications.length} of {applications.length} waiting for review</span>
        <button className="button button-outline" disabled={loading} onClick={() => void loadApplications()} type="button">
          <RefreshCw size={16} /> Refresh
        </button>
      </div>
      {error && <div className="admin-feedback is-error" role="alert"><CircleAlert size={18} />{error}</div>}
      {message && <div className="admin-feedback" role="status"><Check size={18} />{message}</div>}
      {!loading && applications.length > 0 && (
        <div className="table-filter-export-bar">
          <div className="table-filter-bar">
            <label className="table-filter-field">
              Search applications
              <input
                onChange={(event) => {
                  setSearch(event.target.value)
                  setPage(1)
                }}
                placeholder="Name, email, phone, or house"
                type="search"
                value={search}
              />
            </label>
            <label className="table-filter-field">
              Submitted from
              <input
                onChange={(event) => {
                  setSubmittedFrom(event.target.value)
                  setPage(1)
                }}
                type="date"
                value={submittedFrom}
              />
            </label>
            <label className="table-filter-field">
              Submitted to
              <input
                onChange={(event) => {
                  setSubmittedTo(event.target.value)
                  setPage(1)
                }}
                type="date"
                value={submittedTo}
              />
            </label>
          </div>
          <ExcelExportButton
            filename="wevone-resident-applications"
            headers={['Applicant', 'Email', 'Email verification', 'Phone', 'House number', 'Proof documents', 'Submitted', 'Status']}
            rows={filteredApplications.map((application) => [
              application.fullName,
              application.email,
              application.emailVerified ? 'Verified' : 'Not verified',
              application.phone,
              application.houseNumber,
              application.proofs.length,
              new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium' }).format(new Date(application.createdAt)),
              'Pending review',
            ])}
          />
        </div>
      )}
      {loading ? (
        <LoadingState className="admin-panel admin-loading" label="Loading applications" />
      ) : applications.length === 0 ? (
        <div className="admin-panel admin-empty"><Users size={23} /><p>No resident applications are waiting for review.</p></div>
      ) : filteredApplications.length === 0 ? (
        <div className="admin-panel admin-empty"><Users size={23} /><p>No applications match these filters.</p></div>
      ) : (
        <>
          <div className="admin-panel admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Applicant</th><th>Email</th><th>Phone</th><th>House number</th><th>Proof documents</th><th>Submitted</th><th>Decision</th></tr></thead>
              <tbody>
                {visibleApplications.map((application) => (
                  <tr key={application.id}>
                    <td>{application.fullName}</td>
                    <td>
                      {application.email}
                      {!application.emailVerified && (
                        <small className="application-email-verification">Not verified — confirm manually before approval</small>
                      )}
                    </td>
                    <td>{application.phone || '—'}</td>
                    <td><strong>{application.houseNumber}</strong></td>
                    <td>
                      {application.proofs.length === 0 ? '—' : (
                        <div className="application-proofs">
                          {application.proofs.map((proof) => (
                            <a
                              download={proof.fileName}
                              href={`/api/admin/applications/${encodeURIComponent(application.id)}/proofs/${encodeURIComponent(proof.id)}`}
                              key={proof.id}
                            >
                              {proof.fileName}
                            </a>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>{new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium' }).format(new Date(application.createdAt))}</td>
                    <td>
                      <div className="application-actions">
                        <button
                          className="button button-primary"
                          disabled={actionId !== null}
                          onClick={() => void decide(application, 'APPROVE')}
                          type="button"
                        >
                          {actionId === application.id ? 'Saving…' : 'Approve'}
                        </button>
                        <button
                          className="button button-outline"
                          disabled={actionId !== null}
                          onClick={() => void decide(application, 'REJECT')}
                          type="button"
                        >
                          Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            itemLabel="applications"
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            page={currentPage}
            pageSize={pageSize}
            totalItems={filteredApplications.length}
          />
        </>
      )}
    </Frame>
  )
}

export function AuditLogPage() {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [entityFilter, setEntityFilter] = useState('ALL')
  const [actionFilter, setActionFilter] = useState('ALL')
  const [createdFrom, setCreatedFrom] = useState('')
  const [createdTo, setCreatedTo] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  useEffect(() => {
    let active = true
    api.get<{ logs: AuditLog[] }>('/admin/audit?limit=200')
      .then(({ data }) => {
        if (active) setLogs(data.logs)
      })
      .catch((requestError: unknown) => {
        if (active) setError(getApiErrorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const entityOptions = [...new Set(logs.map((log) => log.entity))].sort()
  const actionOptions = [...new Set(logs.map((log) => log.action))].sort()
  const filteredLogs = logs.filter((log) => {
    const query = search.trim().toLowerCase()
    const actor = log.user ? `${log.user.fullName} ${log.user.role}` : 'system'
    const matchesSearch = !query || [
      actor,
      log.action,
      log.entity,
      log.entityId,
    ].some((value) => value.toLowerCase().includes(query))
    const createdDate = log.createdAt.slice(0, 10)
    return matchesSearch
      && (entityFilter === 'ALL' || log.entity === entityFilter)
      && (actionFilter === 'ALL' || log.action === actionFilter)
      && (!createdFrom || createdDate >= createdFrom)
      && (!createdTo || createdDate <= createdTo)
  })
  const pageCount = Math.max(1, Math.ceil(filteredLogs.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const visibleLogs = filteredLogs.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  return (
    <Frame
      eyebrow="ADMIN · SECURITY"
      title="Audit log."
      description="Review administrative and staff actions recorded by WEVOne."
    >
      {error && <div className="admin-feedback is-error" role="alert"><CircleAlert size={18} />{error}</div>}
      {!loading && logs.length > 0 && (
        <div className="table-filter-export-bar">
          <div className="table-filter-bar">
            <label className="table-filter-field">
              Search activity
              <input
                onChange={(event) => {
                  setSearch(event.target.value)
                  setPage(1)
                }}
                placeholder="Actor, action, entity, or ID"
                type="search"
                value={search}
              />
            </label>
            <label className="table-filter-field">
              Entity
              <select
                onChange={(event) => {
                  setEntityFilter(event.target.value)
                  setPage(1)
                }}
                value={entityFilter}
              >
                <option value="ALL">All entities</option>
                {entityOptions.map((entity) => <option key={entity} value={entity}>{entity}</option>)}
              </select>
            </label>
            <label className="table-filter-field">
              Action
              <select
                onChange={(event) => {
                  setActionFilter(event.target.value)
                  setPage(1)
                }}
                value={actionFilter}
              >
                <option value="ALL">All actions</option>
                {actionOptions.map((action) => <option key={action} value={action}>{action}</option>)}
              </select>
            </label>
            <label className="table-filter-field">
              From
              <input
                onChange={(event) => {
                  setCreatedFrom(event.target.value)
                  setPage(1)
                }}
                type="date"
                value={createdFrom}
              />
            </label>
            <label className="table-filter-field">
              To
              <input
                onChange={(event) => {
                  setCreatedTo(event.target.value)
                  setPage(1)
                }}
                type="date"
                value={createdTo}
              />
            </label>
          </div>
          <ExcelExportButton
            filename="wevone-system-activity"
            headers={['Time', 'Actor', 'Action', 'Entity', 'Entity ID']}
            rows={filteredLogs.map((log) => [
              new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(log.createdAt)),
              log.user ? `${log.user.fullName} (${log.user.role})` : 'System',
              log.action,
              log.entity,
              log.entityId,
            ])}
          />
        </div>
      )}
      {loading ? (
        <LoadingState className="admin-panel admin-loading" label="Loading audit log" />
      ) : logs.length === 0 ? (
        <div className="admin-panel admin-empty"><Users size={23} /><p>No audit entries have been recorded yet.</p></div>
      ) : filteredLogs.length === 0 ? (
        <div className="admin-panel admin-empty"><Users size={23} /><p>No audit entries match these filters.</p></div>
      ) : (
        <>
          <div className="admin-toolbar"><span>{filteredLogs.length} of {logs.length} audit entries</span></div>
          <div className="admin-panel admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Entity</th><th>Entity ID</th></tr></thead>
              <tbody>
                {visibleLogs.map((log) => (
                  <tr key={log.id}>
                    <td>{new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(log.createdAt))}</td>
                    <td>{log.user ? `${log.user.fullName} (${log.user.role})` : 'System'}</td>
                    <td>{log.action}</td>
                    <td>{log.entity}</td>
                    <td><code>{log.entityId}</code></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            itemLabel="audit entries"
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            page={currentPage}
            pageSize={pageSize}
            totalItems={filteredLogs.length}
          />
        </>
      )}
    </Frame>
  )
}
