import { getContactMethods, type ContactDraft } from './contactDraft';

/** Supply only records and identifiers the current user can already read. */
export interface DuplicateCandidate {
  source: string;
  ref: string;
  label: string;
  state: 'visible' | 'masked';
  expiresAt?: string;
  firstName?: string;
  lastName?: string;
  phones?: readonly string[];
  emails?: readonly string[];
}

export interface ContactDuplicate {
  contact: Pick<DuplicateCandidate, 'source' | 'ref' | 'label'>;
  strength: 'strong' | 'name';
  reasons: ('phone' | 'email' | 'name')[];
}

function phoneKey(value: string) {
  const number = value.normalize('NFKC').trim().replace(/^tel:/iu, '');
  const extension =
    /(?:;ext=|\bext(?:ension)?\.?\s*|[x#]\s*)(\d{1,10})$/iu.exec(number);
  const dial = number
    .slice(0, extension?.index ?? number.length)
    .replace(/[()\s.-]/gu, '');
  if (!/^(?:\+[1-9]\d{7,14}|\d{7,15})$/u.test(dial)) return;
  const nanp = /^(?:\+?1)?([2-9]\d{9})$/u.exec(dial);
  return (nanp ? 'nanp:' + nanp[1] : dial) + ':' + (extension?.[1] ?? '');
}

function emailKey(value: string) {
  const email = value.trim().normalize('NFC').toLowerCase();
  if (/^[^\s@<>\p{Cc}]+@[^\s@<>\p{Cc}]+$/u.test(email)) return email;
}
function nameKey(value: string) {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/gu, ' ');
}

function matchesAny(
  values: readonly string[] | undefined,
  query: Set<string>,
  normalize: (value: string) => string | undefined
) {
  return values?.some((value) => {
    const key = normalize(value);
    return key !== undefined && query.has(key);
  });
}

export function findContactDuplicates(
  draft: ContactDraft,
  candidates: readonly DuplicateCandidate[],
  now = Date.now()
): ContactDuplicate[] {
  const phones = new Set(
    getContactMethods(draft, 'phones')
      .map((method) => phoneKey(method.value))
      .filter((key): key is string => key !== undefined)
  );
  const emails = new Set(
    getContactMethods(draft, 'emails')
      .map((method) => emailKey(method.value))
      .filter((key): key is string => key !== undefined)
  );
  const name = nameKey(
    [draft.firstName, draft.middleName, draft.lastName]
      .filter(Boolean)
      .join(' ')
  );
  const seen = new Set<string>();
  const strong: ContactDuplicate[] = [];
  const similar: ContactDuplicate[] = [];
  for (const candidate of candidates) {
    if (
      candidate.state !== 'visible' ||
      (candidate.expiresAt !== undefined &&
        !(Date.parse(candidate.expiresAt) > now))
    )
      continue;
    const { source, ref, label } = candidate;
    const identity = JSON.stringify([source, ref]);
    if (seen.has(identity)) continue;
    const reasons: ContactDuplicate['reasons'] = [];
    if (matchesAny(candidate.phones, phones, phoneKey)) reasons.push('phone');
    if (matchesAny(candidate.emails, emails, emailKey)) reasons.push('email');
    if (reasons.length)
      strong.push({
        contact: { source, ref, label },
        strength: 'strong',
        reasons,
      });
    else if (
      name &&
      [
        label,
        [candidate.firstName, candidate.lastName].filter(Boolean).join(' '),
      ].some((candidateName) => nameKey(candidateName) === name)
    )
      similar.push({
        contact: { source, ref, label },
        strength: 'name',
        reasons: ['name'],
      });
    else continue;
    seen.add(identity);
  }
  return [...strong, ...similar];
}
