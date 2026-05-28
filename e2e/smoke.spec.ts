import { expect, test } from '@playwright/test';

// Smoke test against the public surface — no DB required.
// Run against local dev or set E2E_BASE_URL=https://your-host.example.com.

test('login page renders the wordmark + Google sign-in', async ({ page }) => {
  const res = await page.goto('/login');
  expect(res?.status()).toBe(200);
  await expect(page.getByText(/the family diary, digitized/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();
});

test('/about tells the Badi Mummy story', async ({ page }) => {
  const res = await page.goto('/about');
  expect(res?.status()).toBe(200);
  await expect(page.getByText(/Badi Mummy/i)).toBeVisible();
  await expect(page.getByText(/Hisaab/)).toBeVisible();
});

test('/api/health returns ok', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.ok).toBe(true);
  expect(body.name).toBe('hisaab');
});

test('protected route redirects to login when unauthenticated', async ({ page }) => {
  await page.goto('/groups');
  // proxy.ts (Auth.js) redirects to /login with a callbackUrl
  await expect(page).toHaveURL(/\/login/);
});

test('manifest is served + has correct app metadata', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.status()).toBe(200);
  const manifest = await res.json();
  expect(manifest.name).toMatch(/Hisaab/);
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.length).toBeGreaterThan(0);
});

test('opengraph image generates a PNG', async ({ request }) => {
  const res = await request.get('/opengraph-image');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('image/png');
});
