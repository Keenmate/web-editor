import {
  test, expect, loadFixture, selectText, type Page, modCap,
  clearRecordings, expectUnchanged, getRecordedCalls, getRecordedEvents, getRecordedTimeline,
} from './fixtures';

// Interaction model (web-components-core /actions): events + on* twins sharing
// one detail, controller/element on every detail and ctx (non-enumerable), the
// el.controller facade, toolbar / selection-toolbar / context-menu items as core
// action items (`action` event, onClick, beforeActionCallback veto).
// Fixture: test/interaction.html (twins, item callbacks and the `action` / `change`
// events on the devkit recorders; identity facts are mapped in the page).

type Facts = Record<string, unknown>;

async function open(page: Page): Promise<void> {
  await loadFixture(page, 'interaction');
  await expect(page.locator('#subject .ProseMirror h1')).toHaveText('Hello');
}

const ACTIVATION_NAMES = ['beforeActionCallback', 'onClick', 'onAction', 'action'];

/** The activation callbacks and `action` events, in order: a call → its mapped facts, an event → action + composed. */
async function getActivations(page: Page): Promise<Facts[]> {
  return (await getRecordedTimeline(page))
    .filter((entry) => ACTIVATION_NAMES.includes(entry.name))
    .map((entry) =>
      entry.kind === 'call'
        ? { call: entry.name, ...(entry.args[0] as Facts) }
        : { event: entry.name, action: (entry.detail as Facts).action, composed: entry.composed }
    );
}

/** The mapped first argument of the last call of `name`. */
async function getLastCallFacts(page: Page, name: string): Promise<Facts | undefined> {
  return (await getRecordedCalls<[Facts]>(page, name)).at(-1)?.args[0];
}

const selectPlain = (page: Page) => selectText(page, 'plain');

