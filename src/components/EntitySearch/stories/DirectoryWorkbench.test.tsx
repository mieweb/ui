import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { formDefinitionSchema } from '@esheet/core';
import { DirectoryWorkbench } from './DirectoryWorkbench';
import * as examples from '../demo/registrationForms';
// Load the optional eSheet package before timed DOM interactions.
import '../../ContactImport/ContactRegistrationFields';
import { sessionHeader, type EntitySearchPage } from '../entitySearchClient';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(['background', 'search denial'])(
  'retains a session after %s when revocation fails and retries closure',
  async (reason) => {
    const policy = { discoveryScope: 'myPartitions', mayRevealIdentity: false };
    let finish!: () => void;
    const started = new Promise<void>((resolve) => {
      finish = resolve;
    });
    let deletes = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: globalThis.RequestInit) => {
        if (url.endsWith('/capabilities'))
          return Response.json({
            supportsNormalReveal: true,
            sessionPolicy: policy,
          });
        if (url.endsWith('/break-glass-sessions') && init.method === 'POST') {
          await started;
          return Response.json({
            id: 'late-session',
            sessionPolicy: policy,
            expiresAt: new Date(Date.now() + 60000).toISOString(),
          });
        }
        if (
          url.endsWith('/break-glass-sessions/late-session') &&
          init.method === 'DELETE'
        ) {
          deletes++;
          return new Response(null, { status: deletes === 1 ? 500 : 204 });
        }
        if (url.endsWith('/search'))
          return new Response(JSON.stringify({ items: [] }), {
            status:
              reason === 'search denial' &&
              new globalThis.Headers(init.headers).has(sessionHeader)
                ? 403
                : 200,
            headers: { 'Content-Type': 'application/json' },
          });
        throw new Error('Unexpected request');
      })
    );
    render(<DirectoryWorkbench host="connected" initialQuery="Patel" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Break Glass' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Break Glass' }));
    fireEvent.change(
      dialog.getByRole('textbox', { name: 'Reason for access' }),
      {
        target: { value: 'Synthetic care coordination' },
      }
    );
    fireEvent.click(
      dialog.getByRole('button', { name: 'Confirm Break Glass' })
    );
    if (reason === 'background') {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      fireEvent(document, new Event('visibilitychange'));
    }
    await act(async () => finish());
    await waitFor(() => expect(deletes).toBe(1));
    expect(
      await screen.findByText('The directory could not complete this action.')
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(deletes).toBe(2));
    await waitFor(() =>
      expect(
        screen.queryByText('The directory could not complete this action.')
      ).toBeNull()
    );
  }
);

it('dismisses a stale Break Glass confirmation after 409 and requires confirmation of the reloaded policy', async () => {
  const initialPolicy = {
    discoveryScope: 'myPartitions',
    mayRevealIdentity: false,
  };
  const updatedPolicy = {
    discoveryScope: 'enterprise',
    mayRevealIdentity: true,
  };
  let capabilityReads = 0;
  let finishCapabilities!: () => void;
  const reloading = new Promise<void>((resolve) => {
    finishCapabilities = resolve;
  });
  const requests = vi.fn(async (url: string, init: globalThis.RequestInit) => {
    if (url.endsWith('/capabilities')) {
      capabilityReads++;
      if (capabilityReads > 1) await reloading;
      return Response.json({
        supportsNormalReveal: true,
        sessionPolicy: capabilityReads === 1 ? initialPolicy : updatedPolicy,
      });
    }
    if (url.endsWith('/break-glass-sessions') && init.method === 'POST')
      return new Response(null, { status: 409 });
    if (url.endsWith('/search')) return Response.json({ items: [] });
    throw new Error('Unexpected directory request');
  });
  vi.stubGlobal('fetch', requests);
  render(<DirectoryWorkbench host="connected" initialQuery="Patel" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Break Glass' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Break Glass' }));
  fireEvent.change(dialog.getByRole('textbox', { name: 'Reason for access' }), {
    target: { value: 'Synthetic care coordination' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Confirm Break Glass' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: 'Break Glass' })).toBeNull();
    expect(capabilityReads).toBe(2);
  });
  expect(screen.queryByRole('button', { name: 'Break Glass' })).toBeNull();
  await act(async () => finishCapabilities());
  fireEvent.click(await screen.findByRole('button', { name: 'Break Glass' }));
  const freshDialog = within(
    screen.getByRole('dialog', { name: 'Break Glass' })
  );
  expect(
    freshDialog.getByRole('textbox', { name: 'Reason for access' })
  ).toHaveValue('');
  expect(
    freshDialog.getByRole('button', { name: 'Confirm Break Glass' })
  ).toBeDisabled();
  expect(freshDialog.getByText('This enterprise')).toBeVisible();
  const starts = () =>
    requests.mock.calls.filter(
      ([url, init]) =>
        url.endsWith('/break-glass-sessions') && init.method === 'POST'
    );
  expect(starts()).toHaveLength(1);
  fireEvent.change(
    freshDialog.getByRole('textbox', { name: 'Reason for access' }),
    { target: { value: 'New policy confirmation' } }
  );
  fireEvent.click(
    freshDialog.getByRole('button', { name: 'Confirm Break Glass' })
  );
  await waitFor(() => expect(starts()).toHaveLength(2));
  expect(JSON.parse(starts()[1][1].body as string)).toMatchObject({
    confirmedPolicy: updatedPolicy,
  });
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: 'Break Glass' })).toBeNull()
  );
});

