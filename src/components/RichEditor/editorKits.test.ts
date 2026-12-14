import { describe, expect, it } from 'vitest';
import { Schema, type NodeSpec } from 'prosemirror-model';
import { EditorState, TextSelection } from 'prosemirror-state';

import { createEditorKits } from './editorKits';

type ExtensionLike = {
  name?: unknown;
  requires?: unknown;
  getNodeSpec?: () => NodeSpec;
};

/** Mirrors fixShortcodeRoundTrip's walk: the node nests in `requires`. */
function findShortcode(extensions: unknown[]): ExtensionLike | undefined {
  return findNamed(extensions, 'shortcode_inline');
}

function findNamed(
  extensions: unknown[],
  name: string
): ExtensionLike | undefined {
  for (const item of extensions) {
    if (!item || typeof item !== 'object') continue;
    const extension = item as ExtensionLike;
    if (
      extension.name === name &&
      typeof extension.getNodeSpec === 'function'
    ) {
      return extension;
    }
    if (Array.isArray(extension.requires)) {
      const nested = findNamed(extension.requires, name);
      if (nested) return nested;
    }
  }
  return undefined;
}

describe('fixShortcodeRoundTrip', () => {
  // The stock node drops the {{braces}} in toDOM, corrupting merge tags on
  // save (mieweb/ui#695). The kit must ship the fixed spec — this is what
  // reaches npm consumers, unlike a workspace-level package patch.
  it('round-trips {{merge_tokens}} through the DOM spec', async () => {
    const { kits } = await createEditorKits();
    const shortcode = findShortcode(kits[0].getExtensions());
    expect(shortcode).toBeDefined();

    const spec = shortcode!.getNodeSpec!();

    const toDOM = spec.toDOM as (node: {
      attrs: Record<string, unknown>;
    }) => unknown;
    expect(toDOM({ attrs: { content: 'first_name' } })).toEqual([
      'span',
      { class: 'kb-shortcode-inline' },
      '{{first_name}}',
    ]);
    expect(toDOM({ attrs: { content: '' } })).toEqual([
      'span',
      { class: 'kb-shortcode-inline' },
      '',
    ]);

    // Parsing the serialized span strips the braces back off, so the
    // `content` attr stays brace-less (the input rule and the markdown
    // serializer both rely on that).
    const [rule] = spec.parseDOM as Array<{
      tag: string;
      getAttrs: (dom: HTMLElement) => unknown;
    }>;
    expect(rule.tag).toBe('span.kb-shortcode-inline');
    const span = document.createElement('span');
    span.className = 'kb-shortcode-inline';
    span.textContent = '{{first_name}}';
    expect(rule.getAttrs(span)).toEqual({ content: 'first_name' });
  });
});

describe('fixHardBreak', () => {
  // Stock binds Shift+Enter (macOS only) to `exitCode`, a no-op outside a
  // code block, so it never broke a line in a paragraph.
  it('binds Shift+Enter to a line break in a paragraph', async () => {
    const { kits } = await createEditorKits();
    const br = findNamed(kits[0].getExtensions(), 'br') as ExtensionLike & {
      getKeyboardShortcuts: (editor: unknown) => Record<string, string>;
      getCommandFactories: (
        editor: unknown,
        type: unknown
      ) => Record<string, () => (...args: unknown[]) => boolean>;
    };
    expect(br).toBeDefined();
    expect(br.getKeyboardShortcuts({})['Shift-Enter']).toBe('setHardBreak');

    const schema = new Schema({
      nodes: {
        doc: { content: 'paragraph+' },
        paragraph: { content: 'inline*', toDOM: () => ['p', 0] },
        text: { group: 'inline' },
        br: br.getNodeSpec!(),
      },
    });
    const doc = schema.node('doc', null, [
      schema.node('paragraph', null, [schema.text('ab')]),
    ]);
    let state = EditorState.create({
      doc,
      selection: TextSelection.create(doc, 2),
    });
    const editor = { run: { exitCode: () => false } };
    const setHardBreak = br
      .getCommandFactories(editor, schema.nodes.br)
      .setHardBreak();
    const handled = setHardBreak.call(
      undefined,
      state,
      (tr: Parameters<typeof state.apply>[0]) => (state = state.apply(tr))
    );

    expect(handled).toBe(true);
    expect(state.doc.firstChild!.childCount).toBe(3);
    expect(state.doc.firstChild!.child(1).type.name).toBe('br');
  });
});

describe('omitExtensions', () => {
  /** Collect every extension name, descending `requires` like the kit does. */
  function collectNames(
    extensions: unknown[],
    names: Set<string>
  ): Set<string> {
    for (const item of extensions) {
      if (!item || typeof item !== 'object') continue;
      const extension = item as { name?: unknown; requires?: unknown };
      if (typeof extension.name === 'string') names.add(extension.name);
      if (Array.isArray(extension.requires)) {
        collectNames(extension.requires, names);
      }
    }
    return names;
  }

  it('removes nested schema extensions by name', async () => {
    const { kits } = await createEditorKits(undefined, undefined, undefined, [
      'task_list',
      'task_item',
    ]);
    const names = collectNames(kits[0].getExtensions(), new Set());
    // The task nodes nest in ExtensionBasicEditor.requires; their neighbours
    // must survive the walk.
    expect(names.has('task_list')).toBe(false);
    expect(names.has('task_item')).toBe(false);
    expect(names.has('bullet_list')).toBe(true);
    expect(names.has('ordered_list')).toBe(true);

    const stock = collectNames(
      (await createEditorKits()).kits[0].getExtensions(),
      new Set()
    );
    expect(stock.has('task_list')).toBe(true);
  });
});
