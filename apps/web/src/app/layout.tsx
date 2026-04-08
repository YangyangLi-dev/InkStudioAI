import type { Metadata } from 'next'
import { SessionProvider } from '../components/providers/SessionProvider'

export const metadata: Metadata = {
  title: 'InkStudio AI',
  description: 'AI-powered tattoo visualization',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SessionProvider>
          {children}
        </SessionProvider>
      </body>
    </html>
  )
}
