import { beforeAll, describe, expect, it } from 'vitest'

process.env.DATABASE_URL = 'file:./dev.db'
process.env.JWT_SECRET = 'phase7-test-secret-that-is-at-least-32-characters'
process.env.NODE_ENV = 'test'

let requireRole: typeof import('../server/src/auth-middleware.ts').requireRole
let paymentHelpers: typeof import('../server/src/payment-service.ts')
let daysUntilDueDate: typeof import('../server/src/reminder-service.ts').daysUntilDueDate

beforeAll(async () => {
  ;({ requireRole } = await import('../server/src/auth-middleware.ts'))
  paymentHelpers = await import('../server/src/payment-service.ts')
  ;({ daysUntilDueDate } = await import('../server/src/reminder-service.ts'))
})

describe('Phase 7 role and payment guards', () => {
  it('allows an authorized role to continue', () => {
    let continued = false
    const middleware = requireRole('ADMIN')
    middleware(
      { authUser: { id: 'admin-1', role: 'ADMIN', fullName: 'Admin', email: null, phone: null, mustChangePassword: false } } as never,
      { status: () => ({ json: () => undefined }) } as never,
      () => { continued = true },
    )
    expect(continued).toBe(true)
  })

  it('blocks a resident from an admin route', () => {
    let continued = false
    let statusCode = 200
    const middleware = requireRole('ADMIN')
    middleware(
      { authUser: { id: 'resident-1', role: 'RESIDENT', fullName: 'Resident', email: null, phone: null, mustChangePassword: false } } as never,
      {
        status(code: number) {
          statusCode = code
          return { json: () => undefined }
        },
      } as never,
      () => { continued = true },
    )
    expect(statusCode).toBe(403)
    expect(continued).toBe(false)
  })

  it('only permits a new attempt for unpaid or overdue bills', () => {
    expect(paymentHelpers.canOpenNewPaymentAttempt('UNPAID')).toBe(true)
    expect(paymentHelpers.canOpenNewPaymentAttempt('OVERDUE')).toBe(true)
    expect(paymentHelpers.canOpenNewPaymentAttempt('PAID')).toBe(false)
    expect(paymentHelpers.canOpenNewPaymentAttempt('PENDING')).toBe(false)
  })

  it('restores overdue bills after a failed or cancelled attempt', () => {
    expect(paymentHelpers.billStatusAfterFailedPayment(
      new Date('2026-01-01T00:00:00.000Z'),
      new Date('2026-12-01T00:00:00.000Z'),
    )).toBe('OVERDUE')
    expect(paymentHelpers.billStatusAfterFailedPayment(
      new Date('2027-01-01T00:00:00.000Z'),
      new Date('2026-12-01T00:00:00.000Z'),
    )).toBe('UNPAID')
  })

  it('calculates calendar days until dues are due', () => {
    const today = new Date('2026-12-10T18:00:00.000Z')
    expect(daysUntilDueDate(new Date('2026-12-17T00:00:00.000Z'), today)).toBe(7)
    expect(daysUntilDueDate(new Date('2026-12-13T00:00:00.000Z'), today)).toBe(3)
    expect(daysUntilDueDate(new Date('2026-12-11T00:00:00.000Z'), today)).toBe(1)
    expect(daysUntilDueDate(new Date('2026-12-10T00:00:00.000Z'), today)).toBe(0)
  })
})
