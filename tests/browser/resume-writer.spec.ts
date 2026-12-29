import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';

const data = JSON.parse(readFileSync(new URL('../fixtures/ui-audit.json', import.meta.url), 'utf8'));
const result = {
  draft: {
    name: 'Jordan Lee',
    headline: 'Platform Engineer',
    contact: ['Rochester, NY', 'jordan.lee@example.test'],
    summary: 'Engineer who builds Python and SQL services and keeps them reliable.',
    sections: [
      { heading: 'Experience', entries: [{ title: 'Software Engineer', organization: 'Example Labs', location: 'Rochester, NY', dates: '2022 - 2025', bullets: ['Built Python services that handled 40% more traffic', 'Wrote SQL reports for the support team'] }], lines: [] },
      { heading: 'Skills', entries: [], lines: ['Technical: Python, SQL, Kubernetes'] }
    ],
    changes: ['Moved Skills under Experience to lead with your engineering work.'],
    gaps: [{ item: 'Terraform', question: 'The job asks for Terraform. If you have used it, where?' }]
  },
  review: [{ kind: 'number', text: '40%' }, { kind: 'keyword', text: 'Kubernetes' }],
  draftId: 'wevt_draft1',
  tier: 'pro',
  revisionsLeft: 3,
  usesLeft: 2,
  usesAllowed: 3,
  expiresAt: '2027-01-28T12:00:00.000Z'
};

async function signedIn(page: Page) {
  await page.route('**/api/auth/session', (route) => route.fulfill({ json: { authenticated: true, user: { id: 'fixture', email: 'fixture@example.test', emailVerified: true }, userId: 'fixture', candidateId: 'TEST' } }));
  await page.route('**/api/resume-records', (route) => route.fulfill({ json: { records: data.records } }));
  await page.route('**/api/applications', (route) => route.fulfill({ json: { applications: data.applications } }));
  await page.route('**/api/resume-sources', (route) => route.fulfill({ json: { records: [] } }));
}

async function openWriter(page: Page) {
  await page.goto('/?view=results&report=report1');
  await page.getByRole('button', { name: 'Resume writer' }).click();
}

test('a writer code turns the saved review into a resume preview and a Word file', async ({ page }) => {
  await signedIn(page);
  const sent: unknown[] = [];
  await page.route('**/api/resume-writer', async (route) => { sent.push(route.request().postDataJSON()); await route.fulfill({ json: result }); });
  await openWriter(page);
  await page.getByLabel('Writer code').fill('PRO-ABCD-EFGH-JKMN');
  await page.getByRole('button', { name: 'Write my resume' }).click();

  const preview = page.getByRole('region', { name: 'Resume preview' });
  await expect(preview).toContainText('Jordan Lee');
  await expect(preview).toContainText('Built Python services that handled 40% more traffic');
  expect(sent).toEqual([{ code: 'PRO-ABCD-EFGH-JKMN', reportId: 'report1' }]);
  await expect(page.getByText('Written with Pro. 2 of 3 uses left on this code.')).toBeVisible();
  const checks = page.getByRole('region', { name: 'Check these before you send it' });
  await expect(checks).toContainText('40%');
  await expect(checks).toContainText('Kubernetes');
  await expect(preview.locator('mark')).toHaveText(['40%', 'Kubernetes']);
  await expect(page.getByRole('region', { name: "Fill in what's missing" })).toContainText('The job asks for Terraform. If you have used it, where?');
  await expect(page.getByRole('region', { name: 'What changed' })).toContainText('Moved Skills under Experience');

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download Word file' }).click()]);
  expect(download.suggestedFilename()).toBe('Jordan Lee Resume.docx');
  const zip = await JSZip.loadAsync(readFileSync(await download.path()));
  const documentXml = await zip.file('word/document.xml')!.async('string');
  expect(documentXml).toContain('Built Python services that handled 40% more traffic');
  for (const name of Object.keys(zip.files)) {
    const xml = await zip.file(name)!.async('string');
    const errors = await page.evaluate((text) => new DOMParser().parseFromString(text, 'application/xml').getElementsByTagName('parsererror').length, xml);
    expect(errors, name).toBe(0);
  }
});

test('switching templates changes the preview and the file without using the code again', async ({ page }) => {
  await signedIn(page);
  let requests = 0;
  await page.route('**/api/resume-writer', async (route) => { requests += 1; await route.fulfill({ json: result }); });
  await openWriter(page);
  await page.getByLabel('Writer code').fill('PRO-ABCD-EFGH-JKMN');
  await page.getByRole('button', { name: 'Write my resume' }).click();
  const preview = page.getByRole('region', { name: 'Resume preview' });
  await expect(preview).toHaveAttribute('data-template', 'classic');
  await page.getByRole('radio', { name: /Modern/ }).check();
  await expect(preview).toHaveAttribute('data-template', 'modern');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download Word file' }).click()]);
  const styles = await (await JSZip.loadAsync(readFileSync(await download.path()))).file('word/styles.xml')!.async('string');
  expect(styles).toContain('w:ascii="Arial"');
  expect(requests).toBe(1);
});

test('a code that does not work explains why and shows no preview', async ({ page }) => {
  await signedIn(page);
  await page.route('**/api/resume-writer', (route) => route.fulfill({ status: 403, json: { error: "That code doesn't work. Check it and try again.", code: 'WRITER_CODE_INVALID' } }));
  await openWriter(page);
  await page.getByLabel('Writer code').fill('PRO-AAAA-AAAA-AAAA');
  await page.getByRole('button', { name: 'Write my resume' }).click();
  await expect(page.getByText("That code doesn't work. Check it and try again.")).toBeVisible();
  await expect(page.getByRole('region', { name: 'Resume preview' })).toHaveCount(0);
  await expect(page.getByLabel('Writer code')).toHaveValue('PRO-AAAA-AAAA-AAAA');
});

