import { test, expect, loadFixture, attachEventRecorder, getRecordedEvents } from './fixtures';

test.describe('<km-editor>', () => {
  test('renders the value as a ProseMirror document', async ({ page }) => {
    await loadFixture(page, 'fixture');
    const editorRoot = page.locator('#subject .ProseMirror');
    await expect(editorRoot.locator('h1')).toHaveText('Hello');
    await expect(editorRoot.locator('strong')).toHaveText('bold');
  });

  test('typing updates `value` and fires change', async ({ page }) => {
    await loadFixture(page, 'fixture');
    const editorRoot = page.locator('#subject .ProseMirror');
    await expect(editorRoot.locator('h1')).toHaveText('Hello');
    await attachEventRecorder(page.locator('#subject'), ['change']);
    await editorRoot.locator('h1').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' world');
    await expect.poll(async () => (await getRecordedEvents(page, 'change')).length).toBeGreaterThan(0);
    const markdown = await page.evaluate(() => (document.getElementById('subject') as unknown as { value: string }).value);
    expect(markdown).toContain('# Hello world');
  });
});
