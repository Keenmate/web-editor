import { test, expect, loadFixture, pm, attachEventRecorder, getRecordedEvents, getRecordedCalls, type Page } from './fixtures';

// Render-callback ctx (the web-treeview / web-multiselect shape): every editor callback ctx carries `labels`
// (core createLabelsView), `isReadonly` and `isDisabled` (the effective state), and a change of one of them
// re-runs the rendered callbacks IN PLACE — no engine rebuild: same surface, document, selection, undo history.
// Fixture: test/render-context.html.

async function open(page: Page): Promise<void> {
  await loadFixture(page, 'render-context');
}

/** What the last recorded call of a callback showed (its ctx: `<buttons.ok>|<isReadonly>|<isDisabled>`). */
const getLastShown = async (page: Page, callbackName: string): Promise<string | undefined> =>
  (await getRecordedCalls<[string]>(page, callbackName)).at(-1)?.args[0];

/** What each callback last showed: `<buttons.ok>|<isReadonly>|<isDisabled>`. */
const outputs = async (page: Page) => ({
  ...(await page.evaluate(() => {
    const el = document.getElementById('subject') as any;
    const root = el.shadowRoot as ShadowRoot;
    return {
      status: root.querySelector('[data-status="rc"]')?.textContent ?? null,
      item: root.querySelector('[data-id="rc-item"]')?.textContent?.trim() ?? null,
      format: (el.querySelector('input[type="hidden"]') as HTMLInputElement | null)?.value ?? null,
    };
  })),
  command: await getLastShown(page, 'rc-noop.getIsEnabledCallback'),
  styles: await getLastShown(page, 'getCustomStylesCallback'),
});

/** Settle a write: the element's flush, then the next frame. */
const set = (page: Page, write: string) =>
  page.evaluate(async (w) => {
    const el = document.getElementById('subject') as any;
    new Function('el', w)(el);
    await el.whenSettled();
  }, write);

/** Tags the live surface so a rebuild (a fresh ProseMirror DOM) would show. */
const tagSurface = (page: Page) =>
  page.evaluate(() => (((document.getElementById('subject') as any).shadowRoot.querySelector('.ProseMirror') as any).__rcTag = 1));
const isSameSurface = (page: Page) =>
  page.evaluate(() => ((document.getElementById('subject') as any).shadowRoot.querySelector('.ProseMirror') as any).__rcTag === 1);

test.describe('render-callback ctx: labels / isReadonly / isDisabled', () => {
  test.beforeEach(async ({ page }) => open(page));

  test('every callback ctx carries labels, isReadonly, isDisabled (non-enumerable)', async ({ page }) => {
    const out = await outputs(page);
    expect(out.status).toBe('status:OK|false|false');
    expect(out.item).toBe('item:OK|false|false');
    expect(out.command).toBe('OK|false|false');
    expect(out.format).toBe('format:OK|false|false:Some plain text here.');
    expect(out.styles).toBe('OK|false|false');
    // Non-enumerable, like controller / element / label: the action detail's JSON stays data only.
    await attachEventRecorder(page.locator('km-editor#subject'), ['action'], {
      mapDetail: (detail) => ({ keys: Object.keys(detail), has: 'labels' in detail && 'isReadonly' in detail && 'isDisabled' in detail }),
    });
    await page.evaluate(() => (document.getElementById('subject')!.shadowRoot!.querySelector('[data-id="rc-item"]') as HTMLElement).click());
    await expect.poll(async () => (await getRecordedEvents(page, 'action')).length).toBe(1);
    const [{ detail: keys }] = await getRecordedEvents<{ keys: string[]; has: boolean }>(page, 'action');
    expect(keys.keys).not.toContain('labels');
    expect(keys.keys).not.toContain('isReadonly');
    expect(keys.has).toBe(true);
  });

  test('labels / readonly / disabled / page-wide locale re-run the callbacks in place — document, selection, undo kept', async ({ page }) => {
    await pm(page).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' More');
    await tagSurface(page);

    await set(page, `el.labels = { 'buttons.ok': 'Dobře' }`);
    let out = await outputs(page);
    expect(out.status).toBe('status:Dobře|false|false');
    expect(out.item).toBe('item:Dobře|false|false');
    expect(out.command).toBe('Dobře|false|false');
    expect(out.format).toBe('format:Dobře|false|false:Some plain text here. More');
    expect(out.styles).toBe('Dobře|false|false');

    await set(page, `el.isReadonly = true`);
    out = await outputs(page);
    expect(out.status).toBe('status:Dobře|true|false');
    expect(out.item).toBe('item:Dobře|true|false');
    expect(out.format).toBe('format:Dobře|true|false:Some plain text here. More');
    expect(out.styles).toBe('Dobře|true|false');

    await set(page, `el.isReadonly = false; el.viewMode = 'preview'`);
    expect((await outputs(page)).status).toBe('status:Dobře|true|false');
    await set(page, `el.viewMode = 'edit'`);

    await set(page, `el.isDisabled = true`);
    out = await outputs(page);
    expect(out.status).toBe('status:Dobře|false|true');
    expect(out.format).toBe('format:Dobře|false|true:Some plain text here. More');
    expect(out.styles).toBe('Dobře|false|true');

    // A disabled <fieldset> is the effective disabled state too.
    await set(page, `el.isDisabled = false; document.getElementById('fs').disabled = true`);
    await expect.poll(async () => (await outputs(page)).status).toBe('status:Dobře|false|true');
    await set(page, `document.getElementById('fs').disabled = false`);
    await expect.poll(async () => (await outputs(page)).status).toBe('status:Dobře|false|false');

    // The page-wide locale: ctx.labels reads the page dictionary (instance labels cleared first).
    await set(page, `el.labels = null`);
    await page.evaluate(async () => {
      (window as any).components.locale = { labels: { 'km-editor.buttons.ok': 'Bien' } };
      await (document.getElementById('subject') as any).whenSettled();
    });
    await expect.poll(async () => (await outputs(page)).status).toBe('status:Bien|false|false');
    out = await outputs(page);
    expect(out.item).toBe('item:Bien|false|false');
    expect(out.format).toBe('format:Bien|false|false:Some plain text here. More');
    expect(out.styles).toBe('Bien|false|false');

    // In place: the same surface, the document, and its undo history.
    expect(await isSameSurface(page)).toBe(true);
    await pm(page).click();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(pm(page)).toHaveText('Some plain text here.');
  });

  test('an unrelated input change runs no element-level callback', async ({ page }) => {
    // Forget the build's calls in the same task as the write, so only the write's own calls count.
    await set(page, `window.fixture.calls.length = 0; el.anchor = '#nowhere'`);
    expect(await getRecordedCalls(page, 'getValueFormatCallback')).toEqual([]);
    expect(await getRecordedCalls(page, 'getCustomStylesCallback')).toEqual([]);
  });
});
