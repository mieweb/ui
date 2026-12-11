import directory from '../../../../docs/masked-entity-search/directory-fixtures.json';
import {
  createContactIdentifierLookup,
  getContactMethods,
  type ContactDraft,
  type ContactIdentifierOption,
  type NewContact,
} from '../../ContactImport';
import { preferredContactMethodValue } from '../../ContactImport/contactDraft';
import { formatContactAddress } from '../../ContactImport/contactMethodLabels';
import { storyIdentifierOptions } from '../demo/identifierCatalog';
import { portraitForFixture } from '../demo/portraitAssets';
import type { EntitySearchItem } from '../EntitySearch';
import type { EntitySearchDetail } from '../entitySearchClient';

export type DirectoryHost = 'ehr' | 'personal' | 'device' | 'connected';
export type DevicePermission =
  | 'prompt'
  | 'full'
  | 'rachel'
  | 'rachel-monica'
  | 'denied';

export interface LocalRecord
  extends
    EntitySearchItem,
    Pick<EntitySearchDetail, 'phone' | 'email' | 'role' | 'company' | 'notes'> {
  terms: string[];
  contactFields?: ContactDraft;
}

export function createLocalRecord(
  contact: NewContact,
  location: 'local' | 'device' | 'corporate' = 'local',
  ref = location + ':' + globalThis.crypto.randomUUID()
): LocalRecord {
  const { name, kind, draft, scanNotes } = contact;
  const phones = getContactMethods(draft, 'phones');
  const emails = getContactMethods(draft, 'emails');
  const urls = getContactMethods(draft, 'urls');
  const phone = preferredContactMethodValue(phones);
  const email = preferredContactMethodValue(emails);
  const terms = [
    name,
    draft.namePrefix,
    draft.firstName,
    draft.middleName,
    draft.lastName,
    draft.nameSuffix,
    draft.company,
    draft.jobTitle,
    ...[...phones, ...emails, ...urls].flatMap((method) => [
      method.value,
      method.label,
      ...(method.types ?? []),
    ]),
    ...(draft.addresses ?? []).flatMap((address) => [
      formatContactAddress(address),
      address.label,
      ...(address.types ?? []),
    ]),
  ].filter((value): value is string => Boolean(value));
  return {
    ref,
    source: location === 'device' ? 'local' : location,
    kind,
    state: 'visible',
    label: name,
    terms,
    context: draft.jobTitle ?? draft.company,
    secondary: phone ?? email,
    phone,
    email,
    company: draft.company,
    role: draft.jobTitle,
    contactFields: draft,
    notes: scanNotes ? [scanNotes] : undefined,
  };
}

// Device contacts use the prototype's source-scoped key and never enter a remote request.
const friends = new Set([
  'personal-rachel',
  'personal-monica',
  'personal-joey',
]);

export function localRecords(
  host: DirectoryHost,
  permission: DevicePermission
): LocalRecord[] {
  const device = host === 'device' || host === 'connected';
  return directory.contacts
    .filter((contact) => {
      if (contact.realm !== 'personal') return false;
      if (host === 'ehr') return true;
      if (!friends.has(contact.id)) return false;
      if (!device || permission === 'full') return true;
      if (permission === 'rachel' || permission === 'rachel-monica') {
        return (
          contact.id === 'personal-rachel' ||
          (permission === 'rachel-monica' && contact.id === 'personal-monica')
        );
      }
      return false;
    })
    .map((contact) => ({
      ref: device ? `device:${contact.id}` : contact.id,
      source: 'local',
      kind: 'person',
      state: 'visible',
      label: contact.name,
      context: device ? undefined : contact.role,
      photoUrl: portraitForFixture(contact.id),
      secondary: contact.phone || contact.email,
      role: device ? undefined : contact.role,
      notes:
        !device && contact.memories.length
          ? contact.memories.map((note) => note.value)
          : undefined,
      phone: contact.phone,
      email: contact.email,
      terms: [
        contact.name,
        contact.phone,
        contact.email,
        ...(device
          ? []
          : [contact.role, ...contact.memories.map((note) => note.value)]),
      ],
    }));
}

const defaultIdentifierOptions = storyIdentifierOptions('en');

// Match the prototype's accent-insensitive lookup across fields the local provider may read.
export function searchLocal(
  records: LocalRecord[],
  query: string,
  identifierOptions: readonly ContactIdentifierOption[] = defaultIdentifierOptions
): EntitySearchItem[] {
  const normalize = (value: string) =>
    value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();
  const identifierLookup = createContactIdentifierLookup(
    query,
    identifierOptions
  );
  const terms = normalize(query).trim().split(/\s+/u).filter(Boolean);
  return records
    .filter((record) => {
      if (identifierLookup)
        return (
          record.state === 'visible' &&
          identifierLookup(record.contactFields?.identifiers)
        );
      const text = normalize(record.terms.join(' '));
      return terms.every((term) => text.includes(term));
    })
    .map(
      ({ ref, source, kind, state, label, context, secondary, photoUrl }) => ({
        ref,
        source,
        kind,
        state,
        label,
        context,
        secondary,
        photoUrl,
      })
    );
}

export function sameRecord(
  a: Pick<EntitySearchItem, 'source' | 'ref'>,
  b: Pick<EntitySearchItem, 'source' | 'ref'>
) {
  return a.source === b.source && a.ref === b.ref;
}
