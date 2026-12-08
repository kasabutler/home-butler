import type { Metadata } from 'next'
import './globals.css'

// Every screen depends on who is signed in, so pages render per request.
export const instant = false

export const metadata: Metadata = {
  title: 'Home Butler',
  description: 'Keep track of everything about your home.',
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-stone-50 text-stone-900">{children}</body>
    </html>
  )
}
