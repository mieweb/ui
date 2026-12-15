import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type {
  FieldDefinition,
  FormDefinition,
  SectionFieldDefinition,
  TextFieldDefinition,
} from '@esheet/core';
import { ContactImportDialog as RegistrationDialog } from '../../esheet-fields/ContactRegistrationProvider';
import {
  ContactImportDialog,
  type ContactImportDialogProps,
} from './ContactImportDialog';
import type {
  ContactCaptureAdapter,
  ContactScanCapabilities,
  ScanResult,
} from './contactImport';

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

const qrAvailable = { qr: 'available' } as const;
function props(
  overrides: Partial<
    ContactImportDialogProps & { adapter: ContactCaptureAdapter }
  > = {}
) {
  return {
    adapter: {
      capabilities: qrAvailable,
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

it('can add manually when the browser has no camera', async () => {
  const { onSave, onClose } = props();
  render(<ContactImportDialog onSave={onSave} onClose={onClose} />);
  expect(
    screen.queryByRole('button', { name: /scan|camera/i })
  ).not.toBeInTheDocument();
  expect(screen.queryByText(/license barcode/i)).not.toBeInTheDocument();
  tap('Enter manually');
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), {
    target: { value: 'Avery' },
  });
  tap('Save contact');
  await waitFor(() => expect(onClose).toHaveBeenCalledWith('saved'));
  expect(onSave).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'Avery' }),
    expect.any(AbortSignal)
  );
});

it('hides unsupported, unresolved and denied capture methods', () => {
  const host = props();
  const mounted = render(
    <ContactImportDialog {...host} adapter={{ scan: host.adapter.scan }} />
  );
  expect(
    screen.queryByRole('button', { name: /scan|camera/i })
  ).not.toBeInTheDocument();
  mounted.rerender(
    <ContactImportDialog
      {...host}
      adapter={{
        capabilities: {
          businessCard: 'denied',
          qr: 'available',
          driversLicense: 'unavailable',
        },
        scan: host.adapter.scan,
      }}
    />
  );
  expect(screen.getByRole('button', { name: 'Scan a QR code' })).toBeVisible();
  expect(
    screen.queryByRole('button', {
      name: /license|business card|enable camera/i,
    })
  ).not.toBeInTheDocument();
  expect(host.adapter.scan).not.toHaveBeenCalled();
});

it('requests camera access only on demand and applies per-method permission changes', async () => {
  let publish!: (value: ContactScanCapabilities) => void;
  const unsubscribe = vi.fn();
  const requestCameraAccess = vi.fn(async () => {
    publish({ qr: 'available', driversLicense: 'available' });
  });
  const host = props({
    adapter: {
      scan: vi.fn(),
      observeCapabilities(listener) {
        publish = listener;
        listener({
          qr: 'available',
          driversLicense: 'requestable',
          businessCard: 'unavailable',
        });
        return unsubscribe;
      },
      requestCameraAccess,
    },
  });
  const mounted = render(<ContactImportDialog {...host} />);
  expect(requestCameraAccess).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('button', { name: 'Scan a driver’s license' })
  ).not.toBeInTheDocument();
  tap('Enable camera');
  expect(requestCameraAccess).toHaveBeenCalledWith(expect.any(AbortSignal));
  expect(
    await screen.findByRole('button', { name: 'Scan a driver’s license' })
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: /business card|enable camera/i })
  ).not.toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Scan a QR code' })).toBeEnabled()
  );
  act(() => publish({ qr: 'denied', driversLicense: 'unavailable' }));
  expect(
    screen.queryByRole('button', { name: /scan|camera/i })
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Enter manually' })).toBeEnabled();
  mounted.unmount();
  expect(unsubscribe).toHaveBeenCalledOnce();
});

it('withdraws a stale permission prompt after denial and recovers on a new snapshot', async () => {
  let publish!: (value: ContactScanCapabilities) => void;
  const host = props({
    adapter: {
      scan: vi.fn(),
      observeCapabilities(listener) {
        publish = listener;
        listener({ qr: 'requestable' });
        return () => undefined;
      },
      requestCameraAccess: vi
        .fn()
        .mockRejectedValue(new Error('SCAN_PERMISSION')),
      openSettings: () => publish({ qr: 'available' }),
    },
  });
  render(<ContactImportDialog {...host} />);
  tap('Enable camera');
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Camera access is denied'
  );
  expect(
    screen.queryByRole('button', { name: /scan|enable camera/i })
  ).not.toBeInTheDocument();
  tap('Open settings');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Scan a QR code' })).toBeEnabled()
  );
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('aborts an in-flight scan on revocation and ignores a late capture and obsolete notifications', async () => {
  const capture = deferred<ScanResult>();
  let publish!: (value: ContactScanCapabilities) => void;
  const scan = vi.fn<ContactCaptureAdapter['scan']>(() => capture.promise);
  const host = props({
    adapter: {
      scan,
      observeCapabilities(listener) {
        publish = listener;
        listener({ qr: 'available' });
        return () => undefined;
      },
    },
  });
  const mounted = render(<ContactImportDialog {...host} />);
  tap('Scan a QR code');
  act(() => publish({ qr: 'denied' }));
  expect(scan.mock.calls[0][2]?.aborted).toBe(true);
  expect(
    screen.queryByRole('button', { name: 'Scan a QR code' })
  ).not.toBeInTheDocument();
  await act(async () => {
    capture.resolve({ status: 'captured', kind: 'barcode', value: vcard });
    await capture.promise;
  });
  expect(
    screen.queryByRole('dialog', { name: 'Review scan' })
  ).not.toBeInTheDocument();
  mounted.rerender(
    <ContactImportDialog
      {...host}
      adapter={{ scan, capabilities: { driversLicense: 'available' } }}
    />
  );
  act(() => publish({ qr: 'available' }));
  expect(
    screen.queryByRole('button', { name: 'Scan a QR code' })
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Scan a driver’s license' })
  ).toBeEnabled();
});

