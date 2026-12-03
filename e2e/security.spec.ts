import { test, expect, expectConsoleErrors, loadFixture, pm, call, selectText, toolbarButton, expectUnchanged } from './fixtures';

// Security: stored HTML is parsed into an inert document (an <img onerror> never runs — F2);
// link hrefs are limited to http(s) / mailto / tel / relative / #fragment on every input path and
// never rendered unsafe, so read-only / preview can't run a `javascript:` URL on click (F3).
// Fixture: test/security.html (#subject = html value with an onerror payload, #readonly = readonly).

const JS_HREF = 'javascript:window.fixture.xss=(window.fixture.xss||0)+1';
const xss = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).fixture.xss ?? 0);

function linkDoc(href: string) {
    return JSON.stringify({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'click me', marks: [{ type: 'link', attrs: { href, title: null } }] }] }],
    });
}

test.describe('security', () => {
    test.beforeEach(async ({ page }) => loadFixture(page, 'security'));
    // The <img onerror> payloads (the fixture's stored value, and the -2 / -3 copies the first test sets)
    // point at local missing files on purpose: the first test waits on their Resource Timing entries,
    // which WebKit doesn't record for an unresolvable `.invalid` host (rulebook testing.md). Their 404s are provoked.
    test.afterEach(async ({ consoleErrors }) => {
        await expectConsoleErrors(consoleErrors, [/^HTTP 404: .*\/test\/x-missing(-\d)?\.png$/]);
    });

    test('an <img onerror> in the value attribute / setValue(html) never runs', async ({ page }) => {
        await expect(pm(page).locator('img')).toHaveCount(1);
        await call(page, 'setValue', ['<p>again <img src="x-missing-2.png" onerror="window.fixture.xss=(window.fixture.xss||0)+1"></p>', 'html']);
        await page.evaluate(() => {
            (document.getElementById('subject') as any).value = '<p><img src="x-missing-3.png" onerror="window.fixture.xss=(window.fixture.xss||0)+1"></p>';
        });
        // The rendered (sanitised) images request all three URLs; once every request has
        // finished, a (wrongly) live-parsed image's error would fire within the watched window.
        await expect
            .poll(() => page.evaluate(() => new Set(performance.getEntriesByType('resource')
                .map((entry) => entry.name.match(/x-missing(-\d)?\.png$/)?.[0]).filter(Boolean)).size))
            .toBe(3);
        expect(await expectUnchanged(() => xss(page))).toBe(0);
        expect(await call<string>(page, 'getHTML')).not.toContain('onerror');
    });

    test('a javascript: link in HTML loses the link (text kept)', async ({ page }) => {
        await call(page, 'setValue', ['<p>a <a href=" JavaScript:alert(1)">bad</a> and <a href="/ok">good</a></p>', 'html']);
        await expect(pm(page)).toContainText('a bad and good');
        await expect(pm(page).locator('a')).toHaveCount(1);
        await expect(pm(page).locator('a')).toHaveAttribute('href', '/ok');
    });

    test('the insert-link prompt refuses a javascript: URL', async ({ page, dialogs }) => {
        await selectText(page, 'stored');
        dialogs.answer('javascript:alert(1)');
        await toolbarButton(page, 'insert-link').click();
        expect(dialogs.seen).toHaveLength(1);
        await expect(pm(page).locator('a')).toHaveCount(0);
        await selectText(page, 'stored');
        dialogs.answer('mailto:a@b.test');
        await toolbarButton(page, 'insert-link').click();
        await expect(pm(page).locator('a')).toHaveAttribute('href', 'mailto:a@b.test');
    });

    test('read-only: a javascript: href from a JSON value is not rendered, a click runs nothing', async ({ page }) => {
        await call(page, 'setValue', [linkDoc(JS_HREF), 'json'], 'readonly');
        const link = pm(page, 'readonly').locator('a');
        await expect(link).toHaveText('click me');
        expect(await link.getAttribute('href')).toBeNull();
        await link.click();
        expect(await expectUnchanged(() => xss(page))).toBe(0);
        expect(await call<string>(page, 'getHTML', [], 'readonly')).not.toContain('javascript:');
    });

    test('preview: a safe link keeps its href', async ({ page }) => {
        await page.evaluate(() => document.getElementById('readonly')!.setAttribute('view-mode', 'preview'));
        await call(page, 'setValue', [linkDoc('https://example.com/'), 'json'], 'readonly');
        await expect(pm(page, 'readonly').locator('a')).toHaveAttribute('href', 'https://example.com/');
    });
});
