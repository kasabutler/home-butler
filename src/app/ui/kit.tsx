import type { ComponentProps, ReactNode } from 'react'

export function Page({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-xl px-5 py-10">
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {actions}
      </div>
      {children}
    </main>
  )
}

export function Field({ label, ...props }: { label: string } & ComponentProps<'input'>) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <input
        className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-stone-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
        {...props}
      />
    </label>
  )
}

export function Button({ variant = 'primary', className = '', ...props }: { variant?: 'primary' | 'quiet' } & ComponentProps<'button'>) {
  const styles =
    variant === 'primary'
      ? 'bg-emerald-800 text-white hover:bg-emerald-900 disabled:opacity-60'
      : 'border border-stone-300 hover:bg-stone-100'
  return <button className={`rounded-lg px-4 py-2 text-sm font-medium ${styles} ${className}`} {...props} />
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'error' | 'warn'; children: ReactNode }) {
  const styles = {
    info: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    error: 'border-red-200 bg-red-50 text-red-900',
    warn: 'border-amber-200 bg-amber-50 text-amber-900',
  }[tone]
  return <p className={`rounded-lg border px-3 py-2 text-sm ${styles}`}>{children}</p>
}
