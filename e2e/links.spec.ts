import { test, expect, loadFixture, pm, markdown, selectText, caretAfter, toolbarButton, call, expectUnchanged } from './fixtures';

// Links: Mod-k / toolbar prompt → a[href]; markdown `[t](u "title")`; toggle off;
// cancel; disabled on an empty selection (ED-5, ED-7).
// Fixture: test/links.html (value "some link text").

test.describe('links', () => {
    test.beforeEach(async ({ page }) => loadFixture(page, 'links'));

    test('toolbar button prompts for the URL and links the selection', async ({ page, dialogs }) => {
        await selectText(page, 'link');
        dialogs.answer('https://example.com/');
        await toolbarButton(page, 'insert-link').click();
        await expect(pm(page).locator('a')).toHaveText('link');
        await expect(pm(page).locator('a')).toHaveAttribute('href', 'https://example.com/');
        expect(dialogs.seen).toEqual([{ type: 'prompt', message: 'Enter link URL', defaultValue: 'https://' }]);
        expect(await markdown(page)).toBe('some [link](https://example.com/) text');
        await expect(toolbarButton(page, 'insert-link')).toHaveAttribute('aria-pressed', 'true');
    });

    test('the prompt is a core /dialog modal (no window.prompt): Escape cancels, focus returns to the editor', async ({ page }) => {
        await selectText(page, 'link');
        await page.evaluate(() => {
            // take this dialog away from the auto-answer stub
            (window as any).kmDialogOpened = () => new Promise(() => {}); // the stub's binding (fixtures.ts)
        });
        await toolbarButton(page, 'insert-link').click();
        const field = page.locator('.km-dialog-layer .km-dialog__input');
        await expect(field).toBeFocused();
        await expect(field).toHaveValue('https://');
        // Named by its visible title (aria-labelledby), not an ariaLabels.* copy.
        await expect(page.locator('.km-dialog-layer [role="dialog"]')).toHaveAccessibleName('Enter link URL');
        await page.keyboard.press('Escape');
        await expect(page.locator('.km-dialog-layer')).toHaveCount(0);
        await expect(pm(page).locator('a')).toHaveCount(0);
        await expect(pm(page)).toBeFocused();
    });

    test('labels translate the prompt and the item (set live, no rebuild)', async ({ page, dialogs }) => {
        await page.evaluate(() => {
            (document.getElementById('subject') as any).labels = { 'headers.linkUrl': 'Adresa odkazu:', 'ariaLabels.insertLink': 'Vložit odkaz' };
        });
        await expect(toolbarButton(page, 'insert-link')).toHaveAttribute('aria-label', 'Vložit odkaz');
        await selectText(page, 'link');
        dialogs.answer('https://example.com/');
        await toolbarButton(page, 'insert-link').click();
        expect(dialogs.seen).toEqual([{ type: 'prompt', message: 'Adresa odkazu:', defaultValue: 'https://' }]);
        await expect(pm(page).locator('a')).toHaveText('link');
    });

    test('Mod-k prompts; Mod-k on a linked selection removes the link', async ({ page, dialogs }) => {
        await selectText(page, 'link');
        dialogs.answer('https://a.test/');
        await page.keyboard.press('Control+k');
        await expect(pm(page).locator('a')).toHaveAttribute('href', 'https://a.test/');
        await selectText(page, 'link');
        await page.keyboard.press('Control+k');
        await expect(pm(page).locator('a')).toHaveCount(0);
        expect(dialogs.seen).toHaveLength(1); // removal does not prompt
        expect(await markdown(page)).toBe('some link text');
    });

    test('cancelling the prompt inserts nothing', async ({ page, dialogs }) => {
        await selectText(page, 'link');
        dialogs.answer(null);
        await toolbarButton(page, 'insert-link').click();
        expect(dialogs.seen).toHaveLength(1);
        await expect(pm(page).locator('a')).toHaveCount(0);
    });

    test('markdown with a title round-trips', async ({ page }) => {
        await call(page, 'setValue', ['see [docs](https://d.test/x "The docs") now']);
        await expect(pm(page).locator('a')).toHaveAttribute('title', 'The docs');
        expect(await markdown(page)).toBe('see [docs](https://d.test/x "The docs") now');
        expect(await call(page, 'getHTML')).toContain('<a href="https://d.test/x" title="The docs">docs</a>');
    });

    test('toolbar button is disabled on an empty selection', async ({ page }) => {
        await caretAfter(page, 'link');
        await expect(toolbarButton(page, 'insert-link')).toBeDisabled();
        await selectText(page, 'link');
        await expect(toolbarButton(page, 'insert-link')).toBeEnabled();
    });

    test('Mod-k on an empty selection does nothing (no blocking alert)', async ({ page, dialogs }) => {
        await caretAfter(page, 'link');
        await page.keyboard.press('Control+k');
        expect(await expectUnchanged(() => dialogs.seen.length)).toBe(0);
        await expect(page.locator('.km-dialog-layer')).toHaveCount(0);
    });

    test('a created link and a parsed link have the same JSON (title null)', async ({ page, dialogs }) => {
        await selectText(page, 'link');
        dialogs.answer('https://e.test/');
        await page.keyboard.press('Control+k');
        await expect(pm(page).locator('a')).toHaveCount(1);
        const created = await call<any>(page, 'getJSON');
        await call(page, 'setValue', [await markdown(page)]);
        const parsed = await call<any>(page, 'getJSON');
        expect(created).toEqual(parsed);
    });
});
