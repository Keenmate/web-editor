import { test, expect, loadFixture, editor, pm, toolbarButton, selectText, getRecordedCalls, type Page } from './fixtures';

// Theming: per-instance `data-theme` flips color-scheme so every light-dark() token
// resolves dark; `--we-accent` drives the active button colour; the retired `theme`
// attribute does nothing. (Page detection / every signal: dark-mode.spec.ts.)
// Fixture: test/theming.html (#light, #dark data-theme="dark", #accent with --we-accent).

const hostStyle = (page: Page, id: string, prop: string) =>
    editor(page, id).evaluate((el, p) => getComputedStyle(el).getPropertyValue(p).trim(), prop);

const surface = (page: Page, id: string) => editor(page, id).locator('.we-surface');

const pressedBg = async (page: Page, id: string) => {
    await selectText(page, id, id);
    await page.keyboard.press('Control+b'); // (a click would hit the selection toolbar on line 1 — NOTES ED-10)
    const btn = toolbarButton(page, 'bold', id);
    await expect(btn).toHaveAttribute('aria-pressed', 'true');
    return btn.evaluate((b) => getComputedStyle(b).backgroundColor);
};

test.describe('theming', () => {
    test.beforeEach(async ({ page }) => loadFixture(page, 'theming'));

    test('light (default) tokens', async ({ page }) => {
        expect(await hostStyle(page, 'light', '--we-accent')).toBe('#3b82f6');
        expect(await hostStyle(page, 'light', 'color')).toBe('rgb(51, 65, 85)');
        await expect(surface(page, 'light')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    });

    test('data-theme="dark" resolves the dark tokens and the text colour', async ({ page }) => {
        expect(await hostStyle(page, 'dark', 'color-scheme')).toBe('dark');
        await expect(surface(page, 'dark')).toHaveCSS('background-color', 'rgb(30, 41, 59)');
        expect(await hostStyle(page, 'dark', 'color')).toBe('rgb(241, 245, 249)');
        await expect(pm(page, 'dark')).toHaveCSS('color', 'rgb(241, 245, 249)');
    });

    test('an active toolbar button uses --we-accent (default, dark, overridden)', async ({ page }) => {
        expect(await pressedBg(page, 'light')).toBe('rgb(59, 130, 246)');
        expect(await pressedBg(page, 'dark')).toBe('rgb(59, 130, 246)');
        expect(await pressedBg(page, 'accent')).toBe('rgb(255, 0, 0)');
    });

    test('data-theme restyles live; removing it returns to the page scheme', async ({ page }) => {
        await editor(page, 'light').evaluate((el) => el.setAttribute('data-theme', 'dark'));
        await expect(surface(page, 'light')).toHaveCSS('background-color', 'rgb(30, 41, 59)');
        await editor(page, 'light').evaluate((el) => el.removeAttribute('data-theme'));
        await expect(surface(page, 'light')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    });

    test('the retired theme attribute / property does nothing (no input, no reflection)', async ({ page }) => {
        const out = await editor(page, 'light').evaluate((el: any) => {
            el.setAttribute('theme', 'dark');
            return { scheme: getComputedStyle(el).colorScheme, isInput: 'theme' in el.config };
        });
        expect(out).toEqual({ scheme: 'normal', isInput: false });
        await expect(surface(page, 'light')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    });
});

// Custom CSS (core createCustomStyles, rulebook C-CA-15): the page-wide layer
// `window.components['km-editor'].customStyles` styles every editor; the instance
// layer (`custom-styles` / `getCustomStylesCallback`, the callback wins) comes after it.
test.describe('custom styles', () => {
    test.beforeEach(async ({ page }) => loadFixture(page, 'theming'));

    const spacing = (page: Page, id: string) => pm(page, id).evaluate((p) => getComputedStyle(p).letterSpacing);

    test('the page-wide layer styles every editor; an instance overrides it', async ({ page }) => {
        await page.evaluate(() => {
            (window as any).components['km-editor'].customStyles = '.ProseMirror { letter-spacing: 3px; }';
        });
        await expect.poll(() => spacing(page, 'light')).toBe('3px');
        await expect.poll(() => spacing(page, 'dark')).toBe('3px');
        await editor(page, 'light').evaluate((el: any) => el.setAttribute('custom-styles', '.ProseMirror { letter-spacing: 5px; }'));
        await expect.poll(() => spacing(page, 'light')).toBe('5px');
        expect(await spacing(page, 'dark')).toBe('3px');
        const classes = await editor(page, 'light').evaluate((el) =>
            [...el.shadowRoot!.querySelectorAll('style')].map((s) => s.className).filter((c) => c.startsWith('we-custom-styles'))
        );
        expect(classes).toEqual(['we-custom-styles--page', 'we-custom-styles']);
    });

    test('getCustomStylesCallback wins over customStyles and gets the context; clearing removes the CSS', async ({ page }) => {
        await editor(page, 'light').evaluate((el: any) => {
            el.customStyles = '.ProseMirror { letter-spacing: 5px; }';
            el.getCustomStylesCallback = (window as any).fixture.kit.createCallRecorder(
                'getCustomStylesCallback',
                () => '.ProseMirror { letter-spacing: 7px; }',
                { mapArgs: (ctx: any) => [!!ctx.controller && ctx.element === el] }
            );
            return el.whenSettled();
        });
        // Called, with the controller and this element in its ctx.
        const calls = await getRecordedCalls<[boolean]>(page, 'getCustomStylesCallback');
        expect(calls.length).toBeGreaterThan(0);
        expect(calls.map((call) => call.args[0])).not.toContain(false);
        await expect.poll(() => spacing(page, 'light')).toBe('7px');
        await editor(page, 'light').evaluate((el: any) => (el.getCustomStylesCallback = null));
        await expect.poll(() => spacing(page, 'light')).toBe('5px');
        await editor(page, 'light').evaluate((el: any) => (el.customStyles = undefined));
        await expect.poll(() => spacing(page, 'light')).toBe('normal');
    });
});
