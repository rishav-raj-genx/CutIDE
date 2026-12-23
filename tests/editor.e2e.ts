import { test, expect } from '@playwright/test';

test('editor mounts workbench regions and renders capability diagnostics', async ({ page }) => {
  const errors: string[] = [];
  const pageErrors: string[] = [];
  const unhandledRejections: string[] = [];

  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(`console error: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => {
    pageErrors.push(`page error: ${error.message}`);
  });
  page.on('unhandledrejection', (reason) => {
    unhandledRejections.push(`unhandled rejection: ${String(reason)}`);
  });

  await page.goto('/');

  const regions = [
    'banner',
    'navigation',
    'main',
    'complementary',
    'contentinfo',
  ];
  for (const role of regions) {
    await expect(page.getByRole(role)).toBeVisible();
  }

  await expect(page.getByRole('heading', { name: 'Command header' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Stage' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Inspector' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Timeline' })).toBeVisible();

  await expect(
    page.getByText('No media imported. Import assets to build the library.')
  ).toBeVisible();
  await expect(
    page.getByText('Empty stage. Select an asset from the library to begin editing.')
  ).toBeVisible();

  await expect(page.getByRole('button', { name: 'Open commands' })).toBeVisible();

  await page.waitForTimeout(1500);

  await expect(
    page.getByText(/✓|✗|\?/).first()
  ).toBeVisible();

  const mountCount = await page.locator('#root').count();
  expect(mountCount).toBe(1);

  expect(errors, 'unexpected console errors').toEqual([]);
  expect(pageErrors, 'unexpected page errors').toEqual([]);
  expect(unhandledRejections, 'unexpected unhandled rejections').toEqual([]);
});

test('editor renders on narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 });
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(`console error: ${message.text()}`);
    }
  });

  await page.goto('/');

  await expect(page.getByRole('navigation', { name: 'Library' })).toBeVisible();
  await expect(page.getByRole('main', { name: 'Stage' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Inspector' })).toBeVisible();

  const workbench = page.locator('.workbench');
  await expect(workbench).toHaveCSS('overflow', /hidden/);

  expect(errors, 'unexpected console errors on narrow viewport').toEqual([]);
});
