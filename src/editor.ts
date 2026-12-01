/**
 * Core ProseMirror state assembly — history, table editing, structural keymaps,
 * base keymap, and syntax highlighting.
 *
 * Formatting / history keybindings (Mod-b, Mod-z, …) are NOT bound here; they are
 * owned by the CommandRegistry and injected by `EditorEngine`. This module only
 * handles the structural keys (Enter, Tab) that are not expressed as registry
 * commands. The `EditorEngine` is the sole owner of the EditorView.
 */
import { EditorState, type Plugin } from 'prosemirror-state';
import type { Node as PMNode } from 'prosemirror-model';
import { history } from 'prosemirror-history';
import { platformKeymap, platformBaseKeymap } from './engine/platform-keymap';
import { splitListItem, liftListItem, sinkListItem } from 'prosemirror-schema-list';
import { columnResizing, tableEditing, goToNextCell } from 'prosemirror-tables';

import { schema } from './schema';
import { syntaxHighlightPlugin } from './plugins/syntax-highlight';

export interface CreateEditorStateOptions {
  /** Initial document. Defaults to an empty document (one empty paragraph). */
  doc?: PMNode;
  /** Extra ProseMirror plugins appended after the core set. */
  plugins?: Plugin[];
}

/** A short welcome document — demo content (the editor itself starts empty). */
export function createDefaultDoc(docSchema: typeof schema = schema): PMNode {
  return docSchema.node('doc', null, [
    docSchema.node('paragraph', null, [docSchema.text('Welcome to the Keenmate Web Editor.')]),
    docSchema.node('paragraph', null, [
      docSchema.text(
        'Select text to see the floating toolbar, or use the toolbar above. The output panel shows the live HTML / Markdown / JSON serialization.'
      ),
    ]),
  ]);
}

export function createEditorState(options: CreateEditorStateOptions = {}): EditorState {
  const { doc = schema.topNodeType.createAndFill()!, plugins = [] } = options;

  return EditorState.create({
    doc,
    plugins: [
      history(),

      // Table plugins (before keymap so Tab cell-navigation works).
      columnResizing(),
      tableEditing(),

      // Structural keymap (non-command keys).
      platformKeymap({
        Enter: splitListItem(schema.nodes.list_item),
        Tab: goToNextCell(1),
        'Shift-Tab': goToNextCell(-1),
      }),

      // Fallback Tab handling for lists (when not in a table).
      platformKeymap({
        Tab: sinkListItem(schema.nodes.list_item),
        'Shift-Tab': liftListItem(schema.nodes.list_item),
      }),

      platformBaseKeymap(),

      syntaxHighlightPlugin,

      ...plugins,
    ],
  });
}
