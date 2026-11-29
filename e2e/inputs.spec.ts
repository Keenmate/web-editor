import { test, expect, loadFixture, editor, pm } from './fixtures';

// Input validation: invalid enum attributes warn and keep the previous value (in
// markup that is the default); invalid property assignments are rejected with a
// console warning. Fixture: test/inputs.html
// (view-mode="bogus" toolbar="sideways" content-format="xml" statusbar="nope").

test.describe('inputs', () => {
    test('invalid enum attributes → defaults (written back), each with a warning', async ({ page, consoleMessages }) => {
        const getWarnings = () => consoleMessages.filter((m) => m.type === 'warning').map((m) => m.text);
        await loadFixture(page, 'inputs');
        const cfg = await editor(page).evaluate((el: any) => ({
            viewMode: el.viewMode,
            toolbar: el.toolbar,
            contentFormat: el.contentFormat,
            statusbar: el.statusbar,
        }));
        expect(cfg).toEqual({ viewMode: 'edit', toolbar: 'top', contentFormat: 'markdown', statusbar: 'none' });
        // All four reflect, so core writes the kept value back over the refused attribute.
        const attrs = await editor(page).evaluate((el) =>
            ['view-mode', 'toolbar', 'content-format', 'statusbar'].map((a) => el.getAttribute(a)),
        );
        expect(attrs).toEqual(['edit', 'top', 'markdown', 'none']);
        // Core warns once per rejected attribute (NOTES.md ED-11, resolved in core).
        const rejected = getWarnings().filter((w) => w.includes('rejected invalid value for attribute'));
        expect(rejected.map((w) => w.match(/ ([\w-]+)="/)?.[1]).sort()).toEqual(['content-format', 'statusbar', 'toolbar', 'view-mode']);
        // The editor still works on the defaults.
        await expect(pm(page).locator('h1')).toHaveText('Title');
        await expect(page.locator('km-editor#subject .we-toolbar-zone')).toBeVisible();
    });

    test('invalid property assignments are rejected (value kept) with a warning', async ({ page, consoleMessages }) => {
        await loadFixture(page, 'inputs');
        const warningCountAtLoad = consoleMessages.filter((m) => m.type === 'warning').length;
        const getWarnings = () => consoleMessages.filter((m) => m.type === 'warning').slice(warningCountAtLoad);
        const out = await editor(page).evaluate((el: any) => {
            el.viewMode = 'split';
            el.viewMode = 'nonsense';
            el.interactionHost = { notAHost: true };
            return { viewMode: el.viewMode, host: el.interactionHost };
        });
        expect(out.viewMode).toBe('split');
        expect(out.host).toBeNull();
        await expect.poll(() => getWarnings().length).toBeGreaterThanOrEqual(2);
    });

    test('boolean `readonly` attribute: presence = true, removal = false', async ({ page }) => {
        await loadFixture(page, 'inputs');
        await editor(page).evaluate((el) => el.setAttribute('readonly', ''));
        expect(await editor(page).evaluate((el: any) => el.isReadonly)).toBe(true);
        await editor(page).evaluate((el) => el.removeAttribute('readonly'));
        expect(await editor(page).evaluate((el: any) => el.isReadonly)).toBe(false);
    });
});
