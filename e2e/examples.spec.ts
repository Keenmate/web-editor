import { expect, test, type ConsoleMessageRecord, type Page, modCap } from './fixtures';

// The examples site: the hub is rendered by the devkit kit (kmwc-* classes),
// every page loads cleanly with the shared layout.
const PAGES = ['examples-basic', 'examples-content', 'examples-plugins', 'examples-pipelines', 'examples-localization', 'examples-builder', 'examples-playground'];
/** The raw engine harness renders the engine without the element. */
const ENGINE_ONLY_PAGES = ['examples-playground'];

/** Uncaught page errors and console errors, from the base test's pageErrors / consoleMessages. */
function getErrors(pageErrors: string[], consoleMessages: ConsoleMessageRecord[]): string[] {
  return [...pageErrors, ...consoleMessages.filter((message) => message.type === 'error').map((message) => message.text)];
}

test('hub renders one card per registered page plus the version badge', async ({ page, pageErrors, consoleMessages }) => {
  await page.goto('/');
  await expect(page.locator('.kmwc-index__card')).toHaveCount(PAGES.length);
  for (const name of PAGES) await expect(page.locator(`.kmwc-index__card[href="${name}.html"]`)).toHaveCount(1);
  await expect(page.locator('[data-kmwc-version]')).toHaveText(/^v\d/);
  expect(getErrors(pageErrors, consoleMessages)).toEqual([]);
});

for (const name of PAGES) {
  test(`${name}.html opens without errors`, async ({ page, pageErrors, consoleMessages }) => {
    await page.goto(`/${name}.html`);
    await expect(page.locator('.container > header .back-link')).toHaveAttribute('href', 'index.html');
    if (ENGINE_ONLY_PAGES.includes(name)) {
      await expect(page.locator('#editor .ProseMirror')).toBeVisible();
    } else {
      await page.waitForFunction(() => !!customElements.get('km-editor'));
      // The page's editors render their ProseMirror document.
      await expect(page.locator('km-editor .ProseMirror').first()).toBeVisible();
    }
    expect(getErrors(pageErrors, consoleMessages)).toEqual([]);
  });
}

