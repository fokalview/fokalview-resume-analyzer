import { test, expect, type Page } from '@playwright/test';
import { adminCode, assertNoHorizontalOverflow, requireLocal, unlockWorkspace } from './support/admin-workspace';

// Writes synthetic writer codes to the explicit local test server only.
test.use({ viewport: { width: 1440, height: 1000 } });

function codesLink(page: Page) {
  return page.getByRole('navigation', { name: 'Admin workspace sections', exact: true }).getByRole('link', { name: 'Writer codes' });
}

test('the admin makes a Premium code for an email, sees it once, and can turn it off', async ({ page, baseURL }) => {
  requireLocal(baseURL);
  expect(adminCode, 'Set SAGITTAIQ_TEST_ADMIN_CODE to the local ADMIN_ACCESS_CODE.').toBeTruthy();
  await unlockWorkspace(page);
  await codesLink(page).click();
  await expect(page).toHaveURL(/view=writer/);
  await expect(page.getByRole('heading', { name: 'Resume writer codes', level: 1 })).toBeVisible();

  const note = `Synthetic career fair ${Date.now().toString(36)}`;
  await page.getByLabel('Email (optional)').fill(`synthetic.writer.${Date.now().toString(36)}@example.test`);
  await page.getByLabel('Uses allowed').fill('2');
  await page.getByLabel('Note (optional)').fill(note);
  await page.getByRole('radio', { name: /Premium/ }).check();
  // The local test server has no Claude key, so the page says Premium can't write yet.
  await expect(page.getByText('Pro and Premium codes need the Claude API key')).toBeVisible();
  await page.getByRole('button', { name: 'Create code' }).click();

  const shown = page.getByLabel('New writer code');
  await expect(shown).toHaveValue(/^PREMIUM-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
  const code = await shown.inputValue();
  const card = page.getByRole('article', { name: `Code ending ${code.slice(-4)}` });
  await expect(card).toContainText(note);
  await expect(card).toContainText('Premium');
  await expect(card).toContainText('sy•••@example.test');
  await expect(card).toContainText('0 of 2 used');
  await expect(card).toContainText('Active');
  await assertNoHorizontalOverflow(page);

  // After a reload the full code is gone for good; only its last four characters remain.
  await page.reload();
  await expect(card).toBeVisible();
  await expect(page.getByLabel('New writer code')).toHaveCount(0);
  await expect(page.getByText(code)).toHaveCount(0);

  await card.getByRole('button', { name: 'Turn off' }).click();
  await card.getByRole('button', { name: 'Yes, turn it off' }).click();
  await expect(card).toContainText('Turned off');
  await expect(card.getByRole('button', { name: 'Turn off' })).toHaveCount(0);
});

test('a code made with the defaults is a Writer AI code for the first account that uses it', async ({ page, baseURL }) => {
  requireLocal(baseURL);
  await unlockWorkspace(page, '/admin?view=writer');
  await page.getByRole('button', { name: 'Create code' }).click();
  const code = await page.getByLabel('New writer code').inputValue();
  expect(code).toMatch(/^WRITER-/);
  const card = page.getByRole('article', { name: `Code ending ${code.slice(-4)}` });
  await expect(card).toContainText('Writer AI');
  await expect(card).toContainText('First account to use it');
  await expect(card).toContainText('0 of 3 used');
});
