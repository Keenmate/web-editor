/**
 * Document schema — the grammar of the editor.
 *
 * The specs are grouped into the CORE set (`coreNodes` / `coreMarks` — always
 * present) and the FEATURE specs (`imageNodeSpec`, `tableNodeSpecs`,
 * `linkMarkSpec`) that the first-party plugins (Phase 5) contribute. `buildSchema`
 * assembles a schema from the core set plus whatever a plugin set adds — the seam
 * the engine grows its schema through.
 *
 * `baseNodes` / `baseMarks` / `schema` remain the FULL set (core + the default
 * features) for back-compat and standalone use; the default plugin set reproduces
 * exactly this schema.
 */
import { Schema } from 'prosemirror-model';
import type { NodeSpec, MarkSpec } from 'prosemirror-model';
import { tableNodes } from 'prosemirror-tables';

// ── Core nodes ──────────────────────────────────────────────────────────────
export const coreNodes: Record<string, NodeSpec> = {
  doc: {
    content: 'block+',
  },

  paragraph: {
    content: 'inline*',
    group: 'block',
    parseDOM: [{ tag: 'p' }],
    toDOM() {
      return ['p', 0];
    },
  },

  heading: {
    attrs: { level: { default: 1 } },
    content: 'inline*',
    group: 'block',
    defining: true,
    parseDOM: [
      { tag: 'h1', attrs: { level: 1 } },
      { tag: 'h2', attrs: { level: 2 } },
      { tag: 'h3', attrs: { level: 3 } },
    ],
    toDOM(node) {
      return ['h' + node.attrs.level, 0];
    },
  },

  bullet_list: {
    content: 'list_item+',
    group: 'block',
    parseDOM: [{ tag: 'ul' }],
    toDOM() {
      return ['ul', 0];
    },
  },

  ordered_list: {
    content: 'list_item+',
    group: 'block',
    attrs: { order: { default: 1 } },
    parseDOM: [{ tag: 'ol', getAttrs: (dom) => ({ order: dom.getAttribute('start') || 1 }) }],
    toDOM(node) {
      return node.attrs.order === 1 ? ['ol', 0] : ['ol', { start: node.attrs.order }, 0];
    },
  },

  list_item: {
    content: 'paragraph block*',
    parseDOM: [{ tag: 'li' }],
    toDOM() {
      return ['li', 0];
    },
    defining: true,
  },

  code_block: {
    content: 'text*',
    marks: '',
    group: 'block',
    code: true,
    defining: true,
    attrs: { language: { default: 'javascript' } },
    parseDOM: [
      {
        tag: 'pre',
        preserveWhitespace: 'full',
        getAttrs: (node) => ({
          language:
            node.getAttribute('data-language') ||
            node.querySelector('code')?.className?.match(/language-(\w+)/)?.[1] ||
            'javascript',
        }),
      },
    ],
    toDOM(node) {
      return [
        'pre',
        { 'data-language': node.attrs.language, class: `language-${node.attrs.language}` },
        ['code', { class: `language-${node.attrs.language}` }, 0],
      ];
    },
  },

  hard_break: {
    inline: true,
    group: 'inline',
    selectable: false,
    parseDOM: [{ tag: 'br' }],
    toDOM() {
      return ['br'];
    },
  },

  text: {
    group: 'inline',
  },
};

// ── Feature specs (contributed by the first-party plugins) ───────────────────
export const imageNodeSpec: NodeSpec = {
  inline: true,
  attrs: {
    src: {},
    alt: { default: null },
    title: { default: null },
    width: { default: null },
    height: { default: null },
  },
  group: 'inline',
  draggable: true,
  parseDOM: [
    {
      tag: 'img[src]',
      getAttrs: (dom) => ({
        src: dom.getAttribute('src'),
        alt: dom.getAttribute('alt'),
        title: dom.getAttribute('title'),
        width: dom.getAttribute('width'),
        height: dom.getAttribute('height'),
      }),
    },
  ],
  toDOM(node) {
    const { src, alt, title, width, height } = node.attrs;
    const attrs: Record<string, any> = { src };
    if (alt) attrs.alt = alt;
    if (title) attrs.title = title;
    if (width) attrs.width = width;
    if (height) attrs.height = height;
    return ['img', attrs];
  },
};

