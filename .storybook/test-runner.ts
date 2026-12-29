import type { TestRunnerConfig } from '@storybook/test-runner';
import { getStoryContext } from '@storybook/test-runner';
import { injectAxe, checkA11y, configureAxe } from 'axe-playwright';
import {
  expectNoNewFindings,
  type KeyboardOptions,
} from './keyboard-check/baseline.ts';
import { checkKeyboard, renderAgain } from './keyboard-check/keyboard-check.ts';

/**
 * Checks every story after it renders (and after its play function completes),
 * failing CI on problems.
 *
 * First, axe-core. It honors the same `a11y` story/preview parameters as the
 * addon-a11y panel:
 *
 * - `a11y: { disable: true }` or `a11y: { test: 'off' }` skips the story
 * - `a11y.config.rules` (e.g. the global rule exclusions in preview.tsx)
 *   are applied to the axe run
 *
 * Then the keyboard check, which axe can't do because it never presses a key.
 * See "The keyboard check" in CONTRIBUTING.md. It still runs on stories that turn axe off;
 * `a11y: { keyboard: { off: […], reason: '…' } }` opts out.
 */
const config: TestRunnerConfig = {
  async preVisit(page) {
    await injectAxe(page);
  },
  async postVisit(page, context) {
    const storyContext = await getStoryContext(page, context);
    const a11y = storyContext.parameters?.a11y;
    const axe = !(a11y?.disable || a11y?.test === 'off');
    const keyboard: KeyboardOptions | undefined = a11y?.keyboard;

    if (axe) {
      await configureAxe(page, { rules: a11y?.config?.rules ?? [] });
      await checkA11y(page, '#storybook-root', {
        detailedReport: true,
        detailedReportOptions: { html: true },
        axeOptions: a11y?.options,
      });
    }

    await expectNoNewFindings(
      context,
      () => checkKeyboard(page, { axe }),
      () => renderAgain(page, context.id),
      keyboard
    );
  },
};

export default config;
