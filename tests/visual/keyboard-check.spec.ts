import { expect, test } from '@playwright/test';
import { injectAxe } from 'axe-playwright';
import {
  checkKeyboard,
  waitUntilSettled,
} from '../../.storybook/keyboard-check/keyboard-check';
import { POPUP_MARK } from '../../.storybook/keyboard-check/page-helpers';

/**
 * Tests for the keyboard check that runs on every story (`pnpm
 * test:storybook`). Each page has one problem, or a pattern that must pass.
 */

const RING = 'button:focus-visible{outline:2px solid blue}';
const BARE = '*{outline:none}';

/** A button that opens a popup, with the parts of its behavior switchable. */
const popup = ({
  role = 'menu',
  body = '<button role="menuitem">Edit</button>',
  onOpen = 'item.focus()',
  onEscape = 'close(); trigger.focus()',
} = {}) => `
  <style>${RING}</style>
  <button id="trigger" aria-haspopup="${role}" aria-expanded="false">Actions</button>
  <div id="popup" role="${role}" aria-label="Actions" hidden>${body}</div>
  <script>
    const trigger = document.getElementById('trigger');
    const popup = document.getElementById('popup');
    const item = popup.firstElementChild;
    // Menus render at the end of the page, outside the story.
    document.addEventListener('DOMContentLoaded', () => document.body.append(popup));
    const show = (open) => {
      popup.hidden = !open;
      trigger.setAttribute('aria-expanded', open);
    };
    const close = () => show(false);
    trigger.addEventListener('click', () => { show(true); ${onOpen}; });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !popup.hidden) { ${onEscape}; }
    });
  </script>`;

