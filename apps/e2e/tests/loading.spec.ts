import { expect, test, type Route } from '@playwright/test';
import { API, failOnPageErrors, signUp } from './helpers';

/** Holds a request for a while before letting it through, to stand in for a slow server. */
const slow = (ms: number) => async (route: Route) => {
  await new Promise((resolve) => setTimeout(resolve, ms));
  await route.continue();
};

test.describe('waiting for the server', () => {
  test('a slow sign-in shows a bar, then the mark and a "still working" line, then clears', async ({
    page,
  }) => {
    failOnPageErrors(page);
    await page.route(`${API}/auth/login`, slow(3500));
    await page.goto('/login');
    await page.getByLabel('Email').fill('nobody@zerodue.test');
    await page.getByLabel('Password').fill('not-the-right-one');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page.getByRole('button', { name: /Please wait/ })).toBeDisabled();
    await expect(page.getByText('Still working…')).toBeVisible({ timeout: 8000 });
    await expect(page.getByText('Email or password is not right')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Still working…')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  test('a quick answer shows no indicator at all', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('nobody@zerodue.test');
    await page.getByLabel('Password').fill('not-the-right-one');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Email or password is not right')).toBeVisible();
    await expect(page.getByText('Still working…')).toHaveCount(0);
  });

  test('opening the app while the server is slow shows the animated mark, not a blank page', async ({
    page,
  }) => {
    failOnPageErrors(page);
    await signUp(page);
    await page.route(`${API}/auth/refresh`, slow(2500));
    await page.reload();
    const loading = page.getByRole('status').filter({ hasText: 'Loading…' });
    await expect(loading).toBeVisible();
    await expect(loading.locator('svg.zd-anim')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible({ timeout: 10_000 });
  });

  test('the mark stands still for people who ask for less motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route(`${API}/auth/login`, slow(2000));
    await page.goto('/login');
    await page.getByLabel('Email').fill('nobody@zerodue.test');
    await page.getByLabel('Password').fill('not-the-right-one');
    await page.getByRole('button', { name: 'Sign in' }).click();
    const ring = page.locator('svg.zd-anim .zd-ring');
    await expect(ring).toBeAttached();
    expect(await ring.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
    await expect(page.getByText('Email or password is not right')).toBeVisible({ timeout: 10_000 });
  });

  test('with motion allowed the ring really animates', async ({ page }) => {
    await page.route(`${API}/auth/login`, slow(2000));
    await page.goto('/login');
    await page.getByLabel('Email').fill('nobody@zerodue.test');
    await page.getByLabel('Password').fill('not-the-right-one');
    await page.getByRole('button', { name: 'Sign in' }).click();
    const ring = page.locator('svg.zd-anim .zd-ring');
    await expect(ring).toBeAttached();
    expect(await ring.evaluate((el) => getComputedStyle(el).animationName)).toBe('zd-ring');
    await expect(page.getByText('Email or password is not right')).toBeVisible({ timeout: 10_000 });
  });
});