it('hides a decoder that failed its runtime check and keeps other supported modes usable', async () => {
  const host = props({
    adapter: {
      capabilities: { qr: 'available', driversLicense: 'available' },
      scan: vi.fn().mockRejectedValue(new Error('SCAN_UNAVAILABLE')),
    },
  });
  render(<ContactImportDialog {...host} />);
  tap('Scan a QR code');
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'scanner is unavailable'
  );
  expect(
    screen.queryByRole('button', { name: 'Scan a QR code' })
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Scan a driver’s license' })
  ).toBeEnabled();
});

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
    expect(screen.getByText('Alex Example')).toBeVisible();
    expect(
      screen.getByRole('textbox', { name: 'Email address 1' })
    ).toHaveValue('alex@example.com');
    fireEvent.click(screen.getByText('Company and job title'));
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
      capabilities: qrAvailable,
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
    fireEvent(document, new Event('visibilitychange'));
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
  const host = props({
    adapter: { capabilities: qrAvailable, contactNotes: true, scan: scanning },
  });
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
  tap('Add email address');
  const emails = screen.getByRole('textbox', { name: 'Email address 1' });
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

it('allows a destination to support Notes when the scanner defers to its policy', async () => {
  const host = props({
    destinations: [
      { id: 'local', label: 'Local', kinds: ['person'], contactNotes: true },
    ],
  });
  const view = (contactNotes?: boolean | null) => (
    <ContactImportDialog
      {...host}
      adapter={{ ...host.adapter, contactNotes }}
    />
  );
  const mounted = render(view());
  await scan();
  expect(
    screen.getByRole('checkbox', { name: 'Include full scan details in Notes' })
  ).not.toBeChecked();
  mounted.rerender(view(null));
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  mounted.rerender(view(false));
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(
    screen.getByText('This contact destination cannot prefill Notes.')
  ).toBeVisible();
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
  expect(screen.getByText('Alex Example')).toBeVisible();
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

function nativeActivity() {
  type Observer = NonNullable<ContactCaptureAdapter['observeActivity']>;
  let listener: Parameters<Observer>[0] | undefined;
  const observeActivity: Observer = (next) => {
    listener = next;
    next('active');
    return () => {
      listener = undefined;
    };
  };
  return {
    observeActivity,
    set: (state: Parameters<NonNullable<typeof listener>>[0]) =>
      act(() => listener?.(state)),
  };
}

it('resumes native capture and save after temporary permission prompts', async () => {
  const capture = deferred<ScanResult>();
  const save = deferred<boolean>();
  const activity = nativeActivity();
  const host = props({
    adapter: {
      capabilities: qrAvailable,
      ...activity,
      scan: vi.fn(() => capture.promise),
    },
    onSave: vi.fn(() => save.promise),
  });
  render(<ContactImportDialog {...host} />);
  tap('Scan a QR code');
  activity.set('inactive');
  await act(async () => {
    capture.resolve({ status: 'captured', kind: 'barcode', value: vcard });
    await capture.promise;
  });
  expect(screen.queryByText('alex@example.com')).not.toBeInTheDocument();
  activity.set('active');
  await screen.findByRole('dialog', { name: 'Review scan' });
  tap('Continue to editor');
  tap('Save contact');
  const signal = vi.mocked(host.onSave).mock.calls[0][1];
  activity.set('inactive');
  expect(signal.aborted).toBe(false);
  await act(async () => {
    save.resolve(true);
    await save.promise;
  });
  expect(host.onClose).not.toHaveBeenCalled();
  activity.set('active');
  await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
});

it('drops a displayed review on inactivity and invalidates a native capture when actually backgrounded', async () => {
  const activity = nativeActivity();
  const pending = deferred<ScanResult>();
  const adapter: ContactCaptureAdapter = props().adapter;
  const scanContact = vi
    .fn(adapter.scan)
    .mockImplementationOnce(adapter.scan)
    .mockImplementationOnce(() => pending.promise);
  const host = props({
    adapter: {
      capabilities: qrAvailable,
      scan: scanContact,
      observeActivity: activity.observeActivity,
    },
  });
  render(<ContactImportDialog {...host} />);
  await scan();
  activity.set('inactive');
  activity.set('active');
  expect(screen.queryByText('alex@example.com')).not.toBeInTheDocument();
  tap('Scan a QR code');
  activity.set('inactive');
  const captureSignal = vi.mocked(host.adapter.scan).mock.calls[1][2];
  expect(captureSignal?.aborted).toBe(false);
  activity.set('background');
  activity.set('active');
  expect(captureSignal?.aborted).toBe(true);
  await act(async () => {
    pending.resolve({ status: 'captured', kind: 'barcode', value: vcard });
    await pending.promise;
  });
  expect(screen.getByRole('button', { name: 'Enter manually' })).toBeVisible();
  expect(screen.queryByText('alex@example.com')).not.toBeInTheDocument();
});

it('clears a backgrounded save and ignores late native confirmation', async () => {
  const activity = nativeActivity();
  const pending = deferred<boolean>();
  const host = props({
    initialName: 'Temporary',
    adapter: { ...props().adapter, observeActivity: activity.observeActivity },
    onSave: vi.fn(() => pending.promise),
  });
  render(<ContactImportDialog {...host} />);
  tap('Enter manually');
  tap('Save contact');
  const signal = vi.mocked(host.onSave).mock.calls[0][1];
  activity.set('inactive');
  activity.set('background');
  activity.set('active');
  expect(signal.aborted).toBe(true);
  await act(async () => {
    pending.resolve(true);
    await pending.promise;
  });
  expect(host.onClose).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Enter manually' })).toBeVisible();
});

it('aborts a Notes-bearing write on revocation and can retry without Notes before the old write resolves', async () => {
  const pending = deferred<boolean>();
  const write = vi
    .fn()
    .mockImplementationOnce(() => pending.promise)
    .mockResolvedValue(true);
  const host = props({ onSave: write });
  const { rerender } = render(<ContactImportDialog {...host} />);
  await scan();
  fireEvent.click(screen.getByRole('checkbox'));
  tap('Continue to editor');
  tap('Save contact');
  expect(write.mock.calls[0][0].scanNotes).toBe(vcard);
  const first = write.mock.calls[0][1] as AbortSignal;
  rerender(
    <ContactImportDialog
      {...host}
      adapter={{ ...host.adapter, contactNotes: false }}
    />
  );
  expect(first.aborted).toBe(true);
  expect(screen.getByRole('alert')).toHaveTextContent('Notes access changed');
  tap('Save contact');
  await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
  expect(write.mock.calls[1][0]).not.toHaveProperty('scanNotes');
  await act(async () => {
    pending.resolve(true);
    await pending.promise;
  });
  expect(host.onClose).toHaveBeenCalledTimes(1);
});

it('requires Notes permission and separate consent for the chosen destination', async () => {
  const host = props({
    destinations: [
      {
        id: 'public',
        label: 'Shared book',
        kinds: ['person'],
        contactNotes: false,
      },
      {
        id: 'private',
        label: 'Private book',
        kinds: ['person'],
        contactNotes: true,
      },
    ],
  });
  render(<ContactImportDialog {...host} />);
  await scan();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  const select = (id: string) =>
    fireEvent.change(screen.getByRole('combobox', { name: 'Save to' }), {
      target: { value: id },
    });
  select('private');
  fireEvent.click(screen.getByRole('checkbox'));
  select('public');
  select('private');
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  fireEvent.click(screen.getByRole('checkbox'));
  tap('Continue to editor');
  expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue(vcard);
  select('public');
  select('private');
  expect(
    screen.queryByRole('textbox', { name: 'Notes' })
  ).not.toBeInTheDocument();
  select('public');
  tap('Save contact');
  await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
  expect(vi.mocked(host.onSave).mock.calls[0][0]).toHaveProperty(
    'destination',
    'public'
  );
  expect(vi.mocked(host.onSave).mock.calls[0][0]).not.toHaveProperty(
    'scanNotes'
  );
});

it('checks the UTF-8 bound on edited Notes and accepts a corrected draft at the limit', async () => {
  const host = props();
  render(<ContactImportDialog {...host} />);
  await scan();
  fireEvent.click(screen.getByRole('checkbox'));
  tap('Continue to editor');
  const notes = screen.getByRole('textbox', { name: 'Notes' });
  const limit = '🌱'.repeat(8192);
  fireEvent.change(notes, { target: { value: limit + 'é' } });
  tap('Save contact');
  expect(host.onSave).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('32 KiB');
  expect(notes).toHaveValue(limit + 'é');
  fireEvent.change(notes, { target: { value: limit } });
  tap('Save contact');
  await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
  expect(vi.mocked(host.onSave).mock.calls[0][0].scanNotes).toBe(limit);
});

it('edits one structured name field without flattening the imported name', async () => {
  const host = props({
    adapter: {
      capabilities: qrAvailable,
      scan: async () => ({
        status: 'captured',
        kind: 'barcode',
        value: vcard.replace(
          'N:Example;Alex;;;',
          'N:Example;Alex;Taylor;Dr.;Jr.'
        ),
      }),
    },
  });
  render(<ContactImportDialog {...host} />);
  await scan();
  tap('Continue to editor');
  expect(screen.getByText('Dr. Alex Taylor Example Jr.')).toBeVisible();
  fireEvent.change(screen.getByRole('textbox', { name: 'First name' }), {
    target: { value: 'Avery' },
  });
  tap('Save contact');
  await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
  expect(vi.mocked(host.onSave).mock.calls[0][0]).toMatchObject({
    name: 'Dr. Avery Taylor Example Jr.',
    draft: {
      firstName: 'Avery',
      middleName: 'Taylor',
      namePrefix: 'Dr.',
      nameSuffix: 'Jr.',
      lastName: 'Example',
    },
  });
});

it.each(['disappears', 'is masked', 'expires'] as const)(
  'withdraws an in-flight duplicate open when the candidate %s',
  async (change) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const pending = deferred<boolean>();
    const match = {
      source: 'ehr',
      ref: 'opaque',
      label: 'Allowed chart',
      state: 'visible' as const,
      emails: ['alex@example.com'],
      expiresAt: new Date(Date.now() + 4000).toISOString(),
    };
    const host = props({
      candidates: [match],
      onViewExisting: vi.fn(() => pending.promise),
    });
    const { rerender } = render(<ContactImportDialog {...host} />);
    await scan();
    tap('View existing contact Allowed chart');
    const signal = vi.mocked(host.onViewExisting!).mock.calls[0][1];
    if (change === 'expires') {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4001);
      });
    } else {
      rerender(
        <ContactImportDialog
          {...host}
          candidates={
            change === 'disappears' ? [] : [{ ...match, state: 'masked' }]
          }
        />
      );
    }
    expect(signal.aborted).toBe(true);
    expect(screen.queryByText('Allowed chart')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Continue to editor' })
    ).toBeEnabled();
    await act(async () => {
      pending.resolve(true);
      await pending.promise;
    });
    expect(host.onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Review scan' })).toBeVisible();
  }
);

