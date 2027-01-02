import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { remote } from 'webdriverio';

function target(prefix) {
  const pr = process.env[`${prefix}_PR`];
  const sha = process.env[`${prefix}_SHA`];
  assert.ok(
    /^(0|[1-9]\d*)$/.test(pr),
    `Set ${prefix}_PR to a PR number or 0 for main.`
  );
  assert.ok(
    /^[0-9a-f]{40}$/.test(sha),
    `Set ${prefix}_SHA to its full commit SHA.`
  );
  return { row: `pr-${pr}`, pr, sha };
}

assert.ok(
  process.argv.includes('--capacitor'),
  'Run node switch.mjs --capacitor'
);
const builds = [target('MOBILE')];
if (process.env.MOBILE_SECOND_PR || process.env.MOBILE_SECOND_SHA) {
  builds.push(target('MOBILE_SECOND'));
  assert.notEqual(builds[0].sha, builds[1].sha, 'Choose two distinct builds.');
  const { pr, sha } = builds[0];
  builds.push({ row: `cache-${pr}-${sha}`, pr, sha });
}
const bundled = { row: 'bundled', sha: 'bundled' };
const { baseUrl, options } = await import('./config.mjs');
const run = new Date().toISOString().replaceAll(':', '-');
const artifacts = fileURLToPath(
  new URL(`./artifacts/switch-${run}/`, import.meta.url)
);
await mkdir(artifacts, { recursive: true });
console.log(`Switching builds. Screenshots: ${artifacts}`);
const browser = await remote(options);

async function visible(selector) {
  const element = await browser.$(selector);
  await element.waitForDisplayed({ timeout: 30000 });
  return element;
}

async function screenshot(name) {
  await browser.saveScreenshot(`${artifacts}/${name}.png`);
}

async function selectBuild({ row, sha }) {
  await browser.switchContext('NATIVE_APP');
  await (await visible('~build-picker')).click();
  const name = `build-${row}`;
  const choice = await browser.$(`~${name}`);
  await choice.waitForExist({ timeout: 30000 });
  if (!(await choice.isDisplayed())) {
    await browser.execute('mobile: scroll', { name });
    await choice.waitForDisplayed();
  }
  await screenshot(`${row}-picker`);
  assert.ok(
    await choice.isEnabled(),
    `Build ${row} is unavailable for this runtime.`
  );
  await choice.click();

  // WebKit may still advertise the outgoing view while the new one starts.
  // The same URL serves every revision, so check the native marker too.
  await browser.waitUntil(
    async () => {
      for (const id of (await browser.getContexts()).reverse()) {
        if (!id.startsWith('WEBVIEW_')) continue;
        try {
          await browser.switchContext(id);
          const ready = await browser.execute(
            (url, expected) =>
              location.protocol === url.protocol &&
              location.host === url.host &&
              !document.hidden &&
              document.documentElement.dataset.buildSha === expected &&
              !!document.querySelector('input[name="title"]'),
            { protocol: baseUrl.protocol, host: baseUrl.host },
            sha
          );
          if (ready) return true;
        } catch {
          // A replaced WKWebView can disappear between enumeration and inspection.
        }
        await browser.switchContext('NATIVE_APP');
      }
      return false;
    },
    {
      timeout: 240000,
      interval: 1000,
      timeoutMsg: `No active WebView for ${row} (${sha}).`,
    }
  );
}

async function verify({ row, pr, sha }) {
  if (sha !== 'bundled') {
    const activePR = await browser.execute(
      () => document.documentElement.dataset.buildPr
    );
    assert.equal(activePR, pr, 'Loaded the wrong PR for this commit.');
    const commit = await browser.execute(
      () => document.querySelector('meta[name="mobile-build-commit"]')?.content
    );
    assert.equal(commit, sha, 'The playground loaded a different revision.');
  }
  const notes = '[contenteditable="true"][aria-label="Notes"]';
  await visible(notes);
  await screenshot(`${row}-playground`);
  const title = await visible('input[name="title"]');
  const value = `Build ${sha.slice(0, 8)}`;
  await title.setValue(value);
  await browser.execute(() => document.activeElement?.blur());
  await browser.waitUntil(async () => !(await browser.isKeyboardShown()));
  await (await visible('button=Review')).click();
  const dialog = await visible('[role="dialog"]');
  assert.ok((await dialog.getText()).includes(value));
  await (await visible('button=Save note')).click();
  await browser.waitUntil(() =>
    browser.execute(() =>
      document
        .querySelector('[role="status"]')
        ?.textContent.includes('Note saved')
    )
  );

  await (await visible('a=Storybook')).click();
  const story = await browser.waitUntil(
    () =>
      browser.execute((selector) => {
        const manager = document.querySelector(
          'iframe[title="Storybook"]'
        )?.contentDocument;
        const preview = manager?.querySelector(
          '#storybook-preview-iframe'
        )?.contentDocument;
        if (!preview?.querySelector(selector)?.getBoundingClientRect().width)
          return false;
        return {
          commit: manager.querySelector('meta[name="storybook-build-commit"]')
            ?.content,
        };
      }, notes),
    { timeoutMsg: 'The packaged Textarea story did not render.' }
  );
  if (sha !== 'bundled') {
    assert.equal(story.commit, sha, 'Storybook loaded a different revision.');
  }
  await screenshot(`${row}-storybook`);
  await (await visible('a=Playground')).click();
  await visible(notes);
  await (await visible('a=Pulse')).click();
  for (const id of ['pulse-record', 'pulse-app']) {
    const button = await visible(
      `button[data-capture-action="${id}"]:not([inert] *)`
    );
    assert.ok(await button.isEnabled(), `${id} is disabled.`);
  }
  await screenshot(`${row}-pulse`);
  console.log(`PASS ${row} (${sha})`);
}

try {
  await browser.setOrientation('PORTRAIT');
  const initial = await browser.waitUntil(() =>
    browser.execute(() => document.documentElement.dataset.buildSha)
  );
  if (initial !== 'bundled') await selectBuild(bundled);
  for (const build of [...builds, bundled]) {
    await selectBuild(build);
    await verify(build);
  }
} catch (error) {
  await screenshot('failed').catch(() => {});
  throw error;
} finally {
  await browser.deleteSession();
}