/** Table node specs from prosemirror-tables (`table` / `table_row` / `table_cell` / `table_header`). */
export const tableNodeSpecs: Record<string, NodeSpec> = tableNodes({
  tableGroup: 'block',
  cellContent: 'block+',
  cellAttributes: {
    background: {
      default: null,
      getFromDOM: (dom) => dom.style.backgroundColor || null,
      setDOMAttr: (value, attrs) => {
        if (value) attrs.style = (attrs.style || '') + `background-color: ${value};`;
      },
    },
  },
});

// ── Core marks ────────────────────────────────────────────────────────────
export const coreMarks: Record<string, MarkSpec> = {
  bold: {
    parseDOM: [{ tag: 'strong' }, { tag: 'b' }, { style: 'font-weight=bold' }],
    toDOM() {
      return ['strong', 0];
    },
  },

  italic: {
    parseDOM: [{ tag: 'em' }, { tag: 'i' }, { style: 'font-style=italic' }],
    toDOM() {
      return ['em', 0];
    },
  },

  underline: {
    parseDOM: [{ tag: 'u' }, { style: 'text-decoration=underline' }],
    toDOM() {
      return ['u', 0];
    },
  },

  code: {
    parseDOM: [{ tag: 'code' }],
    toDOM() {
      return ['code', 0];
    },
  },
};

/** Link schemes a link may use; anything else (`javascript:`, `data:`, `vbscript:`, …) is refused. */
const SAFE_LINK_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);

/**
 * Is `href` a link the editor keeps: `http(s):`, `mailto:`, `tel:`, a relative URL or a `#fragment`.
 * Normalised the way the browser's URL parser does before the scheme check (leading C0 controls /
 * spaces trimmed, tabs / newlines removed anywhere), so `" java\tscript:…"` is refused too.
 */
export function isSafeLinkHref(href: unknown): href is string {
  if (typeof href !== 'string') return false;
  const normalized = href.replace(/^[\u0000-\u0020]+/, '').replace(/[\t\n\r]/g, '');
  if (!normalized) return false;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(normalized);
  return !scheme || SAFE_LINK_SCHEMES.has(scheme[1].toLowerCase());
}

export const linkMarkSpec: MarkSpec = {
  attrs: { href: {}, title: { default: null } },
  inclusive: false,
  parseDOM: [
    {
      tag: 'a[href]',
      // An unsafe href (`javascript:` …) is not a link: the text stays, the mark is dropped.
      getAttrs: (dom) => {
        const href = dom.getAttribute('href');
        return isSafeLinkHref(href) ? { href, title: dom.getAttribute('title') } : false;
      },
    },
  ],
  toDOM(node) {
    // Defence in depth for marks that never went through `parseDOM` (JSON value, a plugin's
    // `mark.create()`): an unsafe href is never rendered, so read-only / preview can't run it on click.
    const href = isSafeLinkHref(node.attrs.href) ? node.attrs.href : null;
    return ['a', { href, title: node.attrs.title }, 0];
  },
};

// ── Full (back-compat) base = core + default features ────────────────────────
export const baseNodes: Record<string, NodeSpec> = {
  ...coreNodes,
  ...tableNodeSpecs,
  image: imageNodeSpec,
};

export const baseMarks: Record<string, MarkSpec> = {
  ...coreMarks,
  link: linkMarkSpec,
};

export interface SchemaExtensions {
  nodes?: Record<string, NodeSpec>;
  marks?: Record<string, MarkSpec>;
}

/** Build a schema from the CORE set plus a plugin set's node/mark specs. */
export function buildSchema(extra: SchemaExtensions = {}): Schema {
  return new Schema({
    nodes: { ...coreNodes, ...(extra.nodes || {}) },
    marks: { ...coreMarks, ...(extra.marks || {}) },
  });
}

/** The full default schema (core + default features). */
export const schema = buildSchema({
  nodes: { ...tableNodeSpecs, image: imageNodeSpec },
  marks: { link: linkMarkSpec },
});
