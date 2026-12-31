import { expect, test } from '@playwright/test';
import { failOnPageErrors, signUp } from './helpers';

test('a credit card gets a statement window, and bad days are explained', async ({ page }) => {
  failOnPageErrors(page);
  await signUp(page);
  await page.getByRole('link', { name: 'More' }).click();

  await page.getByRole('region', { name: 'Accounts' }).getByLabel('Name').fill('Visa');
  await page
    .getByRole('region', { name: 'Accounts' })
    .getByLabel('Type')
    .selectOption('CREDIT_CARD');
  await page.getByRole('button', { name: 'Add account' }).click();

  await page.getByRole('link', { name: 'Credit cards' }).click();
  const visa = page.getByRole('region', { name: 'Visa' });
  await expect(visa).toBeVisible();

  await visa.getByLabel('Window starts').fill('24');
  await visa.getByLabel('Window ends').fill('20');
  await visa.getByLabel('Bill due day').fill('5');
  await visa.getByRole('button', { name: 'Save' }).click();
  await expect(visa.getByText('cannot be before the first')).toBeVisible();

  await visa.getByLabel('Window starts').fill('20');
  await visa.getByLabel('Window ends').fill('24');
  await visa.getByRole('button', { name: 'Save' }).click();
  await expect(visa.getByText('No card spending yet.')).toBeVisible();
});