it('discards an elevated result delivered after the user ended the session', async () => {
  let finishPage: ((page: EntitySearchPage) => void) | undefined;
  const policy = { discoveryScope: 'myPartitions', mayRevealIdentity: false };
  const requests = vi.fn(async (url: string, init: globalThis.RequestInit) => {
    if (url.endsWith('/capabilities')) {
      return Response.json({
        supportsNormalReveal: true,
        sessionPolicy: policy,
      });
    }
    if (url.endsWith('/break-glass-sessions') && init.method === 'POST') {
      return Response.json({
        id: 's_one',
        sessionPolicy: policy,
        expiresAt: new Date(Date.now() + 300000).toISOString(),
      });
    }
    if (
      url.endsWith('/break-glass-sessions/s_one') &&
      init.method === 'DELETE'
    ) {
      return new Response(null, { status: 204 });
    }
    if (url.endsWith('/protected/search')) {
      if (new globalThis.Headers(init.headers).has('X-Break-Glass-Session')) {
        // Deliberately ignore AbortSignal to emulate an already-resolved response in transit.
        const page = await new Promise<EntitySearchPage>((resolve) => {
          finishPage = resolve;
        });
        return Response.json(page);
      }
      return Response.json({ items: [] });
    }
    throw new Error('Unexpected directory request');
  });
  vi.stubGlobal('fetch', requests);
  render(<DirectoryWorkbench host="connected" initialQuery="Patel" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Break Glass' }));
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Break Glass' })
  );
  fireEvent.change(dialog.getByRole('textbox', { name: 'Reason for access' }), {
    target: { value: 'Synthetic care coordination' },
  });
  fireEvent.click(dialog.getByRole('button', { name: 'Confirm Break Glass' }));
  await waitFor(() => expect(finishPage).toBeTypeOf('function'));
  fireEvent.click(
    await screen.findByRole('button', { name: 'End Break Glass' })
  );
  await screen.findByText('No matching contacts');
  await act(async () => {
    finishPage!({
      items: [
        {
          ref: 'r_one',
          source: 'protected',
          kind: 'person',
          state: 'masked',
          label: 'Ale••• P.',
        },
      ],
    });
  });
  expect(screen.queryByRole('button', { name: /Ale••• P\./ })).toBeNull();
  expect(
    screen.getByRole('searchbox', { name: 'Search contacts' })
  ).toHaveValue('Patel');
  expect(
    requests.mock.calls.some(
      ([url, init]) => url.endsWith('/s_one') && init.method === 'DELETE'
    )
  ).toBe(true);
});