it('creates labeled vCard properties and keeps preferred and custom metadata attached to the right values', async () => {
  const host = props();
  render(<ContactImportDialog {...host} />);
  tap('Enter manually');
  const value = (name: string, text: string) =>
    fireEvent.change(screen.getByRole('textbox', { name }), {
      target: { value: text },
    });
  const type = (name: string, kind: string) =>
    fireEvent.change(screen.getByRole('combobox', { name }), {
      target: { value: kind },
    });
  value('Phone number 1', '+1 317 555 0101');
  tap('Add phone number');
  expect(screen.getByRole('textbox', { name: 'Phone number 2' })).toHaveFocus();
  type('Phone type 2', 'work,fax');
  value('Phone number 2', '+1 317 555 0122');
  tap('Options for phone number 2');
  tap('Preferred phone number 2');
  tap('Add email address');
  type('Email type 1', '#custom');
  expect(
    screen.getByRole('textbox', { name: 'Custom label for email address 1' })
  ).toHaveFocus();
  value('Email address 1', 'billing@example.org');
  tap('Save contact');
  expect(host.onSave).not.toHaveBeenCalled();
  expect(
    screen.getByRole('textbox', { name: 'Custom label for email address 1' })
  ).toHaveFocus();
  expect(screen.getByRole('alert')).toHaveTextContent('Enter a custom label');
  value('Custom label for email address 1', 'Billing');
  tap('Add website');
  value('Website 1', 'https://example.org');
  tap('Add address');
  type('Address type 1', 'work');
  value('Street', '110 Example Ave');
  value('Apartment, suite or unit', 'Suite 201');
  value('PO box', 'Box 17');
  value('City', 'Fort Wayne');
  tap('Save contact');
  await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
  expect(vi.mocked(host.onSave).mock.calls[0][0]).toMatchObject({
    name: '+1 317 555 0122',
    draft: {
      phones: ['+1 317 555 0101', '+1 317 555 0122'],
      methods: {
        phones: [
          { value: '+1 317 555 0101', types: ['cell'] },
          { value: '+1 317 555 0122', types: ['work', 'fax'], preference: 1 },
        ],
        emails: [{ value: 'billing@example.org', label: 'Billing' }],
        urls: [{ value: 'https://example.org', types: ['work'] }],
      },
      addresses: [
        {
          types: ['work'],
          street: '110 Example Ave',
          extendedAddress: 'Suite 201',
          poBox: 'Box 17',
          city: 'Fort Wayne',
        },
      ],
    },
  });
});

