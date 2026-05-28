'use client';

import { useEffect, useState } from 'react';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Standalone display-mode = already installed
    if (window.matchMedia?.('(display-mode: standalone)').matches) {
      setInstalled(true);
      return;
    }
    function handler(e: Event) {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    }
    window.addEventListener('beforeinstallprompt', handler as EventListener);
    window.addEventListener('appinstalled', () => setInstalled(true));
    return () => {
      window.removeEventListener('beforeinstallprompt', handler as EventListener);
    };
  }, []);

  if (installed) {
    return (
      <p className="font-serif text-sm italic text-stamp-green">
        ✓ hisaab is installed. open it from your home screen.
      </p>
    );
  }
  if (!deferred) {
    return (
      <p className="font-serif text-sm italic text-ink-faded">
        no install prompt available here. follow the platform-specific steps below.
      </p>
    );
  }
  return (
    <button
      type="button"
      className="seal"
      onClick={async () => {
        await deferred.prompt();
        const choice = await deferred.userChoice;
        if (choice.outcome === 'accepted') setInstalled(true);
        setDeferred(null);
      }}
    >
      📲 install hisaab
    </button>
  );
}
