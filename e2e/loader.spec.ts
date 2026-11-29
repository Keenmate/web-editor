import { test, expect, loadFixture, getRecordedCalls, expectUnchanged, type Page } from './fixtures';

// Pending loader = core renderLoader() (SPEC §12.14): default `.we__loader`, the page-wide
// window.components.renderLoadingCallback, the instance renderLoadingCallback (wins).
// Fixture: test/loader.html.

const slot = (page: Page) => page.locator('#subject .we-pending');

test.describe('pending loader', () => {
    test.beforeEach(async ({ page }) => {
        await loadFixture(page, 'loader');
    });

    test('default loader: role=status + aria-label, drawn from --we-loader-* tokens; removed when settled', async ({ page }) => {
        await expect(slot(page)).toBeHidden();
        await page.evaluate(() => (window as any).fixture.runSlow());
        await expect(slot(page)).toBeVisible();
        await expect(slot(page)).toHaveAttribute('role', 'status');
        await expect(slot(page)).toHaveAttribute('aria-label', 'Loading…');
        const loader = slot(page).locator('.we__loader');
        await expect(loader).toBeVisible();
        const css = await loader.evaluate((n) => {
            const s = getComputedStyle(n);
            return { mask: s.maskImage || (s as any).webkitMaskImage, anim: s.animationName };
        });
        expect(css.mask).toContain('data:image/svg+xml');
        expect(css.anim).toBe('we-loader-spin');
        await page.evaluate(() => (window as any).fixture.releaseSlow());
        await expect(slot(page)).toBeHidden();
        await expect(slot(page)).not.toHaveAttribute('role', 'status');
        await expect(loader).toHaveCount(0);
    });

    test('motion="none" + OS reduced motion do not stop the spin (core SPEC §12.16: a loader is an activity indicator)', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.evaluate(() => document.getElementById('subject')!.setAttribute('motion', 'none'));
        await page.evaluate(() => (window as any).fixture.runSlow());
        const loader = slot(page).locator('.we__loader');
        await expect(loader).toBeVisible();
        const anim = await loader.evaluate((n) => {
            const s = getComputedStyle(n);
            return { name: s.animationName, duration: parseFloat(s.animationDuration) };
        });
        expect(anim.name).toBe('we-loader-spin');
        expect(anim.duration).toBeGreaterThan(0);
        await page.evaluate(() => (window as any).fixture.releaseSlow());
    });

    test('the page hook replaces the default; the instance hook beats the page hook', async ({ page }) => {
        await page.evaluate(() => {
            (window as any).components.renderLoadingCallback = ({ containerElement, context }: any) => {
                containerElement.insertAdjacentHTML('beforeend', `<i class="page-hook">${context}</i>`);
            };
        });
        await page.evaluate(() => (window as any).fixture.runSlow());
        await expect(slot(page).locator('.page-hook')).toHaveText('pipeline');
        await expect(slot(page).locator('.we__loader')).toHaveCount(0);
        await page.evaluate(() => (window as any).fixture.releaseSlow());
        await expect(slot(page).locator('.page-hook')).toHaveCount(0);

        await page.evaluate(() => {
            (document.getElementById('subject') as any).renderLoadingCallback = ({ containerElement }: any) => {
                containerElement.insertAdjacentHTML('beforeend', '<i class="instance-hook"></i>');
            };
        });
        await page.evaluate(() => (window as any).fixture.runSlow());
        await expect(slot(page).locator('.instance-hook')).toHaveCount(1);
        await expect(slot(page).locator('.page-hook')).toHaveCount(0);
        await page.evaluate(() => (window as any).fixture.releaseSlow());
        await expect(slot(page).locator('.instance-hook')).toHaveCount(0);
        await page.evaluate(() => ((window as any).components.renderLoadingCallback = undefined));
    });

    test('no loader while an interactive stage waits for the user; it shows once work runs again', async ({ page }) => {
        await page.evaluate(() => (window as any).fixture.runAsk());
        // The dialog is open (the host got the request); threshold is 0 — a working run would show the loader now.
        await expect.poll(async () => (await getRecordedCalls(page, 'request')).map((call) => call.args)).toEqual([['pick']]);
        expect(await expectUnchanged(() => slot(page).isVisible())).toBe(false);
        await page.evaluate(() => (window as any).fixture.answerDialog());
        await expect(slot(page)).toBeVisible(); // the upload stage is working
        await expect(slot(page).locator('.we__loader')).toBeVisible();
        await page.evaluate(() => (window as any).fixture.releaseSlow());
        await expect(slot(page)).toBeHidden();
    });
});
