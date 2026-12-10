import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReferenceChip } from './ReferenceChip';
import {
  readMentionContent,
  referencesIn,
  type ReferenceTrigger,
} from './references';

const trigger = (kind: string, prefix: string): ReferenceTrigger => ({
  kind,
  char: kind === 'person' ? '@' : '#',
  label: kind,
  search: () => [],
  toHref: (id) => `${prefix}${id}`,
  fromHref: (href) =>
    href.startsWith(prefix) ? href.slice(prefix.length) : null,
});
const triggers = [
  trigger('person', '/people/'),
  trigger('ticket', '/tickets/'),
];

describe('readMentionContent', () => {
  it('matches the rendered names when prose contains HTML character references', () => {
    const text =
      'Ask @Sam&#117;el and @Jos&eacute;. Spell @Jos\\&eacute; literally.';
    const { plainText } = readMentionContent(text, []);
    expect(plainText.trim()).toBe(
      'Ask @Samuel and @José. Spell @Jos&eacute; literally.'
    );
  });

  it('uses the destination for linked identity and finds bare names only in prose', () => {
    const content = [
      'Ask **@Ann Lee** about [@Sam Carter][person] and [Fix @Jane Doe](/tickets/t-12).',
      'See [@Pat Smith](</docs/@Kim Green>) and ![@Ali Bell](/images/1).',
      '',
      '[person]: /people/u-sofia "@Nia Ray"',
      '[unused]: </docs/@Jo Chen>',
    ].join('\n');
    const { references, plainText } = readMentionContent(content, triggers);
    expect(references.map(({ kind, id }) => [kind, id])).toEqual([
      ['person', 'u-sofia'],
      ['ticket', 't-12'],
    ]);
    expect(plainText.match(/@\w+/g)).toEqual(['@Ann']);
    expect(plainText).toContain('@Ann Lee');
  });

  it('keeps names in nested prose, ignoring quoted examples and HTML link contents', () => {
    const content = [
      '- **@Ann** Lee mentioned `@Example` and <a href="/@Hidden">@Hidden</a>.',
      '',
      '| Owner | Other |',
      '| ----- | ----- |',
      '| @Raj | Patel |',
      '',
      '```md',
      '@Quoted',
      '```',
    ].join('\n');
    const { plainText } = readMentionContent(content, triggers);
    expect(plainText.match(/@\w+/g)).toEqual(['@Ann', '@Raj']);
    expect(plainText).toContain('@Ann Lee');
    expect(plainText).not.toContain('@Raj Patel');
  });

  it('recognizes an email handle only when an ordinary option names the full address', () => {
    const ann = { id: 'ann', label: 'Ann Lee', value: 'ann@example.com' };
    const content = [
      'Ask @Ann@example.com.',
      'Copy ann@example.com or @<ann@example.com>.',
      'See [@ann@example.com](mailto:ann@example.com) or `@ann@example.com`.',
      '<a href="/docs">@ann@example.com</a> and <code>@ann@example.com</code>.',
    ].join(' ');
    const { plainText, references } = readMentionContent(content, [], [ann]);
    expect(plainText.match(/ann@example\.com/gi)).toEqual(['Ann@example.com']);
    expect(references).toEqual([]);
    expect(
      readMentionContent(content, [], [{ id: 'ann', label: 'Ann' }]).plainText
    ).not.toMatch(/ann@example\.com/i);
  });

  it('uses the linked identity when a trigger claims a bare email handle', () => {
    const { plainText, references } = readMentionContent(
      'Ask @ann@example.com. Example: <code>@other@example.com</code>.',
      [trigger('person', 'mailto:')],
      [{ id: 'different-ann', label: 'ann@example.com' }]
    );
    expect(plainText).not.toContain('ann@example.com');
    expect(references).toEqual([
      {
        kind: 'person',
        id: 'ann@example.com',
        href: 'mailto:ann@example.com',
        label: 'ann@example.com',
      },
    ]);
  });
});

