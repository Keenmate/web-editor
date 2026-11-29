import { test, expect, loadFixture, editor, pm, expectUnchanged } from './fixtures';

// Logging: silent by default; enabling via the global API (window.components)
// makes the EDITOR:* categories log. Fixture: test/logging.html.

test.describe('logging', () => {
    test('silent by default — no console output from the editor while it builds', async ({ page, consoleMessages }) => {
        const getEditorLines = () => consoleMessages.map((m) => `${m.type}: ${m.text}`).filter((l) => /EDITOR|km-editor/.test(l));
        await loadFixture(page, 'logging');
        await editor(page).evaluate((el: any) => (el.defaultValue = '# again')); // a rebuild
        await expect(pm(page).locator('h1')).toHaveText('again');
        expect(await expectUnchanged(getEditorLines)).toEqual([]);
    });

    test('global logging controls enable the categories', async ({ page, consoleMessages }) => {
        const getBuiltLines = () => consoleMessages.map((m) => m.text).filter((l) => l.includes('engine built'));
        await loadFixture(page, 'logging');
        const cats = await page.evaluate(() => {
            const g = (window as any).components['km-editor'].logging;
            g.enableLogging();
            return Object.keys(g);
        });
        expect(cats).toEqual(expect.arrayContaining(['enableLogging', 'disableLogging']));
        // The INIT category logs every engine build — trigger one.
        await editor(page).evaluate((el: any) => (el.defaultValue = '# rebuilt'));
        await expect.poll(() => getBuiltLines()).toHaveLength(1);
        expect(getBuiltLines()[0]).toMatch(/EDITOR:INIT/);
        // …and disabling silences it again.
        await page.evaluate(() => (window as any).components['km-editor'].logging.disableLogging());
        await editor(page).evaluate((el: any) => (el.defaultValue = '# quiet'));
        await expect(pm(page).locator('h1')).toHaveText('quiet'); // rebuilt — silently
        expect(await expectUnchanged(() => getBuiltLines().length)).toBe(1);
    });
});