for (const width of [320, 390]) test(`the writer and its preview fit a ${width}px screen`, async ({ page }) => {
  await signedIn(page);
  await page.setViewportSize({ width, height: 900 });
  await page.route('**/api/resume-writer', (route) => route.fulfill({ json: result }));
  await openWriter(page);
  await page.getByLabel('Writer code').fill('PRO-ABCD-EFGH-JKMN');
  await page.getByRole('button', { name: 'Write my resume' }).click();
  await expect(page.getByRole('region', { name: 'Resume preview' })).toBeVisible();
  const overflow = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, offenders: [...document.querySelectorAll('.workspace *')].filter((element) => element.getBoundingClientRect().right > innerWidth + 1).slice(0, 8).map((element) => element.className) }));
  expect(overflow.scroll, JSON.stringify(overflow)).toBeLessThanOrEqual(width);
});

test('after writing, the download button lands in view below the sticky report tabs', async ({ page }) => {
  await signedIn(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.route('**/api/resume-writer', (route) => route.fulfill({ json: result }));
  await openWriter(page);
  await page.getByLabel('Writer code').fill('PRO-ABCD-EFGH-JKMN');
  await page.getByRole('button', { name: 'Write my resume' }).click();
  const button = page.getByRole('button', { name: 'Download Word file' });
  await expect(button).toBeAttached();
  // Wait for the scroll to finish, then check where the button ended up.
  await expect.poll(async () => {
    const before = await page.evaluate(() => window.scrollY);
    await page.waitForTimeout(300);
    return before > 0 && before === (await page.evaluate(() => window.scrollY));
  }, { timeout: 5000 }).toBe(true);
  const tabs = (await page.locator('.report-tabs').boundingBox())!;
  const box = (await button.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(tabs.y + tabs.height);
  expect(box.y + box.height).toBeLessThanOrEqual(800);
});

test('questions from the review can be answered before writing, and only answered ones are sent', async ({ page }) => {
  await signedIn(page);
  const sent: unknown[] = [];
  await page.route('**/api/resume-writer', async (route) => { sent.push(route.request().postDataJSON()); await route.fulfill({ json: result }); });
  await openWriter(page);
  const questions = page.getByRole('region', { name: "Fill in what's missing" });
  await expect(questions).toContainText('Show measurable reliability outcomes');
  await expect(questions).toContainText('Describe a real incident reduction or improvement you contributed to.');
  await expect(questions).toContainText('The job asks for Kubernetes.');
  await questions.getByLabel(/Kubernetes/).fill('Ran our staging cluster on Kubernetes for 2 years');
  await page.getByLabel('Writer code').fill('PRO-ABCD-EFGH-JKMN');
  await page.getByRole('button', { name: 'Write my resume' }).click();
  await expect(page.getByRole('region', { name: 'Resume preview' })).toBeVisible();
  expect(sent).toEqual([{
    code: 'PRO-ABCD-EFGH-JKMN',
    reportId: 'report1',
    answers: [{ item: 'Kubernetes', question: 'The job asks for Kubernetes. Have you used it? Where, and what did you do with it?', answer: 'Ran our staging cluster on Kubernetes for 2 years' }]
  }]);
});

test("answering the writer's questions adds the answers to the resume without using the code", async ({ page }) => {
  await signedIn(page);
  const updated = {
    ...result,
    draft: { ...result.draft, sections: [result.draft.sections[0], { heading: 'Skills', entries: [], lines: ['Technical: Python, SQL, Kubernetes, Terraform'] }], gaps: [] },
    review: [],
    revisionsLeft: 2
  };
  const sent: Array<Record<string, unknown>> = [];
  await page.route('**/api/resume-writer', async (route) => {
    const body = route.request().postDataJSON();
    sent.push(body);
    await route.fulfill({ json: body.draftId ? updated : result });
  });
  await openWriter(page);
  await page.getByLabel('Writer code').fill('PRO-ABCD-EFGH-JKMN');
  await page.getByRole('button', { name: 'Write my resume' }).click();

  const questions = page.getByRole('region', { name: "Fill in what's missing" });
  await expect(questions).toContainText('The job asks for Terraform. If you have used it, where?');
  await expect(questions).not.toContainText('The job asks for Kubernetes. Have you used it?');
  await expect(questions.getByText('3 updates left for this draft.')).toBeVisible();
  const add = questions.getByRole('button', { name: 'Add my answers to the resume' });
  await expect(add).toBeDisabled();
  await questions.getByLabel(/Terraform/).fill('Wrote Terraform for our test environments at Example Labs');
  await add.click();

  await expect(page.getByRole('region', { name: 'Resume preview' })).toContainText('Terraform');
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual({
    reportId: 'report1',
    draftId: 'wevt_draft1',
    answers: [{ item: 'Terraform', question: 'The job asks for Terraform. If you have used it, where?', answer: 'Wrote Terraform for our test environments at Example Labs' }]
  });
  // The answer stays, so the next update still includes it; the same answers can't be sent twice.
  await expect(questions.getByLabel(/Terraform/)).toHaveValue('Wrote Terraform for our test environments at Example Labs');
  await expect(questions.getByText('2 updates left for this draft.')).toBeVisible();
  await expect(add).toBeDisabled();
});
