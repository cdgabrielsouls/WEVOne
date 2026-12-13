import { describe, expect, it } from 'vitest'
import { detectProofMimeType, sanitizeProofFileName } from '../server/src/proof-documents.ts'

describe('resident application proof documents', () => {
  it('detects supported image and PDF signatures', () => {
    expect(detectProofMimeType(Buffer.from('%PDF-1.7'))).toBe('application/pdf')
    expect(detectProofMimeType(Buffer.from([0xff, 0xd8, 0xff, 0x00]))).toBe('image/jpeg')
    expect(detectProofMimeType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png')
  })

  it('rejects unknown file contents and strips path segments from names', () => {
    expect(detectProofMimeType(Buffer.from('<script>alert(1)</script>'))).toBeNull()
    expect(sanitizeProofFileName('../../proof document.pdf')).toBe('proof_document.pdf')
  })
})
