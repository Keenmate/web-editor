import { describe, it, expect } from 'vitest';
import { Schema } from 'prosemirror-model';
import { schema } from '../../src/schema';
import { createEditorState, createDefaultDoc } from '../../src/editor';

describe('schema', () => {
  it('is a ProseMirror schema', () => {
    expect(schema).toBeInstanceOf(Schema);
  });

  it('defines the core block nodes', () => {
    for (const name of ['doc', 'paragraph', 'heading', 'code_block', 'table', 'image']) {
      expect(schema.nodes[name], name).toBeTruthy();
    }
  });

  it('defines the core marks', () => {
    for (const name of ['bold', 'italic', 'underline', 'link', 'code']) {
      expect(schema.marks[name], name).toBeTruthy();
    }
  });
});

describe('editor state', () => {
  it('builds a default document', () => {
    const doc = createDefaultDoc();
    expect(doc.type.name).toBe('doc');
    expect(doc.childCount).toBeGreaterThan(0);
  });

  it('creates a state with the core plugin stack', () => {
    const state = createEditorState();
    expect(state.doc.type.name).toBe('doc');
    expect(state.plugins.length).toBeGreaterThan(0);
  });
});

import { isSafeLinkHref } from '../../src/schema';

describe('isSafeLinkHref (F3 link protocol allow-list)', () => {
  it.each(['https://a.test/', 'http://a.test', 'HTTPS://A.TEST', 'mailto:a@b.test', 'tel:+420123', '/path', 'page.html', './a:b', '../x', '#top', '?q=1', '//cdn.test/x'])(
    'allows %s',
    (href) => expect(isSafeLinkHref(href)).toBe(true),
  );
  it.each(['javascript:alert(1)', 'JavaScript:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)', 'java\nscript:x', 'data:text/html,<b>', 'vbscript:x', 'file:///etc/passwd', '', '   ', null, undefined, 42])(
    'refuses %s',
    (href) => expect(isSafeLinkHref(href)).toBe(false),
  );
});
