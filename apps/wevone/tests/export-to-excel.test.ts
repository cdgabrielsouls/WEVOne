import { describe, expect, it } from 'vitest'
import { createExcelWorkbook } from '../src/components/exportToExcel'

describe('Excel export workbook', () => {
  it('escapes user-provided strings and preserves numeric cells', () => {
    const workbook = createExcelWorkbook(
      ['Resident', 'Balance'],
      [['A & <B>', 1450]],
    )

    expect(workbook).toContain('<Data ss:Type="String">A &amp; &lt;B&gt;</Data>')
    expect(workbook).toContain('<Data ss:Type="Number">1450</Data>')
  })

  it('keeps formula-like values as plain text', () => {
    const workbook = createExcelWorkbook(['Resident'], [['=1+1']])

    expect(workbook).toContain('<Data ss:Type="String">=1+1</Data>')
  })
})
