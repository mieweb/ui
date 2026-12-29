import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RULES, type Finding, type Result, type Rule } from './keyboard-check.ts';

/**
 * Failures that existed when the check was added. `everywhere` lists a
 * component's own controls by `data-slot`, so a story that merely uses `Select`
 * isn't blamed for it. `components` lists the rest by story title; `*` means any
 * control.
 */
interface Baseline {
  everywhere: Partial<Record<Rule, string[]>>;
  components: Record<string, Partial<Record<Rule, string[]>>>;
}

const baseline: Baseline = JSON.parse(
  readFileSync(
    join(process.cwd(), '.storybook/keyboard-check/baseline.json'),
    'utf8'
  )
);

/** Read by scripts/keyboard-baseline.mjs after the run. */
const RESULTS_DIR = join(process.cwd(), 'test-results/keyboard-check');

/** A story's own settings: `parameters: { a11y: { keyboard: … } }`. */
export interface KeyboardOptions {
  /** Rules that don't apply to this story. */
  off: Rule[] | 'all';
  /** Why. Required, so a reviewer can judge it. */
  reason: string;
}

interface Story {
  id: string;
  title: string;
  name: string;
}

interface Entry {
  /** Story title, or null when the entry applies everywhere. */
  component: string | null;
  rule: Rule;
  name: string;
}

function toEntry(finding: Finding, story: Story): Entry {
  const { rule, control, stableLabel } = finding;
  // Which control had focus last depends on timing, so go by the component.
  if (rule === 'tab-lost') return { component: story.title, rule, name: '*' };
  // Name the axe rule too, so a different problem in the same popup still fails.
  const suffix = finding.axeRule ? ` (${finding.axeRule})` : '';
  if (finding.isOwnSlot)
    return { component: null, rule, name: control + suffix };
  return {
    component: story.title,
    rule,
    name: (stableLabel ? `${control}: ${stableLabel}` : control) + suffix,
  };
}

const isKnown = ({ component, rule, name }: Entry) =>
  (component === null ? baseline.everywhere : baseline.components[component])?.[
    rule
  ]?.includes(name) ?? false;

const isNew = (finding: Finding, story: Story) =>
  !isKnown(toEntry(finding, story));

/**
 * Runs `check` and throws if it finds anything that isn't in the baseline. A
 * new failure must also happen on a fresh render, because a busy CI machine can
 * be slow to move focus. Saves the results for scripts/keyboard-baseline.mjs.
 */
export async function expectNoNewFindings(
  story: Story,
  check: () => Promise<Result>,
  renderAgain: () => Promise<void>,
  options?: KeyboardOptions
) {
  if (options && !options.reason?.trim())
    throw new Error(
      `${story.id}: parameters.a11y.keyboard turns off part of the keyboard check, so it needs a reason.`
    );
  let skipped: string[] = [];
  const run = async () => {
    if (options?.off === 'all') return [];
    const result = await check();
    skipped = result.skipped;
    return result.findings.filter(({ rule }) => !options?.off.includes(rule));
  };

  let findings = await run();
  if (findings.some((finding) => isNew(finding, story))) {
    await renderAgain();
    const again = new Set(
      (await run()).map((finding) => JSON.stringify(toEntry(finding, story)))
    );
    findings = findings.filter(
      (finding) =>
        !isNew(finding, story) ||
        again.has(JSON.stringify(toEntry(finding, story)))
    );
  }

  mkdirSync(RESULTS_DIR, { recursive: true });
  appendFileSync(
    join(RESULTS_DIR, `${process.pid}.jsonl`),
    `${JSON.stringify({
      ...story,
      entries: findings.map((finding) => toEntry(finding, story)),
      skipped,
    })}\n`
  );

  const added = findings.filter((finding) => isNew(finding, story));
  if (!added.length) return;
  const problems = added.map(({ rule, control, label, detail }) =>
    [
      `  ${rule}: ${label ? `“${label}” ` : ''}(${control})`,
      ...(detail ? [`    ${detail}`] : []),
      `    ${RULES[rule]}`,
    ].join('\n')
  );
  throw new Error(
    [
      `Keyboard check failed on ${story.title} (${story.id}).`,
      '',
      ...problems,
      '',
      'To see it, open the story and use Tab, Enter and Escape.',
      'Help: CONTRIBUTING.md, “The keyboard check”.',
    ].join('\n')
  );
}
