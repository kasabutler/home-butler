export function Page({ title, actions, children }) {
  return (
    <main className="page">
      <header className="page-head">
        <h1>{title}</h1>
        {actions}
      </header>
      {children}
    </main>
  )
}

export function Field({ label, ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input {...props} />
    </label>
  )
}

export function Button({ quiet, className = '', ...props }) {
  return <button className={`btn ${quiet ? 'btn-quiet' : ''} ${className}`} {...props} />
}

export function Notice({ tone = 'info', children }) {
  return <p className={`notice notice-${tone}`}>{children}</p>
}

export function Loading() {
  return <p className="muted">Loading…</p>
}
