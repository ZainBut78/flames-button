import type { Metadata, Viewport } from 'next'
import { Anton, Inter } from 'next/font/google'
import './globals.css'

const display = Anton({ weight: '400', subsets: ['latin'], variable: '--font-display', display: 'swap' })
const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })

const SITE_URL = process.env.APP_URL || 'http://localhost:3000'
const DESCRIPTION = 'Burgers, pizzas, kebabs, southern fried chicken and more, cooked to order in Burton-on-Trent. Open late. Order online for delivery or collection from Flames Burton.'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'Flames Burton | Burgers, Pizza & Kebabs in Burton-on-Trent', template: '%s | Flames Burton' },
  description: DESCRIPTION,
  applicationName: 'Flames Burton',
  openGraph: {
    type: 'website',
    siteName: 'Flames Burton',
    locale: 'en_GB',
    title: 'Flames Burton | Burgers, Pizza & Kebabs in Burton-on-Trent',
    description: DESCRIPTION,
    images: [{ url: '/food/zinger.webp', width: 720, height: 586, alt: 'Flames Burton spicy dip burger' }],
  },
  twitter: { card: 'summary_large_image' },
}

export const viewport: Viewport = {
  themeColor: '#140b07',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB" className={`${display.variable} ${sans.variable}`}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  )
}