it('retains compound types, Apple labels and preference ranks from a scanned vCard when another row changes', async () => {
  const host = props({
    adapter: {
      capabilities: qrAvailable,
      scan: async () => ({
        status: 'captured',
        kind: 'barcode',
        value: vcard.replace(
          'EMAIL:alex@example.com',
          [
            'item1.TEL;TYPE=work,voice;PREF=7:+1 317 555 0111',
            'item1.X-ABLabel:Care team',
            'TEL;TYPE=video;PREF=3:+1 317 555 0112',
            'TEL;TYPE=cell:+1 317 555 0113',
          ].join('\n')
        ),
      }),
    },
  });
  render(<ContactImportDialog {...host} />);
  await scan();
  tap('Continue to editor');
  tap('Options for phone number 3');
  tap('Remove phone number 3');
  expect(screen.getByRole('textbox', { name: 'Phone number 2' })).toHaveFocus();
  fireEvent.change(screen.getByRole('textbox', { name: 'Phone number 2' }), {
    target: { value: '+1 317 555 0114' },
  });
  tap('Save contact');
  await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
  expect(vi.mocked(host.onSave).mock.calls[0][0].draft.methods?.phones).toEqual(
    [
      {
        value: '+1 317 555 0111',
        types: ['work', 'voice'],
        label: 'Care team',
        preference: 7,
      },
      { value: '+1 317 555 0114', types: ['video'], preference: 3 },
    ]
  );
});