test('examples-basic.html: the switches set the attributes (kit wiring), BU02 re-reads on a format switch', async ({ page, pageErrors, consoleMessages }) => {
  await page.goto('/examples-basic.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  // BU01 — view-mode radios + readonly.
  await page.locator('#eb01-mode-split').check();
  await expect(page.locator('#eb01')).toHaveAttribute('view-mode', 'split');
  await page.locator('#eb01-readonly').check();
  await expect(page.locator('#eb01')).toHaveAttribute('readonly', '');

  // BU02 — the read-out follows the lens: markdown, then the same document as HTML.
  const output = page.locator('#eb02-out');
  await expect(output).toContainText('## Format lens');
  await page.locator('#eb02-format-html').check();
  await expect(page.locator('#eb02')).toHaveAttribute('content-format', 'html');
  await expect(output).toContainText('<h2>Format lens</h2>');

  // BU04 — "auto" removes data-theme.
  await page.locator('#eb04-theme-dark').check();
  await expect(page.locator('#eb04')).toHaveAttribute('data-theme', 'dark');
  await page.locator('#eb04-theme-auto').check();
  await expect(page.locator('#eb04')).not.toHaveAttribute('data-theme');

  // BU06 — the instance layer is the checkbox's value; the page layer is the shown script.
  await page.locator('#eb06-own').check();
  await expect(page.locator('#eb06b')).toHaveAttribute('custom-styles', /letter-spacing/);
  await page.locator('#eb06-page').check();
  await expect.poll(() => page.evaluate(() => (window as any).components['km-editor'].customStyles)).toContain('Georgia');
  await page.locator('#eb06-page').uncheck();

  // BU08 — the page dictionary translates the editor's bold button.
  await page.locator('#eb08-locale-cs').check();
  await expect(page.locator('#eb08a').locator('.we-toolbar-zone .we-cmd[data-action="bold"]')).toHaveAttribute('aria-label', 'Tučně');
  await page.locator('#eb08-locale-en').check();
  expect(getErrors(pageErrors, consoleMessages)).toEqual([]);
});

test('examples-plugins.html: plugin sets from the shown scripts, the crop flow, lock-change in the log', async ({ page, pageErrors, consoleMessages }) => {
  await page.goto('/examples-plugins.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const toolbarGroup = (id: string, group: string) => page.locator(`#${id}`).locator(`.we-toolbar-zone .we-group[data-group="${group}"]`);

  // PP02 — the trim plugin drops the list group and adds its status item.
  await expect(toolbarGroup('ep02', 'list')).toHaveCount(1);
  await page.locator('#ep02-trim').check();
  await expect(toolbarGroup('ep02', 'list')).toHaveCount(0);
  await expect(page.locator('#ep02')).toContainText('trim plugin active');

  // PP01 — a cancelled pick: the host's modal, the lock on and off in the log.
  await page.locator('#ep01-insert').click();
  await page.locator('.pick-modal').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#ep01-log')).toContainText('"isLocked": false');
  await expect(page.locator('#ep01-log')).toContainText('"isLocked": true');

  // PP03 — pick a swatch, crop it square: the cropped data URL lands in the document.
  await page.locator('#ep03-insert').click();
  await page.locator('.pick-modal img[alt="Ocean"]').click();
  await page.locator('.pick-modal select').selectOption('1:1');
  await page.locator('.pick-modal').getByRole('button', { name: 'Apply crop' }).click();
  await expect(page.locator('.pick-modal')).toHaveCount(0);
  await expect.poll(() => page.locator('#ep03').evaluate((element: any) => element.getMarkdown())).toContain('](data:image/png;base64,');
  await expect(page.locator('#ep03-log')).toContainText('"isLocked": false');
  expect(getErrors(pageErrors, consoleMessages)).toEqual([]);
});

test('examples-content.html: the inserts land in the document, the read-outs follow the lens', async ({ page, pageErrors, consoleMessages }) => {
  await page.goto('/examples-content.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  // RC01 — a link on the selection.
  await page.locator('#rc01 .ProseMirror').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.locator('#rc01-apply').click();
  await expect(page.locator('#rc01-out')).toContainText('](https://keenmate.com)');

  // RC03 — the table exports as raw HTML in markdown.
  await page.locator('#rc03-insert').click();
  await expect(page.locator('#rc03-out')).toContainText('<table>');

  // RC04 — a fenced block in the chosen language.
  await page.locator('#rc04 .ProseMirror').click();
  await page.locator('#rc04-lang').selectOption('python');
  await page.locator('#rc04-insert').click();
  await expect(page.locator('#rc04-out')).toContainText('```python');

  // The lens: every read-out and its label switch to HTML.
  await page.locator('#rc-lens-html').check();
  await expect(page.locator('#rc01-out')).toContainText('<h1><a href="https://keenmate.com">Links</a></h1>');
  await expect(page.locator('#rc03-out').locator('xpath=..').locator('.output-label')).toHaveText('Live HTML');
  expect(getErrors(pageErrors, consoleMessages)).toEqual([]);
});

test.describe('Builder (examples-builder.html)', () => {
  /**
   * The builder is the devkit's (attachBuilder, its own suite); these lock what this page gives it:
   * the groups and exclusions name real attributes (a stale name is a page error), a grid control
   * sets the attribute and the copied markup, and the multi-line content stays out of the grid.
   */
  const getRow = (page: Page, name: string) =>
    page.locator('.kmwc-builder__row').filter({ has: page.locator('.kmwc-builder__name > code', { hasText: new RegExp(`^${name}$`) }) });
  const getControl = (page: Page, name: string) => getRow(page, name).locator('input, select, textarea').first();
  const openBuilder = async (page: Page) => {
    await page.goto('/examples-builder.html');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.locator('.kmwc-builder__properties')).toBeVisible();
  };
  const markup = (page: Page) => page.locator('.kmwc-builder__markup pre');

  test('the grid: the page groups in order, value / name / defer left out, a control sets the attribute', async ({ page, pageErrors, consoleMessages }) => {
    await openBuilder(page);
    await expect(page.locator('.kmwc-builder__group > summary')).toHaveText([
      'Presentation5', 'Form3', 'Text & locale2', 'Menus2', 'Look5', 'CSS variables6',
    ]);
    for (const name of ['value', 'name', 'defer']) await expect(getRow(page, name)).toHaveCount(0);
    const demo = page.locator('#builder-demo');
    await expect(markup(page)).toContainText('view-mode="split"');

    await getControl(page, 'toolbar').selectOption('bottom');
    await expect(demo).toHaveAttribute('toolbar', 'bottom');
    await expect(markup(page)).toContainText('toolbar="bottom"');
    await getControl(page, 'readonly').check();
    await expect(demo).toHaveAttribute('readonly', '');

    // The multi-line content survives the grid (a one-line text field would flatten it).
    await expect.poll(() => demo.evaluate((element: any) => element.getMarkdown().split('\n').length)).toBeGreaterThan(3);
    await getControl(page, 'view-mode').selectOption('inline');
    await expect(markup(page)).toContainText('set anchor to its CSS selector');
    expect(getErrors(pageErrors, consoleMessages)).toEqual([]);
  });
});

test('examples-localization.html: every toggle changes the shown text', async ({ page, dialogs, pageErrors, consoleMessages }) => {
    await page.goto('/examples-localization.html');
    const out = (id: string) => page.locator(`#${id}`);

    // LO01 — instance labels (on by default: short + full keys), off → English.
    const cap = await modCap(page, 'B'); // the platform's shortcut, appended by the editor to the translated name
    await expect(out('lo01-out')).toContainText(`#lo01        bold tooltip: Tučné písmo (${cap})   view-edit: Upravit   status: Slova: 3`);
    await expect(out('lo01-out')).toContainText(`#lo01-plain  bold tooltip: Bold (${cap})   view-edit: Edit   status: Words: 3`);
    await page.locator('#lo01-labels').uncheck();
    await expect(out('lo01-out')).toContainText(`#lo01        bold tooltip: Bold (${cap})   view-edit: Edit   status: Words: 3`);

    // LO02 — the page dictionary translates every editor, the prompt included.
    await page.locator('#lo02-dict').check();
    await expect(out('lo02-out')).toContainText('#lo02b  bold: Tučně   italic: Kurzíva   group: Formát   view-edit: Upravit   status: Slova: 4 / Znaky: 24');
    await page.locator('km-editor#lo02a .we-toolbar-zone .we-cmd[data-action="insert-code-block"]').click();
    await expect.poll(() => dialogs.seen.at(-1)?.message).toMatch(/^Zadejte jazyk \(/);
    await page.locator('#lo02-dict').uncheck();
    await expect(out('lo02-out')).toContainText('#lo02b  bold: Bold   italic: Italic   group: Format');

    // LO03 — page callback, then the element's own first; instance labels still win.
    await page.locator('#lo03-page').check();
    await expect(out('lo03-out')).toContainText('#lo03a  bold: Tučné   italic: Kurzíva   status: 3 slová / 17 znakov');
    await expect(out('lo03-out')).toContainText('#lo03b  bold: Tučné   italic: Kurzíva   status: Instance wins: 3');
    await page.locator('#lo03-own').check();
    await expect(out('lo03-out')).toContainText('#lo03a  bold: Fett   italic: Kurzíva   status: Wörter: 3 / 17 znakov');
    await page.locator('#lo03-page').uncheck();
    await page.locator('#lo03-own').uncheck();
    await expect(out('lo03-out')).toContainText('#lo03a  bold: Bold   italic: Italic   status: Words: 3');

    // LO04 — the unset twins follow the translated caption / tooltip.
    await page.locator('#lo04-follow').check();
    await expect(out('lo04-out')).toContainText('split button tooltip:  Rozdělit');
    await expect(out('lo04-out')).toContainText('bold aria-label:       Tučně');

    // LO05 — the status counts are formatted for the page locale.
    await page.locator('#lo05-locale-de-de').check();
    await expect(out('lo05-out')).toHaveText('Words: 1.234 / Chars: 2.467');
    await page.locator('#lo05-locale-en-in').check();
    await expect(out('lo05-out')).toHaveText('Words: 1,234 / Chars: 2,467');
    // The element's own `locale` beats the page locale; unset follows it again.
    await page.locator('#lo05-own-de').check();
    await expect(out('lo05-out')).toHaveText('Words: 1.234 / Chars: 2.467');
    await page.locator('#lo05-own-unset').check();
    await expect(out('lo05-out')).toHaveText('Words: 1,234 / Chars: 2,467');

    // LO07 — the real word count picks the Czech plural form (own translateCallback + Intl.PluralRules('cs')).
    await expect(out('lo07-out')).toHaveText('1 slovo / 5 znaků');
    await page.locator('#lo07-words-3').check();
    await expect(out('lo07-out')).toHaveText('3 slova / 13 znaků');
    await page.locator('#lo07-words-5').check();
    await expect(out('lo07-out')).toHaveText('5 slov / 23 znaků');
    expect(getErrors(pageErrors, consoleMessages)).toEqual([]);
});
