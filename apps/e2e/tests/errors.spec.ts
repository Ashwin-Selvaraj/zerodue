import { expect, test } from '@playwright/test';
import { API, signUp } from './helpers';

test.describe('errors are shown to the person', () => {
  test('a short password is explained before anything is sent', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'New here? Create an account' }).click();
    await page.getByLabel('Email').fill('short@zerodue.test');
    await page.getByLabel('Password').fill('short');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Password is too short: use at least 10 characters')).toBeVisible();
  });

  test('a wrong password says so', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('nobody@zerodue.test');
    await page.getByLabel('Password').fill('not-the-right-one');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Email or password is not right')).toBeVisible();
  });

  test('an unreachable server says so', async ({ page }) => {
    await page.route(`${API}/auth/login`, (route) => route.abort());
    await page.goto('/login');
    await page.getByLabel('Email').fill('nobody@zerodue.test');
    await page.getByLabel('Password').fill('not-the-right-one');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Cannot reach the server')).toBeVisible();
  });

  test('saving with no amount explains what is missing', async ({ page }) => {
    await signUp(page);
    await page.getByRole('link', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect(page.getByText('Enter an amount to save.')).toBeVisible();
  });

  test('a failure nobody handled still reaches the screen', async ({ page }) => {
    await signUp(page);
    await page.evaluate(() => {
      void Promise.reject(new TypeError('internal detail'));
    });
    const notice = page.getByRole('alert').filter({ hasText: 'Something went wrong' });
    await expect(notice).toBeVisible();
    await expect(notice).not.toContainText('internal detail');
    await notice.getByRole('button', { name: 'Dismiss' }).click();
    await expect(notice).toBeHidden();
  });
});
