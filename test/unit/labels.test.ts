/**
 * `labels` (rulebook D-NC-24): one partial object of UI strings over built-in
 * English — command items by camel-cased id, toolbar groups, status items,
 * prompts. JSON attribute or property; applies live. Runs in happy-dom.
 */
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { captureConsole, cleanup, mount, onCleanup, resetPageState } from '@keenmate/web-components-core/testing';
import type { KmEditorElement } from '../../src/web-component';
import { getEditorEngine } from '../../src/web-component';
import { labelKey, formatLabel, createLabelResolver } from '../../src/labels';
import { EditorEngine } from '../../src/engine/editor-engine';

beforeAll(async () => {
  await import('../../src/index');
});

afterEach(() => {
  cleanup();
  resetPageState();
});

const cmd = (el: KmEditorElement, id: string) =>
  el.shadowRoot!.querySelector(`.we-toolbar-zone [data-action="${id}"]`) as HTMLButtonElement;
const status = (el: KmEditorElement, id: string) =>
  el.shadowRoot!.querySelector(`.we-status-item[data-status="${id}"]`) as HTMLElement;

describe('label helpers', () => {
  it('labelKey camel-cases command ids', () => {
    expect(labelKey('insert-link')).toBe('insertLink');
    expect(labelKey('image:browser:pick')).toBe('imageBrowserPick');
    expect(labelKey('bold')).toBe('bold');
  });

  it('formatLabel fills {ctx.*} dotted placeholders and leaves unknown ones', () => {
    expect(formatLabel('Words: {ctx.count}', { ctx: { count: 3 } })).toBe('Words: 3');
    expect(formatLabel('{ctx.a} {ctx.b} {count}', { ctx: { a: 'x' } })).toBe('x {ctx.b} {count}');
  });

  it('resolver: instance labels → English default → fallback → key (standalone: no host)', () => {
    const label = createLabelResolver(() => ({ 'labels.words': 'Slova: {ctx.count}' }));
    expect(label('labels.words', { ctx: { count: 2 } })).toBe('Slova: 2');
    expect(label('labels.chars', { ctx: { count: 5 } })).toBe('Chars: 5');
    expect(label('headers.codeLanguage', { ctx: { languages: 'css, sql' } })).toBe('Enter language (css, sql)');
    expect(label('ariaLabels.insertLink', undefined, 'Insert link')).toBe('Insert link');
    expect(label('nope')).toBe('nope');
    expect(label('ariaLabels.formatGroup', undefined, '')).toBe('Format'); // a built-in key keeps its own default
  });

  it('standalone resolver: instance labels → own translateCallback → page-wide one (null = not mine) → built-in', () => {
    const reg = (window as any).components;
    const page = vi.fn(({ key, template }: { key: string; template: string }) => (key === 'km-editor.ariaLabels.bold' ? 'Tučné' : `P:${template}`));
    const own = vi.fn(({ key, template }: { key: string; template: string }) => (key === 'km-editor.labels.chars' ? `T:${template}` : null));
    reg.locale = { translateCallback: page };
      const label = createLabelResolver(() => ({ 'labels.words': 'Slova: {ctx.count}' }), null, () => own);
      expect(label('labels.words', { ctx: { count: 2 } })).toBe('Slova: 2'); // instance key: beats both callbacks
      expect(label('labels.chars', { ctx: { count: 5 } })).toBe('T:Chars: {ctx.count}'); // own beats page
      expect(label('ariaLabels.bold', undefined, 'Bold')).toBe('Tučné'); // own null → page
      expect(own).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'km-editor.labels.words' }));
      expect(page).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'km-editor.labels.words' }));
      expect(page).not.toHaveBeenCalledWith(expect.objectContaining({ key: 'km-editor.labels.chars' }));
      expect(own).toHaveBeenCalledWith(expect.objectContaining({ component: 'km-editor', key: 'km-editor.labels.chars', params: { ctx: { count: 5 } } }));
      // Page callback null → built-in; a throwing callback is logged and the next rule decides.
      reg.locale = { translateCallback: () => null };
      expect(label('ariaLabels.bold', undefined, 'Bold')).toBe('Bold');
      const log = captureConsole(['error']);
      const throwing = createLabelResolver(() => null, null, () => () => { throw new Error('boom'); });
      reg.locale = { translateCallback: ({ template }: { template: string }) => `P:${template}` };
      expect(throwing('buttons.ok')).toBe('P:OK');
      expect(throwing('ariaLabels.insertLink', undefined, 'Insert link')).toBe('P:Insert link'); // the fallback is the template
      expect(log.lines('error')).toEqual([
        expect.stringContaining('translateCallback threw for "km-editor.buttons.ok"'),
        expect.stringContaining('translateCallback threw for "km-editor.ariaLabels.insertLink"'),
      ]);
  });

  it('a standalone EditorEngine takes a translateCallback option', async () => {
    const engine = new EditorEngine(await mount('div'), {
      markdown: 'x',
      translateCallback: ({ key }) => (key === 'km-editor.buttons.ok' ? 'Dobře' : null),
    });
    onCleanup(() => engine.destroy());
    expect(engine.label('buttons.ok')).toBe('Dobře');
    expect(engine.label('buttons.cancel')).toBe('Cancel');
    // The page-wide translateCallback is asked after the engine's own (same order as the element).
    (window as any).components.locale = { translateCallback: ({ key }: { key: string }) => (key === 'km-editor.buttons.cancel' || key === 'km-editor.buttons.ok' ? 'PAGE' : null) };
    expect(engine.label('buttons.ok')).toBe('Dobře');
    expect(engine.label('buttons.cancel')).toBe('PAGE');
  });
});

