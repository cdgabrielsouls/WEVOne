import { describe, expect, it } from 'vitest'
import {
  createEmailVerificationCode,
  hashEmailVerificationCode,
  isValidHouseNumber,
} from '../server/src/security.ts'
import { canSubmitWithoutEmailVerification } from '../server/src/registration-policy.ts'

describe('resident registration security helpers', () => {
  it('accepts ordinary house labels and rejects empty or overly long values', () => {
    expect(isValidHouseNumber('House No. 1')).toBe(true)
    expect(isValidHouseNumber('Block 1 Lot 1')).toBe(true)
    expect(isValidHouseNumber('  House No. 1  ')).toBe(true)
    expect(isValidHouseNumber('   ')).toBe(false)
    expect(isValidHouseNumber('x'.repeat(81))).toBe(false)
  })

  it('creates six-digit verification codes and scopes their hashes to email', () => {
    const code = createEmailVerificationCode()
    expect(code).toMatch(/^\d{6}$/)
    expect(hashEmailVerificationCode('resident@example.test', code, 'secret'))
      .not.toBe(hashEmailVerificationCode('other@example.test', code, 'secret'))
  })

  it('only allows unverified applications when explicitly enabled and SMTP is unavailable', () => {
    expect(canSubmitWithoutEmailVerification(false, true)).toBe(true)
    expect(canSubmitWithoutEmailVerification(false, false)).toBe(false)
    expect(canSubmitWithoutEmailVerification(true, true)).toBe(false)
  })
})
