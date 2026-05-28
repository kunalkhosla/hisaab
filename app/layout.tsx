import type { Metadata, Viewport } from 'next';
import {
  Fraunces,
  DM_Sans,
  JetBrains_Mono,
  Noto_Sans_Devanagari,
  Plus_Jakarta_Sans,
  Geist_Mono,
  Bricolage_Grotesque,
} from 'next/font/google';
import { auth } from '@/auth';
import { ServiceWorkerRegister } from '@/components/sw-register';
import './globals.css';

// ── Heritage (default) ──
const fraunces = Fraunces({
  variable: '--font-fraunces',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  style: ['normal', 'italic'],
  display: 'swap',
});
const dmSans = DM_Sans({
  variable: '--font-dm-sans',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});
const jetbrainsMono = JetBrains_Mono({
  variable: '--font-jetbrains-mono',
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  display: 'swap',
});
const notoDeva = Noto_Sans_Devanagari({
  variable: '--font-noto-deva',
  subsets: ['devanagari', 'latin'],
  weight: ['400', '500'],
  display: 'swap',
});

// ── Minimal ──
const plusJakarta = Plus_Jakarta_Sans({
  variable: '--font-plus-jakarta',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});
const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
  weight: ['400', '500'],
  display: 'swap',
});

// ── Playful ──
const bricolage = Bricolage_Grotesque({
  variable: '--font-bricolage',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
});

const SITE_URL = process.env.AUTH_URL ?? 'http://localhost:3000';
const DESCRIPTION =
  'Money, between the people you love. Track shared expenses with friends and family — no ads, no paywall, no awkward chasing.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'Hisaab · हिसाब', template: '%s · Hisaab' },
  description: DESCRIPTION,
  applicationName: 'Hisaab',
  authors: [{ name: 'Kunal Khosla' }],
  keywords: ['split expenses', 'family ledger', 'hisaab', 'shared expenses', 'PWA'],
  icons: {
    icon: '/brand/daadi-mark.svg',
    apple: '/brand/daadi-mark.svg',
  },
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Hisaab', statusBarStyle: 'default' },
  other: {
    'mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-status-bar-style': 'default',
    'apple-mobile-web-app-title': 'Hisaab',
  },
  openGraph: {
    type: 'website',
    siteName: 'Hisaab',
    title: 'Hisaab — money, between the people you love',
    description: DESCRIPTION,
    url: SITE_URL,
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Hisaab — money, between the people you love',
    description: DESCRIPTION,
  },
  formatDetection: { telephone: false, email: false, address: false },
};

export type ThemeName = 'heritage' | 'minimal' | 'playful';
const VALID_THEMES: ThemeName[] = ['heritage', 'minimal', 'playful'];

// Base color shown in mobile OS chrome (status bar / address bar).
// Matches each theme's --t-bg. Falls back to heritage for unauth/public pages.
const THEME_COLOR: Record<ThemeName, string> = {
  heritage: '#FBF6EC',
  minimal: '#FAFAF8',
  playful: '#FFF5E8',
};

export async function generateViewport(): Promise<Viewport> {
  const session = await auth();
  const theme: ThemeName =
    session?.user?.theme && VALID_THEMES.includes(session.user.theme as ThemeName)
      ? (session.user.theme as ThemeName)
      : 'heritage';
  return {
    width: 'device-width',
    initialScale: 1,
    themeColor: THEME_COLOR[theme],
    // iOS 16.4+: shrink the layout viewport when the on-screen keyboard
    // opens so position:fixed elements (like our bottom nav) move up
    // with the visible area instead of being covered by the keyboard.
    interactiveWidget: 'resizes-content',
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const theme: ThemeName =
    session?.user?.theme && VALID_THEMES.includes(session.user.theme as ThemeName)
      ? (session.user.theme as ThemeName)
      : 'heritage';

  const fontVars = [
    fraunces.variable,
    dmSans.variable,
    jetbrainsMono.variable,
    notoDeva.variable,
    plusJakarta.variable,
    geistMono.variable,
    bricolage.variable,
  ].join(' ');

  return (
    <html lang="en" data-theme={theme} className={fontVars}>
      <body>
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
