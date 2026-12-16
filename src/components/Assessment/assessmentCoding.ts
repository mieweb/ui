import * as React from 'react';
import type {
  AssessmentCodingConfig,
  CodingPurpose,
} from '../CodeLookup/context';
import type {
  ConditionAssertion,
  ConditionCoding,
  ConditionConcern,
} from '../ProblemList';
import {
  appendConditionCoding,
  normalizeConditionCodingSystem,
} from '../ProblemList/conditionCoding';
import type { AssessmentItem, OrderCodePick } from './Assessment';

/** A scoped preference only ever contains a purpose, never a query or code. */
export function useCodingPurpose(config?: AssessmentCodingConfig) {
  const scope = config?.preferenceKey?.trim();
  const key = scope ? `mieweb:assessment:coding-purpose:${scope}` : undefined;
  const [selection, setSelection] = React.useState<{
    key?: string;
    purpose: CodingPurpose;
  }>();
  React.useEffect(() => {
    if (!key) {
      setSelection(undefined);
      return;
    }
    try {
      const stored = window.localStorage.getItem(key);
      setSelection(
        stored === 'clinical' || stored === 'billing'
          ? { key, purpose: stored }
          : undefined
      );
    } catch {
      // Disabled storage still permits transient changes within the assessment.
      setSelection(undefined);
    }
  }, [key]);
  const purpose =
    (selection?.key === key ? selection?.purpose : undefined) ??
    config?.defaultPurpose ??
    'clinical';
  function select(next: CodingPurpose) {
    setSelection({ key, purpose: next });
    if (key) {
      try {
        window.localStorage.setItem(key, next);
      } catch {
        // A private browsing policy or a full storage quota can reject writes.
      }
    }
  }
  return [purpose, select] as const;
}

/** Accept diagnosis metadata only from the system selected in this lookup. */
export function diagnosisCoding(
  pick: OrderCodePick,
  purpose: CodingPurpose
): ConditionCoding | undefined {
  const expected = purpose === 'clinical' ? 'ICD10WHO' : 'ICD-10-CM';
  if (
    normalizeConditionCodingSystem(pick.codetype) !== expected ||
    !pick.fullcode.trim() ||
    !pick.label.trim()
  )
    return undefined;
  return {
    system: pick.codetype,
    code: pick.fullcode,
    display: pick.label,
    purpose,
    ...(pick.catalogRelease ? { version: pick.catalogRelease } : {}),
  };
}

/** Record an explicit additional coding as a refinement of the displayed
 * assertion. It changes neither the diagnosis nor the previous history. */
export function appendAssessmentCoding(
  concern: ConditionConcern,
  item: AssessmentItem,
  coding: ConditionCoding,
  date: string
): { concern: ConditionConcern; item: AssessmentItem } | undefined {
  if (concern.concernId !== item.concernId) return;
  const previous = concern.assertions.find((a) => a.id === item.assertionId);
  if (!previous) return;
  const codes = appendConditionCoding(previous.coding ?? [], coding);
  if (codes === previous.coding) return;
  const assertion: ConditionAssertion = {
    ...previous,
    id: globalThis.crypto.randomUUID(),
    date,
    changeType: 'refinement',
    supersedes: previous.id,
    coding: codes,
  };
  if (previous.uncertainty?.fields?.coding?.known === false) {
    const fields = { ...previous.uncertainty.fields };
    delete fields.coding;
    assertion.uncertainty = { ...previous.uncertainty, fields };
  }
  return {
    concern: { ...concern, assertions: [...concern.assertions, assertion] },
    item: { ...item, assertionId: assertion.id },
  };
}
