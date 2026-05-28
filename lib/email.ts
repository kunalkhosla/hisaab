// Transactional email (Resend).
// Graceful degrade: if RESEND_API_KEY isn't set, sendInviteEmail is a
// no-op and just logs — the Invite row is still created, so a future
// sign-in by that email still auto-joins them via redeemPendingInvites.

import { Resend } from 'resend';

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const FROM = process.env.EMAIL_FROM ?? 'Hisaab <noreply@example.com>';
const SITE_URL = process.env.AUTH_URL ?? 'http://localhost:3000';

const resend = RESEND_API_KEY ? new Resend(RESEND_API_KEY) : null;

export function isEmailConfigured() {
  return resend !== null;
}

export type InviteEmailInput = {
  toEmail: string;
  inviterName: string;
  groupName: string;
};

export async function sendInviteEmail({ toEmail, inviterName, groupName }: InviteEmailInput) {
  if (!resend) {
    console.log(`[email] no RESEND_API_KEY — skipping invite email to ${toEmail}`);
    return { sent: false, reason: 'no-api-key' as const };
  }

  const subject = `${inviterName} invited you to "${groupName}" on Hisaab`;
  const signinUrl = `${SITE_URL}/login`;

  // Inline diary-styled HTML (no external CSS — many clients strip <link>).
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"/></head>
<body style="margin:0;background:#F4E9D0;color:#2E1F12;font-family:Georgia,serif;">
  <div style="max-width:560px;margin:0 auto;padding:32px 28px;">
    <div style="border-left:2px solid #B82B2B;padding-left:18px;">
      <h1 style="font-family:'Caveat',cursive;font-size:36px;margin:0 0 8px;color:#2E1F12;">Hisaab</h1>
      <p style="font-style:italic;color:#5A4630;margin:0 0 18px;">the family diary, digitized.</p>
    </div>

    <p style="font-size:16px;line-height:1.55;margin-top:24px;">
      <strong>${escapeHtml(inviterName)}</strong> added you to
      <strong>"${escapeHtml(groupName)}"</strong> on Hisaab — a self-hosted
      shared-expense tracker for the people you love.
    </p>

    <p style="font-size:15px;line-height:1.55;color:#5A4630;">
      Sign in with the same email (${escapeHtml(toEmail)}) and you'll
      automatically join the group.
    </p>

    <div style="margin:28px 0;">
      <a href="${signinUrl}"
         style="display:inline-block;background:#7A2E2E;color:#F5E9CC;
                padding:12px 24px;border-radius:999px;font-weight:600;
                text-decoration:none;font-family:Georgia,serif;">
        sign in to hisaab
      </a>
    </div>

    <p style="font-size:13px;font-style:italic;color:#8B6B3D;margin-top:32px;">
      Hisaab is free and self-hosted. No ads, no paywall.
      <br/>If you weren't expecting this email, ignore it — no account is created until you sign in.
    </p>
  </div>
</body>
</html>`;

  const text = `${inviterName} added you to "${groupName}" on Hisaab.

Sign in at ${signinUrl} with the same email (${toEmail}) and you'll automatically join the group.

Hisaab is a self-hosted shared-expense tracker — no ads, no paywall.`;

  try {
    const { data, error } = await resend.emails.send({
      from: FROM,
      to: toEmail,
      subject,
      html,
      text,
    });
    if (error) {
      console.warn('[email] send failed:', error);
      return { sent: false, reason: 'send-error' as const, error };
    }
    return { sent: true, id: data?.id };
  } catch (err) {
    console.warn('[email] threw:', err);
    return { sent: false, reason: 'exception' as const };
  }
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export type ReminderEntry = {
  /** Group display name. */
  groupName: string;
  /** Group id, used to build the deep link. */
  groupId: string;
  /** Per-currency outstanding lines, formatted ("you owe ₹500"). */
  lines: { youOwe: boolean; formatted: string }[];
};

export type ReminderEmailInput = {
  toEmail: string;
  recipientFirstName: string;
  entries: ReminderEntry[];
};

export async function sendReminderEmail({
  toEmail,
  recipientFirstName,
  entries,
}: ReminderEmailInput) {
  if (!resend) {
    console.log(`[email] no RESEND_API_KEY — skipping reminder email to ${toEmail}`);
    return { sent: false, reason: 'no-api-key' as const };
  }
  if (entries.length === 0) {
    return { sent: false, reason: 'nothing-outstanding' as const };
  }

  const groupCount = entries.length;
  const subject =
    groupCount === 1
      ? `Outstanding in "${entries[0].groupName}"`
      : `Outstanding across ${groupCount} groups`;

  const entriesHtml = entries
    .map((e) => {
      const lis = e.lines
        .map(
          (l) =>
            `<li style="margin:2px 0;color:${l.youOwe ? '#C5392E' : '#1F6E66'};">${escapeHtml(l.formatted)}</li>`,
        )
        .join('');
      return `<div style="margin:14px 0;">
  <a href="${SITE_URL}/groups/${e.groupId}" style="color:#1B3358;font-weight:600;text-decoration:none;">${escapeHtml(e.groupName)}</a>
  <ul style="margin:4px 0 0;padding-left:20px;font-size:15px;">${lis}</ul>
</div>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"/></head>
<body style="margin:0;background:#FBF6EC;color:#112341;font-family:Georgia,serif;">
  <div style="max-width:560px;margin:0 auto;padding:32px 28px;">
    <h1 style="font-size:28px;margin:0 0 8px;color:#112341;">Hisaab — your week, in brief</h1>
    <p style="color:#7A8DA3;margin:0 0 24px;font-style:italic;">
      hi ${escapeHtml(recipientFirstName)} — here&rsquo;s what&rsquo;s outstanding.
    </p>
    ${entriesHtml}
    <p style="font-size:13px;color:#7A8DA3;margin-top:32px;">
      You can mute these reminders in <a href="${SITE_URL}/profile" style="color:#1B3358;">your profile</a>.
    </p>
  </div>
</body>
</html>`;

  const text = `Hisaab — outstanding balances\n\n${entries
    .map(
      (e) =>
        `${e.groupName} (${SITE_URL}/groups/${e.groupId}):\n` +
        e.lines.map((l) => `  · ${l.formatted}`).join('\n'),
    )
    .join('\n\n')}\n\nMute these in ${SITE_URL}/profile.`;

  try {
    const { data, error } = await resend.emails.send({
      from: FROM,
      to: toEmail,
      subject,
      html,
      text,
    });
    if (error) {
      console.warn('[email] reminder send failed:', error);
      return { sent: false, reason: 'send-error' as const, error };
    }
    return { sent: true, id: data?.id };
  } catch (err) {
    console.warn('[email] reminder threw:', err);
    return { sent: false, reason: 'exception' as const };
  }
}