describe('referencesIn', () => {
  it('reads a hard line break in a label as a space', () => {
    expect(referencesIn('[Ann  \nLee](/people/u-ann)', triggers)).toEqual([
      { kind: 'person', id: 'u-ann', label: 'Ann Lee', href: '/people/u-ann' },
    ]);
  });

  it('reads an HTML line break in a label as a space', () => {
    const label = (text: string) =>
      referencesIn(`[${text}](/people/u-ann)`, triggers)[0].label;
    expect(label('Ann<br>Lee')).toBe('Ann Lee');
    expect(label('Ann<br/>Lee')).toBe('Ann Lee');
    expect(label('Ann<BR />Lee')).toBe('Ann Lee');
  });

  it('keeps an autolink as written, resolving neither references nor escapes', () => {
    const url = (text: string) =>
      referencesIn(text, [trigger('person', 'https://e.com/people/')]).map(
        ({ id, label, href }) => ({ id, label, href })
      );
    expect(url('<https://e.com/people/u&#45;ann>')).toEqual([
      {
        id: 'u&#45;ann',
        label: 'https://e.com/people/u&#45;ann',
        href: 'https://e.com/people/u&#45;ann',
      },
    ]);
    expect(url('<https://e.com/people/u\\&#45;ann>')).toEqual([
      {
        id: 'u\\&#45;ann',
        label: 'https://e.com/people/u\\&#45;ann',
        href: 'https://e.com/people/u\\&#45;ann',
      },
    ]);
    expect(url('see https://e.com/people/u&#45;ann now')[0].id).toBe(
      'u&#45;ann'
    );
  });

  it('decodes character references in a destination, inline or reference-style', () => {
    const ann = {
      kind: 'person',
      id: 'u-ann',
      label: '@Ann',
      href: '/people/u-ann',
    };
    expect(referencesIn('[@Ann](/people/u&#45;ann)', triggers)).toEqual([ann]);
    expect(
      referencesIn('[@Ann][a]\n\n[a]: /people/u&#x2D;ann', triggers)
    ).toEqual([ann]);
    expect(referencesIn('[@Ann](/people/u\\-ann)', triggers)).toEqual([ann]);
  });

  it('skips a link a trigger throws on, instead of throwing', () => {
    const decoding: ReferenceTrigger = {
      ...triggers[0],
      fromHref: (href) =>
        href.startsWith('/people/')
          ? decodeURIComponent(href.slice('/people/'.length))
          : null,
    };
    expect(
      referencesIn('[@Ann](/people/%E0%A4) [@Raj](/people/u-raj)', [decoding])
    ).toEqual([
      { kind: 'person', id: 'u-raj', label: '@Raj', href: '/people/u-raj' },
    ]);
  });

  it('reads the links triggers claim, in order and each once', () => {
    const text =
      'Ask [@Ann Lee](/people/u-ann) about [TH-12: Fix login](/tickets/t-12), ' +
      'then [@Ann Lee](/people/u-ann) again. [Docs](https://example.com)';
    expect(referencesIn(text, triggers)).toEqual([
      { kind: 'person', id: 'u-ann', label: '@Ann Lee', href: '/people/u-ann' },
      {
        kind: 'ticket',
        id: 't-12',
        label: 'TH-12: Fix login',
        href: '/tickets/t-12',
      },
    ]);
  });

  it('skips links quoted in code and images', () => {
    const text =
      '`[@Ann](/people/u-ann)`\n```\n[x](/tickets/t-1)\n```\n![shot](/tickets/t-2)';
    expect(referencesIn(text, triggers)).toEqual([]);
  });

  it('skips links in indented code, multiline code spans and unclosed fences', () => {
    const text =
      'Intro\n\n    [a](/tickets/t-1)\n\n`span\n[b](/tickets/t-2)`\n\n' +
      '![[c](/tickets/t-3)](/img.png)\n\n```\n[d](/tickets/t-4)\n';
    expect(referencesIn(text, triggers)).toEqual([]);
  });

  it('reads links with a title or parentheses in the destination', () => {
    const text = '[@Ann](/people/u-ann "Person") and [TH](/tickets/issue(12))';
    expect(referencesIn(text, triggers)).toEqual([
      { kind: 'person', id: 'u-ann', label: '@Ann', href: '/people/u-ann' },
      {
        kind: 'ticket',
        id: 'issue(12)',
        label: 'TH',
        href: '/tickets/issue(12)',
      },
    ]);
  });

  it('reads links inside lists and tables', () => {
    const text =
      '- [@Ann](/people/u-ann)\n\n| A |\n| - |\n| [TH](/tickets/t-9) |';
    expect(referencesIn(text, triggers).map((r) => r.id)).toEqual([
      'u-ann',
      't-9',
    ]);
  });

  it('reads reference-style links resolved from their definitions', () => {
    const text =
      'Ask [@Ann][ann] about [TH-12]\n\n[ann]: /people/u-ann\n[TH-12]: /tickets/t-12';
    expect(referencesIn(text, triggers)).toEqual([
      { kind: 'person', id: 'u-ann', label: '@Ann', href: '/people/u-ann' },
      { kind: 'ticket', id: 't-12', label: 'TH-12', href: '/tickets/t-12' },
    ]);
  });

  it('unescapes Markdown in the label', () => {
    expect(
      referencesIn('[TH-1: Fix \\[beta\\] form](/tickets/t-1)', triggers)[0]
        .label
    ).toBe('TH-1: Fix [beta] form');
  });

  it('unescapes punctuation and drops emphasis marks in the label', () => {
    expect(
      referencesIn('[TH-1: Fix \\*beta\\* **now**](/tickets/t-1)', triggers)[0]
        .label
    ).toBe('TH-1: Fix *beta* now');
  });

  it('keeps an escaped ampersand in a destination literal, inline or reference-style', () => {
    const ids = (text: string) => referencesIn(text, triggers).map((r) => r.id);
    // `\&` is a literal `&`: no character reference follows it.
    expect(ids('[@Ann](/people/u\\&#45;ann)')).toEqual(['u&#45;ann']);
    expect(ids('[@Ann][a]\n\n[a]: /people/u\\&#45;ann')).toEqual(['u&#45;ann']);
    // An escaped backslash, then a real reference.
    expect(ids('[@Ann](/people/u\\\\&#45;ann)')).toEqual(['u\\-ann']);
    // Unescaped, it decodes as before.
    expect(ids('[@Ann](/people/u&#45;ann)')).toEqual(['u-ann']);
  });

  it('never mistakes U+E000 in the text, literal or encoded, for an escaped ampersand', () => {
    const ids = (text: string) => referencesIn(text, triggers).map((r) => r.id);
    // Encoded U+E000 decodes to itself, not to `&`.
    expect(ids('[Ann](/people/u&#xE000;ann)')).toEqual(['u\uE000ann']);
    expect(
      ids('[Ann](/people/u&#xE000;ann) [Raj](/people/u\\&#45;raj)')
    ).toEqual(['u\uE000ann', 'u&#45;raj']);
    // A literal U+E000 elsewhere doesn't switch masking off for the post.
    expect(ids('\uE000 [Ann](/people/u\\&#45;ann)')).toEqual(['u&#45;ann']);
    expect(ids('[Ann](/people/u\uE000ann) [Raj](/people/u\\&#45;raj)')).toEqual(
      ['u\uE000ann', 'u&#45;raj']
    );
  });

  it('keeps an escaped ampersand literal in a label, and in code as written', () => {
    const label = (text: string) =>
      referencesIn(`[${text}](/people/u-ann)`, triggers)[0].label;
    expect(label('R\\&amp;D')).toBe('R&amp;D');
    expect(label('`R\\&D`')).toBe('R\\&D');
  });

  it('decodes every HTML5 entity name and numeric references by CommonMark rules', () => {
    const label = (text: string) =>
      referencesIn(`[${text}](/people/u-ann)`, triggers)[0].label;
    expect(label('Jos&eacute; &AMP; &NotEqualTilde;')).toBe('José & ≂̸');
    expect(label('x&#128;y &#0; &#x110000;')).toBe('x\uFFFDy \uFFFD \uFFFD');
    // Unknown names, and names without their semicolon, stay as written.
    expect(label('&bogus; Jos&eacute &constructor;')).toBe(
      '&bogus; Jos&eacute &constructor;'
    );
    // Escaped, or in code, a reference is literal text.
    expect(label('\\&eacute; `&eacute;`')).toBe('&eacute; &eacute;');
  });

  it('decodes character references in the label, but not escaped or in code', () => {
    expect(
      referencesIn(
        '[TH-3: R&amp;D &#169; &#x41; &copy; \\&amp; `&amp;`](/tickets/t-3)',
        triggers
      )[0].label
    ).toBe('TH-3: R&D © A © &amp; &amp;');
  });

  it('leaves unknown entity names, including Object built-ins, as written', () => {
    expect(
      referencesIn(
        '[TH-4: &constructor; &toString; &bogus;](/tickets/t-4)',
        triggers
      )[0].label
    ).toBe('TH-4: &constructor; &toString; &bogus;');
  });

  it('drops inline HTML tags from the label, keeping their text', () => {
    expect(
      referencesIn('[<em>@Ann</em> Lee](/people/u-ann)', triggers)[0].label
    ).toBe('@Ann Lee');
  });

  it('keeps code-span contents literal in the label', () => {
    expect(
      referencesIn('[TH-2: Rename `a\\*b`](/tickets/t-2)', triggers)[0].label
    ).toBe('TH-2: Rename a\\*b');
  });
});

describe('ReferenceChip', () => {
  it('is a link named by its label when it has an href', () => {
    render(
      <ReferenceChip label="@Ann Lee" href="/people/u-ann" kind="person" />
    );
    const link = screen.getByRole('link', { name: '@Ann Lee' });
    expect(link).toHaveAttribute('href', '/people/u-ann');
    expect(link).toHaveAttribute('data-reference-kind', 'person');
  });

  it('is plain text without an href', () => {
    render(<ReferenceChip label="TH-12: Fix login" />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('TH-12: Fix login')).toBeInTheDocument();
  });
});
