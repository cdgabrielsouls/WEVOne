import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto'

export function createActivationCode() {
  return randomBytes(6).toString('hex').toUpperCase()
}

export function hashActivationCode(code: string) {
  const normalizedCode = code.replace(/\s+/g, '').toUpperCase()
  return createHash('sha256').update(normalizedCode).digest('hex')
}

export function createTemporaryPassword() {
  return randomBytes(32).toString('hex')
}

export function createEmailVerificationCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}

export function isValidHouseNumber(houseNumber: string) {
  const normalized = houseNumber.trim()
  return normalized.length > 0 && normalized.length <= 80
}

export function hashEmailVerificationCode(email: string, code: string, secret: string) {
  return createHmac('sha256', secret)
    .update(`email-verification:${email}:${code}`)
    .digest('hex')
}

export function createRegistrationToken() {
  return randomBytes(32).toString('base64url')
}

export function hashRegistrationToken(token: string, secret: string) {
  return createHmac('sha256', secret)
    .update(`resident-registration:${token}`)
    .digest('hex')
}