const mrn = {
  label: 'North Clinic · MRN',
  system: 'https://north.example.org/ids/mrn',
  type: {
    coding: [
      { system: 'http://terminology.hl7.org/CodeSystem/v2-0203', code: 'MR' },
    ],
  },
  assigner: { reference: 'Organization/north', display: 'North Clinic' },
};
const outsideMrn = {
  ...mrn,
  system: 'https://outside.example.org/mrn',
  label: 'Outside Clinic · MRN',
  assigner: { display: 'Outside Clinic' },
};
function pick(name: string, option: string) {
  const control = screen.getByRole<HTMLSelectElement>('combobox', { name });
  const value = Array.from(control.options).find(
    (item) => item.text === option
  )?.value;
  expect(value).toBeDefined();
  fireEvent.change(control, { target: { value } });
}
function fill(name: string, value: string) {
  fireEvent.change(screen.getByRole('textbox', { name }), {
    target: { value },
  });
}
it('keeps identical identifier strings in their selected namespaces and validates incomplete rows', async () => {
  const config = props({
    identifierOptions: [
      mrn,
      outsideMrn,
      { ...mrn, system: 'North Clinic', label: 'Invalid namespace' },
    ],
  });
  render(<ContactImportDialog {...config} />);
  tap('Enter manually');
  fill('Name', 'Sample');
  tap('Add identifier');
  expect(
    screen.getByRole('combobox', { name: 'Numbering system 1' })
  ).toHaveFocus();
  expect(
    screen.queryByRole('option', { name: 'Add a numbering system…' })
  ).toBeNull();
  expect(
    screen.queryByRole('option', { name: 'Invalid namespace' })
  ).not.toBeInTheDocument();
  tap('Save contact');
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Choose the numbering system'
  );
  pick('Numbering system 1', mrn.label);
  tap('Save contact');
  expect(
    screen.getByRole('textbox', { name: 'Identifier value 1' })
  ).toHaveFocus();
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Enter a valid identifier'
  );
  fill('Identifier value 1', '004271');
  tap('Add identifier');
  pick('Numbering system 2', outsideMrn.label);
  fill('Identifier value 2', '004271');
  tap('Add identifier');
  tap('Remove identifier 3');
  tap('Save contact');
  await waitFor(() => expect(config.onClose).toHaveBeenCalledWith('saved'));
  expect(config.onSave).toHaveBeenCalledWith(
    expect.objectContaining({
      draft: {
        firstName: 'Sample',
        identifiers: [mrn, outsideMrn].map(({ system, type, assigner }) => ({
          system,
          type,
          assigner,
          value: '004271',
        })),
      },
    }),
    expect.any(AbortSignal)
  );
});
it('retries creation from scanned review, reuses the host definition and preserves the contact draft', async () => {
  const create = vi
    .fn<NonNullable<ContactImportDialogProps['onCreateIdentifierOption']>>()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(outsideMrn);
  const config = props({
    identifierOptions: [mrn],
    onCreateIdentifierOption: create,
  });
  render(<ContactImportDialog {...config} />);
  await scan();
  tap('Continue to editor');
  tap('Add identifier');
  pick('Numbering system 1', 'Add a numbering system…');
  expect(
    screen.getByRole('textbox', { name: 'Issuing authority' })
  ).toHaveFocus();
  tap('Add numbering system');
  expect(create).not.toHaveBeenCalled();
  fill('Issuing authority', 'Outside Clinic');
  fill('Short name', 'OC');
  tap('Add numbering system');
  await screen.findByText(
    'Could not add the numbering system. Check the issuer and try again.'
  );
  expect(
    screen.getByRole('textbox', { name: 'Issuing authority' })
  ).toHaveValue('Outside Clinic');
  tap('Add numbering system');
  const system = await screen.findByRole<HTMLSelectElement>('combobox', {
    name: 'Numbering system 1',
  });
  expect(system.selectedOptions[0].text).toBe(outsideMrn.label);
  expect(create).toHaveBeenCalledWith(
    {
      issuer: 'Outside Clinic',
      shortName: 'OC',
      type: {
        coding: [{ ...mrn.type.coding[0], display: 'Medical record number' }],
      },
    },
    expect.any(AbortSignal)
  );
  fill('Identifier value 1', 'X-005');
  tap('Add identifier');
  pick('Numbering system 2', outsideMrn.label);
  tap('Remove identifier 2');
  tap('Save contact');
  await waitFor(() => expect(config.onClose).toHaveBeenCalledWith('saved'));
  expect(config.onSave).toHaveBeenCalledWith(
    expect.objectContaining({
      name: 'Alex Example',
      draft: expect.objectContaining({
        emails: ['alex@example.com'],
        identifiers: [
          expect.objectContaining({
            system: outsideMrn.system,
            value: 'X-005',
          }),
        ],
      }),
    }),
    expect.any(AbortSignal)
  );
});
it('validates the authority prefix and OID and saves the raw identifier separately', async () => {
  const uuid = 'c470da06-2dd1-4d02-af65-f55232c2c01c';
  const oid = '1.3.6.1.4.1.32473.1';
  const authority = {
    uuid,
    oid,
    shortName: 'EH',
    longName: 'Enterprise Health',
  };
  const enterprise = {
    ...mrn,
    system: 'urn:uuid:' + uuid,
    label: authority.shortName,
    assigner: { display: authority.longName },
    authority,
  };
  const create = vi.fn<
    NonNullable<ContactImportDialogProps['onCreateIdentifierOption']>
  >(() => enterprise);
  const config = props({ onCreateIdentifierOption: create });
  render(<ContactImportDialog {...config} />);
  tap('Enter manually');
  fill('Name', 'Sample');
  tap('Add identifier');
  pick('Numbering system 1', 'Add a numbering system…');
  fill('Issuing authority', 'Enterprise Health');
  fill('Short name', 'EH-');
  tap('Add numbering system');
  const shortName = screen.getByRole('textbox', { name: 'Short name' });
  expect(shortName).toHaveFocus();
  expect(shortName).toHaveAttribute('aria-invalid', 'true');
  expect(create).not.toHaveBeenCalled();

  fill('Short name', 'EH');
  fill('Object identifier (OID)', '2.01.1');
  tap('Add numbering system');
  const objectId = screen.getByRole('textbox', {
    name: 'Object identifier (OID)',
  });
  expect(objectId).toHaveFocus();
  expect(objectId).toHaveAccessibleDescription(/valid dotted OID/);
  expect(create).not.toHaveBeenCalled();

  fill('Object identifier (OID)', 'urn:oid:' + oid);
  tap('Add numbering system');
  const value = await screen.findByRole('textbox', {
    name: 'Identifier value 1',
  });
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      issuer: 'Enterprise Health',
      shortName: 'EH',
      oid,
    }),
    expect.any(AbortSignal)
  );
  expect(value).toHaveAccessibleDescription('EH-');
  expect(
    screen.getByRole('combobox', { name: 'Numbering system 1' })
  ).toHaveDisplayValue('EH · Enterprise Health');
  fill('Identifier value 1', '0018-2');
  tap('Save contact');
  await waitFor(() => expect(config.onClose).toHaveBeenCalledWith('saved'));
  expect(vi.mocked(config.onSave).mock.calls[0][0].draft.identifiers).toEqual([
    {
      system: enterprise.system,
      type: enterprise.type,
      assigner: enterprise.assigner,
      authority,
      value: '0018-2',
    },
  ]);
});
it('aborts pending numbering system creation on Back and ignores late results', async () => {
  const pending = deferred<typeof outsideMrn>();
  const create = vi.fn<
    NonNullable<ContactImportDialogProps['onCreateIdentifierOption']>
  >(() => pending.promise);
  const config = props({ onCreateIdentifierOption: create });
  render(<ContactImportDialog {...config} />);
  tap('Enter manually');
  fill('Name', 'Sample');
  tap('Add identifier');
  pick('Numbering system 1', 'Add a numbering system…');
  fill('Issuing authority', 'Outside Clinic');
  fill('Short name', 'OC');
  tap('Add numbering system');
  expect(
    screen.getByRole('button', { name: 'Add numbering system' })
  ).toBeDisabled();
  tap('Back to contact');
  expect(create.mock.calls[0][1].aborted).toBe(true);
  await act(async () => pending.resolve(outsideMrn));
  expect(
    screen.getByRole('combobox', { name: 'Numbering system 1' })
  ).toHaveFocus();
  expect(
    screen.queryByRole('option', { name: outsideMrn.label })
  ).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Sample');
});

