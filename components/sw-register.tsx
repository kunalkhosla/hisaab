'use client';

import { useEffect } from 'react';

/**
 * Registers /sw.js after page load. Only runs in production to avoid the
 * "service worker cached a stale dev bundle" headache. Idempotent — the
 * browser silently re-registers and updates the existing SW.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;

    const onLoad = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .catch((err) => {
          // Silent — service worker is non-essential
          console.warn('[hisaab] SW registration failed:', err);
        });
    };
    if (document.readyState === 'complete') onLoad();
    else window.addEventListener('load', onLoad);
    return () => window.removeEventListener('load', onLoad);
  }, []);
  return null;
}
