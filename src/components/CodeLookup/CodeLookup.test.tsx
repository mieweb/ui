import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CodeLookup } from './CodeLookup';
import { clearAllMemory, recordUse } from './memoryStore';

class TestWorker {
  static instances: TestWorker[] = [];
  constructor() {
    TestWorker.instances.push(this);
  }

  onmessage?: (event: MessageEvent) => void;
  terminate = vi.fn();
  postMessage = vi.fn();

  respond(data: object) {
    act(() => this.onmessage?.(new MessageEvent('message', { data })));
  }

  request(type: string) {
    return this.postMessage.mock.calls.find(([msg]) => msg.type === type)?.[0];
  }
}

beforeEach(() => {
  TestWorker.instances = [];
  vi.stubGlobal('Worker', TestWorker);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await clearAllMemory();
});

const base = { indexUrl: '/catalog', whoIndexUrl: '/who/v1', bare: true };
const root = {
  domain: 'condition',
  fullid: 'ICD10WHO|J45',
  label: 'Asthma',
  codetype: 'ICD10WHO',
  fullcode: 'J45',
  catalogRelease: 'v1',
  score: 1,
  viaAlias: false,
};
const cm = {
  domain: 'condition',
  fullid: 'ICD10|J45.20',
  label: 'Intermittent asthma',
  codetype: 'ICD10',
  fullcode: 'J45.20',
  score: 1,
  viaAlias: false,
};
const ready = { type: 'ready', docCount: 4, domains: ['condition'] };