const cases: { name: string; html: string; rules: string[] }[] = [
  {
    name: 'accepts buttons, links and plain text that Tab skips',
    html: `<style>${RING}</style><p>Plain text</p><a href="#x">Link</a><button>Save</button>`,
    rules: [],
  },
  {
    name: 'accepts a focus ring drawn by a parent or a sibling',
    html: `<style>${BARE} label:focus-within{box-shadow:0 0 0 2px blue} input:focus-visible+span{box-shadow:0 0 0 2px blue}</style>
      <label><input type="checkbox"> Active</label>
      <div><input type="radio" aria-label="Yes"><span>Yes</span></div>`,
    rules: [],
  },
  {
    name: 'accepts the text cursor as visible focus in a text field',
    html: `<style>${BARE}</style><input aria-label="Name"><textarea aria-label="Notes"></textarea>`,
    rules: [],
  },
  {
    name: 'accepts the inner stops of a date field',
    html: `<input type="datetime-local" aria-label="Start"><button>Save</button>`,
    rules: [],
  },
  {
    name: 'finds a control with no visible focus',
    html: `<style>${BARE}</style><button>Save</button>`,
    rules: ['focus-hidden'],
  },
  {
    name: 'finds a ring that is transparent',
    html: `<style>button:focus{outline:2px solid transparent;box-shadow:0 0 #0000,0 0 0 0 blue}</style><button>Save</button>`,
    rules: ['focus-hidden'],
  },
  {
    name: 'finds a Tab stop with no name',
    html: `<style>${RING}</style><button><svg width="10" height="10"></svg></button>`,
    rules: ['tab-unnamed'],
  },
  {
    name: 'finds focus lost to the page',
    html: `<style>${RING}</style><div><button onfocus="setTimeout(() => this.remove())">Remove</button></div><button>Next</button>`,
    rules: ['tab-lost'],
  },
  {
    name: 'finds a control that keeps Tab',
    html: `<style>${RING}</style><button onkeydown="if (event.key === 'Tab') event.preventDefault()">Stuck</button><button>Next</button>`,
    rules: ['tab-trap'],
  },
  {
    name: 'accepts a control that lets Tab through after Escape',
    html: `<style>${RING}</style><button onkeydown="if (event.key === 'Escape') this.free = true; if (event.key === 'Tab' && !this.free) event.preventDefault()">Editor</button><button>Next</button>`,
    rules: [],
  },
  {
    name: 'finds Tab going round outside a modal',
    html: `<style>${RING}</style><button id="a">One</button><button onkeydown="if (event.key === 'Tab') { event.preventDefault(); a.focus(); }">Two</button>`,
    rules: ['tab-trap'],
  },
  {
    name: 'accepts Tab going round inside an open modal',
    html: `<style>${RING}</style><div role="dialog" aria-modal="true" aria-label="Edit"><button id="a">One</button><button onkeydown="if (event.key === 'Tab') { event.preventDefault(); a.focus(); }">Two</button></div><script>a.focus()</script>`,
    rules: [],
  },
  {
    name: 'accepts Tab staying on the only control in a modal',
    html: `<style>${RING}</style><div role="dialog" aria-modal="true" aria-label="Edit"><button id="a" onkeydown="if (event.key === 'Tab') event.preventDefault()">One</button><button disabled>Two</button></div><script>a.focus()</script>`,
    rules: [],
  },
  {
    name: 'finds a control that keeps Tab inside a modal',
    html: `<style>${RING}</style><div role="dialog" aria-modal="true" aria-label="Edit"><button id="a" onkeydown="if (event.key === 'Tab') event.preventDefault()">One</button><button>Two</button></div><script>a.focus()</script>`,
    rules: ['tab-trap'],
  },
  {
    name: 'finds a problem in a button that shows only on focus',
    html: popup({ onOpen: '' }).replace(
      '</style>',
      '#trigger:not(:focus){opacity:0}</style>'
    ),
    rules: ['popup-focus'],
  },
  { name: 'accepts a working menu', html: popup(), rules: [] },
  {
    name: 'accepts a listbox that keeps focus on its button',
    html: popup({
      role: 'listbox',
      body: '<div id="one" role="option" aria-selected="true">One</div>',
      onOpen: "trigger.setAttribute('aria-activedescendant', 'one')",
    }),
    rules: [],
  },
  {
    name: 'finds a menu that leaves focus on its button',
    html: popup({ onOpen: '' }),
    rules: ['popup-focus'],
  },
  {
    name: 'finds a menu that Escape doesn’t close',
    html: popup({ onEscape: '' }),
    rules: ['popup-escape'],
  },
  {
    name: 'finds a menu that loses focus when it closes',
    html: popup({ onEscape: 'item.blur(); close()' }),
    rules: ['popup-return'],
  },
  {
    name: 'finds a popup that only a click opens',
    html: popup()
      .replace(
        '<button id="trigger"',
        '<div role="button" tabindex="0" id="trigger"'
      )
      .replace('Actions</button>', 'Actions</div>'),
    rules: ['popup-enter'],
  },
  {
    name: 'finds axe problems in an open menu',
    html: popup({
      body: '<button role="menuitem"><svg width="10" height="10"></svg></button>',
    }),
    rules: ['popup-axe'],
  },
  {
    name: 'finds a menu that only says it closed',
    html: popup({
      onEscape: "trigger.setAttribute('aria-expanded', false); trigger.focus()",
    }),
    rules: ['popup-escape'],
  },
  {
    name: 'finds a menu that puts focus on another control',
    html:
      popup({ onOpen: 'other.focus()' }) + '<button id="other">Other</button>',
    rules: ['popup-focus'],
  },
  {
    name: 'accepts focus on a new control in a popup with no role',
    html: popup().replace('id="popup" role="menu"', 'id="popup"'),
    rules: [],
  },
  {
    name: 'finds a menu that gives focus to an unrelated search field',
    html:
      popup({ onEscape: 'close(); search.focus()' }) +
      '<input id="search" aria-label="Search">',
    rules: ['popup-return'],
  },
  {
    name: 'accepts a toolbar menu that gives focus back to its editor',
    html:
      '<div>' +
      popup({ onEscape: 'close(); text.focus()' }) +
      '<div id="text" contenteditable role="textbox" aria-label="Notes">Hi</div></div>',
    rules: [],
  },
  {
    name: 'finds a menu that gives focus to an unrelated text area',
    html: `<div>${popup({ onEscape: 'close(); notes.focus()' })}</div><div><textarea id="notes" aria-label="Notes"></textarea></div>`,
    rules: ['popup-return'],
  },
  {
    name: 'finds a popup button that can’t take focus',
    html: '<div role="button" aria-haspopup="menu">Actions</div>',
    rules: ['popup-enter'],
  },
  {
    name: 'finds a text editor whose only name is its own text',
    html: '<div contenteditable role="textbox">Typed text</div>',
    rules: ['tab-unnamed'],
  },
  {
    name: 'finds a second menu that has a different name',
    html: `${popup()}<button aria-haspopup="menu" aria-expanded="false" onclick="this.setAttribute('aria-expanded', true); more.hidden = false">More</button><div id="more" role="menu" aria-label="More" hidden><button role="menuitem">Edit</button></div>`,
    rules: ['popup-focus', 'popup-escape'],
  },
  {
    name: 'checks the control after one that Escape frees',
    html: `<style>button:first-of-type:focus{outline:2px solid blue} #next{outline:none}</style><button onkeydown="if (event.key === 'Escape') this.free = true; if (event.key === 'Tab' && !this.free) event.preventDefault()">Editor</button><button id="next">Next</button>`,
    rules: ['focus-hidden'],
  },
];

