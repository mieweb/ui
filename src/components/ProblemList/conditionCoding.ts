import type { ConditionCoding } from './ProblemList';

/** Keep the historic ICD10 aliases distinct from the WHO catalog. */
export function normalizeConditionCodingSystem(codetype: string): string {
  const system = codetype.trim();
  if (system === 'http://hl7.org/fhir/sid/icd-10-cm') return 'ICD-10-CM';
  if (system === 'http://hl7.org/fhir/sid/icd-10') return 'ICD10WHO';
  if (system === 'http://snomed.info/sct') return 'SNOMED';
  const ct = system.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (ct === 'ICD10WHO') return 'ICD10WHO';
  if (ct === 'ICD10' || ct === 'ICD10CM') return 'ICD-10-CM';
  if (ct === 'ICD11') return 'ICD-11';
  if (ct === 'SNOMED' || ct === 'SNOMEDCT' || ct === 'SNOMEDUS') {
    return 'SNOMED';
  }
  return system;
}

/** A renamed code or a refreshed catalog still identifies the same diagnosis. */
export function sameConditionCoding(a: ConditionCoding, b: ConditionCoding) {
  return (
    normalizeConditionCodingSystem(a.system) ===
      normalizeConditionCodingSystem(b.system) &&
    a.code.trim().toUpperCase() === b.code.trim().toUpperCase()
  );
}

export function withSinglePrimary(
  coding: ConditionCoding[]
): ConditionCoding[] {
  if (coding.length === 0) return coding;
  const primaryIndex = Math.max(
    0,
    coding.findIndex((entry) => entry.primary)
  );
  return coding.map((entry, index) => ({
    ...entry,
    primary: index === primaryIndex,
  }));
}

/** On duplicates, preserve the original wording, release, purpose and identity. */
export function appendConditionCoding(
  previous: ConditionCoding[],
  coding: ConditionCoding
): ConditionCoding[] {
  if (previous.some((entry) => sameConditionCoding(entry, coding)))
    return previous;
  return withSinglePrimary([...previous, { ...coding, primary: false }]);
}
