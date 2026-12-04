import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  ContactImportDialog,
  type ContactImportDialogProps,
} from './ContactImportDialog';
import type { ScanResult } from './contactImport';

const vcard = [
  'BEGIN:VCARD',
  'VERSION:4.0',
  'N:Example;Alex;;;',
  'FN:Alex Example',
  'EMAIL:alex@example.com',
  'X-DEMO:Full scan detail',
  'END:VCARD',
].join('\n');
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function props(overrides: Partial<ContactImportDialogProps> = {}) {
  return {
    adapter: {
      contactNotes: true,
      scan: vi.fn(
        async (): Promise<ScanResult> => ({
          status: 'captured',
          kind: 'barcode',
          value: vcard,
        })
      ),
    },
    onSave: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
}
function tap(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }));
}
async function scan() {
  tap('Scan a QR code');
  await screen.findByRole('dialog', { name: 'Review scan' });
}
afterEach(() => vi.useRealTimers());

it.each([false, true])(
  'requires a reviewed explicit save and includes full Notes only with opt-in %s',
  async (include) => {
    const host = props();
    const outer = vi.fn();
    render(
      <form onSubmit={outer}>
        <ContactImportDialog {...host} />
      </form>
    );
    await scan();
    const notes = screen.getByRole('checkbox', {
      name: 'Include full scan details in Notes',
    });
    expect(notes).not.toBeChecked();
    expect(host.onSave).not.toHaveBeenCalled();
    if (include) fireEvent.click(notes);
    tap('Continue to editor');
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue(
      'Alex Example'
    );
    expect(
      screen.getByRole('textbox', { name: 'Email addresses' })
    ).toHaveValue('alex@example.com');
    fireEvent.change(screen.getByRole('textbox', { name: 'Job title' }), {
      target: { value: 'Clinician' },
    });
    tap('Save contact');
    await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
    expect(host.onSave).toHaveBeenCalledOnce();
    expect(outer).not.toHaveBeenCalled();
    expect(vi.mocked(host.onSave).mock.calls[0][0]).toEqual({
      name: 'Alex Example',
      kind: 'person',
      draft: {
        firstName: 'Alex',
        lastName: 'Example',
        emails: ['alex@example.com'],
        jobTitle: 'Clinician',
      },
      ...(include ? { scanNotes: vcard } : {}),
    });
  }
);

it('rechecks a duplicate, withdraws a denied match, and offers a new editable record', async () => {
  const open = vi.fn().mockResolvedValue(false);
  const host = props({
    candidates: [
      {
        source: 'local',
        ref: 'a',
        label: 'Alex Example',
        state: 'visible',
        emails: ['alex@example.com'],
      },
      {
        source: 'protected',
        ref: 'b',
        label: 'Masked record',
        state: 'masked',
        emails: ['alex@example.com'],
      },
    ],
    onViewExisting: open,
  });
  render(<ContactImportDialog {...host} />);
  await scan();
  expect(screen.getByRole('button', { name: 'Add anyway' })).toBeVisible();
  expect(screen.queryByText('Masked record')).not.toBeInTheDocument();
  tap('View existing contact Alex Example');
  await screen.findByRole('alert');
  expect(open).toHaveBeenCalledOnce();
  expect(
    screen.queryByRole('button', { name: /View existing/ })
  ).not.toBeInTheDocument();
  expect(host.onClose).not.toHaveBeenCalled();
  tap('Continue to editor');
  tap('Save contact');
  await waitFor(() => expect(host.onSave).toHaveBeenCalledOnce());
});

it('expires a duplicate that was visible while a scan is being reviewed', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  render(
    <ContactImportDialog
      {...props({
        candidates: [
          {
            source: 'protected',
            ref: 'a',
            label: 'Authorized contact',
            state: 'visible',
            emails: ['alex@example.com'],
            expiresAt: new Date(Date.now() + 4000).toISOString(),
          },
        ],
        onViewExisting: vi.fn(),
      })}
    />
  );
  await scan();
  expect(
    screen.getByRole('button', {
      name: 'View existing contact Authorized contact',
    })
  ).toBeVisible();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(4001);
  });
  expect(screen.queryByText('Authorized contact')).not.toBeInTheDocument();
});