it('withdraws the creation capability while its request is pending', async () => {
  const pending = deferred<typeof outsideMrn>();
  const create = vi.fn<
    NonNullable<ContactImportDialogProps['onCreateIdentifierOption']>
  >(() => pending.promise);
  const config = props({
    identifierOptions: [mrn],
    onCreateIdentifierOption: create,
  });
  const { rerender } = render(<ContactImportDialog {...config} />);
  tap('Enter manually');
  tap('Add identifier');
  pick('Numbering system 1', mrn.label);
  fill('Identifier value 1', '004271');
  pick('Numbering system 1', 'Add a numbering system…');
  fill('Issuing authority', 'Outside Clinic');
  fill('Short name', 'OC');
  tap('Add numbering system');
  rerender(
    <ContactImportDialog {...config} onCreateIdentifierOption={undefined} />
  );
  expect(create.mock.calls[0][1].aborted).toBe(true);
  await act(async () => pending.resolve(outsideMrn));
  expect(
    screen.queryByRole('option', { name: 'Add a numbering system…' })
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('option', { name: outsideMrn.label })
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole<HTMLSelectElement>('combobox', {
      name: 'Numbering system 1',
    }).selectedOptions[0].text
  ).toBe(mrn.label);
  expect(
    screen.getByRole('textbox', { name: 'Identifier value 1' })
  ).toHaveValue('004271');
});

function nativeSection(
  part: string,
  fields: FieldDefinition[] = [],
  sectionCollapse?: 'expanded' | 'collapsed'
): SectionFieldDefinition {
  return {
    id: 'group-' + part,
    fieldType: 'section',
    _sourceData: { contact: { part } },
    fields,
    ...(sectionCollapse && { sectionCollapse }),
  };
}
function nativeText(
  id: string,
  inputType: TextFieldDefinition['inputType'],
  contact: Record<string, unknown>,
  options: Partial<TextFieldDefinition> = {}
): TextFieldDefinition {
  return {
    id,
    fieldType: 'text',
    inputType,
    _sourceData: { contact },
    ...options,
  };
}
function registrationForm(
  ...sections: SectionFieldDefinition[]
): FormDefinition {
  return {
    id: 'test-registration',
    pages: [
      {
        id: 'registration',
        fields: [
          nativeSection('name', [
            nativeText(
              'patient-name',
              'string',
              { part: 'displayName' },
              { question: 'Contact name' }
            ),
          ]),
          ...sections,
        ],
      },
    ],
  };
}
async function authoredName() {
  // Native eSheet and its field renderer are loaded when the user enters the editor.
  await act(async () => {
    await vi.dynamicImportSettled();
  });
  return screen.findByRole('textbox', { name: 'Contact name' });
}
async function startRegistration(mode = 'Enter manually') {
  await act(async () => {
    await vi.dynamicImportSettled();
  });
  const button = () => screen.getByRole('button', { name: mode });
  await waitFor(() => expect(button()).toBeEnabled());
  fireEvent.click(button());
  if (mode === 'Enter manually') await authoredName();
  else await screen.findByRole('dialog', { name: 'Review scan' });
}

it('uses registration defaults after scan review and omits hidden structured email from matching and save', async () => {
  const host = props({
    registrationTemplate: registrationForm(
      nativeSection('phones', [
        nativeText(
          'work-phone',
          'tel',
          { types: ['work'] },
          { defaultAnswer: '+1 317 555 0178' }
        ),
      ])
    ),
    candidates: [
      {
        source: 'local',
        ref: 'same-email',
        state: 'visible',
        label: 'Email Match',
        emails: ['alex@example.com'],
      },
    ],
  });
  render(<RegistrationDialog {...host} />);
  await startRegistration('Scan a QR code');
  expect(screen.queryByText('Email Match')).not.toBeInTheDocument();
  expect(
    screen.queryByText('alex@example.com', { exact: true })
  ).not.toBeInTheDocument();
  tap('Continue to editor');
  expect(await authoredName()).toHaveValue('Alex Example');
  expect(
    screen.queryByRole('region', { name: 'Email addresses' })
  ).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Phone number 1' })).toHaveValue(
    '+1 317 555 0178'
  );
  tap('Save contact');
  await waitFor(() => expect(host.onSave).toHaveBeenCalledOnce());
  const saved = vi.mocked(host.onSave).mock.calls[0][0];
  expect(saved.draft.methods?.phones).toEqual([
    { types: ['work'], value: '+1 317 555 0178' },
  ]);
  expect(saved.draft).not.toHaveProperty('emails');
  expect(saved.draft.methods).not.toHaveProperty('emails');
  // The first native editor import also instruments the eSheet graph under coverage.
}, 30_000);

