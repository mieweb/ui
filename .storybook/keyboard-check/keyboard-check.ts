import { getViolations } from 'axe-playwright';
import {
  installPageHelpers,
  POPUP_MARK,
  type ControlInfo,
  type PopupState,
  type TabStop,
} from './page-helpers.ts';

/** The Playwright page the test runner hands to its hooks. */
export type Page = Parameters<typeof getViolations>[0];

/** What each rule means and how to fix it. */
export const RULES = {
  'tab-lost':
    'Tab dropped focus to the page. Something with focus was removed or hidden. Move focus to the next sensible control first.',
  'tab-trap':
    'Tab can’t get past this control. Let Tab through, or make Escape then Tab leave it.',
  'tab-unnamed':
    'Tab stops here, but a screen reader has nothing to say. Give it an aria-label or visible text, or remove the tabIndex if it isn’t a control.',
  'focus-hidden':
    'Nothing changes when this has keyboard focus. Add focus-visible:ring-2 focus-visible:ring-ring.',
  'popup-enter':
    'A click opens this popup but Enter doesn’t. Use a real <button>.',
  'popup-focus':
    'Enter opens this popup but focus doesn’t go into it. Use Dropdown, Modal or the usePopoverFocus hook. A listbox may keep focus on its button if it sets aria-activedescendant.',
  'popup-escape':
    'Escape doesn’t close this popup. Use Dropdown, Modal or the useEscapeKey hook.',
  'popup-return':
    'Escape closes this popup but focus doesn’t return to its button. Use Dropdown, Modal or the usePopoverFocus hook.',
  'popup-axe': 'axe found problems in the open popup.',
} as const;

export type Rule = keyof typeof RULES;

export interface Finding extends ControlInfo {
  rule: Rule;
  detail?: string;
}

const MAX_STOPS = 150;
const MAX_POPUPS = 6;
/** How long focus or a popup may take before it counts as a failure. */
const SETTLE_MS = 1000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const readStop = (page: Page): Promise<TabStop> =>
  page.evaluate(() => window.__keyboardCheck!.stop());

/** Presses Tab from the start of the story to the end. */
async function walkWithTab(page: Page): Promise<Finding[]> {
  const findings: Finding[] = [];
  let last: ControlInfo = { control: 'story', isOwnSlot: false, label: '' };
  let repeats = 0;

  await page.evaluate(() => window.__keyboardCheck!.startWalk());
  for (let press = 0; press < MAX_STOPS; press++) {
    await page.keyboard.press('Tab');
    let stop = await readStop(page);
    if (stop.at === 'page') {
      // Components may move focus a moment later.
      await wait(150);
      stop = await readStop(page);
    }
    if (stop.at === 'end') break;
    if (stop.at === 'page') {
      findings.push({ rule: 'tab-lost', ...last });
      break;
    }

    const { control, isOwnSlot, label } = stop;
    last = { control, isOwnSlot, label };
    if (stop.repeated) {
      repeats++;
      if (stop.innerStops === Infinity && repeats > 20) break;
      if (repeats <= stop.innerStops) continue;
      if (stop.aloneInModal) break;
      // Escape is an accepted way out, whether it closes a dialog or gives Tab
      // back.
      await page.keyboard.press('Escape');
      await wait(300);
      await page.keyboard.press('Tab');
      const after = await readStop(page);
      if (after.at === 'control' && !after.repeated) {
        repeats = 0;
        continue;
      }
      if (after.at === 'control') findings.push({ rule: 'tab-trap', ...last });
      break;
    }
    repeats = 0;
    if (stop.revisited) {
      if (!stop.inModal) findings.push({ rule: 'tab-trap', ...last });
      break;
    }
    if (!stop.named) findings.push({ rule: 'tab-unnamed', ...last });
    if (!stop.focusShown) findings.push({ rule: 'focus-hidden', ...last });
  }
  await page.evaluate(() => window.__keyboardCheck!.endWalk());
  return findings;
}

