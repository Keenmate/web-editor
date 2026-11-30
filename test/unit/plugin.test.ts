/**
 * Phase 5 plugin-system tests — dependency ordering, the serializer contract,
 * custom plugins, a trimmed plugin set, and default-plugin parity. Runs against a
 * raw engine in happy-dom (light DOM, so no shadow-selection quirks).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, mount, onCleanup, resetPageState } from '@keenmate/web-components-core/testing';
import { toggleMark } from 'prosemirror-commands';
import { EditorEngine } from '../../src/engine/editor-engine';
import { definePlugin, orderPlugins } from '../../src/engine/plugin';

afterEach(() => {
  cleanup();
  resetPageState();
});

describe('orderPlugins', () => {
  it('orders dependencies before dependents (stable)', () => {
    const a = definePlugin({ name: 'a' });
    const b = definePlugin({ name: 'b', dependencies: ['a'] });
    expect(orderPlugins([b, a]).map((p) => p.name)).toEqual(['a', 'b']);
  });

  it('throws on a missing dependency', () => {
    expect(() => orderPlugins([definePlugin({ name: 'x', dependencies: ['nope'] })])).toThrow(
      /missing plugin "nope"/
    );
  });

  it('throws on a dependency cycle', () => {
    const c1 = definePlugin({ name: 'c1', dependencies: ['c2'] });
    const c2 = definePlugin({ name: 'c2', dependencies: ['c1'] });
    expect(() => orderPlugins([c1, c2])).toThrow(/cycle/i);
  });
});

describe('serializer contract', () => {
  it('throws when a plugin adds a node without a Markdown serializer', async () => {
    const bad = definePlugin({
      name: 'bad',
      nodes: {
        widget: { group: 'block', content: 'inline*', toDOM: () => ['div', 0], parseDOM: [{ tag: 'div.widget' }] },
      },
      // no markdown.nodes.widget → contract violation
    });
    const host = await mount('div');
    expect(() => new EditorEngine(host, { plugins: [bad] })).toThrow(
      /Serializer contract: node "widget"/
    );
  });

  it('throws when a plugin adds a mark without a Markdown serializer', async () => {
    const bad = definePlugin({
      name: 'badmark',
      marks: { glow: { toDOM: () => ['span', 0], parseDOM: [{ tag: 'span.glow' }] } },
    });
    const host = await mount('div');
    expect(() => new EditorEngine(host, { plugins: [bad] })).toThrow(
      /Serializer contract: mark "glow"/
    );
  });
});

describe('custom plugin', () => {
  const strike = definePlugin({
    name: 'strike',
    marks: { strike: { parseDOM: [{ tag: 's' }, { tag: 'del' }], toDOM: () => ['s', 0] } },
    markdown: { marks: { strike: { open: '~~', close: '~~', mixable: true } } },
    commands: ({ schema }) => [{ id: 'strike', run: toggleMark(schema.marks.strike) }],
    toolbarGroups: [{ id: 'strike', items: [{ action: 'strike', text: 'Strikethrough', icon: 'S' }] }],
  });

  it('merges schema, command, group, and Markdown serializer', async () => {
    const engine = new EditorEngine(await mount('div'), { plugins: [strike] });
    onCleanup(() => engine.destroy());
    expect(engine.schema.marks.strike).toBeTruthy();
    expect(engine.commands.has('strike')).toBe(true);
    expect(engine.toolbarGroups.some((g) => g.id === 'strike')).toBe(true);
    expect(engine.toolbarItems.some((i) => typeof i === 'object' && 'action' in i && i.action === 'strike')).toBe(true);

    engine.setHTML('<p><s>gone</s></p>');
    expect(engine.getMarkdown()).toContain('~~gone~~');
  });
});

describe('trimmed plugin set', () => {
  it('drops feature schema + items when no plugins are given', async () => {
    const engine = new EditorEngine(await mount('div'), { plugins: [] });
    onCleanup(() => engine.destroy());
    expect(engine.schema.marks.link).toBeUndefined();
    expect(engine.schema.nodes.image).toBeUndefined();
    expect(engine.schema.nodes.table).toBeUndefined();
    // Core survives.
    expect(engine.commands.has('bold')).toBe(true);
    expect(engine.schema.nodes.code_block).toBeTruthy();
    // Feature toolbar items are gone; core + history remain.
    const ids = engine.toolbarItems
      .map((i: any) => (typeof i === 'string' ? i : i.action))
      .filter(Boolean);
    expect(ids).not.toContain('insert-link');
    expect(ids).not.toContain('insert-table');
    expect(ids).toContain('bold');
    expect(ids).toContain('undo');
  });
});

describe('status item override / remove (by id)', () => {
  it('a matching id replaces a core item in place', async () => {
    const p = definePlugin({ name: 'ovr', statusItems: [{ id: 'words', render: () => 'W!' }] });
    const engine = new EditorEngine(await mount('div'), { plugins: [p] });
    onCleanup(() => engine.destroy());
    const words = engine.statusItems.filter((i) => i.id === 'words');
    expect(words.length).toBe(1); // not duplicated
    expect(words[0].render(engine.createContext({ state: engine.view.state }))).toBe('W!'); // plugin's render wins
    const ids = engine.statusItems.map((i) => i.id);
    expect(ids.indexOf('words')).toBeLessThan(ids.indexOf('chars')); // original slot kept
  });

  it('removeStatusItems drops a core item', async () => {
    const p = definePlugin({ name: 'rm', removeStatusItems: ['chars'] });
    const engine = new EditorEngine(await mount('div'), { plugins: [p] });
    onCleanup(() => engine.destroy());
    expect(engine.statusItems.some((i) => i.id === 'chars')).toBe(false);
    expect(engine.statusItems.some((i) => i.id === 'words')).toBe(true);
  });

  it('later plugin wins on an id conflict', async () => {
    const a = definePlugin({ name: 'a', statusItems: [{ id: 'x', render: () => 'A' }] });
    const b = definePlugin({ name: 'b', statusItems: [{ id: 'x', render: () => 'B' }] });
    const engine = new EditorEngine(await mount('div'), { plugins: [a, b] });
    onCleanup(() => engine.destroy());
    const x = engine.statusItems.filter((i) => i.id === 'x');
    expect(x.length).toBe(1);
    expect(x[0].render(engine.createContext({ state: engine.view.state }))).toBe('B');
  });
});

describe('default plugins', () => {
  it('reproduce the full editor (link/image/table + round-trip)', async () => {
    const engine = new EditorEngine(await mount('div'), {
      markdown: '[x](https://e.com) and ![a](img.png)',
    });
    onCleanup(() => engine.destroy());
    expect(engine.schema.marks.link).toBeTruthy();
    expect(engine.schema.nodes.image).toBeTruthy();
    expect(engine.schema.nodes.table).toBeTruthy();

    const md = engine.getMarkdown();
    expect(md).toContain('[x](https://e.com)');
    expect(md).toContain('![a](img.png)');

    // Assembled toolbar includes the plugins' items, in order.
    const ids = engine.toolbarItems
      .map((i: any) => (typeof i === 'string' ? i : i.action))
      .filter(Boolean);
    expect(ids).toEqual(
      expect.arrayContaining(['bold', 'insert-link', 'insert-image', 'insert-table', 'undo'])
    );
  });
});
