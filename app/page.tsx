import { redirect } from 'next/navigation';
import { auth } from '@/auth';

// Root entry — auth status decides where you land.
export default async function Root() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  if (!session.user.onboarded) redirect('/onboarding');
  redirect('/groups');
}
