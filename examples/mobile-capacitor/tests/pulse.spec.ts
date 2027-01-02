import { expect, test, type Page } from '@playwright/test';
import type { BridgeEvent, PulseAdapter } from '@mieweb/pulse-embed';
import { createFakePulse } from '@mieweb/pulse-embed/testing';

const clip = '../../.storybook/public/superchat/rhythm-strip.webm';

test('switching language translates the Pulse ribbon and its controls', async ({
  page,
}) => {
  await page.goto('/#pulse');
  await expect(
    page.getByRole('toolbar', { name: 'Record and capture' })
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Change language to Spanish' })
    .click();
  const ribbon = page.getByRole('toolbar', { name: 'Grabar y capturar' });
  await expect(ribbon.getByText('Grabar:', { exact: true })).toBeVisible();
  await expect(
    ribbon.getByRole('button', { name: 'Abrir la app de Pulse' })
  ).toBeVisible();
  await ribbon
    .getByRole('button', { name: 'Desanclar barra de captura' })
    .click();
  await page.getByRole('button', { name: 'Añadir al mensaje' }).click();
  await page.getByText('Fijar barra de captura', { exact: true }).click();
  await expect(ribbon).toBeVisible();
});

test('Pulse offers local playback without the native plugin', async ({
  page,
}) => {
  await page.goto('/#pulse');
  await expect(page.getByText(/PulseKit needs the iPhone app/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record video' })).toHaveCount(
    0
  );
  await page.getByRole('button', { name: 'Open Pulse app' }).click();
  await expect(page.getByRole('alert')).toContainText('Pulse Camera');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose a video' }).click();
  await (await chooser).setFiles(clip);
  await page.getByRole('button', { name: 'Preview message' }).click();
  await expect(page.getByLabel('Local preview')).toHaveAttribute(
    'src',
    /^blob:/
  );
});

type Bridge = Window & {
  callPulse?: PulseAdapter['call'];
  emitPulse?: (event: BridgeEvent) => void;
};

async function installPulse(
  page: Page,
  adapter: PulseAdapter,
  call = adapter.call
) {
  // Keep the SDK fake outside the WebView so its drafts and inbox survive reload.
  await page.exposeFunction('callPulse', call);
  adapter.subscribe(
    (event) =>
      void page.evaluate(
        (data) => (window as Bridge).emitPulse?.(JSON.parse(data)),
        JSON.stringify(event)
      )
  );
  await page.route('**/clip.webm*', (route) => route.fulfill({ path: clip }));
  await page.addInitScript(() => {
    const host = window as Bridge;
    window.__PULSE_ADAPTER__ = {
      kind: 'fake',
      present: async () => true,
      call: (...args) => host.callPulse!(...args),
      subscribe: (listener) => {
        host.emitPulse = listener;
        return () => {
          delete host.emitPulse;
        };
      },
      toWebUrl: () => '/clip.webm',
    };
  });
}

test('switching PRs isolates drafts and explains a native restart', async ({
  page,
}) => {
  const fake = createFakePulse({ account: null });
  const accounts: unknown[] = [];
  await installPulse(page, fake.adapter, async (...args) => {
    const [method, account, callId] = args;
    if (method === 'setAccount') {
      accounts.push(account);
      if (accounts.length > 1) {
        return {
          v: 1,
          callId,
          ok: false,
          error: {
            code: 'restart_required',
            message: 'Restart required',
            recoverable: false,
            callId,
          },
        };
      }
    }
    return fake.adapter.call(...args);
  });
  for (const pr of ['939', '940']) {
    await page.goto('/?pr=' + pr);
    await page.evaluate(
      (value) => (document.documentElement.dataset.buildPr = value),
      pr
    );
    await page.getByRole('link', { name: 'Pulse' }).click();
    if (pr === '939')
      await expect(page.getByText('Drafts on this device')).toBeVisible();
  }
  await expect(page.getByRole('status')).toContainText(
    'quit and reopen MIE UI'
  );
  await expect(page.getByRole('button', { name: 'Record video' })).toHaveCount(
    0
  );
  expect(accounts).toMatchObject([
    { userId: 'demo-939' },
    { userId: 'demo-940' },
  ]);
  fake.dispose();
});

test('reopening Pulse retries a transient bridge failure', async ({ page }) => {
  const fake = createFakePulse({ account: null });
  let offline = true;
  await installPulse(page, fake.adapter, async (...args) => {
    if (offline && args[0] === 'info') throw new Error('Bridge not ready');
    return fake.adapter.call(...args);
  });
  await page.goto('/#pulse');
  await expect(page.getByText(/PulseKit needs the iPhone app/)).toBeVisible();
  await page.getByRole('link', { name: 'Playground' }).click();
  await expect(page.getByRole('heading', { name: 'Pulse' })).toHaveCount(0);
  offline = false;
  await page.getByRole('link', { name: 'Pulse' }).click();
  await expect(page.getByText('No video drafts yet.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Record video' })
  ).toBeVisible();
  fake.dispose();
});

test('a delayed inbox cannot replace a newer export', async ({ page }) => {
  const fake = createFakePulse({ flows: [{ result: 'file' }] });
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  await installPulse(page, fake.adapter, async (...args) => {
    const reply = await fake.adapter.call(...args);
    if (args[0] !== 'pendingResults' || !reply.ok) return reply;
    await delayed;
    const { requestId, endedAt } = fake.lastResult()!;
    const pending = {
      entry: 'record',
      endedOn: 'recorder',
      stage: 'recorded',
      context: null,
      draftId: 'draft',
      reason: 'interrupted',
      endedAt: endedAt - 1,
    };
    return {
      ...reply,
      result: [
        { ...pending, requestId, status: 'canceled' },
        { ...pending, requestId: 'other', status: 'closed' },
      ],
    };
  });
  await page.goto('/#pulse');
  await page.getByRole('button', { name: 'Record video' }).click();
  const preview = page.getByLabel('Local preview');
  await expect(preview).toBeVisible();
  release();
  // The unrelated draft confirms the inbox response has been processed.
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await expect(preview).toBeVisible();
  await expect(page.getByText('Recording canceled.')).toHaveCount(0);
  fake.dispose();
});

test('Pulse ribbon records, edits and recovers an export until dismissal', async ({
  page,
}) => {
  const fake = createFakePulse({
    account: null,
    flows: [{ result: 'kept' }, { result: 'file' }],
  });
  await installPulse(page, fake.adapter);
  await page.goto('/#pulse');
  const ribbon = page.getByRole('toolbar', { name: 'Record and capture' });
  await expect(
    ribbon.getByRole('button', { name: 'Open Pulse app' })
  ).toBeEnabled();
  await ribbon.getByRole('button', { name: 'Record video' }).click();
  await expect(page.getByText('Draft saved.')).toHaveCount(1);
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await page.getByRole('listitem').getByRole('button').click();
  await page.getByRole('button', { name: 'Edit video' }).click();
  const preview = page.getByLabel('Local preview');
  await expect(preview).toBeVisible();
  await expect
    .poll(() =>
      preview.evaluate((video) => (video as HTMLVideoElement).readyState)
    )
    .toBeGreaterThan(0);
  await page.reload();
  await expect(preview).toBeVisible();
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(preview).toHaveCount(0);
  expect(await fake.client.pendingResults()).toEqual([]);
  expect(
    fake.calls.find((call) => call.method === 'configure')?.args
  ).toMatchObject({ uploadMode: 'file' });
  fake.dispose();
});