it('opens a collapsed required slot on submit and preserves both email types', async () => {
  const host = props({
    registrationTemplate: registrationForm(
      nativeSection(
        'emails',
        [
          nativeText(
            'work-email',
            'email',
            { types: ['work'] },
            { required: true }
          ),
          nativeText('home-email', 'email', { types: ['home'] }),
        ],
        'collapsed'
      )
    ),
  });
  render(<RegistrationDialog {...host} />);
  await startRegistration();
  fill('Contact name', 'Avery');
  const disclosure = screen.getByRole('button', { name: 'Email addresses' });
  expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('textbox', { name: 'Email address 1' })).toBeNull();
  tap('Save contact');
  expect(disclosure).toHaveAttribute('aria-expanded', 'true');
  const required = screen.getByRole('textbox', { name: 'Email address 1' });
  expect(required).toBeRequired();
  expect(required).toHaveFocus();
  expect(required).toHaveAccessibleDescription(/Work.*required field/i);
  expect(host.onSave).not.toHaveBeenCalled();
  fill('Email address 1', 'avery@work.example');
  fill('Email address 2', 'avery@home.example');
  tap('Email addresses');
  tap('Save contact');
  await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
  expect(vi.mocked(host.onSave).mock.calls[0][0].draft.methods?.emails).toEqual(
    [
      { types: ['work'], value: 'avery@work.example' },
      { types: ['home'], value: 'avery@home.example' },
    ]
  );
});

it('requests a server-issued number without a value and can leave a preselected manual identifier blank', async () => {
  const host = props({
    registrationTemplate: registrationForm(
      nativeSection('identifiers', [
        nativeText(
          'mrn',
          'string',
          { system: mrn.system, assignment: 'server' },
          { readOnly: true }
        ),
        nativeText('outside-mrn', 'string', {
          system: outsideMrn.system,
          assignment: 'manual',
        }),
      ])
    ),
    identifierOptions: [mrn, outsideMrn],
    onCreateIdentifierOption: vi.fn(),
  });
  render(<RegistrationDialog {...host} />);
  await startRegistration();
  fill('Contact name', 'Avery');
  expect(
    screen.getByText('Assigned by the server when you save')
  ).toBeVisible();
  expect(screen.getByText(mrn.label)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Add identifier' })).toBeNull();
  expect(
    screen.queryByRole('combobox', { name: /Numbering system/ })
  ).toBeNull();
  const manual = screen.getByRole('textbox', { name: 'Identifier value 1' });
  expect(manual).toHaveAccessibleDescription(outsideMrn.label);
  expect(manual).not.toBeRequired();
  tap('Save contact');
  await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
  expect(vi.mocked(host.onSave).mock.calls[0][0]).toMatchObject({
    identifierRequests: [
      { system: mrn.system, assigner: mrn.assigner, type: mrn.type },
    ],
    draft: { firstName: 'Avery' },
  });
  expect(
    vi.mocked(host.onSave).mock.calls[0][0].draft.identifiers
  ).toBeUndefined();
  expect(
    vi.mocked(host.onSave).mock.calls[0][0].identifierRequests?.[0]
  ).not.toHaveProperty('value');
});

it('accepts a required postal address with only a postal code', async () => {
  const host = props({
    registrationTemplate: registrationForm(
      nativeSection(
        'addresses',
        [
          {
            id: 'home-address',
            fieldType: 'section',
            required: true,
            _sourceData: { contact: { types: ['home'] } },
            fields: [
              nativeText('postal-code', 'string', { part: 'postalCode' }),
            ],
          },
        ],
        'collapsed'
      )
    ),
  });
  render(<RegistrationDialog {...host} />);
  await startRegistration();
  fill('Contact name', 'Avery');
  tap('Save contact');
  expect(
    screen.queryByRole('textbox', { name: 'Street' })
  ).not.toBeInTheDocument();
  const postalCode = screen.getByRole('textbox', { name: 'Postal code' });
  expect(postalCode).toHaveFocus();
  expect(postalCode).not.toBeRequired();
  expect(postalCode).toHaveAccessibleDescription(
    'Enter at least one address detail.'
  );
  fill('Postal code', '46802');
  tap('Save contact');
  await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
  expect(vi.mocked(host.onSave).mock.calls[0][0].draft.addresses).toEqual([
    { types: ['home'], postalCode: '46802' },
  ]);
});

it('keeps an uncollected scanned street out of contact review, the saved address, and the native response', async () => {
  const host = props({
    registrationTemplate: registrationForm(
      nativeSection('addresses', [
        {
          id: 'home-address',
          fieldType: 'section',
          _sourceData: { contact: { types: ['home'] } },
          fields: [nativeText('postal', 'string', { part: 'postalCode' })],
        },
      ])
    ),
    adapter: {
      capabilities: qrAvailable,
      scan: async () => ({
        status: 'captured',
        kind: 'barcode',
        value: vcard.replace(
          'END:VCARD',
          'ADR;TYPE=home:;;49 Private Lane;Private Town;IN;46802;US\nEND:VCARD'
        ),
      }),
    },
  });
  render(<RegistrationDialog {...host} />);
  await startRegistration('Scan a QR code');
  const suggested = screen
    .getAllByRole('definition')
    .map((entry) => entry.textContent);
  expect(suggested.join(' ')).not.toContain('49 Private Lane');
  tap('Continue to editor');
  expect(await authoredName()).toHaveValue('Alex Example');
  expect(
    screen.queryByRole('textbox', { name: 'Street' })
  ).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Postal code' })).toHaveValue(
    '46802'
  );
  tap('Save contact');
  await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
  const [contact, , response] = vi.mocked(host.onSave).mock.calls[0];
  expect(contact.draft.addresses).toEqual([
    { types: ['home'], postalCode: '46802' },
  ]);
  expect(response).toMatchObject({ postal: { answer: '46802' } });
  expect(JSON.stringify(response)).not.toContain('49 Private Lane');
});

