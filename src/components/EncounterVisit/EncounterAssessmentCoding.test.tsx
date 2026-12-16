import { act, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EncounterAssessmentField } from './EncounterAssessmentField';
import {
  conditionPick,
  hypertensionConcern,
  renderClinicalField,
} from './clinicalFieldTestUtils';
import type { EncounterAssessmentValue } from './types';

const whoPick = {
  ...conditionPick,
  fullid: 'ICD10WHO|J45',
  codetype: 'ICD10WHO',
  fullcode: 'J45',
  label: 'Asthma',
  catalogRelease: '2019-covid-expanded',
};

function editor(initial?: EncounterAssessmentValue) {
  return renderClinicalField(
    EncounterAssessmentField,
    'encounterAssessment',
    initial,
    {
      assessmentCoding: { whoIndexUrl: '/icd/who/v1' },
      seedConcerns: [hypertensionConcern],
    }
  );
}

describe('Clinical Assessment encounters', () => {
  it('retains WHO wording, release, visit notes and order links when reopened after a catalog update', () => {
    const first = editor();
    expect(first.lookupProps()).toMatchObject({
      codingPurpose: 'clinical',
      whoIndexUrl: '/icd/who/v1',
      billableOnly: false,
    });
    act(() => first.lookupProps().onSelect?.(whoPick));
    const original = first.latest<EncounterAssessmentValue>();
    const saved = original.concerns[0].assertions[0];
    expect(saved.coding).toEqual([
      {
        system: 'ICD10WHO',
        code: 'J45',
        display: 'Asthma',
        version: '2019-covid-expanded',
        purpose: 'clinical',
      },
    ]);
    expect(original.items).toEqual([
      { concernId: original.concerns[0].concernId, assertionId: saved.id },
    ]);
    first.unmount();

    const linked = {
      ...original,
      items: [{ ...original.items[0], note: 'Original assessment note' }],
      orders: [
        {
          orderId: 'lab-1',
          type: 'lab' as const,
          display: 'Spirometry',
          concernId: original.items[0].concernId,
        },
      ],
    };
    const reopened = editor(linked);
    expect(screen.getByText('Asthma')).toBeInTheDocument();
    expect(screen.getByText('Spirometry')).toBeInTheDocument();
    act(() =>
      reopened.lookupProps().onSelect?.({
        ...whoPick,
        catalogRelease: 'newer',
        label: 'Renamed in newer release',
      })
    );
    expect(reopened.latest()).toEqual(linked);
  });

  it('does not silently reuse a CM concern with the same code string', () => {
    const field = editor();
    act(() =>
      field.lookupProps().onSelect?.({
        ...whoPick,
        fullid: 'ICD10WHO|I10',
        fullcode: 'I10',
        label: 'WHO hypertension',
      })
    );
    const value = field.latest<EncounterAssessmentValue>();
    expect(value.concerns).toHaveLength(1);
    expect(value.concerns[0].concernId).not.toBe(hypertensionConcern.concernId);
    expect(value.concerns[0].assertions[0].coding?.[0].system).toBe('ICD10WHO');
  });

  it('reopens a legacy concern with multiple codings without changing its history', () => {
    const original = {
      ...hypertensionConcern,
      assertions: hypertensionConcern.assertions.map((a) => ({
        ...a,
        coding: [...a.coding!, { system: 'SNOMED', code: '59621000' }],
      })),
    };
    const field = editor({
      concerns: [original],
      items: [
        {
          concernId: original.concernId,
          assertionId: original.assertions[0].id,
        },
      ],
      orders: [],
    });
    expect(screen.getByText('Essential hypertension')).toBeVisible();
    expect(field.onResponse).not.toHaveBeenCalled();
    act(() => field.lookupProps().onSelect?.(whoPick));
    expect(field.latest<EncounterAssessmentValue>().concerns[0]).toEqual(
      original
    );
  });
});