describe('<km-editor> labels', () => {
  it("resolver: '' is deliberately empty, undefined falls back to English", () => {
    const label = createLabelResolver(() => ({ 'labels.words': '', 'ariaLabels.bold': undefined }));
    expect(label('labels.words', { ctx: { count: 3 } })).toBe('');
    expect(label('ariaLabels.bold', undefined, 'Bold')).toBe('Bold');
    expect(label('placeholders.document')).toBe('');
  });

  it('English defaults: command text / tooltip, group name, status items', async () => {
    const el = await mount('km-editor', { attrs: { value: 'one two', statusbar: 'bottom' } });
    expect(cmd(el, 'bold').getAttribute('aria-label')).toBe('Bold');
    expect(cmd(el, 'insert-link').getAttribute('aria-label')).toBe('Insert link');
    expect(cmd(el, 'insert-link').dataset.tooltip).toBe('Insert link (Ctrl+K)');
    const group = el.shadowRoot!.querySelector('[data-group="format"]')!;
    expect(group.getAttribute('aria-label')).toBe('Format');
    expect(status(el, 'words').textContent).toBe('Words: 2');
  });

  it('JSON attribute overrides per key; the rest stays English', async () => {
    const el = await mount('km-editor', {
      attrs: {
        value: 'one two',
        statusbar: 'bottom',
        labels: { 'ariaLabels.bold': 'Tučně', 'tooltips.bold': 'Tučné písmo', 'ariaLabels.formatGroup': 'Formát', 'labels.words': 'Slova: {ctx.count}' },
      },
    });
    expect(cmd(el, 'bold').getAttribute('aria-label')).toBe('Tučně');
    expect(cmd(el, 'bold').dataset.tooltip).toBe('Tučné písmo');
    expect(cmd(el, 'italic').getAttribute('aria-label')).toBe('Italic');
    expect(el.shadowRoot!.querySelector('[data-group="format"]')!.getAttribute('aria-label')).toBe('Formát');
    expect(status(el, 'words').textContent).toBe('Slova: 2');
  });

  it('full keys (km-editor.<key>) work on the instance too; a text toolbar button takes buttons.<name>', async () => {
    const el = await mount('km-editor', { attrs: { value: 'x', labels: { 'km-editor.ariaLabels.bold': 'Tučně', 'buttons.viewEdit': 'Upravit' } } });
    expect(cmd(el, 'bold').getAttribute('aria-label')).toBe('Tučně');
    expect(cmd(el, 'view-edit').textContent).toBe('Upravit');
    expect(cmd(el, 'view-edit').hasAttribute('aria-label')).toBe(false); // a text button is named by its text (D-NC-24)
  });

  it("an icon button's twins share <name>: an unset one follows the customized one (core fallback)", async () => {
    const el = await mount('km-editor', { attrs: { value: 'x', labels: { 'tooltips.bold': 'Tučné písmo', 'ariaLabels.italic': 'Kurzíva' } } });
    expect(cmd(el, 'bold').getAttribute('aria-label')).toBe('Tučné písmo');
    expect(cmd(el, 'bold').dataset.tooltip).toBe('Tučné písmo');
    expect(cmd(el, 'italic').getAttribute('aria-label')).toBe('Kurzíva');
    expect(cmd(el, 'italic').dataset.tooltip).toBe('Kurzíva (Ctrl+I)'); // the text + shortcut, as in English
  });

  it("twins through a translateCallback: an unanswered ariaLabels.x gets the answered tooltips.x as its template", async () => {
    const el = await mount('km-editor', { attrs: { value: 'x' } });
    const reg = (window as any).components;
    const seen: Array<[string, string]> = [];
    reg.locale = {
      translateCallback: ({ key, template }: { key: string; template: string }) => {
        seen.push([key, template]);
        return key === 'km-editor.tooltips.bold' ? 'Tučné písmo' : null;
      },
    };
    expect(cmd(el, 'bold').getAttribute('aria-label')).toBe('Tučné písmo');
    expect(cmd(el, 'bold').dataset.tooltip).toBe('Tučné písmo');
    expect(seen).toContainEqual(['km-editor.ariaLabels.bold', 'Tučné písmo']); // the fallback is the template
    expect(seen).toContainEqual(['km-editor.ariaLabels.italic', 'Italic']); // no tooltip answered: the English text
    expect(cmd(el, 'italic').getAttribute('aria-label')).toBe('Italic');
  });

  it('a property change applies live, without rebuilding the engine', async () => {
    const el = await mount('km-editor', { attrs: { value: 'one', statusbar: 'bottom' } });
    const engine = getEditorEngine(el);
    el.labels = { 'ariaLabels.insertLink': 'Vložit odkaz', 'labels.chars': 'Znaky: {ctx.count}' };
    await el.whenSettled();
    expect(getEditorEngine(el)).toBe(engine);
    expect(cmd(el, 'insert-link').getAttribute('aria-label')).toBe('Vložit odkaz');
    expect(cmd(el, 'insert-link').dataset.tooltip).toBe('Vložit odkaz (Ctrl+K)');
    expect(status(el, 'chars').textContent).toBe('Znaky: 3');
  });

  it('prompts go through labels (a core /dialog, not window.prompt)', async () => {
    const el = await mount('km-editor', { attrs: { value: 'x', labels: { 'headers.imageUrl': 'URL obrázku', 'buttons.cancel': 'Zrušit' } } });
    // happy-dom 21 has no window.prompt: stub it, so a call would still be seen.
    const spy = vi.fn(() => null);
    vi.stubGlobal('prompt', spy);
    const engine = getEditorEngine(el)!;
    const { view } = engine;
    engine.commands.get('insert-image')!.run(view.state, view.dispatch, view);
    const panel = document.querySelector('.km-dialog-layer')?.shadowRoot?.querySelector('.km-dialog');
    expect(panel?.querySelector('.km-sheet-title')?.textContent).toBe('URL obrázku');
    expect([...panel!.querySelectorAll('.km-dialog__action')].map((b) => b.textContent)).toEqual(['Zrušit', 'OK']);
    expect(spy).not.toHaveBeenCalled();
    (panel!.querySelector('[data-value="cancel"]') as HTMLButtonElement).click();
    expect(document.querySelector('.km-dialog-layer')).toBeNull();
    vi.unstubAllGlobals();
  });

  it('page-wide labels (window.components.locale) sit between the instance labels and English; a change re-renders live', async () => {
    const el = await mount('km-editor', { attrs: { value: 'one two', statusbar: 'bottom', labels: { 'ariaLabels.italic': 'Kurzíva' } } });
    const reg = (window as any).components;
    reg.locale = { labels: { 'km-editor.ariaLabels.bold': 'Tučně', 'km-editor.ariaLabels.italic': 'page loses', 'km-editor.labels.words': 'Slova: {ctx.count}', 'web-editor.ariaLabels.underline': 'not ours' } };
    expect(cmd(el, 'bold').getAttribute('aria-label')).toBe('Tučně');
    expect(cmd(el, 'italic').getAttribute('aria-label')).toBe('Kurzíva');
    expect(cmd(el, 'underline').getAttribute('aria-label')).toBe('Underline');
    expect(status(el, 'words').textContent).toBe('Slova: 2');
    reg.locale = { translateCallback: ({ key, template }: { key: string; template: string }) => (key === 'km-editor.ariaLabels.bold' ? `[${template}]` : undefined) };
    expect(cmd(el, 'bold').getAttribute('aria-label')).toBe('[Bold]');
    reg.locale = null; // the notifying assignment: the element re-renders (resetPageState() is silent)
    expect(cmd(el, 'bold').getAttribute('aria-label')).toBe('Bold');
  });

  it('translateCallback (instance): beats the page-wide one, null → the page one, instance labels beat both; live', async () => {
    const el = await mount('km-editor', { attrs: { value: 'x', labels: { 'ariaLabels.italic': 'Kurzíva' } } });
    const reg = (window as any).components;
    // `''` = the tooltip-twin probe (`tooltips.bold` with an empty fallback): a real i18n answers only keys it has.
    reg.locale = { translateCallback: ({ template }: { template: string }) => (template ? `page:${template}` : null) };
    expect(cmd(el, 'bold').getAttribute('aria-label')).toBe('page:Bold');
    el.translateCallback = ({ key, template }) => (key === 'km-editor.ariaLabels.bold' ? `own:${template}` : null);
    await el.whenSettled();
    expect(cmd(el, 'bold').getAttribute('aria-label')).toBe('own:Bold'); // element beats page
    expect(cmd(el, 'underline').getAttribute('aria-label')).toBe('page:Underline'); // null → page
    expect(cmd(el, 'italic').getAttribute('aria-label')).toBe('Kurzíva'); // instance labels beat both
    reg.locale = null;
    expect(cmd(el, 'underline').getAttribute('aria-label')).toBe('Underline');
    expect(cmd(el, 'bold').getAttribute('aria-label')).toBe('own:Bold'); // one element needs no page setup
    el.translateCallback = null;
    await el.whenSettled();
    expect(cmd(el, 'bold').getAttribute('aria-label')).toBe('Bold');
  });

  it('the split view output tabs take labels (buttons.markdownTab / htmlTab / jsonTab), live', async () => {
    const el = await mount('km-editor', { attrs: { value: 'x', 'view-mode': 'split' } });
    const tabs = () => [...el.shadowRoot!.querySelectorAll('.we-output-tabs button')].map((b) => b.textContent);
    expect(tabs()).toEqual(['Markdown', 'HTML', 'JSON']);
    el.labels = { 'buttons.markdownTab': 'MD' };
    await el.whenSettled();
    expect(tabs()).toEqual(['MD', 'HTML', 'JSON']);
  });

  it('status counts are raw numbers: shown formatted for the page locale, a translateCallback gets the number', async () => {
    const el = await mount('km-editor', { attrs: { value: Array(1234).fill('word').join(' '), statusbar: 'bottom' } });
    const reg = (window as any).components;
    const text = (id: string) => status(el, id).textContent!.replace(/\s/g, ' '); // cs groups with a no-break space
    reg.locale = { locale: 'en-US' };
    expect(text('words')).toBe('Words: 1,234');
    expect(text('chars')).toBe('Chars: 6,169');
    reg.locale = { locale: 'cs' };
    expect(text('words')).toBe('Words: 1 234');
    const seen: unknown[] = [];
    reg.locale = { locale: 'cs', translateCallback: ({ key, params }: { key: string; params: { ctx: { count: number } } }) => {
      if (key === 'km-editor.labels.words') seen.push(params.ctx.count);
      return null;
    } };
    expect(text('words')).toBe('Words: 1 234');
    expect(seen.at(-1)).toBe(1234);
  });

  it('the `locale` input formats the status counts (beats the page locale), live; unset / auto follow the page', async () => {
    const reg = (window as any).components;
    reg.locale = { locale: 'en-US' };
    const el = await mount('km-editor', { attrs: { value: Array(1234).fill('word').join(' '), statusbar: 'bottom', locale: 'de' } });
    const text = (id: string) => status(el, id).textContent!.replace(/\s/g, ' ');
    expect(el.locale).toBe('de');
    expect(text('words')).toBe('Words: 1.234');
    const seen: unknown[] = [];
    el.translateCallback = ({ locale }) => { seen.push(locale); return null; };
    await el.whenSettled();
    expect(seen.at(-1)).toBe('de');
    el.locale = 'cs';
    await el.whenSettled();
    expect(text('words')).toBe('Words: 1 234');
    el.removeAttribute('locale');
    await el.whenSettled();
    expect(el.locale).toBeNull();
    expect(text('words')).toBe('Words: 1,234'); // unset → window.components.locale.locale
    el.setAttribute('locale', 'auto');
    await el.whenSettled();
    expect(text('words')).toBe('Words: 1,234'); // 'auto' = unset (core resolveLocale)
  });

  it('EditorEngine `locale` option: same default as the element (null), formats {ctx.count} standalone, read live', () => {
    const reg = (window as any).components;
    reg.locale = { locale: 'en-US' };
    const bare = new EditorEngine(document.createElement('div'));
    expect(bare.getOptions().locale).toBeNull();
    expect(bare.label('labels.words', { ctx: { count: 1234 } })).toBe('Words: 1,234');
    bare.destroy();
    const engine = new EditorEngine(document.createElement('div'), { locale: 'de' });
    expect(engine.getOptions().locale).toBe('de');
    expect(engine.label('labels.words', { ctx: { count: 1234 } })).toBe('Words: 1.234');
    engine.setOptions({ locale: null });
    expect(engine.label('labels.words', { ctx: { count: 1234 } })).toBe('Words: 1,234');
    engine.destroy();
  });

  it('rejects a non-string value (warns, keeps the previous labels)', async () => {
    const el = await mount('km-editor', { attrs: { value: 'x' } });
    el.labels = { 'ariaLabels.bold': 'B!' };
    const log = captureConsole(['warn']);
    el.labels = { 'ariaLabels.bold': 3 } as never;
    expect(log.lines('warn')).toEqual([expect.stringContaining('rejected invalid value for property "labels"')]);
    expect(el.labels).toEqual({ 'ariaLabels.bold': 'B!' });
  });
});