test.describe('interaction model', () => {
  test.beforeEach(async ({ page }) => open(page));

  test('ready: twin gets the detail with controller + element, non-enumerable', async ({ page }) => {
    expect((await getRecordedCalls(page, 'onReady')).map((call) => call.args)).toEqual([
      [{ keys: [], json: '{}', isElement: true, hasController: true }],
    ]);
  });

  test('controller is the public facade; the engine is not exposed', async ({ page }) => {
    const out = await page.evaluate(() => {
      const el = document.getElementById('subject') as any;
      const c = el.controller;
      const ran = c.runCommand((state: any, dispatch: any) => {
        dispatch(state.tr.insertText('!', state.doc.child(0).nodeSize - 1));
        return true;
      });
      return {
        hasEngine: 'engine' in el || 'engine' in c,
        isReady: el.isReady && !('isReady' in c),
        ran,
        markdown: c.getMarkdown(),
        boldEnabled: c.isCommandEnabled('bold'),
        keys: Object.keys(c).sort(),
      };
    });
    expect(out.hasEngine).toBe(false);
    expect(out.isReady).toBe(true);
    expect(out.ran).toBe(true);
    expect(out.markdown).toContain('# Hello!');
    expect(out.boldEnabled).toBe(true);
    expect(out.keys).toEqual(
      [
        'focus', 'getHTML', 'getJSON', 'getMarkdown', 'isCommandToggled',
        'isCommandEnabled', 'runCommand', 'setValue', 'setViewMode', 'value',
      ].sort()
    );
  });

  test('change: twin and DOM event share the detail { value, contentFormat } + context', async ({ page }) => {
    await page.locator('#subject .ProseMirror h1').click();
    await page.keyboard.press('End');
    await page.keyboard.type('!');
    await expect.poll(async () => (await getLastCallFacts(page, 'onChange'))?.value).toContain('# Hello!');
    const d = (await getLastCallFacts(page, 'onChange'))!;
    expect((d.keys as string[]).sort()).toEqual(['contentFormat', 'value']);
    expect(d.contentFormat).toBe('markdown');
    expect(d.hasContext).toBe(true);
    // The DOM event carries the very object the twin got.
    expect((await getRecordedEvents(page, 'change')).at(-1)?.detail).toEqual({ isTwinDetail: true });
  });

  test('toolbar click: command → onAction twin → action event (not composed); aria-pressed reflects', async ({ page }) => {
    await selectPlain(page);
    await clearRecordings(page);
    const bold = page.locator('#subject .we-toolbar-zone [data-action="bold"]');
    await expect(bold).toHaveAttribute('data-tooltip', `Bold (${await modCap(page, 'B')})`);
    await bold.click();
    await expect(page.locator('#subject .ProseMirror p strong')).toHaveText('plain');
    expect(await getActivations(page)).toEqual([
      { call: 'onAction', action: 'bold', id: undefined, source: 'toolbar' },
      { event: 'action', action: 'bold', composed: false },
    ]);
    // Facts taken at dispatch: the twin's own detail object, context non-enumerable, and the
    // event is a notification after the fact — the command already ran (one <strong>).
    expect((await getRecordedEvents(page, 'action'))[0].detail).toEqual({
      action: 'bold',
      isTwinDetail: true,
      hasContext: true,
      hasState: true,
      trigger: 'bold',
      isContextEnumerable: false,
      strongCount: 1,
    });
    await expect(bold).toHaveAttribute('aria-pressed', 'true');
  });

  test('beforeActionCallback → false cancels (sync and async); undefined continues', async ({ page }) => {
    const strong = page.locator('#subject .ProseMirror p strong');
    const countStrong = () => strong.count();
    const vetoed = [{ call: 'beforeActionCallback', action: 'bold', hasContext: true }];
    await selectPlain(page);
    await page.evaluate(() => {
      const el = document.getElementById('subject') as any;
      el.beforeActionCallback = (window as any).fixture.kit.createCallRecorder('beforeActionCallback', () => false, {
        mapArgs: (d: any) => [{ action: d.action, hasContext: d.controller === el.controller }],
      });
    });
    await clearRecordings(page);
    const bold = page.locator('#subject .we-toolbar-zone [data-action="bold"]');
    await bold.click();
    await expect.poll(() => getActivations(page)).toEqual(vetoed);
    // Vetoed: no onAction / action follows and the command never runs.
    expect(await expectUnchanged(() => getActivations(page))).toEqual(vetoed);
    expect(await countStrong()).toBe(0);

    // Async: the activation waits for the answer (a control hook the test resolves), then a
    // `false` cancels it the same way.
    await page.evaluate(() => {
      const hooks = (window as any).fixture;
      const el = document.getElementById('subject') as any;
      el.beforeActionCallback = hooks.kit.createCallRecorder(
        'beforeActionCallback',
        () => new Promise((resolve) => { hooks.answerBeforeAction = resolve; }),
        { mapArgs: (d: any) => [{ action: d.action, hasContext: d.controller === el.controller }] }
      );
    });
    await clearRecordings(page);
    await bold.click();
    await expect.poll(() => getActivations(page)).toEqual(vetoed);
    expect(await expectUnchanged(countStrong)).toBe(0);
    await page.evaluate(() => (window as any).fixture.answerBeforeAction(false));
    expect(await expectUnchanged(() => getActivations(page))).toEqual(vetoed);
    expect(await countStrong()).toBe(0);

    await page.evaluate(() => {
      (document.getElementById('subject') as any).beforeActionCallback = () => undefined;
    });
    await bold.click();
    await expect(page.locator('#subject .ProseMirror p strong')).toHaveText('plain');
  });

  test('custom item: onClick then action event, with id; render-time ctx carries controller', async ({ page }) => {
    // Not cleared first: the render-time ctx calls below were recorded at load (no activation was).
    const save = page.locator('#subject .we-group[data-group="ix"] [data-id="save"]');
    await expect(save).toHaveAttribute('data-action', 'custom');
    await save.click();
    await expect.poll(() => getActivations(page)).toEqual([
      { call: 'onClick', id: 'save', hasController: true },
      { call: 'onAction', action: 'custom', id: 'save', source: 'toolbar' },
      { event: 'action', action: 'custom', composed: false },
    ]);
    for (const name of ['getIsVisibleCallback', 'getIsEnabledCallback', 'statusItem.render']) {
      expect(await getLastCallFacts(page, name), name).toEqual({ hasState: true, hasContext: true, keys: ['state'] });
    }
    await expect(page.locator('#subject .we-status-item[data-status="ix"]')).toHaveText('IX');
  });

  test('context menu: items show shortcuts; activation reports source context-menu', async ({ page }) => {
    await page.locator('#subject .ProseMirror p').click({ button: 'right' });
    const menu = page.locator('#subject .we-context-menu');
    await expect(menu).toBeVisible();
    await expect(menu.locator('[data-action="bold"] .km-menu__shortcut')).toHaveText(await modCap(page, 'B'));
    await clearRecordings(page);
    await menu.locator('[data-action="insert-table"]').click();
    await expect(page.locator('#subject .ProseMirror table')).toHaveCount(1);
    expect((await getActivations(page))[0]).toEqual({ call: 'onAction', action: 'insert-table', id: undefined, source: 'context-menu' });
    await expect(menu).toBeHidden();
  });

  test('selection toolbar reports source selection-toolbar', async ({ page }) => {
    await selectPlain(page);
    const bar = page.locator('#subject .we-selection-toolbar');
    await expect(bar).toBeVisible();
    await clearRecordings(page);
    await bar.locator('[data-action="italic"]').click();
    await expect(page.locator('#subject .ProseMirror p em')).toHaveText('plain');
    expect((await getActivations(page))[0]).toEqual({ call: 'onAction', action: 'italic', id: undefined, source: 'selection-toolbar' });
  });

  test('keyboard shortcuts run the command directly — no action event', async ({ page }) => {
    await selectPlain(page);
    await clearRecordings(page);
    await page.keyboard.press('Control+b');
    await expect(page.locator('#subject .ProseMirror p strong')).toHaveText('plain');
    expect(await getActivations(page)).toEqual([]);
  });

  test('interactionHost.request(ctx) carries request + signal + context; lock-change brackets the run', async ({ page }) => {
    await clearRecordings(page);
    await page.locator('#subject .we-toolbar-zone [data-action="image:browser:pick"]').click();
    await expect(page.locator('#subject .ProseMirror img[src^="data:"]')).toHaveCount(1);
    await expect.poll(async () => (await getRecordedCalls(page, 'onLockChange')).map((call) => call.args)).toEqual([
      [{ isLocked: true }],
      [{ isLocked: false }],
    ]);
    expect(await getLastCallFacts(page, 'interactionHost.request')).toEqual({ kind: 'cloud-picker', hasSignal: true, hasContext: true });
  });
});
