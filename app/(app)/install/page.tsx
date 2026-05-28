import Link from 'next/link';
import { InstallPrompt } from '@/components/install-prompt';

export default function InstallPage() {
  return (
    <>
      <h1 className="font-serif text-3xl text-ink">install hisaab</h1>
      <p className="mt-1 mb-6 max-w-[56ch] font-serif italic text-ink-faded">
        hisaab is a PWA — installable to your home screen on every modern phone.
        once installed it launches full-screen like a native app and works with
        notifications.
      </p>

      <div className="mb-8 rounded-md border border-paper-edge bg-paper p-4 shadow-[var(--shadow-page)]">
        <InstallPrompt />
      </div>

      <div className="diary-divider"><span>android · Chrome</span></div>
      <ol className="ml-4 list-decimal font-serif text-base text-ink space-y-2">
        <li>
          open this site in <strong>Chrome</strong> on your Android phone.
        </li>
        <li>
          tap the <strong>⋮ menu</strong> at the top right.
        </li>
        <li>
          tap <strong>Install app</strong> (or <em>Add to Home screen</em> on older Chrome).
        </li>
        <li>
          confirm the install prompt. the Hisaab icon lands on your home screen.
        </li>
      </ol>

      <div className="diary-divider"><span>iPhone / iPad · Safari</span></div>
      <ol className="ml-4 list-decimal font-serif text-base text-ink space-y-2">
        <li>
          open this site in <strong>Safari</strong> (not Chrome — iOS only allows
          install from Safari).
        </li>
        <li>
          tap the <strong>Share button</strong> (square with an up-arrow) at the
          bottom of the screen.
        </li>
        <li>
          scroll down and tap <strong>Add to Home Screen</strong>.
        </li>
        <li>
          tap <strong>Add</strong> in the top right. the icon appears on your
          home screen.
        </li>
        <li>
          open hisaab <em>from the home-screen icon</em> at least once — this is
          required for notifications to work on iOS.
        </li>
      </ol>

      <div className="diary-divider"><span>desktop</span></div>
      <p className="font-serif text-base text-ink">
        Chrome / Edge / Brave on desktop also support install. Look for the small
        install icon (a monitor with an arrow) in the address bar, or use the
        button above.
      </p>

      <div className="diary-divider"><span>after installing</span></div>
      <ul className="ml-4 list-disc font-serif text-base text-ink space-y-2">
        <li>
          turn on notifications from{' '}
          <Link href="/profile" className="underline decoration-dashed">your profile</Link>.
        </li>
        <li>launch hisaab from the home-screen icon — full-screen, no browser chrome.</li>
        <li>
          the offline page (cream paper, &ldquo;no signal&rdquo;) shows if you
          open a page that hasn&rsquo;t been cached and you&rsquo;re offline.
        </li>
      </ul>
    </>
  );
}
