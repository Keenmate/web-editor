/**
 * HTML serialization — lossless round-trip via ProseMirror's DOM (de)serializer.
 */
import { DOMParser, DOMSerializer } from 'prosemirror-model';
import type { Node as PMNode, Schema } from 'prosemirror-model';

export function docToHTML(doc: PMNode, schema: Schema): string {
  const fragment = DOMSerializer.fromSchema(schema).serializeFragment(doc.content, { document });
  const container = document.createElement('div');
  container.appendChild(fragment);
  return container.innerHTML;
}

/**
 * Parse an HTML string into a document. The markup is parsed into an INERT document
 * (`document.implementation.createHTMLDocument`, no browsing context) — never into an
 * element of the live page, which would load `<img>` / run `onerror` handlers of stored
 * content before the schema strips them (stored XSS on `value` / `setValue()` / `setHTML()`).
 */
export function htmlToDoc(html: string, schema: Schema): PMNode {
  const inert = document.implementation.createHTMLDocument('');
  inert.body.innerHTML = html;
  return DOMParser.fromSchema(schema).parse(inert.body);
}
