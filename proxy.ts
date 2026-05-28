import NextAuth from 'next-auth';
import { authConfig } from '@/auth.config';

// Next 16: file convention is `proxy.ts` (the old `middleware.ts` is
// deprecated). Edge-safe — uses the JWT cookie only, no Prisma here.
// NextAuth's middleware-mode export is a function, which the proxy
// convention requires.
const { auth } = NextAuth(authConfig);
export const proxy = auth;

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)'],
};
