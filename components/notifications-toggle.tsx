'use client';

import { useEffect, useState } from 'react';

// Helper: VAPID public key (urlBase64) → ArrayBuffer for PushManager.
// (returns a backing ArrayBuffer, not a Uint8Array view, because the
// PushSubscriptionOptionsInit type narrowed in TS 5.7 / @types/node to
// require ArrayBuffer-backed BufferSource for cross-realm safety.)
function urlBase64ToArrayBuffer(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buf = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < raw.length; i++) view[i] = raw.charCodeAt(i);
  return buf;
}

type State = 'idle' | 'loading' | 'on' | 'off' | 'denied' | 'unsupported';

export function NotificationsToggle() {
  const [state, setState] = useState<State>('idle');

  useEffect(() => {
    let alive = true;
    (async () => {
      if (typeof window === 'undefined') return;
      if (
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window)
      ) {
        if (alive) setState('unsupported');
        return;
      }
      if (Notification.permission === 'denied') {
        if (alive) setState('denied');
        return;
      }
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (alive) setState(sub ? 'on' : 'off');
      } catch {
        if (alive) setState('off');
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function enable() {
    setState('loading');
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setState(perm === 'denied' ? 'denied' : 'off');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!pub) throw new Error('VAPID public key missing');
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToArrayBuffer(pub),
      });
      const json = sub.toJSON();
      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
          userAgent: navigator.userAgent,
        }),
      });
      if (!res.ok) throw new Error('subscribe failed');
      setState('on');
    } catch (err) {
      console.warn('[hisaab] enable notifications failed:', err);
      setState('off');
    }
  }

  async function disable() {
    setState('loading');
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch('/api/push/subscribe', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setState('off');
    } catch (err) {
      console.warn('[hisaab] disable notifications failed:', err);
      setState('on');
    }
  }

  if (state === 'unsupported') {
    return (
      <p className="font-serif text-xs italic text-ink-faded">
        Your browser doesn&rsquo;t support push notifications. Try Chrome on
        Android, or Safari 16.4+ on iOS — and add hisaab to your home screen first.
      </p>
    );
  }
  if (state === 'denied') {
    return (
      <p className="font-serif text-xs italic text-pen-red">
        Notifications are blocked. Allow them in your browser&rsquo;s site settings,
        then refresh this page.
      </p>
    );
  }
  if (state === 'idle' || state === 'loading') {
    return <p className="font-serif text-xs italic text-ink-faded">checking…</p>;
  }
  return state === 'on' ? (
    <div className="flex flex-wrap items-center gap-3">
      <span className="font-serif text-sm text-stamp-green">✓ notifications on</span>
      <button type="button" onClick={disable} className="ghost">
        turn off
      </button>
    </div>
  ) : (
    <button type="button" onClick={enable} className="seal seal--ink">
      🔔 enable notifications
    </button>
  );
}
