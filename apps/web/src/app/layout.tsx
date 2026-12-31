import type { Metadata, Viewport } from 'next';
import { APP_NAME, APP_TAGLINE } from '@zerodue/shared';
import { NetworkIndicator } from '@/components/network-indicator';
import { Notices } from '@/components/notices';
import { ServiceWorkerRegister } from '@/components/service-worker-register';
import { AuthProvider } from '@/lib/auth-context';
import localFont from 'next/font/local';
import './globals.css';

// Both fonts are open-licence (SIL OFL) and served from this app, so nothing is fetched from Google.
// They contain the ₹ sign and tabular figures.
const display = localFont({
  src: '../fonts/Newsreader-var.woff2',
  weight: '200 800',
  variable: '--font-display',
  display: 'swap',
});
const ui = localFont({
  src: '../fonts/SchibstedGrotesk-var.woff2',
  weight: '400 900',
  variable: '--font-ui',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: APP_TAGLINE,
  applicationName: APP_NAME,
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: APP_NAME },
  icons: {
    icon: [
      { url: '/icons/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/favicon-48.png', sizes: '48x48', type: 'image/png' },
    ],
    apple: '/icons/apple-touch-icon.png',
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F5EFE3' },
    { media: '(prefers-color-scheme: dark)', color: '#15130F' },
  ],
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body
        className={`${ui.variable} ${display.variable} min-h-screen bg-slate-100 font-sans text-slate-900 antialiased dark:bg-slate-950 dark:text-slate-100`}
      >
        <AuthProvider>{children}</AuthProvider>
        <Notices />
        <NetworkIndicator />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
