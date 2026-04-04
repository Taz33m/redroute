import './globals.css'
import { Inter } from 'next/font/google'

const inter = Inter({ subsets: ['latin'] })

export const metadata = {
  title: 'RedRoute',
  description: 'Safety-first campus navigation for RPI and Troy.',
  icons: {
    icon: [
      { url: '/favicon.ico' },
      { url: '/logov1.png', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: '/logov1.png',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className={inter.className}>{children}</body>
    </html>
  )
}
