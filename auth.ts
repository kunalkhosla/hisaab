import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { PrismaAdapter } from '@auth/prisma-adapter';
import { db } from '@/lib/db';
import { authConfig } from '@/auth.config';
import { redeemPendingInvites } from '@/lib/invites';

// Dev-only bypass: if AUTH_DEV_BYPASS=1, a Credentials provider lets
// you sign in as any email. Creates the User if it doesn't exist.
// Strip this once Google OAuth is wired and verified.
const devProvider =
  process.env.AUTH_DEV_BYPASS === '1'
    ? [
        Credentials({
          id: 'dev',
          name: 'Dev sign-in',
          credentials: {
            email: { label: 'Email', type: 'email' },
            name: { label: 'Name', type: 'text' },
          },
          async authorize(creds) {
            const email = (creds?.email as string | undefined)?.trim().toLowerCase();
            const name = (creds?.name as string | undefined)?.trim();
            if (!email || !email.includes('@')) return null;
            const user = await db.user.upsert({
              where: { email },
              update: name ? { name } : {},
              create: { email, name: name ?? email.split('@')[0] },
              select: { id: true, email: true, name: true, image: true },
            });
            return user;
          },
        }),
      ]
    : [];

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [...authConfig.providers, ...devProvider],
  adapter: PrismaAdapter(db),
  session: { strategy: 'jwt' },
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user }) {
      // On first sign-in, hydrate the token + redeem any pending invites.
      if (user) {
        token.id = (user as { id: string }).id;
        const email = (user as { email?: string }).email;
        if (email) {
          await redeemPendingInvites(token.id as string, email);
        }
      }
      // Always refresh onboarded + displayCurrency + theme from DB so changes
      // (e.g. just-completed onboarding, theme switch) reflect on the next request.
      if (token.id) {
        const dbUser = await db.user.findUnique({
          where: { id: token.id as string },
          select: { onboarded: true, displayCurrency: true, theme: true },
        });
        token.onboarded = dbUser?.onboarded ?? false;
        token.displayCurrency = dbUser?.displayCurrency ?? 'USD';
        token.theme = dbUser?.theme ?? 'heritage';
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id as string;
        session.user.onboarded = (token.onboarded as boolean) ?? false;
        session.user.displayCurrency = (token.displayCurrency as string) ?? 'USD';
        session.user.theme = (token.theme as string) ?? 'heritage';
      }
      return session;
    },
  },
});
