import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { EncounterChartForm } from './ChartField';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('preserves identifier whitespace in search requests and skips blank-only drafts', async () => {
  const requests = vi.fn(async (url: string, init: globalThis.RequestInit) => {
    if (url.endsWith('/capabilities'))
      return Response.json({
        sessionPolicy: null,
        supportsNormalReveal: false,
      });
    if (url.endsWith('/search') && init.method === 'POST')
      return Response.json({ items: [] });
    throw new Error('Unexpected directory request');
  });
  vi.stubGlobal('fetch', requests);
  render(<EncounterChartForm locale="en" />);
  const field = screen.getByRole('combobox', { name: 'Chart' });
  const query = '  MRN 00123  ';
  fireEvent.change(field, { target: { value: query } });
  await waitFor(() => {
    for (const source of ['corporate', 'protected']) {
      const request = requests.mock.calls.find(([url]) =>
        url.endsWith(`/${source}/search`)
      );
      expect(request).toBeDefined();
      expect(JSON.parse(request![1].body as string).q).toBe(query);
    }
  });
  const count = requests.mock.calls.length;
  fireEvent.change(field, { target: { value: '   ' } });
  await act(async () => {
    await Promise.resolve();
  });
  expect(requests).toHaveBeenCalledTimes(count);
});

it('re-reads an expired selection at ordinary access while preserving the committed reference and encounter reason', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const row = {
    ref: 'r_fixture',
    source: 'protected',
    kind: 'person',
    state: 'visible',
    label: 'Demo Patient',
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
  };
  const masked = {
    ref: row.ref,
    source: row.source,
    kind: row.kind,
    label: 'Dem••• P.',
    state: 'masked',
    canReveal: false,
  };
  const requests = vi.fn(async (url: string) => {
    if (url.endsWith('/capabilities'))
      return Response.json({
        sessionPolicy: null,
        supportsNormalReveal: false,
      });
    if (url.endsWith('/entities/' + row.ref))
      return Response.json(
        Date.now() < Date.parse(row.expiresAt)
          ? { ...row, canReveal: false }
          : masked
      );
    return Response.json({
      items: url.endsWith('/protected/search') ? [row] : [],
    });
  });
  vi.stubGlobal('fetch', requests);
  render(<EncounterChartForm locale="en" />);
  const field = screen.getByRole('combobox', { name: 'Chart' });
  const form = screen.getByRole<HTMLFormElement>('form', {
    name: 'Encounter details',
  });
  const reason = screen.getByRole('textbox', { name: 'Encounter reason' });
  fireEvent.change(reason, { target: { value: 'Annual visit' } });
  fireEvent.change(field, { target: { value: 'Demo' } });
  fireEvent.click(await screen.findByRole('button', { name: /Demo Patient/ }));
  expect(field).toHaveValue(row.label);
  expect(Object.fromEntries(new FormData(form))).toEqual({
    'chart.source': 'protected',
    'chart.ref': row.ref,
    reason: 'Annual visit',
  });
  const count = requests.mock.calls.length;
  fireEvent.focus(field);
  expect(screen.queryByRole('grid')).not.toBeInTheDocument();
  expect(requests).toHaveBeenCalledTimes(count);
  fireEvent.submit(form);
  await screen.findByText('Encounter saved.');
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300_001);
  });
  await waitFor(() => expect(field).toHaveValue(masked.label));
  expect(Object.fromEntries(new FormData(form))).toEqual({
    'chart.source': 'protected',
    'chart.ref': row.ref,
    reason: 'Annual visit',
  });
  expect(screen.getByText('Encounter saved.')).toBeInTheDocument();

  // An exact repeat of the original query cannot reuse its expired projection.
  let resolveRead!: () => void;
  const pending = new Promise<void>((resolve) => {
    resolveRead = resolve;
  });
  requests.mockImplementation(async () => {
    await pending;
    return Response.json({ items: [] });
  });
  fireEvent.change(field, { target: { value: 'Demo' } });
  expect(
    screen.queryByRole('button', { name: /Demo Patient/ })
  ).not.toBeInTheDocument();
  await act(async () => {
    resolveRead();
  });
});