describe('CodeLookup diagnosis catalogs', () => {
  it('only offers remembered codes from loaded domains, including after retry', async () => {
    const memory = { userId: 'clinician', context: 'assessment' };
    const lab = {
      domain: 'lab',
      fullid: 'LOINC|4548-4',
      codetype: 'LOINC',
      fullcode: '4548-4',
      label: 'Hemoglobin A1c',
    };
    await recordUse(memory, cm);
    await recordUse(memory, lab);
    const onSelect = vi.fn();
    render(
      <CodeLookup
        {...base}
        domains={['lab', 'condition']}
        memory={memory}
        onSelect={onSelect}
      />
    );
    const input = screen.getByRole('combobox');
    TestWorker.instances[0].respond({
      ...ready,
      domains: ['lab'],
      unavailableDomains: ['condition'],
    });
    await waitFor(() => {
      fireEvent.focus(input);
      expect(screen.getByRole('option', { name: /Hemoglobin/ })).toBeVisible();
    });
    expect(
      screen.queryByRole('option', { name: /asthma/i })
    ).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'intermittent' } });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'hemoglobin' } });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining(lab));

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    TestWorker.instances[1].respond({
      ...ready,
      domains: ['lab', 'condition'],
    });
    await waitFor(() => {
      fireEvent.focus(input);
      expect(screen.getByRole('option', { name: /asthma/i })).toBeVisible();
    });
  });

  it('names unavailable catalogs and keeps WHO results selectable during a partial outage', async () => {
    const onSelect = vi.fn();
    render(
      <CodeLookup
        {...base}
        codingPurpose="clinical"
        initialQuery="J45"
        onSelect={onSelect}
      />
    );
    const worker = TestWorker.instances[0];
    worker.respond({ ...ready, unavailableDomains: ['lab', 'occupational'] });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('lab tests and occupational programs');
    expect(alert).not.toHaveTextContent('WHO ICD-10 diagnoses are unavailable');
    await waitFor(() => expect(worker.request('search')).toBeDefined());
    worker.respond({
      type: 'results',
      id: worker.request('search').id,
      results: [root],
    });
    fireEvent.click(screen.getByRole('option'));
    expect(onSelect).toHaveBeenCalledWith(root);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    TestWorker.instances[1].respond(ready);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([true, false])(
    'lets users retry a failed index without losing their query (bare=%s)',
    async (bare) => {
      render(
        <CodeLookup
          {...base}
          bare={bare}
          codingPurpose="billing"
          initialQuery="J45.20"
        />
      );
      const worker = TestWorker.instances[0];
      worker.respond({ type: 'error', message: 'Offline' });
      const input = screen.getByRole('combobox');
      expect(input).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      const retry = TestWorker.instances[1];
      retry.respond(ready);
      expect(input).toBeEnabled();
      expect(input).toHaveValue('J45.20');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await waitFor(() =>
        expect(retry.request('search')?.query).toBe('J45.20')
      );
    }
  );

  it('keeps the query through a switch and rejects a late response from the prior worker', async () => {
    const onSelect = vi.fn();
    const props = { ...base, onSelect, initialQuery: 'J45.20' };
    const { rerender } = render(
      <CodeLookup {...props} codingPurpose="clinical" />
    );
    const clinical = TestWorker.instances[0];
    expect(clinical.request('load').whoBaseUrl).toBe('/who/v1/en');
    clinical.respond(ready);
    await waitFor(() =>
      expect(clinical.request('search')).toMatchObject({
        query: 'J45.20',
        billableOnly: false,
      })
    );
    const oldResponse = {
      type: 'results',
      id: clinical.request('search').id,
      results: [root],
    };
    clinical.respond(oldResponse);
    expect(screen.getByRole('option')).toHaveTextContent('J45');
    expect(
      screen.queryByLabelText(/Show specific codes/)
    ).not.toBeInTheDocument();
    rerender(<CodeLookup {...props} codingPurpose="billing" />);
    expect(clinical.terminate).toHaveBeenCalled();
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    const billing = TestWorker.instances[1];
    expect(billing.request('load').whoBaseUrl).toBeUndefined();
    expect(screen.getByRole('combobox')).toHaveValue('J45.20');
    billing.respond(ready);
    await waitFor(() =>
      expect(billing.request('search')).toMatchObject({
        query: 'J45.20',
        billableOnly: true,
      })
    );
    billing.respond({
      type: 'results',
      id: billing.request('search').id,
      results: [cm],
    });
    clinical.respond(oldResponse);
    expect(screen.getByRole('option')).toHaveTextContent('Intermittent asthma');
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' });
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(cm);
  });

  it('leaves non-diagnosis search usable during a WHO failure and retries the same query', async () => {
    const onSelect = vi.fn();
    render(
      <CodeLookup
        {...base}
        codingPurpose="clinical"
        initialQuery="asthma"
        onSelect={onSelect}
      />
    );
    const worker = TestWorker.instances[0];
    worker.respond({ ...ready, whoUnavailable: true });
    expect(screen.getByRole('alert')).toHaveTextContent('WHO ICD-10');
    expect(screen.getByRole('combobox')).toBeEnabled();
    await waitFor(() => expect(worker.request('search')).toBeDefined());
    worker.respond({
      type: 'results',
      id: worker.request('search').id,
      results: [
        {
          domain: 'lab',
          codetype: 'LOINC',
          fullid: 'LOINC|1',
          fullcode: '1',
          label: 'Asthma testing',
        },
      ],
    });
    expect(screen.getByRole('option')).toHaveTextContent('Asthma testing');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    const retry = TestWorker.instances[1];
    retry.respond(ready);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await waitFor(() => expect(retry.request('search')?.query).toBe('asthma'));
    retry.respond({
      type: 'results',
      id: retry.request('search').id,
      results: [root],
    });
    fireEvent.click(screen.getByRole('option'));
    expect(onSelect).toHaveBeenCalledWith(root);
  });

  it.each(['clinical', 'billing'] as const)(
    'does not select a remembered label while a %s code search is pending',
    async (codingPurpose) => {
      const memory = { userId: 'clinician', context: 'assessment' };
      const catalog = codingPurpose === 'clinical' ? root : cm;
      const entry = {
        ...catalog,
        fullid: catalog.codetype + '|D51.9',
        fullcode: 'D51.9',
        label: 'Vitamin B12 deficiency anaemia',
      };
      await recordUse(
        { ...memory, context: 'assessment:' + codingPurpose },
        entry
      );
      const onSelect = vi.fn();
      render(
        <CodeLookup
          {...base}
          codingPurpose={codingPurpose}
          memory={memory}
          onSelect={onSelect}
        />
      );
      const worker = TestWorker.instances[0];
      worker.respond(ready);
      await waitFor(() => expect(worker.request('memory')).toBeDefined());
      worker.respond({
        type: 'memory',
        id: worker.request('memory').id,
        results: [{ ...entry, viaMemory: true }],
      });
      const input = screen.getByRole('combobox');
      fireEvent.focus(input);
      expect(screen.getByRole('option')).toHaveTextContent(entry.label);

      fireEvent.change(input, { target: { value: 'B12' } });
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(onSelect).not.toHaveBeenCalled();
      await waitFor(() => expect(worker.request('search')).toBeDefined());
      expect(screen.queryByRole('option')).not.toBeInTheDocument();
      worker.respond({
        type: 'results',
        id: worker.request('search').id,
        results: [],
      });
      expect(screen.queryByRole('option')).not.toBeInTheDocument();

      fireEvent.change(input, { target: { value: 'vitamin b12' } });
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      expect(screen.getByRole('option')).toHaveTextContent(entry.label);
    }
  );

  it('uses only revalidated memory on focus, during typing and after a mode change', async () => {
    const memory = { userId: 'clinician', context: 'assessment' };
    await recordUse({ ...memory, context: 'assessment:clinical' }, root);
    await recordUse({ ...memory, context: 'assessment:billing' }, cm);
    const props = { ...base, memory };
    const { rerender } = render(
      <CodeLookup {...props} codingPurpose="clinical" />
    );
    const clinical = TestWorker.instances[0];
    clinical.respond(ready);
    await waitFor(() =>
      expect(clinical.request('memory')?.entries[0].fullcode).toBe('J45')
    );
    const input = screen.getByRole('combobox');
    fireEvent.focus(input);
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    const response = {
      type: 'memory',
      id: clinical.request('memory').id,
      results: [
        {
          ...root,
          label: 'Updated asthma',
          catalogRelease: 'v2',
          viaMemory: true,
        },
      ],
    };
    clinical.respond(response);
    fireEvent.focus(input);
    expect(screen.getByRole('option')).toHaveTextContent('Updated asthma');
    fireEvent.change(input, { target: { value: 'asthma' } });
    expect(screen.getByRole('option')).toHaveTextContent('Updated asthma');
    rerender(<CodeLookup {...props} codingPurpose="billing" />);
    const billing = TestWorker.instances[1];
    billing.respond(ready);
    await waitFor(() =>
      expect(billing.request('memory')?.entries[0].fullcode).toBe('J45.20')
    );
    clinical.respond(response);
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    billing.respond({
      type: 'memory',
      id: billing.request('memory').id,
      results: [{ ...cm, viaMemory: true }],
    });
    fireEvent.focus(input);
    expect(screen.getByRole('option')).toHaveTextContent('Intermittent asthma');
  });
});
