import '../theme-toggle.css'

export function ThemeToggle({ theme, onToggle, compact = false }) {
  const dark = theme === 'dark'
  const label = dark ? 'Light mode' : 'Dark mode'

  return <button
    type="button"
    className={compact ? 'theme-toggle theme-toggle-compact' : 'theme-toggle'}
    aria-label={label}
    title={compact ? label : undefined}
    onClick={onToggle}
  >
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {dark ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.5 1.5m11.2 11.2 1.5 1.5M4.9 19.1l1.5-1.5M17.6 6.4l1.5-1.5"/></>
        : <path d="M20.6 15.3A8.6 8.6 0 0 1 8.7 3.4a8.7 8.7 0 1 0 11.9 11.9Z"/>}
    </svg>
    {!compact && <span>{label}</span>}
  </button>
}
