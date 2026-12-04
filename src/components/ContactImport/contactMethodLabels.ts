import {
  getContactMethods,
  type ContactAddress,
  type ContactDraft,
  type ContactMethodMetadata,
} from './contactDraft';
import type { ContactImportLabels } from './contactImportLabels';

const typeLabels = {
  home: 'home',
  work: 'work',
  cell: 'mobile',
  fax: 'fax',
  pager: 'pager',
  voice: 'voice',
  text: 'text',
  textphone: 'textphone',
  video: 'video',
  other: 'other',
} as const satisfies Record<string, keyof ContactImportLabels>;

export function formatContactMethodLabel(
  metadata: ContactMethodMetadata,
  copy: ContactImportLabels
) {
  if (metadata.label) return metadata.label;
  const types = metadata.types ?? [];
  const compound = types
    .map((type) => type.toLowerCase())
    .sort()
    .join(',');
  if (compound === 'cell,work') return copy.workMobile;
  if (compound === 'fax,home') return copy.homeFax;
  if (compound === 'fax,work') return copy.workFax;
  return types
    .map((type) => {
      const key = type.toLowerCase();
      return Object.hasOwn(typeLabels, key)
        ? copy[typeLabels[key as keyof typeof typeLabels]]
        : type;
    })
    .join(' · ');
}

export function formatContactAddress(address: ContactAddress) {
  return [
    address.poBox,
    address.extendedAddress,
    address.street,
    address.city,
    address.state,
    address.postalCode,
    address.country,
  ]
    .filter(Boolean)
    .join(', ');
}

export function contactDetailFields(
  draft: ContactDraft,
  copy: ContactImportLabels
): [string, string][] {
  function heading(field: string, metadata: ContactMethodMetadata) {
    const rank = metadata.preference;
    return [
      field,
      formatContactMethodLabel(metadata, copy),
      rank === 1
        ? copy.preferred
        : rank
          ? copy.preferenceRank(rank)
          : undefined,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  const fields: [string, string][] = [];
  const names = { phones: copy.phone, emails: copy.email, urls: copy.website };
  for (const field of ['phones', 'emails', 'urls'] as const) {
    for (const method of getContactMethods(draft, field)) {
      fields.push([heading(names[field], method), method.value]);
    }
  }
  for (const address of draft.addresses ?? []) {
    fields.push([
      heading(copy.address, address),
      formatContactAddress(address),
    ]);
  }
  return fields;
}
