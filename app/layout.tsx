import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'TriLoop Playground',
  description: 'Interactive demo of the TriLoop intent stabilization protocol',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
