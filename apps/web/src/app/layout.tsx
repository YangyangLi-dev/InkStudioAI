import type { Metadata } from 'next'
import { SessionProvider } from '../components/providers/SessionProvider'
import { AppNav } from '../components/nav/AppNav'

export const metadata: Metadata = {
  title: 'InkStudio AI',
  description: 'See a tattoo on your photo before you book',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SessionProvider>
          <AppNav />
          {children}
        </SessionProvider>
      </body>
    </html>
  )
}
