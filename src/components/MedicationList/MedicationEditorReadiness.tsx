'use client';

import * as React from 'react';
import { useMessages } from '../../utils/messages';
import {
  getPrescriptionIssues,
  usePrescriptionClock,
  usePrescriptionPreview,
  type PrescriptionReadinessProps,
  type PrescriptionValidationOptions,
} from '../PrescriptionReadiness';
import { toPharmacyFact } from '../../prescribing/pharmacy';
import type {
  PrescriptionIssue,
  PrescriptionReadiness,
} from '../../prescribing/types';
import type { PharmacyCandidate } from '../Pharmacy';
import type { Medication } from './MedicationList';

/**
 * The editor field an issue belongs beside. Product, coding and
 * classification issues sit with the medication search; pharmacy and
 * prescriber context with their fields; ingredient cells with the
 * ingredients group. Paths without a field (identity, policy) only appear in
 * the summary.
 */
export function editorIssueField(fieldPath?: string): string | undefined {
  const path = fieldPath?.replace(/^(draft|prescription)\./, '');
  if (!path) return undefined;
  if (
    ['productId', 'code', 'display', 'name', 'uncodedType'].includes(path) ||
    path === 'context.product' ||
    path === 'context.controlledSchedule' ||
    path === 'context.jurisdictionSchedule'
  )
    return 'name';
  if (path === 'context.pharmacy') return 'pharmacyId';
  if (path === 'context.prescriber') return 'prescriber';
  if (path.startsWith('compoundIngredients')) return 'compoundIngredients';
  return path.includes('.') ? undefined : path;
}

/** An error the prescriber fixes in this form (as opposed to a fact elsewhere). */
function isEditableError(issue: PrescriptionIssue): boolean {
  return (
    issue.severity === 'error' &&
    issue.remediation === 'edit-prescription' &&
    !issue.fieldPath?.startsWith('context.')
  );
}

/** Id of a field's issue list, for `aria-describedby`. */
export const fieldIssuesId = (field: string) => `med-${field}-issues`;

/**
 * The pharmacy the prescriber picked in the editor replaces the host's
 * pharmacy fact, so the preview checks the route they can see. Until the
 * lookup confirms it, the route is unknown — a transmit-only issue.
 */
function withPharmacyFact(
  configuration: PrescriptionValidationOptions,
  pharmacyId: string | undefined,
  candidate: PharmacyCandidate | null | undefined
): PrescriptionValidationOptions {
  if (!pharmacyId || candidate === null) return configuration;
  const { input } = configuration;
  const pharmacy =
    candidate && candidate.pharmId === pharmacyId
      ? {
          state: 'known' as const,
          value: toPharmacyFact(candidate),
          observedAt: input.evaluatedAt,
          sourceId: 'medication-editor',
        }
      : { state: 'unknown' as const, reason: 'Pharmacy not confirmed yet' };
  return {
    ...configuration,
    input: { ...input, context: { ...input.context, pharmacy } },
  };
}

export interface EditorReadinessOptions {
  /** The draft as it would be saved (ISO dates, cleaned fields). */
  medication: Medication;
  prescribing?: PrescriptionValidationOptions;
  /** Host result; ignored once the prescriber edits, until it re-evaluates. */
  readiness?: PrescriptionReadiness;
  edited: boolean;
  prescriptionNow?: string;
  /**
   * The pharmacy the editor's Pharmacy field resolved: undefined while the
   * lookup is pending or failed. Omit the option entirely when the editor
   * shows no Pharmacy field, so the host's pharmacy fact stands.
   */
  pharmacyCandidate?: PharmacyCandidate | null;
  ownsPharmacy: boolean;
}

/** Readiness for the open draft, and its issues grouped by editor field. */
export function useEditorReadiness({
  medication,
  prescribing,
  readiness,
  edited,
  prescriptionNow,
  pharmacyCandidate,
  ownsPharmacy,
}: EditorReadinessOptions) {
  const m = useMessages();
  const configuration = React.useMemo(
    () =>
      prescribing && ownsPharmacy
        ? withPharmacyFact(
            prescribing,
            medication.pharmacyId,
            pharmacyCandidate
          )
        : prescribing,
    [prescribing, ownsPharmacy, medication.pharmacyId, pharmacyCandidate]
  );
  const preview = usePrescriptionPreview(
    medication,
    configuration,
    edited ? undefined : readiness,
    prescriptionNow
  );
  const clock = usePrescriptionClock(
    preview?.workflow?.expiresAt,
    prescriptionNow
  );
  const enabled = Boolean(prescribing || readiness);
  const readinessProps: PrescriptionReadinessProps = {
    readiness: preview,
    now: clock,
    medicationName: medication.name || m('Medication'),
    expectedOrderId: medication.id,
    expectedOrderRevision:
      prescribing?.input.orderRevision ?? medication.prescriptionRevision,
    expectedContextRevision: prescribing?.input.context.revision,
    expectedPolicyVersion: prescribing?.policy.version,
  };
  const issues = enabled ? getPrescriptionIssues(readinessProps) : [];
  const fieldIssues = (field: string) =>
    issues.filter((issue) => editorIssueField(issue.fieldPath) === field);
  /** `aria-invalid` / `aria-describedby` for a field's input. */
  const issueProps = (field: string, describedBy?: string) => {
    const own = fieldIssues(field);
    const ids = [describedBy, own.length ? fieldIssuesId(field) : undefined]
      .filter(Boolean)
      .join(' ');
    return {
      'aria-invalid': own.some(isEditableError) || undefined,
      'aria-describedby': ids || undefined,
    };
  };
  /**
   * `issueProps` plus `hasError`, which draws the error border on the
   * library's `Input`, `Textarea` and `DateInput` (they style from the prop,
   * not from `aria-invalid`).
   */
  const inputIssueProps = (field: string, describedBy?: string) => {
    const props = issueProps(field, describedBy);
    return { ...props, hasError: Boolean(props['aria-invalid']) };
  };
  return {
    enabled,
    readinessProps,
    issues,
    fieldIssues,
    issueProps,
    inputIssueProps,
  };
}

/** A field's current issues, beside its input. */
export function FieldIssues({
  field,
  issues,
}: {
  field: string;
  issues: PrescriptionIssue[];
}) {
  if (issues.length === 0) return null;
  return (
    <ul
      id={fieldIssuesId(field)}
      data-slot="prescription-field-issues"
      className="space-y-1 text-xs"
    >
      {issues.map((issue) => (
        <li
          key={`${issue.code}:${issue.fieldPath ?? ''}`}
          className={
            isEditableError(issue)
              ? 'text-destructive-700 dark:text-destructive-300'
              : 'text-warning-900 dark:text-warning-200'
          }
        >
          <bdi>{issue.message}</bdi>
        </li>
      ))}
    </ul>
  );
}
