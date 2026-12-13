import { describe, expect, it } from 'vitest'
import { isDuesRateSaved } from '../src/billing/rate-state'

describe('monthly dues rate readiness', () => {
  it('requires an existing saved rate and a matching draft amount', () => {
    expect(isDuesRateSaved(undefined, '500')).toBe(false)
    expect(isDuesRateSaved(50_000, '')).toBe(false)
    expect(isDuesRateSaved(50_000, '550')).toBe(false)
    expect(isDuesRateSaved(50_000, '500')).toBe(true)
  })
})
