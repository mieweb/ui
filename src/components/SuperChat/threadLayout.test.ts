import { IANAZone, SystemZone } from 'luxon';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byTime } from './parts';
import { continuesGroup, dayLabels, newestFirst } from './threadLayout';
import type { SuperChatMessage } from './types';

const post = (id: string, time: string): SuperChatMessage => ({
  id,
  participantId: 'alice',
  time,
});
const divider = (text: string, time: string): SuperChatMessage => ({
  ...post(text, time),
  type: 'system',
  dayDivider: true,
  text,
});

describe('local thread days', () => {
  beforeEach(() => {
    // Luxon resolves "local" through SystemZone, even with a default zone set.
    const zone = IANAZone.create('America/New_York');
    vi.spyOn(SystemZone.instance, 'offset').mockImplementation((ts) =>
      zone.offset(ts)
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it('keeps each date-only divider ahead of its own posts in newest-first order', () => {
    const tue = divider('Tuesday', '2026-12-08');
    const wed = divider('Wednesday', '2026-12-09');
    const a = post('a', '2026-12-08');
    const b = post('b', '2026-12-09');
    expect(newestFirst([tue, a, wed, b])).toEqual([wed, b, tue, a]);
  });

  it('sorts local midnight after a late post on the previous day', () => {
    const late = post('late', '2026-12-08T23:30:00-05:00');
    const wed = divider('Wednesday', '2026-12-09');
    const early = post('early', '2026-12-09T00:15:00-05:00');
    const sorted = [wed, early, late].sort(byTime);
    expect(sorted).toEqual([late, wed, early]);
    expect(newestFirst(sorted)).toEqual([wed, early, late]);
  });

  const late = post('late', 'Wed, 16 Dec 2026 01:13:01 GMT');
  const tue = divider('Tuesday', 'Wed, 16 Dec 2026 01:00:00 GMT');

  it('groups legacy timestamps by local day across UTC midnight', () => {
    expect(continuesGroup(late, post('earlier', '2026-12-15'))).toBe(true);
    expect(continuesGroup(post('next', '2026-12-16'), late)).toBe(false);
  });

  it('keys a legacy divider by its local day', () => {
    expect(dayLabels([tue]).get('2026-12-15')).toBe('Tuesday');
  });

  it('keeps a legacy divider with its posts when reversing the thread', () => {
    const next = post('next', '2026-12-16T08:00:00-05:00');
    expect(newestFirst([tue, late, next])).toEqual([next, tue, late]);
  });
});
