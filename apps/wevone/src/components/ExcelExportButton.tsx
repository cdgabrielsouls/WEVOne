import { Download } from 'lucide-react'
import { downloadExcelFile, type ExcelValue } from './exportToExcel'

type ExcelExportButtonProps = {
  filename: string
  headers: readonly string[]
  rows: readonly (readonly ExcelValue[])[]
}

export function ExcelExportButton({ filename, headers, rows }: ExcelExportButtonProps) {
  return (
    <button
      className="button button-outline table-export-button"
      onClick={() => downloadExcelFile(filename, headers, rows)}
      type="button"
    >
      <Download size={16} /> Export Excel
    </button>
  )
}