for (const { name, html, rules } of cases)
  test(name, async ({ page }) => {
    await page.setContent(
      `<!doctype html><html lang="en"><title>Story</title><body><div id="storybook-root">${html}</div></body></html>`
    );
    await injectAxe(page);
    const { findings } = await checkKeyboard(page, { axe: true });
    expect(findings.map(({ rule }) => rule)).toEqual(rules);
  });

test('checks a popup that is replaced while it loads', async ({ page }) => {
  await page.setContent(
    `<!doctype html><html lang="en"><title>Story</title><body><div id="storybook-root">${popup(
      {
        body: '<button role="menuitem"><svg width="10" height="10"></svg></button>',
        onEscape:
          "document.querySelector('[role=menu]').remove(); trigger.setAttribute('aria-expanded', false); trigger.focus()",
      }
    )}</div></body></html>`
  );
  await injectAxe(page);

  // Replace the popup right after the step that marks it, as a slow machine can.
  const evaluate = page.evaluate.bind(page) as (
    ...args: unknown[]
  ) => Promise<unknown>;
  page.evaluate = (async (...args: unknown[]) => {
    const result = await evaluate(...args);
    await evaluate((mark: string) => {
      const marked = document.querySelector(`[${mark}]`);
      if (!marked) return;
      const loaded = marked.cloneNode(true) as HTMLElement;
      loaded.removeAttribute(mark);
      marked.replaceWith(loaded);
      loaded.querySelector('button')?.focus();
    }, POPUP_MARK);
    return result;
  }) as typeof page.evaluate;

  const { findings } = await checkKeyboard(page, { axe: true });
  expect(findings.map(({ rule }) => rule)).toEqual(['popup-axe']);
});

test('checks a button repeated on every row once', async ({ page }) => {
  const row = (file: string) =>
    `<li><button aria-haspopup="menu" aria-expanded="false" aria-label="Actions for ${file}" onclick="this.setAttribute('aria-expanded', this.ariaExpanded !== 'true')">…</button></li>`;
  await page.setContent(
    `<div id="storybook-root"><ul>${row('a.pdf')}${row('b.pdf')}</ul></div>`
  );
  const { findings } = await checkKeyboard(page, { axe: false });
  expect(findings.map(({ stableLabel }) => stableLabel)).toEqual([
    'Actions for …',
    'Actions for …',
  ]);
  expect(findings.map(({ rule }) => rule)).toEqual([
    'popup-focus',
    'popup-escape',
  ]);
});

test('says when a story has too many Tab stops to check them all', async ({
  page,
}) => {
  await page.setContent(
    `<div id="storybook-root">${'<button>Save</button>'.repeat(260)}</div>`
  );
  const { findings, skipped } = await checkKeyboard(page, { axe: false });
  expect(findings).toEqual([]);
  expect(skipped).toEqual(['Tab stops after the first 250']);
});

test('waits for a component that replaces its controls while it loads', async ({
  page,
}) => {
  await page.setContent(`<div id="storybook-root"><button>Undo</button></div>
    <script>
      let redraws = 0;
      const timer = setInterval(() => {
        document.getElementById('storybook-root').innerHTML = '<button>Undo</button>';
        if (++redraws === 5) clearInterval(timer);
      }, 150);
    </script>`);
  await waitUntilSettled(page);
  expect(await page.evaluate('redraws')).toBe(5);
});

test('stops waiting for a story that never stops changing', async ({
  page,
}) => {
  await page.setContent(`<p id="clock"></p>
    <script>setInterval(() => { clock.textContent = Date.now(); }, 50);</script>`);
  const start = Date.now();
  await waitUntilSettled(page);
  expect(Date.now() - start).toBeLessThan(5000);
});
