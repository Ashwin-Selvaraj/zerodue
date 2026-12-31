import { expect, test } from '@playwright/test';
import { failOnPageErrors, signUp } from './helpers';

test('a savings target shows what is left to spend', async ({ page }) => {
  failOnPageErrors(page);
  await signUp(page);
  await page.getByRole('link', { name: 'More' }).click();
  await page.getByRole('link', { name: 'Savings plan' }).click();

  // an empty income is explained, not ignored
  await page.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByText('Enter the income you expect each month.')).toBeVisible();

  const year = new Date().getFullYear() + 1;
  await page.getByLabel('Income you expect each month (₹)').fill('60000');
  await page.getByLabel('Amount you want to save (₹, leave empty for none)').fill('100000');
  await page.getByLabel('Reach it by').fill(`${year}-12`);
  await page.getByRole('button', { name: 'Save plan' }).click();

  const room = page.getByRole('region', { name: 'Left to spend' });
  await expect(room).toBeVisible();
  await expect(room.getByText('Left to spend this month')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Savings target' })).toContainText('₹1,00,000');

  // the same number is on Home
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('link', { name: 'Left to spend' })).toBeVisible();
});

test('a project collects spending, with stages and a budget', async ({ page }) => {
  failOnPageErrors(page);
  await signUp(page);
  await page.getByRole('link', { name: 'More' }).click();
  await page.getByRole('link', { name: 'Projects (car, home, trips)' }).click();

  await page.getByLabel('Start from').selectOption({ label: 'Build a home (14 stages)' });
  await page.getByRole('region', { name: 'New project' }).getByLabel('Name').fill('New home');
  await page.getByLabel('Total budget (₹, optional)').fill('5000000');
  await page.getByRole('button', { name: 'Create project' }).click();

  await expect(page.getByRole('heading', { name: 'New home' })).toBeVisible();
  const foundation = page.getByRole('listitem').filter({ hasText: 'Foundation' }).first();
  await foundation.getByLabel('Foundation budget').fill('800000');
  await foundation.getByLabel('Foundation budget').blur();

  // spend ₹5,000 in cash against the Foundation stage
  await foundation.getByRole('link', { name: 'Add spending' }).click();
  for (const digit of '5000') {
    await page
      .getByRole('group', { name: 'Keypad' })
      .getByRole('button', { name: digit, exact: true })
      .click();
  }
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/transactions$/);

  await page.getByRole('link', { name: 'More' }).click();
  await page.getByRole('link', { name: 'Projects (car, home, trips)' }).click();
  await page.getByRole('link', { name: /New home/ }).click();
  await expect(page.getByRole('region', { name: 'Totals' })).toContainText('₹5,000');
  await expect(page.getByRole('region', { name: 'Totals' })).toContainText('left of ₹50,00,000');
  await expect(page.getByRole('region', { name: 'Spending' })).toContainText('Foundation');
});

test('a trip splits shared costs and shows who owes whom', async ({ page }) => {
  failOnPageErrors(page);
  await signUp(page);
  await page.getByRole('link', { name: 'More' }).click();
  await page.getByRole('link', { name: 'Projects (car, home, trips)' }).click();
  await page.getByRole('region', { name: 'New project' }).getByLabel('Name').fill('Goa trip');
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.getByRole('link', { name: 'Split costs with others' }).click();
  await page.getByRole('button', { name: 'Start splitting costs' }).click();

  for (const name of ['Ravi', 'Meera']) {
    await page.getByLabel('Add a person').fill(name);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByLabel(`${name} UPI id`)).toBeVisible();
  }

  // a dinner of ₹900 that I paid, shared equally by the three of us
  await page.getByRole('button', { name: 'Add expense' }).click();
  await page.getByLabel('What was it for?').fill('Dinner');
  await page.getByLabel('Amount (₹)').fill('900');
  await expect(page.getByLabel('Ravi owes')).toHaveText('₹300');
  await page.getByRole('button', { name: 'Add expense' }).last().click();
  await expect(page.getByRole('region', { name: 'Expenses' })).toContainText('Dinner');

  const mine = page.getByRole('region', { name: 'Your side' });
  await expect(mine).toContainText('₹300');
  await expect(mine).toContainText('Others owe you ₹600');

  const settle = page.getByRole('region', { name: 'Settle up' });
  await expect(settle).toContainText('Ravi pays Me ₹300');
  await expect(settle).toContainText('Meera pays Me ₹300');

  // an unequal split that does not add up is explained, not saved
  await page.getByRole('button', { name: 'Add expense' }).first().click();
  await page.getByLabel('What was it for?').fill('Taxi');
  await page.getByLabel('Amount (₹)').fill('100');
  await page.getByRole('button', { name: 'Exact amounts' }).click();
  await page.getByLabel('Ravi amount').fill('30');
  await expect(page.getByText('is not assigned to anyone')).toBeVisible();
  await page.getByRole('button', { name: 'Add expense' }).last().click();
  await expect(page.getByRole('region', { name: 'Expenses' }).getByRole('alert')).toContainText(
    'not assigned to anyone',
  );
  await page.getByRole('button', { name: 'Cancel' }).click();

  // Ravi pays his share: it drops off the list; Meera's remains
  await settle
    .getByRole('listitem')
    .filter({ hasText: 'Ravi pays Me' })
    .getByRole('button', { name: 'Mark settled' })
    .click();
  await expect(settle).not.toContainText('Ravi pays Me');
  await expect(settle).toContainText('Meera pays Me ₹300');
  await settle.getByRole('button', { name: 'Mark settled' }).click();
  await expect(settle).toContainText('Everyone is settled up.');
});
