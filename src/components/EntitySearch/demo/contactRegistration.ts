import { http, HttpResponse } from 'msw';
import {
  findContactIdentifierOption,
  normalizeContactDraft,
  normalizeContactIdentifierOption,
  type ContactIdentifier,
  type ContactRegistrationTemplate,
  type NewContact,
} from '../../ContactImport';
import { contactIdentifierFields } from '../../ContactImport/contactDraft';
import { storyIdentifierOptions } from './identifierCatalog';

export type RegistrationExample = 'clinic' | 'phone';

export function registrationTemplate(
  example: RegistrationExample,
  locale: string
): ContactRegistrationTemplate {
  if (example === 'phone')
    return {
      phones: {
        rows: [
          { types: ['cell'], required: true },
          { types: ['work', 'cell'] },
        ],
      },
      emails: { display: 'collapsed' },
      urls: { display: 'hidden' },
    };

  const [mrn, employee] = storyIdentifierOptions(locale);
  return {
    emails: { rows: [{ types: ['work'] }, { types: ['home'] }] },
    identifiers: {
      rows: [
        { option: mrn, assignment: 'server' },
        { option: employee, assignment: 'manual' },
      ],
    },
  };
}

// This writable fixture is separate from the protected directory, which is read-only.
const endpoint = '/api/demo/clinic-registrations';
interface RegistrationReceipt {
  ref: string;
  identifiers: ContactIdentifier[];
}
const headers = { 'Cache-Control': 'no-store' };

/** Each story load gets its own registration store and North Clinic numbering sequence. */
export function clinicRegistrationHandler() {
  const [mrn, employee] = storyIdentifierOptions('en');
  const registrations = new Map<
    string,
    { body: string; receipt: RegistrationReceipt }
  >();
  return http.post(endpoint, async ({ request }) => {
    const key = request.headers.get('Idempotency-Key');
    const body = await request.text();
    if (!key) return new HttpResponse(null, { status: 400, headers });
    const replay = registrations.get(key);
    if (replay)
      return replay.body === body
        ? HttpResponse.json(replay.receipt, { headers })
        : new HttpResponse(null, { status: 409, headers });

    let contact: NewContact;
    try {
      contact = JSON.parse(body);
    } catch {
      return new HttpResponse(null, { status: 400, headers });
    }
    if (
      !contact ||
      contact.destination !== 'local' ||
      !['person', 'organization'].includes(contact.kind) ||
      typeof contact.name !== 'string' ||
      !contact.name.trim() ||
      !contact.draft ||
      typeof contact.draft !== 'object' ||
      Array.isArray(contact.draft)
    )
      return new HttpResponse(null, { status: 400, headers });

    const requests = contact.identifierRequests;
    const requested =
      Array.isArray(requests) && requests.length === 1 && requests[0];
    const option =
      requested &&
      normalizeContactIdentifierOption({ ...requested, label: mrn.label });
    if (
      !option ||
      'value' in requested ||
      !findContactIdentifierOption([mrn], option)
    )
      return new HttpResponse(null, { status: 403, headers });

    const entered = normalizeContactDraft(contact.draft).identifiers ?? [];
    // Only the employee numbering system accepts a value supplied by this form.
    if (
      entered.length > 1 ||
      entered.length !== (contact.draft.identifiers?.length ?? 0) ||
      entered.some(
        (identifier) => !findContactIdentifierOption([employee], identifier)
      )
    )
      return new HttpResponse(null, { status: 403, headers });

    const value = String(registrations.size + 1).padStart(6, '0');
    const receipt: RegistrationReceipt = {
      ref: 'local:' + globalThis.crypto.randomUUID(),
      identifiers: [
        ...entered.map(({ value }) => ({
          ...contactIdentifierFields(employee),
          value,
        })),
        { ...contactIdentifierFields(mrn), value },
      ],
    };
    registrations.set(key, { body, receipt });
    return HttpResponse.json(receipt, { status: 201, headers });
  });
}

/** Retry the same submission with the same key until Save succeeds or the editor closes. */
export function createClinicRegistrationClient() {
  let pending: { body: string; key: string } | undefined;
  return {
    reset() {
      pending = undefined;
    },
    async save(
      contact: NewContact,
      signal: AbortSignal
    ): Promise<RegistrationReceipt> {
      const body = JSON.stringify(contact);
      if (pending?.body !== body)
        pending = { body, key: globalThis.crypto.randomUUID() };
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': pending.key,
        },
        body,
        signal,
      });
      if (!response.ok)
        throw new Error(
          response.status === 403 ? 'CONTACT_DENIED' : 'CONTACT_UNAVAILABLE'
        );
      return response.json();
    },
  };
}
