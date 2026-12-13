type LoadingStateProps = {
  className?: string
  label?: string
  variant?: 'inline' | 'page'
}

export function LoadingState({
  className = '',
  label = 'Loading',
  variant = 'inline',
}: LoadingStateProps) {
  const classes = ['loading-state', `loading-state-${variant}`, className]
    .filter(Boolean)
    .join(' ')

  return (
    <div aria-label={label} className={classes} role="status">
      <img alt="" className="loading-state-cat" src="/wevone-loading-cat.png" />
      <span aria-hidden="true" className="loading-state-text">
        {'Loading...'.split('').map((character, index) => (
          <span key={`${character}-${index}`} style={{ animationDelay: `${index * 65}ms` }}>
            {character}
          </span>
        ))}
      </span>
    </div>
  )
}
