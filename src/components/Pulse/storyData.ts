import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DraftSummary,
  FlowResult,
  PulseClient,
  PulseContext,
} from '@mieweb/pulse-embed';
import { createFakePulse, FAKE_ACCOUNT } from '@mieweb/pulse-embed/testing';

export const context: PulseContext = {
  key: 'ticket:42',
  kind: 'ticket',
  id: '42',
  label: 'Monitor walkthrough',
};

const sampleVideo = '/superchat/rhythm-strip.mp4';
export const samplePoster = '/superchat/rhythm-strip.webp';

const drafts: DraftSummary[] = ['Monitor setup', 'Reading the display'].map(
  (name, index) => ({
    id: `demo-${index}`,
    draftKey: `storybook:demo-${index}`,
    name,
    context,
    state: 'draft',
    clipCount: 1,
    durationMs: 8000,
    hasCaptions: false,
    poster: null,
    createdVia: 'host',
    createdAt: 1700000000000,
    updatedAt: 1700000000000 + index,
  })
);

/** Each canvas has its own account, event subscription and inbox. No native plugin is called. */
export function useStoryHost(unsupported = false) {
  const [client, setClient] = useState<PulseClient>();
  const [result, setResult] = useState<FlowResult>();
  const [error, setError] = useState('');
  const seen = useRef(new Map<string, FlowResult['status']>());

  const onComplete = useCallback((next: FlowResult) => {
    // The promise, event and inbox can all deliver the same result. A later
    // status for that request supersedes an interrupted flow's initial result.
    if (seen.current.get(next.requestId) === next.status) return;
    seen.current.set(next.requestId, next.status);
    setError('');
    setResult(next);
    // The demo keeps the inbox file for playback. A real host acknowledges
    // after it has processed the outcome and saved any file it needs.
  }, []);

  const onError = useCallback((cause: unknown) => {
    setError(cause instanceof Error ? cause.message : 'Video request failed.');
  }, []);

  useEffect(() => {
    const fake = createFakePulse({
      info: { supported: !unsupported },
      drafts,
      flows: [{ result: 'file', afterMs: 500 }],
      toWebUrl: (path) => (path.endsWith('.mp4') ? sampleVideo : ''),
    });
    let active = true;
    let unsubscribe: (() => void) | undefined;
    async function start() {
      const pulse = fake.client;
      if (await pulse.isAvailable()) {
        await pulse.configure({ uploadMode: 'file' });
        await pulse.setAccount(FAKE_ACCOUNT);
        if (!active) return;
        unsubscribe = pulse.on('flowResult', onComplete);
        const pending = await pulse.pendingResults();
        if (active) pending.forEach(onComplete);
      }
      if (active) setClient(pulse);
    }
    void start().catch((cause) => {
      if (active) onError(cause);
    });
    return () => {
      active = false;
      unsubscribe?.();
      fake.dispose();
    };
  }, [onComplete, onError, unsupported]);

  const file =
    result?.status === 'completed' && result.mode === 'file'
      ? result.export
      : undefined;
  return { client, file, onComplete, onError, error };
}