it('revokes ordinary Unmask after leaving the detail and withholds protected rows until a failed revocation can be retried', async () => {
  let granted = false;
  let firstClose = true;
  const row = () => ({
    ref: 'r_related',
    source: 'protected',
    kind: 'person',
    state: granted ? 'visible' : 'masked',
    label: granted ? 'Avery Reed' : 'Ave••• R.',
    age: 0,
    birthDate: '2024-02-29',
    canReveal: !granted,
    ...(granted
      ? { expiresAt: new Date(Date.now() + 300000).toISOString() }
      : {}),
  });
  const requests = vi.fn(async (url: string, init: globalThis.RequestInit) => {
    if (url.endsWith('/capabilities'))
      return Response.json({ supportsNormalReveal: true, sessionPolicy: null });
    if (url.endsWith('/search')) return Response.json({ items: [row()] });
    if (url.endsWith('/reveal') && init.method === 'POST') {
      granted = true;
      return Response.json(row());
    }
    if (url.endsWith('/reveal') && init.method === 'DELETE') {
      if (firstClose) {
        firstClose = false;
        return new Response(null, { status: 503 });
      }
      granted = false;
      return Response.json(row());
    }
    return Response.json(row());
  });
  vi.stubGlobal('fetch', requests);
  const visibility = vi.spyOn(document, 'visibilityState', 'get');
  try {
    render(<DirectoryWorkbench host="connected" initialQuery="Reed" />);
    fireEvent.click(await screen.findByRole('button', { name: /Ave••• R\./ }));
    const maskedDetail = within(
      await screen.findByRole('dialog', { name: 'Ave••• R.' })
    );
    expect(maskedDetail.getByText('Age')).toBeVisible();
    expect(maskedDetail.getByText('0')).toBeVisible();
    expect(maskedDetail.queryByText('Date of birth')).toBeNull();
    fireEvent.click(maskedDetail.getByRole('button', { name: 'Unmask' }));
    const detail = within(
      await screen.findByRole('dialog', { name: 'Avery Reed' })
    );
    expect(
      detail.getByRole('region', { name: 'Contact details' })
    ).toHaveAttribute('tabindex', '0');
    expect(detail.getByText('Date of birth')).toBeVisible();
    expect(detail.getByText('February 29, 2024')).toBeVisible();
    fireEvent.click(detail.getByRole('button', { name: 'Back to results' }));
    await screen.findByRole('button', { name: /Avery Reed/ });
    visibility.mockReturnValue('hidden');
    fireEvent(document, new Event('visibilitychange'));
    await screen.findByText('The directory could not complete this action.');
    visibility.mockReturnValue('visible');
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.queryByRole('button', { name: /Avery Reed/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByRole('button', { name: /Ave••• R\./ });
    expect(granted).toBe(false);
    expect(screen.queryByRole('button', { name: /Avery Reed/ })).toBeNull();
  } finally {
    visibility.mockRestore();
  }
});

it('can save to the device without granting read access or sending a directory request', async () => {
  const requests = vi.fn();
  vi.stubGlobal('fetch', requests);
  render(
    <DirectoryWorkbench
      host="device"
      initialPermission="denied"
      scenario="sample"
    />
  );
  const permission = screen.getByRole('combobox', {
    name: 'Device contacts access',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add local contact' }));
  const chooser = await screen.findByRole('dialog', {
    name: 'Add local contact',
  });
  fireEvent.click(
    within(chooser).getByRole('button', { name: 'Scan a business card' })
  );
  const review = await screen.findByRole('dialog', { name: 'Review scan' });
  fireEvent.click(
    within(review).getByRole('button', { name: 'Continue to editor' })
  );
  const editor = await screen.findByRole('dialog', {
    name: 'Add local contact',
  });
  fireEvent.click(within(editor).getByRole('button', { name: 'Save contact' }));
  await screen.findByText(/Contact saved on device/);
  expect(permission).toHaveValue('denied');
  // The dialog closes after the save resolves, a tick after the message shows.
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  );
  expect(
    screen.queryByRole('button', { name: /Jordan Ellis/ })
  ).not.toBeInTheDocument();
  fireEvent.change(permission, { target: { value: 'full' } });
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'jordan.ellis@example.com' },
  });
  fireEvent.click(await screen.findByRole('button', { name: /Jordan Ellis/ }));
  const card = await screen.findByRole('dialog', { name: 'Jordan Ellis' });
  expect(within(card).getByText('jordan.ellis@example.com')).toBeVisible();
  expect(within(card).getByText('https://northline.example.com')).toBeVisible();
  expect(requests).not.toHaveBeenCalled();
});

it('renders and saves changes an author makes to the phone eSheet', async () => {
  const definition = examples.registrationDefinition('phone', 'en');
  const page = definition.pages[0];
  const originalFields = page.fields ?? [];
  const phones = originalFields.find(({ id }) => id === 'phones');
  if (phones?.fieldType !== 'section' || !phones.fields)
    throw new Error('Missing phone section');
  // Move the phones above the contact name and give the Mobile question a label and default.
  const edited = formDefinitionSchema.parse({
    ...definition,
    pages: [
      {
        ...page,
        fields: [
          {
            ...phones,
            fields: phones.fields.map((field) =>
              field.id === 'mobile'
                ? {
                    ...field,
                    question: 'Callback mobile',
                    defaultAnswer: '+1 317 555 0114',
                  }
                : field
            ),
          },
          ...originalFields.filter((field) => field.id !== phones.id),
        ],
      },
    ],
  });
  const source = vi
    .spyOn(examples, 'registrationDefinition')
    .mockReturnValue(edited);
  try {
    render(
      <DirectoryWorkbench
        host="device"
        initialPermission="full"
        registration="phone"
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add local contact' }));
    const manual = () => screen.getByRole('button', { name: 'Enter manually' });
    await waitFor(() => expect(manual()).toBeEnabled());
    fireEvent.click(manual());
    const editor = within(
      screen.getByRole('dialog', { name: 'Add local contact' })
    );
    const mobile = await editor.findByRole('textbox', {
      name: 'Phone number 1',
    });
    const name = screen.getByRole('textbox', { name: 'Name' });
    expect(mobile).toHaveValue('+1 317 555 0114');
    expect(mobile).toHaveAccessibleDescription(/Callback mobile/);
    expect(
      mobile.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    fireEvent.change(name, { target: { value: 'Morgan Example' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save contact' }));
    const saved = await screen.findByRole('dialog', { name: 'Morgan Example' });
    expect(within(saved).getAllByText('+1 317 555 0114')[0]).toBeVisible();
  } finally {
    source.mockRestore();
  }
});
