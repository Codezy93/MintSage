import type { Metadata, Viewport } from 'next'

// Fonts are bundled from npm so the app never calls an outside font service.
import '@fontsource-variable/inter'
import '@fontsource/commissioner/400.css'
import '@fontsource/commissioner/500.css'
import '@fontsource/commissioner/600.css'
import '@fontsource/commissioner/700.css'
import '@fontsource/jetbrains-mono/500.css'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'MintSage', template: '%s · MintSage' },
  description: 'Local personal finance: spending, plans and reviews that stay on your computer.',
}

export const viewport: Viewport = {
  themeColor: '#007f5f',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
