#!/usr/bin/env node
/**
 * Keeps the keyboard check's list of known failures honest. `pnpm
 * test:storybook` saves what it found in test-results/keyboard-check, and this
 * compares those results with .storybook/keyboard-check/baseline.json.
 *
 * Usage, after a full `pnpm test:storybook` with Storybook still running:
 *   node scripts/keyboard-baseline.mjs               # list entries now fixed (CI)
 *   node scripts/keyboard-baseline.mjs --update      # remove the fixed entries
 *   node scripts/keyboard-baseline.mjs --accept-new  # also add new failures
 *   node scripts/keyboard-baseline.mjs --start       # clear the last results
 */
import {
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = join(root, '.storybook/keyboard-check/baseline.json');
const RESULTS_DIR = join(root, 'test-results/keyboard-check');
const STORYBOOK = process.env.STORYBOOK_URL ?? 'http://localhost:6006';
const mode = process.argv[2];

if (mode === '--start') {
  rmSync(RESULTS_DIR, { recursive: true, force: true });
  process.exit(0);
}

// A story that failed was tried again, so its last result is the one to use.
const stories = new Map();
for (const file of existsSync(RESULTS_DIR) ? readdirSync(RESULTS_DIR) : [])
  for (const line of readFileSync(join(RESULTS_DIR, file), 'utf8').split('\n'))
    if (line) stories.set(JSON.parse(line).id, JSON.parse(line));
// A known failure may be in the part that was skipped, so it isn't fixed just
// because it wasn't found.
const checkedInPart = new Set();
for (const { id, title, skipped } of stories.values())
  if (skipped.length) {
    checkedInPart.add(title);
    console.log(`Checked only in part: ${id} (skipped ${skipped.join(', ')}).`);
  }

const { entries: index } = await (
  await fetch(`${STORYBOOK}/index.json`)
).json();
const missing = Object.values(index).filter(
  ({ id, type, tags }) =>
    type === 'story' && tags?.includes('test') && !stories.has(id)
);
if (missing.length) {
  console.log(
    `Keyboard baseline not checked: ${missing.length} stories have no result (for example ${missing[0].id}). It needs a full \`pnpm test:storybook\`.`
  );
  process.exit(mode ? 1 : 0);
}

const keyOf = (entry) =>
  JSON.stringify([entry.component, entry.rule, entry.name]);
const flatten = (rules, component) =>
  Object.entries(rules).flatMap(([rule, names]) =>
    names.map((name) => ({ component, rule, name }))
  );
const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
const known = new Map(
  [
    ...flatten(baseline.everywhere, null),
    ...Object.entries(baseline.components).flatMap(([component, rules]) =>
      flatten(rules, component)
    ),
  ].map((entry) => [keyOf(entry), entry])
);
const found = new Map(
  [...stories.values()].flatMap(({ entries }) =>
    entries.map((entry) => [keyOf(entry), entry])
  )
);
const fixed = [...known].filter(
  ([key, { component }]) => !found.has(key) && !checkedInPart.has(component)
);

if (mode === '--update' || mode === '--accept-new') {
  const next = new Map(known);
  for (const [key] of fixed) next.delete(key);
  if (mode === '--accept-new')
    for (const [key, entry] of found) next.set(key, entry);
  const keep = [...next.values()].sort((a, b) =>
    keyOf(a) < keyOf(b) ? -1 : 1
  );
  const rulesByPlace = { everywhere: {}, components: {} };
  for (const { component, rule, name } of keep) {
    const rules =
      component === null
        ? rulesByPlace.everywhere
        : (rulesByPlace.components[component] ??= {});
    (rules[rule] ??= []).push(name);
  }
  writeFileSync(BASELINE, `${JSON.stringify(rulesByPlace, null, 2)}\n`);
  console.log(
    `Keyboard baseline: ${known.size} known failures before, ${keep.length} now.`
  );
} else if (fixed.length) {
  const list = fixed.map(
    ([, { component, rule, name }]) =>
      `  ${rule}: ${name}${component ? ` in ${component}` : ''}`
  );
  const message = `${fixed.length} known keyboard failure(s) no longer happen. Remove them from .storybook/keyboard-check/baseline.json, or run \`pnpm a11y:keyboard-baseline --update\` after a full \`pnpm test:storybook\`, so they can't come back:`;
  if (process.env.GITHUB_ACTIONS === 'true')
    console.log(
      `::warning file=.storybook/keyboard-check/baseline.json,title=Keyboard check::${[message, ...list].join('%0A')}`
    );
  else console.log([message, ...list].join('\n'));
} else {
  console.log(`Keyboard baseline is up to date: ${known.size} known failures.`);
}
