import { expect, test } from '@playwright/test';

test.describe('Zalvantic Internship Operations Portal — Main UI Flows', () => {
  test('renders login page and protects authenticated dashboard routes', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });

  test('displays valid certificate details on public /verify/:code page', async ({ page }) => {
    await page.route('**/api/certificates/verify/VALIDCERT123', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          valid: true,
          certificate: {
            code: 'VALIDCERT123',
            holderName: 'Amar Amjad',
            domain: 'MERN / MEAN Stack (Web Development)',
            cohort: 'Cohort 2026-W8',
            issuedAt: '2026-12-27T00:00:00.000Z',
          },
        }),
      });
    });

    await page.goto('/verify/VALIDCERT123');
    await expect(page.getByText('Amar Amjad')).toBeVisible();
    await expect(page.getByText(/MERN \/ MEAN Stack/i)).toBeVisible();
  });

  test('shows clear not-found message for invalid certificate codes on /verify/:code', async ({ page }) => {
    await page.route('**/api/certificates/verify/INVALID999', async (route) => {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          valid: false,
          error: 'Certificate not found',
        }),
      });
    });

    await page.goto('/verify/INVALID999');
    await expect(page.getByText(/not found|invalid/i)).toBeVisible();
  });
});