it('opens full unsupported content for review and clears it when the document hides', async () => {
  const host = props({
    adapter: {
      contactNotes: false,
      async scan() {
        return {
          status: 'captured',
          kind: 'barcode',
          value: 'Unmapped fictional QR text',
        };
      },
    },
  });
  render(<ContactImportDialog {...host} />);
  await scan();
  expect(
    screen.getByRole('region', { name: 'View full scan details' })
  ).toHaveTextContent('Unmapped fictional QR text');
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  const visibility = vi
    .spyOn(document, 'visibilityState', 'get')
    .mockReturnValue('hidden');
  try {
    fireEvent(document, new Event('visibilitychange'));
  } finally {
    visibility.mockRestore();
  }
  expect(
    screen.queryByText('Unmapped fictional QR text')
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Enter manually' })).toBeVisible();
});

it('aborts a pending scan and discards its late reply when cancelling', async () => {
  const reply = deferred<ScanResult>();
  const scanning = vi.fn(
    (_mode: unknown, _locale: unknown, _signal?: AbortSignal) => reply.promise
  );
  const host = props({ adapter: { contactNotes: true, scan: scanning } });
  const mounted = render(<ContactImportDialog {...host} />);
  tap('Scan a QR code');
  expect(screen.getByRole('button', { name: 'Enter manually' })).toBeDisabled();
  tap('Cancel');
  expect(host.onClose).toHaveBeenCalledWith('cancel');
  expect(scanning.mock.calls[0][2]?.aborted).toBe(true);
  mounted.unmount();
  await act(async () => {
    reply.resolve({ status: 'captured', kind: 'barcode', value: vcard });
    await reply.promise;
  });
  expect(host.onSave).not.toHaveBeenCalled();
});

it('retains invalid or declined drafts, supports a corrected retry, and coalesces duplicate saves', async () => {
  const reply = deferred<void>();
  const save = vi
    .fn()
    .mockResolvedValueOnce(false)
    .mockRejectedValueOnce(new Error('CONTACT_PERMISSION'))
    .mockReturnValue(reply.promise);
  const host = props({ initialName: 'New clinic', onSave: save });
  render(<ContactImportDialog {...host} />);
  tap('Enter manually');
  fireEvent.change(screen.getByRole('combobox', { name: 'Entity type' }), {
    target: { value: 'organization' },
  });
  const emails = screen.getByRole('textbox', { name: 'Email addresses' });
  fireEvent.change(emails, { target: { value: 'invalid' } });
  tap('Save contact');
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toBeVisible();
  fireEvent.change(emails, { target: { value: 'clinic@example.com' } });
  tap('Save contact');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Save contact' })).toBeEnabled()
  );
  tap('Save contact');
  await screen.findByText(/Permission to save this contact was denied/);
  expect(emails).toHaveValue('clinic@example.com');
  tap('Save contact');
  tap('Save contact');
  expect(save).toHaveBeenCalledTimes(3);
  await act(async () => {
    reply.resolve();
    await reply.promise;
  });
  expect(host.onClose).toHaveBeenCalledTimes(1);
});

it('discards an edited draft when the destination is withdrawn', async () => {
  const host = props({
    destinations: [{ id: 'desk', label: 'Front desk', kinds: ['person'] }],
  });
  const { rerender } = render(<ContactImportDialog {...host} />);
  tap('Enter manually');
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
    target: { value: 'Discarded draft' },
  });
  rerender(<ContactImportDialog {...host} destinations={[]} />);
  expect(screen.queryByDisplayValue('Discarded draft')).not.toBeInTheDocument();
  rerender(<ContactImportDialog {...host} />);
  tap('Enter manually');
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('');
});

it('keeps a scan while Notes capability resolves and removes opted-in Notes if it is withdrawn', async () => {
  const host = props();
  const dialog = (contactNotes: boolean | null) => (
    <ContactImportDialog
      {...host}
      adapter={{ ...host.adapter, contactNotes }}
    />
  );
  const { rerender } = render(dialog(null));
  await scan();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.queryByText(/cannot prefill Notes/)).not.toBeInTheDocument();
  rerender(dialog(true));
  fireEvent.click(screen.getByRole('checkbox'));
  rerender(dialog(true));
  expect(screen.getByRole('checkbox')).toBeChecked();
  tap('Continue to editor');
  expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue(vcard);
  rerender(dialog(false));
  rerender(dialog(true));
  expect(
    screen.queryByRole('textbox', { name: 'Notes' })
  ).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue(
    'Alex Example'
  );
  tap('Save contact');
  await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
  expect(vi.mocked(host.onSave).mock.calls[0][0]).not.toHaveProperty(
    'scanNotes'
  );
});

it('returns to the method chooser without saving or carrying scan text into manual entry', async () => {
  const host = props({ initialName: 'Caller draft' });
  render(<ContactImportDialog {...host} />);
  await scan();
  fireEvent.click(screen.getByRole('checkbox'));
  tap('Continue to editor');
  tap('Back to add options');
  tap('Enter manually');
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue(
    'Caller draft'
  );
  expect(
    screen.queryByRole('textbox', { name: 'Notes' })
  ).not.toBeInTheDocument();
  expect(host.onClose).not.toHaveBeenCalled();
  expect(host.onSave).not.toHaveBeenCalled();
});

it('uses host labels and writing direction throughout the chooser and editor', () => {
  render(
    <ContactImportDialog
      {...props()}
      dir="rtl"
      labels={{
        manual: 'Custom manual',
        name: 'Custom name',
        save: 'Custom save',
      }}
    />
  );
  expect(screen.getByRole('dialog').closest('[dir]')).toHaveAttribute(
    'dir',
    'rtl'
  );
  tap('Custom manual');
  expect(screen.getByRole('textbox', { name: 'Custom name' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Custom save' })).toBeVisible();
});
