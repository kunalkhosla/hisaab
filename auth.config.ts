import type { NextAuthConfig } from 'next-auth';
import Google from 'next-auth/providers/google';

// Edge-safe config (no Prisma — used by middleware).
// Real session work happens in auth.ts via the JWT callback.
// NOTE: Credentials provider for dev-bypass is added in auth.ts
// (not here, because middleware can't depend on Prisma).
export const authConfig = {
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
      allowDangerousEmailAccountLinking: true,
    }),
  ],
  pages: {
    signIn: '/login',
  },
  callbacks: {
    authorized({ auth, request }) {
      const path = request.nextUrl.pathname;
      const isPublic =
        path === '/login' ||
        path === '/about' ||
        path === '/api/health' ||
        path === '/opengraph-image' ||
        path === '/manifest.webmanifest' ||
        path === '/sw.js' ||
        path === '/offline.html' ||
        path === '/robots.txt' ||
        path.startsWith('/api/auth') ||
        path.startsWith('/_next') ||
        path === '/favicon.ico' ||
        path.startsWith('/icons') ||
        path.startsWith('/brand');
      if (isPublic) return true;
      return !!auth?.user;
    },
  },
} satisfies NextAuthConfig;
