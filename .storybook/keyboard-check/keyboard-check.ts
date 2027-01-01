import type { getViolations } from 'axe-playwright';
import {
  installPageHelpers,
  POPUP_MARK,
  type ControlInfo,
  type PopupState,
  type TabStop,
} from './page-helpers.ts';

/** The Playwright page the test runner hands to its hooks. */
export type Page = Parameters<typeof getViolations>[0];

/** The axe that the test runner adds to the page. */
interface Axe {
  run(selector: string): Promise<{
    violations: Awaited<ReturnType<typeof getViolations>>;
  }>;
}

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
    'The keyboard can’t open this popup. Use a real <button>.',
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
  /** For `popup-axe`, the axe rule that failed. */
  axeRule?: string;
  detail?: string;
}

/** What the check found, and anything it had to leave out. */
export interface Result {
  findings: Finding[];
  skipped: string[];
}

const MAX_STOPS = 250;
const MAX_POPUPS = 20;
/** How long focus or a popup may take before it counts as a failure. */
const SETTLE_MS = 1000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const readStop = (page: Page): Promise<TabStop> =>
  page.evaluate(() => window.__keyboardCheck!.stop());

/** Presses Tab from the start of the story to the end. */
async function walkWithTab(page: Page): Promise<Result> {
  const findings: Finding[] = [];
  const skipped: string[] = [];
  let last: ControlInfo = {
    control: 'story',
    isOwnSlot: false,
    label: '',
    stableLabel: '',
  };
  let repeats = 0;

  await page.evaluate(() => window.__keyboardCheck!.startWalk());
  let next: TabStop | undefined;
  for (let press = 0; ; press++) {
    if (press === MAX_STOPS) {
      skipped.push(`Tab stops after the first ${MAX_STOPS}`);
      break;
    }
    if (!next) await page.keyboard.press('Tab');
    let stop: TabStop = next ?? (await readStop(page));
    next = undefined;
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

    const { control, isOwnSlot, label, stableLabel } = stop;
    last = { control, isOwnSlot, label, stableLabel };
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
        next = after;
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
  return { findings, skipped };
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

const isInPopup = ({ focus, hasActiveOption }: PopupState) =>
  focus === 'popup' || (focus === 'trigger' && hasActiveOption);

/** An editor's menu may give focus back to the text instead of its button. */
const isReturned = ({ focus }: PopupState) =>
  focus === 'trigger' || focus === 'editor';

const describeFocus = ({ focus }: PopupState) =>
  focus === 'page'
    ? 'Focus was lost to the page.'
    : focus === 'trigger'
      ? 'Focus stayed on the button.'
      : 'Focus went to another control.';

/**
 * Runs axe on the open popup. It's marked and scanned in one step, because a
 * popup that is still loading can be replaced between two.
 */
const popupViolations = (page: Page) =>
  page.evaluate(async (mark) => {
    if (!(await window.__keyboardCheck!.markPopup())) return [];
    const { axe } = window as unknown as { axe: Axe };
    return (await axe.run(`[${mark}]`)).violations;
  }, POPUP_MARK);

/** Opens each popup button with Enter, checks it, then closes it with Escape. */
async function checkPopups(
  page: Page,
  { axe }: { axe: boolean }
): Promise<Result> {
  const findings: Finding[] = [];
  const skipped: string[] = [];
  const triggers = await page.evaluate(() =>
    window.__keyboardCheck!.triggers()
  );

  for (const [index, trigger] of triggers.entries()) {
    if (index === MAX_POPUPS) {
      skipped.push(`${triggers.length - index} more popup buttons`);
      break;
    }
    const { isListbox, ...info } = trigger;
    const fail = (rule: Rule, detail?: string, axeRule?: string) =>
      findings.push({ rule, ...info, detail, axeRule });

    const focused = await page.evaluate(
      (i) => window.__keyboardCheck!.focusTrigger(i),
      index
    );
    if (focused === 'unfocusable')
      fail('popup-enter', 'It can’t take focus, so only a mouse can use it.');
    if (focused !== 'focused') continue;
    await page.keyboard.press('Enter');
    let state = await popupStateWhen(page, index, (s) => s.open && isInPopup(s));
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
      fail('popup-enter', 'A click opens it but Enter doesn’t.');
    } else {
      if (!isInPopup(state) && isListbox) {
        await page.keyboard.press('ArrowDown');
        state = await popupStateWhen(page, index, isInPopup);
      }
      if (!isInPopup(state)) fail('popup-focus', describeFocus(state));
    }

    if (axe) {
      for (const { id, help, nodes } of await popupViolations(page))
        fail('popup-axe', `${id} (${help}): ${nodes[0].html}`, id);
    }

    await page.keyboard.press('Escape');
    state = await popupStateWhen(
      page,
      index,
      (s) => s.closed && isReturned(s)
    );
    if (!state.closed) {
      fail('popup-escape');
      await page.evaluate(
        (i) => window.__keyboardCheck!.clickTrigger(i),
        index
      );
      state = await popupStateWhen(page, index, (s) => s.closed);
      if (state.closed) continue;
      // It still covers the story, so later ones can't be judged.
      const left = triggers.length - index - 1;
      if (left) skipped.push(`${left} popup buttons after one that stayed open`);
      break;
    }
    if (!isReturned(state)) fail('popup-return', describeFocus(state));
  }
  return { findings, skipped };
}

/** Uses the story now on the page with the keyboard and returns what failed. */
export async function checkKeyboard(
  page: Page,
  options: { axe: boolean }
): Promise<Result> {
  await page.evaluate(installPageHelpers, POPUP_MARK);
  try {
    const walk = await walkWithTab(page);
    const popups = await checkPopups(page, options);
    return {
      findings: [...walk.findings, ...popups.findings],
      skipped: [...walk.skipped, ...popups.skipped],
    };
  } finally {
    await page.evaluate(() => window.__keyboardCheck?.cleanUp());
  }
}

/**
 * Waits until nothing has been added or removed for a moment. Some components
 * replace their controls while they load, which drops focus.
 */
export async function waitUntilSettled(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const done = () => {
          observer.disconnect();
          resolve();
        };
        let quiet = setTimeout(done, 300);
        const observer = new MutationObserver(() => {
          clearTimeout(quiet);
          quiet = setTimeout(done, 300);
        });
        observer.observe(document.body, { childList: true, subtree: true });
        // Some stories never stop changing.
        setTimeout(done, 3000);
      })
  );
}

/** Renders the story from scratch and lets it finish loading. */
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
  await waitUntilSettled(page);
}
