import { useMemo, useState } from 'react';
import {
  CONTACT_IDENTIFIER_TYPE_SYSTEM,
  formatContactIdentifierLabel,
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
  function option(issuer: string, code: 'MR' | 'EI' | 'DL', system: string) {
    const display = types[code];
    const definition = {
      type: {
        coding: [{ system: CONTACT_IDENTIFIER_TYPE_SYSTEM, code, display }],
      },
      system,
      assigner: { display: issuer },
    };
    return { ...definition, label: formatContactIdentifierLabel(definition) };
  }
  return [
    option(copy.northClinic, 'MR', 'https://north.example.org/identifiers/mrn'),
    option(
      copy.northClinic,
      'EI',
      'https://north.example.org/identifiers/employee'
    ),
    // https://terminology.hl7.org/6.5.0/NamingSystem-IndianaDLN.html
    option(copy.indiana, 'DL', 'urn:oid:2.16.840.1.113883.4.3.18'),
  ];
}

export function useStoryIdentifierCatalog(locale: string, editable: boolean) {
  const [created, setCreated] = useState<ContactIdentifierOption[]>([]);
  const identifierOptions = useMemo(() => {
    const supplied = storyIdentifierOptions(locale);
    return editable ? [...supplied, ...created] : supplied;
  }, [locale, editable, created]);
  function create(
    { issuer, type }: ContactIdentifierOptionRequest,
    signal: AbortSignal
  ): ContactIdentifierOption | null {
    if (signal.aborted) return null;
    const coding = type.coding[0];
    // This example directory has one entry per exact issuer title and type.
    const existing = identifierOptions.find(
      (option) =>
        option.assigner?.display === issuer &&
        option.type.coding.some(
          (candidate) =>
            candidate.system === coding?.system &&
            candidate.code === coding.code
        )
    );
    if (existing) return existing;
    // This device owns the new namespace. A remote issuer may use a different one.
    const definition = {
      system: 'urn:uuid:' + globalThis.crypto.randomUUID(),
      type,
      assigner: { display: issuer },
    };
    const option = {
      ...definition,
      label: formatContactIdentifierLabel(definition),
    };
    setCreated((options) => [...options, option]);
    return option;
  }
  return {
    identifierOptions,
    onCreateIdentifierOption: editable ? create : undefined,
  };
}
