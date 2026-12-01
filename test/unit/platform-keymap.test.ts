import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, resetPageState } from '@keenmate/web-components-core/testing';
import type { EditorView } from 'prosemirror-view';
import { platformKeymap, resolveModKey } from '../../src/engine/platform-keymap';

afterEach(() => {
  cleanup();
  resetPageState();
});

/** Press `key` with modifiers through a keymap plugin; true = a binding handled it. */
function press(plugin: ReturnType<typeof platformKeymap>, key: string, mods: Partial<KeyboardEventInit> = {}): boolean {
  const view = { state: {}, dispatch: () => {} } as unknown as EditorView;
  const handler = plugin.props.handleKeyDown as (view: EditorView, event: KeyboardEvent) => boolean;
  return handler(view, new KeyboardEvent('keydown', { key, ...mods }));
}

describe('platform keymap (Mod follows core, not ProseMirror)', () => {
  it('resolveModKey: Mod → Meta on Apple, Ctrl elsewhere; other parts and a "-" key untouched', () => {
    expect(resolveModKey('Mod-Shift-z', true)).toBe('Meta-Shift-z');
    expect(resolveModKey('Mod-Shift-z', false)).toBe('Ctrl-Shift-z');
    expect(resolveModKey('mod-b', false)).toBe('Ctrl-b');
    expect(resolveModKey('Mod--', true)).toBe('Meta--');
    expect(resolveModKey('Shift-Enter', true)).toBe('Shift-Enter');
  });

  it("window.components.os decides which modifier runs a Mod binding", () => {
    const run = vi.fn(() => true);
    window.components!.os = 'macos';
    const mac = platformKeymap({ 'Mod-b': run });
    expect(press(mac, 'b', { metaKey: true })).toBe(true);
    expect(press(mac, 'b', { ctrlKey: true })).toBe(false);

    window.components!.os = 'windows';
    const pc = platformKeymap({ 'Mod-b': run });
    expect(press(pc, 'b', { ctrlKey: true })).toBe(true);
    expect(press(pc, 'b', { metaKey: true })).toBe(false);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