async function popupStateWhen(
  page: Page,
  index: number,
  ready: (state: PopupState) => boolean
): Promise<PopupState> {
  const deadline = Date.now() + SETTLE_MS;
  for (;;) {
    const state = await page.evaluate(
      (i) => window.__keyboardCheck!.popupState(i),
      index
    );
    if (ready(state) || Date.now() > deadline) return state;
    await wait(25);
  }
}

const leftTrigger = ({ focus, hasActiveOption }: PopupState) =>
  hasActiveOption || (focus !== 'trigger' && focus !== 'page');

/** An editor's menu may give focus back to the text instead of its button. */
const isReturned = ({ focus }: PopupState) =>
  focus === 'trigger' || focus === 'text';

const describeFocus = ({ focus }: PopupState) =>
  focus === 'page'
    ? 'Focus was lost to the page.'
    : focus === 'trigger'
      ? 'Focus stayed on the button.'
      : 'Focus went to another control.';

/** Opens each popup button with Enter, checks it, then closes it with Escape. */
async function checkPopups(
  page: Page,
  { axe }: { axe: boolean }
): Promise<Finding[]> {
  const findings: Finding[] = [];
  const triggers = await page.evaluate(() =>
    window.__keyboardCheck!.triggers()
  );

  for (const [index, trigger] of triggers.slice(0, MAX_POPUPS).entries()) {
    const { isListbox, ...info } = trigger;
    const fail = (rule: Rule, detail?: string) =>
      findings.push({ rule, ...info, detail });

    const focused = await page.evaluate(
      (i) => window.__keyboardCheck!.focusTrigger(i),
      index
    );
    if (!focused) continue;
    await page.keyboard.press('Enter');
    let state = await popupStateWhen(page, index, (s) => s.open && leftTrigger(s));
    if (!state.open) {
      // The button hid or moved focus itself, so Enter never reached it.
      if (state.focus !== 'trigger') continue;
      await page.evaluate(
        (i) => window.__keyboardCheck!.clickTrigger(i),
        index
      );
      state = await popupStateWhen(page, index, (s) => s.open);
      // Nothing opens it in this story, so there's nothing to check.
      if (!state.open) continue;
      fail('popup-enter');
    } else {
      if (!leftTrigger(state) && isListbox) {
        await page.keyboard.press('ArrowDown');
        state = await popupStateWhen(page, index, leftTrigger);
      }
      if (!leftTrigger(state)) fail('popup-focus', describeFocus(state));
    }

    if (
      axe &&
      (await page.evaluate(() => window.__keyboardCheck!.markPopup()))
    ) {
      const violations = await getViolations(page, `[${POPUP_MARK}]`);
      if (violations.length)
        fail(
          'popup-axe',
          violations
            .map(({ id, help, nodes }) => `${id} (${help}): ${nodes[0].html}`)
            .join('\n    ')
        );
    }

    await page.keyboard.press('Escape');
    state = await popupStateWhen(
      page,
      index,
      (s) => s.closed && isReturned(s)
    );
    if (!state.closed) {
      fail('popup-escape');
      // The popup now covers the story, so later ones can't be judged.
      break;
    }
    if (!isReturned(state)) fail('popup-return', describeFocus(state));
  }
  return findings;
}

/** Uses the story now on the page with the keyboard and returns what failed. */
export async function checkKeyboard(
  page: Page,
  options: { axe: boolean }
): Promise<Finding[]> {
  await page.evaluate(installPageHelpers, POPUP_MARK);
  try {
    return [
      ...(await walkWithTab(page)),
      ...(await checkPopups(page, options)),
    ];
  } finally {
    await page.evaluate(() => window.__keyboardCheck?.cleanUp());
  }
}

/** Renders the story from scratch, as if it had just been opened. */
export async function renderAgain(page: Page, storyId: string) {
  await page.evaluate(
    (id) =>
      new Promise<void>((resolve) => {
        const { __STORYBOOK_ADDONS_CHANNEL__: channel } =
          window as unknown as {
            __STORYBOOK_ADDONS_CHANNEL__: {
              once(event: string, listener: () => void): void;
              emit(event: string, data: { storyId: string }): void;
            };
          };
        channel.once('storyFinished', () => resolve());
        channel.emit('forceRemount', { storyId: id });
        setTimeout(resolve, 10_000);
      }),
    storyId
  );
}
