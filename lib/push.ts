// Server-side Web Push helper.
// Wraps the `web-push` library with our VAPID keys and gracefully
// handles dead subscriptions (404/410 → delete from DB so we don't
// retry forever).

import webpush from 'web-push';
import { db } from '@/lib/db';

const VAPID_SUBJECT = process.env.VAPID_SUBJECT ?? '';
const VAPID_PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY ?? '';

let configured = false;
function ensureConfigured() {
  if (configured) return;
  if (!VAPID_PUBLIC || !VAPID_PRIVATE || !VAPID_SUBJECT) {
    throw new Error(
      'VAPID config missing — set VAPID_SUBJECT (mailto:you@example.com), NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY',
    );
  }
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
  configured = true;
}

export type PushPayload = {
  title: string;
  body: string;
  url?: string;       // open this path when clicked
  tag?: string;       // group similar notifications (e.g. groupId)
  icon?: string;
};

/**
 * Send a notification to every device subscribed by these userIds.
 * Failures don't propagate — bad endpoints are pruned, others are logged.
 * Fire-and-forget; safe to await without throwing on partial failure.
 */
export async function sendToUsers(userIds: string[], payload: PushPayload): Promise<void> {
  if (userIds.length === 0) return;
  try {
    ensureConfigured();
  } catch (err) {
    console.warn('[push]', err);
    return;
  }

  const subs = await db.pushSubscription.findMany({
    where: { userId: { in: userIds } },
  });
  if (subs.length === 0) return;

  const data = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url ?? '/',
    tag: payload.tag,
    icon: payload.icon ?? '/brand/daadi-mark.svg',
  });

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.authKey },
          },
          data,
        );
      } catch (err: unknown) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          // Endpoint is gone — uninstall, browser cleared, etc.
          await db.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
        } else {
          console.warn('[push] send failed', status, (err as Error).message);
        }
      }
    }),
  );
}

/**
 * Convenience: notify everyone in a group EXCEPT the actor.
 * Used after expense.added, payment.recorded, member.added, etc.
 */
export async function notifyGroupExcept(
  groupId: string,
  actorId: string,
  payload: PushPayload,
): Promise<void> {
  const members = await db.groupMember.findMany({
    where: { groupId, userId: { not: actorId } },
    select: { userId: true },
  });
  await sendToUsers(members.map((m) => m.userId), payload);
}
