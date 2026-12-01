/**
 * ProseMirror keymaps that follow core's OS answer (`getEnvironment().isApple` — detection or the page's
 * `window.components.os`), not ProseMirror's own `navigator.platform` check. `prosemirror-keymap` and
 * `prosemirror-commands` decide `Mod-` and the base keymap once, at import, with no option to override; so `Mod-` is
 * resolved here (`Meta-` on Apple, `Ctrl-` elsewhere) before `keymap()` sees it, and the base keymap is
 * `macBaseKeymap` / `pcBaseKeymap` by the same answer. A key and its label (`formatShortcut`, core) never disagree.
 * Read when the editor builds its state — set `window.components.os` before the editor loads.
 */
import { keymap } from 'prosemirror-keymap';
import { macBaseKeymap, pcBaseKeymap } from 'prosemirror-commands';
import type { Plugin } from 'prosemirror-state';
import { getEnvironment } from '@keenmate/web-components-core';

/** `'Mod-Shift-z'` → `'Meta-Shift-z'` (Apple) / `'Ctrl-Shift-z'`; other keys unchanged. */
export function resolveModKey(key: string, isApple: boolean = getEnvironment().isApple): string {
  const parts = key.split(/-(?!$)/); // ProseMirror's split: a trailing '-' is the key itself ('Mod--')
  return parts.map((part, i) => (i < parts.length - 1 && /^mod$/i.test(part) ? (isApple ? 'Meta' : 'Ctrl') : part)).join('-');
}

/** `keymap(bindings)` with every `Mod-` resolved by core's OS answer. */
export function platformKeymap<T>(bindings: Readonly<Record<string, T>>): Plugin {
  const isApple = getEnvironment().isApple;
  const resolved: Record<string, T> = {};
  for (const [key, command] of Object.entries(bindings)) resolved[resolveModKey(key, isApple)] = command;
  return keymap(resolved as Parameters<typeof keymap>[0]);
}

/** ProseMirror's base keymap (`macBaseKeymap` on Apple — the emacs Ctrl-a / Ctrl-e / … keys — else `pcBaseKeymap`). */
export function platformBaseKeymap(): Plugin {
  return platformKeymap(getEnvironment().isApple ? macBaseKeymap : pcBaseKeymap);
}
