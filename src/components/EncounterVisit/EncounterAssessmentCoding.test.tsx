import { act, fireEvent, screen, within } from '@testing-library/react';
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
const cmPick = {
  ...conditionPick,
  fullid: 'ICD10|J45.20',
  fullcode: 'J45.20',
  label: 'Mild intermittent asthma, uncomplicated',
};
const whoCoding = {
  system: 'ICD10WHO',
  code: 'J45',
  display: 'Asthma',
  version: '2019-covid-expanded',
  purpose: 'clinical',
};

function editor(
  initial?: EncounterAssessmentValue,
  options: Parameters<typeof renderClinicalField>[3] = {}
) {
  return renderClinicalField(
    EncounterAssessmentField,
    'encounterAssessment',
    initial,
    {
      assessmentCoding: { whoIndexUrl: '/icd/who/v1' },
      pick: cmPick,
      ...options,
    }
  );
}

describe('Encounter Assessment diagnosis coding', () => {
  it('saves WHO selections and explicitly adds a distinct billing code without replacing history', () => {
    const first = editor();
    expect(first.lookupProps()).toMatchObject({
      codingPurpose: 'clinical',
      whoIndexUrl: '/icd/who/v1',
      billableOnly: false,
    });
    act(() => first.lookupProps().onSelect?.(whoPick));
    const original = first.latest<EncounterAssessmentValue>();
    const saved = original.concerns[0].assertions[0];
    expect(saved.coding).toEqual([whoCoding]);
    expect(original.items).toEqual([
      { concernId: original.concerns[0].concernId, assertionId: saved.id },
    ]);

    // Selecting the same code after a catalog update reuses the stored assertion.
    act(() =>
      first.lookupProps().onSelect?.({
        ...whoPick,
        catalogRelease: 'newer',
        label: 'Renamed in newer release',
      })
    );
    expect(first.latest()).toEqual(original);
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
    const second = editor(linked);
    expect(screen.getByText('Asthma')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add coding' }));
    const form = within(
      screen.getByRole('form', { name: 'Add coding for Asthma' })
    );
    expect(form.getByLabelText('Coding purpose')).toHaveValue('billing');
    expect(second.onResponse).not.toHaveBeenCalled();
    fireEvent.click(form.getByRole('button', { name: 'Pick coded finding' }));
    const updated = second.latest<EncounterAssessmentValue>();
    expect(updated.concerns).toHaveLength(1);
    expect(updated.concerns[0].assertions).toHaveLength(2);
    const [prior, latest] = updated.concerns[0].assertions;
    expect(prior).toEqual(saved);
    expect(latest).toMatchObject({
      text: 'Asthma',
      changeType: 'refinement',
      supersedes: saved.id,
      date: '2026-10-10',
      verificationStatus: 'unconfirmed',
    });
    expect(latest.coding).toEqual([
      { ...whoCoding, primary: true },
      {
        system: 'ICD10',
        code: 'J45.20',
        display: cmPick.label,
        purpose: 'billing',
        primary: false,
      },
    ]);
    expect(updated.orders).toEqual(linked.orders);
    expect(updated.items).toEqual([
      { ...linked.items[0], assertionId: latest.id },
    ]);
    second.unmount();

    const third = editor(updated, {
      pick: { ...cmPick, codetype: 'ICD-10-CM', label: 'Updated title' },
    });
    expect(screen.getByText('(J45, J45.20)')).toBeInTheDocument();
    expect(screen.getByText('Spirometry')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add coding' }));
    fireEvent.click(
      within(
        screen.getByRole('form', { name: 'Add coding for Asthma' })
      ).getByRole('button', { name: 'Pick coded finding' })
    );
    expect(
      screen.getByText('This coding is already on the concern.')
    ).toBeInTheDocument();
    expect(third.onResponse).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    act(() => third.lookupProps().onSelect?.(whoPick));
    expect(third.latest()).toEqual(updated);
  });

  it('keeps identical WHO and CM code strings in distinct concerns until a user adds a coding', () => {
    const field = editor(undefined, { seedConcerns: [hypertensionConcern] });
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
    fireEvent.change(screen.getByLabelText('Coding purpose'), {
      target: { value: 'billing' },
    });
    expect(field.lookupProps()).toMatchObject({
      codingPurpose: 'billing',
      billableOnly: true,
    });
    act(() => field.lookupProps().onSelect?.(conditionPick));
    expect(field.latest<EncounterAssessmentValue>().items).toHaveLength(2);
    expect(field.latest<EncounterAssessmentValue>().concerns).toEqual(
      value.concerns
    );
  });

  it('directs externally owned concerns to Conditions and has no edit actions in read-only views', () => {
    const existing = {
      concerns: [],
      items: [
        { concernId: 'hypertension', assertionId: 'hypertension-assertion' },
      ],
      orders: [],
    };
    const field = editor(existing, { seedConcerns: [hypertensionConcern] });
    fireEvent.click(screen.getByRole('button', { name: 'Add coding' }));
    const form = within(
      screen.getByRole('form', {
        name: 'Add coding for Essential hypertension',
      })
    );
    expect(
      form.getByText('Open Conditions and refine this concern to add a coding.')
    ).toBeVisible();
    expect(
      form.queryByRole('button', { name: 'Pick coded finding' })
    ).not.toBeInTheDocument();
    expect(field.onResponse).not.toHaveBeenCalled();
    field.unmount();
    editor(existing, {
      seedConcerns: [hypertensionConcern],
      props: { isReadOnly: true },
    });
    expect(
      screen.queryByRole('button', { name: 'Add coding' })
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Coding purpose')).not.toBeInTheDocument();
  });
});