const invalidRegistrationForms: [string, FormDefinition][] = [
  [
    'nine required phone slots',
    registrationForm(
      nativeSection(
        'phones',
        Array.from({ length: 9 }, (_, i) =>
          nativeText(
            'mobile-' + i,
            'tel',
            { types: ['cell'] },
            { required: true }
          )
        )
      )
    ),
  ],
  [
    'nine server assignments',
    registrationForm(
      nativeSection(
        'identifiers',
        Array.from({ length: 9 }, (_, i) =>
          nativeText(
            'mrn-' + i,
            'string',
            { system: mrn.system + '/' + i, assignment: 'server' },
            { readOnly: true }
          )
        )
      )
    ),
  ],
  ...(['manual', 'server'] as const).map(
    (assignment): [string, FormDefinition] => [
      'an unavailable ' + assignment + ' numbering system',
      registrationForm(
        nativeSection('identifiers', [
          nativeText(
            'unknown-id',
            'string',
            { assignment, system: 'https://unlisted.example/mrn' },
            { readOnly: assignment === 'server' }
          ),
        ])
      ),
    ]
  ),
];

it.each(invalidRegistrationForms)(
  'blocks incomplete registration for %s in the chooser',
  async (_label, template) => {
    const host = props({
      registrationTemplate: template,
      identifierOptions: [mrn],
    });
    render(<RegistrationDialog {...host} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ask your administrator to check the contact template'
    );
    expect(
      screen.getByRole('button', { name: 'Enter manually' })
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Scan a QR code' })
    ).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: 'Save contact' })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(host.onSave).not.toHaveBeenCalled();
    tap('Cancel');
    expect(host.onClose).toHaveBeenCalledWith('cancel');
  }
);

it('collects only native questions even when unused directory entries are invalid', async () => {
  const host = props({
    registrationTemplate: registrationForm(),
    identifierOptions: [{ ...mrn, label: '' }],
  });
  render(<RegistrationDialog {...host} />);
  await startRegistration();
  fill('Contact name', 'Avery');
  tap('Save contact');
  await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
  expect(host.onSave).toHaveBeenCalledWith(
    { name: 'Avery', kind: 'person', draft: { firstName: 'Avery' } },
    expect.any(AbortSignal),
    { 'patient-name': { answer: 'Avery' } }
  );
});

it('aborts a pending native form save when the catalog withdraws its assigning authority', async () => {
  const completion = deferred<boolean>();
  const write = vi.fn<NonNullable<ContactImportDialogProps['onSave']>>(
    () => completion.promise
  );
  const host = props({
    registrationTemplate: registrationForm(
      nativeSection('identifiers', [
        nativeText(
          'mrn',
          'string',
          { system: mrn.system, assignment: 'server' },
          { readOnly: true }
        ),
      ])
    ),
    identifierOptions: [mrn],
    onSave: write,
  });
  const { rerender } = render(<RegistrationDialog {...host} />);
  await startRegistration();
  fill('Contact name', 'Casey');
  tap('Save contact');
  await waitFor(() => expect(write).toHaveBeenCalledOnce());
  const [saved, signal] = write.mock.calls[0];
  expect(saved.identifierRequests).toMatchObject([{ system: mrn.system }]);
  rerender(<RegistrationDialog {...host} identifierOptions={[]} />);
  await waitFor(() => expect(signal.aborted).toBe(true));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Ask your administrator to check the contact template'
  );
  await act(async () => completion.resolve(true));
  expect(host.onClose).not.toHaveBeenCalledWith('saved');
  expect(screen.getByRole('button', { name: 'Enter manually' })).toBeDisabled();
});

it('keeps scanned Notes out of a native registration until the user consents', async () => {
  const host = props({
    registrationTemplate: registrationForm(
      nativeSection('notes', [
        {
          id: 'scan-notes',
          fieldType: 'longtext',
          question: 'Notes',
          _sourceData: { contact: { part: 'notes' } },
        },
      ])
    ),
  });
  render(<RegistrationDialog {...host} />);
  await startRegistration('Scan a QR code');
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  tap('Continue to editor');
  expect(await authoredName()).toHaveValue('Alex Example');
  expect(
    screen.queryByRole('textbox', { name: 'Notes' })
  ).not.toBeInTheDocument();
  tap('Save contact');
  await waitFor(() => expect(host.onClose).toHaveBeenCalledWith('saved'));
  expect(vi.mocked(host.onSave).mock.calls[0][0]).not.toHaveProperty(
    'scanNotes'
  );
});

it('keeps an authored form closed when the host has no eSheet registration provider', async () => {
  const host = props({ registrationTemplate: registrationForm() });
  render(<ContactImportDialog {...host} />);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    /registration form/i
  );
  expect(screen.getByRole('button', { name: 'Enter manually' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Scan a QR code' })).toBeDisabled();
  tap('Cancel');
  expect(host.onClose).toHaveBeenCalledWith('cancel');
  expect(host.onSave).not.toHaveBeenCalled();
});
