import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('renders the application foundation landing page', async ({ page }) => {
  await page.goto('/');

  await expect(
    page.getByRole('heading', { name: 'Answer every call. Book the job. Dispatch the right tech.' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Get started' })).toHaveAttribute(
    'href',
    '/sign-up',
  );
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toHaveAttribute(
    'href',
    '/sign-in',
  );
});

test('redirects unauthenticated workspace and onboarding access to sign-in', async ({
  page,
}) => {
  await page.goto('/workspace');
  await expect(page).toHaveURL(/\/sign-in\?callbackUrl=%2Fworkspace/);

  await page.goto('/onboarding');
  await expect(page).toHaveURL(/\/sign-in\?callbackUrl=%2Fonboarding/);
});

test('has no foundational accessibility violations', async ({ page }) => {
  await page.goto('/');

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
