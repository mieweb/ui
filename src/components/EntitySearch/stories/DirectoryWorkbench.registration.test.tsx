import { act, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { EntitySearchProps } from '../EntitySearch';
import type { NewContact } from '../../ContactImport';
import { DirectoryWorkbench } from './DirectoryWorkbench';

const mock = vi.hoisted(() => ({
  props: undefined as EntitySearchProps | undefined,
  save: vi.fn(),
  reset: vi.fn(),
}));
vi.mock('../EntitySearch', () => ({
  EntitySearch: (props: EntitySearchProps) => {
    mock.props = props;
    return null;
  },
}));
vi.mock('../demo/contactRegistration', () => ({
  createClinicRegistrationClient: () => ({
    save: mock.save,
    reset: mock.reset,
  }),
}));
vi.mock('../demo/registrationForms', () => ({
  registrationDefinition: () => undefined,
  registrationForms: { clinic: { url: '/synthetic-form' } },
}));
afterEach(() => vi.clearAllMocks());

it('retains an uncertain registration on close and resets after an accepted retry', async () => {
  let finish!: (receipt: unknown) => void;
  const receipt = { ref: 'local:synthetic', identifiers: [] };
  mock.save
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    )
    .mockResolvedValueOnce(receipt);
  render(
    <DirectoryWorkbench
      host="device"
      initialPermission="full"
      registration="clinic"
    />
  );
  const contact: NewContact = {
    name: 'Example Person',
    kind: 'person',
    destination: 'local',
    draft: {},
  };
  const cancelled = new AbortController();
  let saving: unknown;
  await act(async () => {
    saving = mock.props!.contactImport!.onSave!(contact, cancelled.signal);
    cancelled.abort();
    mock.props!.contactImport!.onClose?.('cancel');
    finish(receipt);
    expect(await saving).toBe(false);
  });
  expect(mock.reset).not.toHaveBeenCalled();
  await act(async () => {
    await mock.props!.contactImport!.onSave!(
      contact,
      new AbortController().signal
    );
  });
  expect(mock.reset).toHaveBeenCalledTimes(1);
  expect(mock.props!.selected).toEqual({ source: 'local', ref: receipt.ref });
});
