export type ExcelValue = string | number | null | undefined

function escapeXml(value: ExcelValue) {
  const validCharacters = Array.from(String(value ?? '')).filter((character) => {
    const codePoint = character.codePointAt(0) ?? 0
    return codePoint === 0x9
      || codePoint === 0xa
      || codePoint === 0xd
      || (codePoint >= 0x20 && codePoint <= 0xd7ff)
      || (codePoint >= 0xe000 && codePoint <= 0xfffd)
      || (codePoint >= 0x10000 && codePoint <= 0x10ffff)
  }).join('')
  return validCharacters
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function renderRow(values: readonly ExcelValue[]) {
  const cells = values.map((value) => {
    const type = typeof value === 'number' && Number.isFinite(value) ? 'Number' : 'String'
    return `<Cell><Data ss:Type="${type}">${escapeXml(value)}</Data></Cell>`
  }).join('')
  return `<Row>${cells}</Row>`
}

export function downloadExcelFile(
  filename: string,
  headers: readonly string[],
  rows: readonly (readonly ExcelValue[])[],
) {
  const workbook = createExcelWorkbook(headers, rows)
  const blob = new Blob([workbook], { type: 'application/vnd.ms-excel;charset=utf-8' })
  const downloadUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = downloadUrl
  link.download = filename.endsWith('.xls') ? filename : `${filename}.xls`
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0)
}

export function createExcelWorkbook(
  headers: readonly string[],
  rows: readonly (readonly ExcelValue[])[],
) {
  const worksheetRows = [renderRow(headers), ...rows.map(renderRow)].join('')
  return `<?xml version="1.0"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="WEVOne Export">
    <Table>${worksheetRows}</Table>
  </Worksheet>
</Workbook>`
}
