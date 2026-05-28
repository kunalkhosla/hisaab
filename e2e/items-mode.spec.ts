import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// E2E coverage of the itemized split (mode 'items') feature.
// Requires AUTH_DEV_BYPASS=1 and the dev server running.

const email = `e2e-${randomUUID().slice(0, 8)}@hisaab.test`;
const name = 'E2E Test';

test.describe.configure({ mode: 'serial' });

async function signInDev(page: import('@playwright/test').Page) {
  await page.goto('/login');
  await page.getByText(/dev sign-in/i).click();
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="email"]').fill(email);
  await page.getByRole('button', { name: /continue as dev user/i }).click();
}

async function completeOnboarding(page: import('@playwright/test').Page) {
  await page.waitForURL(/\/onboarding|\/groups/, { timeout: 10_000 });
  if (page.url().includes('/onboarding')) {
    await page.getByRole('button', { name: /open the diary/i }).click();
    await page.waitForURL(/\/groups/, { timeout: 10_000 });
  }
}

test('items mode: tab shows builder, totals update, can submit', async ({ page }) => {
  await signInDev(page);
  await completeOnboarding(page);

  // Create a fresh group (1-person; we'll only test UI mechanics)
  await page.goto('/groups/new');
  const groupName = `E2E items ${Date.now()}`;
  await page.locator('input[name="name"]').fill(groupName);
  await page.getByRole('button', { name: /open the page/i }).click();
  await page.waitForURL(/\/groups\/[a-z0-9]+$/, { timeout: 10_000 });

  // Open add-expense (the page renders the link in multiple places)
  await page.getByRole('link', { name: /\+ add entry/i }).first().click();
  await page.waitForURL(/\/add/);

  // Fill basic fields
  await page.locator('input[name="description"]').fill('Restaurant night');

  // Click the 'by item' radio
  await page.getByText('by item', { exact: true }).click();

  // Item builder should appear (one default row)
  await expect(page.getByTestId('item-row-0')).toBeVisible();
  await expect(page.getByTestId('items-total')).toHaveText('0.00');

  // Fill the first item
  await page.getByTestId('item-name-0').fill('Pasta');
  await page.getByTestId('item-amount-0').fill('20');
  await expect(page.getByTestId('items-total')).toHaveText('20.00');

  // Add a second item
  await page.getByTestId('add-item-btn').click();
  await expect(page.getByTestId('item-row-1')).toBeVisible();
  await page.getByTestId('item-name-1').fill('Wine');
  await page.getByTestId('item-amount-1').fill('30');
  await expect(page.getByTestId('items-total')).toHaveText('50.00');

  // Verify the parent's amount input got auto-filled + made read-only
  const amountInput = page.locator('input[name="amount"]');
  await expect(amountInput).toHaveValue('50.00');
  await expect(amountInput).toHaveAttribute('readonly', 'true');

  // Submit
  await page.getByRole('button', { name: /save entry/i }).click();
  await page.waitForURL(/\/groups\/[a-z0-9]+(?!\/add)/, { timeout: 10_000 });

  // Land back on the group page; the new entry shows up
  await expect(page.getByText('Restaurant night')).toBeVisible();
});
