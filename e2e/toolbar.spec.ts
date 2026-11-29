import { test, expect, load, editor, pm, caretAfter, toolbarButton, type Page, modCap } from './fixtures';

// Static toolbar: `toolbar` edges by bounding box, `none` hides it, reflected
// attribute; the default group / item set; active state follows the caret.
// Fixture: test/toolbar.html (value "# Title\n\nplain words here").

const zone = (page: Page) => page.locator('km-editor#subject .we-toolbar-zone');
const body = (page: Page) => page.locator('km-editor#subject .we-body');
const setToolbar = (page: Page, side: string) =>
    editor(page).evaluate((el: any, s) => (el.toolbar = s), side);

test.describe('toolbar', () => {
    test.beforeEach(async ({ page }) => load(page, 'toolbar.html', { flag: 'fixtureReady' }));

    test('default: top edge, groups in order, items carry title + shortcut', async ({ page }) => {
        await expect(zone(page)).toBeVisible();
        const [z, b] = await Promise.all([zone(page).boundingBox(), body(page).boundingBox()]);
        expect(z!.y + z!.height).toBeLessThanOrEqual(b!.y + 1);
        const groups = await page.locator('km-editor#subject .we-toolbar-zone .we-group').evaluateAll((gs) => gs.map((g) => (g as HTMLElement).dataset.group));
        expect(groups).toEqual(['format', 'block', 'list', 'insert', 'link', 'image', 'table', 'history', 'view']);
        await expect(toolbarButton(page, 'bold')).toHaveAttribute('data-tooltip', `Bold (${await modCap(page, 'B')})`);
        await expect(toolbarButton(page, 'redo')).toHaveAttribute('data-tooltip', /Redo/);
    });

    const EDGES: Array<[string, (z: any, b: any) => boolean]> = [
        ['bottom', (z, b) => z.y >= b.y + b.height - 1],
        ['start', (z, b) => z.x + z.width <= b.x + 1],
        ['end', (z, b) => z.x >= b.x + b.width - 1],
        ['top', (z, b) => z.y + z.height <= b.y + 1],
    ];
    for (const [side, check] of EDGES) {
        test(`toolbar="${side}" docks the toolbar on that edge`, async ({ page }) => {
            await setToolbar(page, side);
            await expect(editor(page)).toHaveAttribute('toolbar', side);
            await expect(page.locator('km-editor#subject .we-surface')).toHaveClass(new RegExp('we-tb-' + side));
            const [z, b] = await Promise.all([zone(page).boundingBox(), body(page).boundingBox()]);
            expect(check(z, b), JSON.stringify({ z, b })).toBe(true);
        });
    }

    test('toolbar="none" hides it; switching back shows it', async ({ page }) => {
        await setToolbar(page, 'none');
        await expect(zone(page)).toBeHidden();
        await setToolbar(page, 'top');
        await expect(zone(page)).toBeVisible();
    });

    test('active state tracks the caret (heading vs paragraph)', async ({ page }) => {
        await caretAfter(page, 'Tit');
        await expect(toolbarButton(page, 'heading')).toHaveAttribute('aria-pressed', 'true');
        await expect(toolbarButton(page, 'paragraph')).not.toHaveAttribute('aria-pressed', 'true');
        await caretAfter(page, 'plain');
        await expect(toolbarButton(page, 'paragraph')).toHaveAttribute('aria-pressed', 'true');
        await expect(toolbarButton(page, 'heading')).not.toHaveAttribute('aria-pressed', 'true');
    });

    test('keyboard: the toolbar is one tab stop; the arrows move across groups along the docked edge', async ({ page }) => {
        const focusedAction = () =>
            page.evaluate(() => (document.getElementById('subject')!.shadowRoot!.activeElement as HTMLElement | null)?.dataset.action ?? null);
        const tabStops = await page.locator('km-editor#subject .we-toolbar-zone button[tabindex="0"]').count();
        expect(tabStops).toBe(1);
        await expect(zone(page)).toHaveAttribute('role', 'toolbar');
        await expect(zone(page)).toHaveAttribute('aria-orientation', 'horizontal');
        await expect(page.locator('km-editor#subject .we-toolbar-zone .we-group').first()).toHaveAttribute('role', 'group');
        await toolbarButton(page, 'bold').focus();
        await page.keyboard.press('ArrowRight');
        expect(await focusedAction()).toBe('italic');
        await page.keyboard.press('End');
        const last = await focusedAction();
        expect(last).not.toBe('italic');
        await page.keyboard.press('Home');
        expect(await focusedAction()).toBe('bold');
        await page.keyboard.press('ArrowLeft'); // no wrap
        expect(await focusedAction()).toBe('bold');
        // docked on a side edge: Up / Down
        await setToolbar(page, 'start');
        await expect(zone(page)).toHaveAttribute('aria-orientation', 'vertical');
        await toolbarButton(page, 'bold').focus();
        await page.keyboard.press('ArrowDown');
        expect(await focusedAction()).toBe('italic');
    });

    test('tooltips are core createTooltip (no native title): hover and keyboard focus show it, described-by while shown', async ({ page }) => {
        const tip = page.locator('km-editor#subject .we-tooltip');
        await expect(toolbarButton(page, 'bold')).not.toHaveAttribute('title');
        await toolbarButton(page, 'bold').hover();
        await expect(tip).toHaveClass(/we-tooltip--visible/);
        await expect(tip).toHaveText(`Bold (${await modCap(page, 'B')})`);
        await expect(tip).toHaveAttribute('role', 'tooltip');
        const tipId = await tip.getAttribute('id');
        await expect(toolbarButton(page, 'bold')).toHaveAttribute('aria-describedby', new RegExp(tipId!));
        await page.mouse.move(0, 0);
        await expect(page.locator('km-editor#subject .we-tooltip--visible')).toHaveCount(0);
        await toolbarButton(page, 'italic').focus();
        await expect(tip).toHaveClass(/we-tooltip--visible/);
        await expect(tip).toHaveText(/Italic/);
        await page.keyboard.press('Escape');
        await expect(page.locator('km-editor#subject .we-tooltip--visible')).toHaveCount(0);
    });

    test('built-in icons are inline SVG (currentColor, hidden from AT); the button is named by aria-label', async ({ page }) => {
        const icon = toolbarButton(page, 'bold').locator('svg');
        await expect(icon).toHaveAttribute('aria-hidden', 'true');
        const box = await icon.boundingBox();
        expect(box!.width).toBeGreaterThan(10);
        await expect(toolbarButton(page, 'bold')).toHaveAccessibleName('Bold');
        await expect(toolbarButton(page, 'undo').locator('svg')).toHaveCount(1);
    });

    test('clicking a toolbar button keeps focus in the editor', async ({ page }) => {
        await caretAfter(page, 'plain');
        await toolbarButton(page, 'heading').click();
        await page.keyboard.type('X');
        await expect(pm(page).locator('h1').nth(1)).toHaveText('plainX words here');
    });

    test('Escape with a focus-shown tooltip: the first hides it and stays in the toolbar, the second returns to the text', async ({ page }) => {
        const shown = page.locator('km-editor#subject .we-tooltip--visible');
        await caretAfter(page, 'plain');
        await page.keyboard.press('Alt+F10');
        const button = zone(page).locator('button:not(:disabled)').first();
        await expect(button).toBeFocused();
        await expect(shown).toHaveCount(1);
        await page.keyboard.press('Escape');
        await expect(shown).toHaveCount(0);
        await expect(button).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(pm(page)).toBeFocused();
        await page.keyboard.type('Y');
        await expect(pm(page)).toContainText('plainY words here');
    });
});
