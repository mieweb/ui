import { useMemo, useRef, useState } from 'react';
import fixtures from '../../../../docs/masked-entity-search/directory-fixtures.json';
import {
  CONTACT_IDENTIFIER_TYPE_SYSTEM,
  findContactIdentifierOption,
  formatContactIdentifierLabel,
  formatContactIdentifierValue,
  type ContactIdentifier,
  normalizeContactAuthorityOid,
  normalizeContactAuthorityShortName,
  type ContactIdentifierAuthority,
  type ContactIdentifierOption,
  type ContactIdentifierOptionRequest,
} from '../../ContactImport';
import { contactImportLabels } from '../../ContactImport/contactImportLabels';
import { copyForLocale } from '../stories/workbenchLabels';

export function storyIdentifierOptions(
  locale: string
): ContactIdentifierOption[] {
  const copy = copyForLocale(locale);
  const types = contactImportLabels(locale).identifierTypeNames;
  function option(
    authority: ContactIdentifierAuthority,
    code: 'MR' | 'EI' | 'DL',
    system: string
  ) {
    const definition = {
      type: {
        coding: [
          {
            system: CONTACT_IDENTIFIER_TYPE_SYSTEM,
            code,
            display: types[code],
          },
        ],
      },
      system,
      authority,
      assigner: { display: authority.longName },
    };
    return { ...definition, label: formatContactIdentifierLabel(definition) };
  }
  const enterprise = fixtures.numberingAuthorities.enterpriseHealth;
  // All UUIDs in this story are fixture IDs. Indiana's license OID is registered with HL7.
  const indianaOid = '2.16.840.1.113883.4.3.18';
  return [
    option(
      {
        longName: copy.northClinic,
        shortName: 'NCMR',
        uuid: '6e08bb2f-f32d-4ab3-951b-a08ee21817d2',
      },
      'MR',
      'https://north.example.org/identifiers/mrn'
    ),
    option(
      {
        longName: copy.northClinic,
        shortName: 'NCEI',
        uuid: '26027d02-3f50-4e64-8a97-0fd49cddb1cb',
      },
      'EI',
      'https://north.example.org/identifiers/employee'
    ),
    option(
      { longName: copy.indiana, shortName: 'INDL', oid: indianaOid },
      'DL',
      'urn:oid:' + indianaOid
    ),
    option(enterprise, 'MR', 'urn:uuid:' + enterprise.uuid),
  ];
}

export function useStoryIdentifierCatalog(locale: string, editable: boolean) {
  const [created, setCreated] = useState<ContactIdentifierOption[]>([]);
  const latestCreated = useRef(created);
  const supplied = useMemo(() => storyIdentifierOptions(locale), [locale]);
  const identifierOptions = useMemo(
    () => (editable ? [...supplied, ...created] : supplied),
    [supplied, editable, created]
  );
  function create(
    request: ContactIdentifierOptionRequest,
    signal: AbortSignal
  ): ContactIdentifierOption | null {
    if (signal.aborted) return null;
    const longName = request.issuer.trim();
    const shortName = normalizeContactAuthorityShortName(request.shortName);
    const oid = normalizeContactAuthorityOid(request.oid);
    if (!longName || !shortName || (request.oid !== undefined && !oid))
      throw new Error('Invalid authority');
    const catalog = [...supplied, ...latestCreated.current];
    const existing = catalog.find(
      (option) =>
        option.authority?.shortName.toLowerCase() === shortName.toLowerCase()
    );
    if (
      oid &&
      catalog.some(
        (option) => option !== existing && option.authority?.oid === oid
      )
    )
      throw new Error('OID already registered');
    let result: ContactIdentifierOption;
    if (existing?.authority) {
      const authority = existing.authority;
      const sameType = existing.type.coding.some((a) =>
        request.type.coding.some(
          (b) => a.system === b.system && a.code === b.code
        )
      );
      if (!sameType || authority.longName !== longName)
        throw new Error('Short name already registered');
      if (!oid || oid === authority.oid) return existing;
      if (authority.oid || supplied.includes(existing))
        throw new Error('Registered OID mapping cannot be replaced');
      result = { ...existing, authority: { ...authority, oid } };
    } else {
      const uuid = globalThis.crypto.randomUUID();
      const definition = {
        system: 'urn:uuid:' + uuid,
        authority: { uuid, longName, shortName, ...(oid && { oid }) },
        type: request.type,
        assigner: { display: longName },
      };
      result = {
        ...definition,
        label: formatContactIdentifierLabel(definition),
      };
    }
    // Make simultaneous submissions resolve the same system before React rerenders.
    const updated = latestCreated.current
      .filter((item) => item.system !== result.system)
      .concat(result);
    latestCreated.current = updated;
    setCreated(updated);
    return result;
  }
  return {
    identifierOptions,
    onCreateIdentifierOption: editable ? create : undefined,
  };
}

/** Full authority/type and the compact display value for a permitted detail view. */
export function identifierDetailFields(
  identifiers: readonly ContactIdentifier[] | undefined,
  catalog: readonly ContactIdentifierOption[]
): [string, string][] {
  return (identifiers ?? []).map((identifier) => {
    const option = findContactIdentifierOption(catalog, identifier);
    const label = option?.authority
      ? formatContactIdentifierLabel(option)
      : (option?.label ?? formatContactIdentifierLabel(identifier));
    return [label, formatContactIdentifierValue(identifier, option)];
  });
}
