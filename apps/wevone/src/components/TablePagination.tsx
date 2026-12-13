import './table-pagination.css'

type TablePaginationProps = {
  page: number
  pageSize: number
  totalItems: number
  itemLabel: string
  onPageChange: (page: number) => void
  onPageSizeChange: (pageSize: number) => void
}

export function TablePagination({
  page,
  pageSize,
  totalItems,
  itemLabel,
  onPageChange,
  onPageSizeChange,
}: TablePaginationProps) {
  const pageCount = Math.max(1, Math.ceil(totalItems / pageSize))
  const currentPage = Math.min(page, pageCount)
  const firstItem = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1
  const lastItem = Math.min(currentPage * pageSize, totalItems)

  return (
    <nav aria-label={`${itemLabel} pagination`} className="table-pagination">
      <span className="table-pagination-summary">
        Showing {firstItem}–{lastItem} of {totalItems} {itemLabel}
      </span>
      <label className="table-pagination-options">
        Rows per page
        <select
          aria-label={`Rows per page for ${itemLabel}`}
          onChange={(event) => {
            onPageSizeChange(Number(event.target.value))
            onPageChange(1)
          }}
          value={pageSize}
        >
          {[8, 10, 25, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}
        </select>
      </label>
      <div className="table-pagination-controls">
        <button
          className="button button-outline"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          type="button"
        >
          Previous
        </button>
        <span aria-live="polite">Page {currentPage} of {pageCount}</span>
        <button
          className="button button-outline"
          disabled={currentPage >= pageCount}
          onClick={() => onPageChange(currentPage + 1)}
          type="button"
        >
          Next
        </button>
      </div>
    </nav>
  )
}
