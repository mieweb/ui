import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import {
  Assessment,
  type AssessmentProps,
  type RenderOrderSearch,
} from './Assessment';

const who = {
  fullid: 'ICD10WHO|J45.0',
  codetype: 'ICD10WHO',
  fullcode: 'J45.0',
  label: 'Predominantly allergic asthma',
  catalogRelease: '2019-covid-expanded',
};
const cm = {
  fullid: 'ICD10|J45.20',
  codetype: 'ICD10',
  fullcode: 'J45.20',
  label: 'Mild intermittent asthma, uncomplicated',
};
const config = { whoIndexUrl: '/who' };

function renderAssessment(props: Partial<AssessmentProps> = {}) {
  const onAddAssessment = vi.fn();
  const onAddOrder = vi.fn();
  const search = vi.fn<RenderOrderSearch>(({ onPick }) => (
    <button
      type="button"
      onClick={() =>
        onPick({
          fullid: 'LOINC|4548-4',
          codetype: 'LOINC',
          fullcode: '4548-4',
          label: 'Hemoglobin A1c',
          domain: 'lab',
        })
      }
    >
      Pick lab
    </button>
  ));
  renderWithTheme(
    <Assessment
      concerns={[
        {
          concernId: 'p1',
          clinicalStatus: 'active',
          assertions: [
            {
              id: 'a1',
              date: '2026-02-12',
              text: 'Asthma',
              verificationStatus: 'confirmed',
            },
          ],
        },
      ]}
      items={[{ concernId: 'p1', assertionId: 'a1' }]}
      onAddAssessment={onAddAssessment}
      onAddOrder={onAddOrder}
      renderOrderSearch={search}
      {...props}
    />
  );
  return {
    onAddAssessment,
    onAddOrder,
    lookup: () => search.mock.calls.at(-1)![0],
  };
}

describe('Assessment diagnosis catalogs', () => {
  it.each(['auto', 'problem'] as const)(
    'uses only WHO diagnoses in clinical %s, alongside occupational programs',
    (defaultAddMode) => {
      const { lookup, onAddAssessment, onAddOrder } = renderAssessment({
        assessmentCoding: config,
        defaultAddMode,
      });
      expect(screen.queryByLabelText('Coding purpose')).not.toBeInTheDocument();
      expect(screen.queryByText('Billing')).not.toBeInTheDocument();
      expect(screen.queryByText('Add coding')).not.toBeInTheDocument();
      expect(lookup()).toMatchObject({
        codingPurpose: 'clinical',
        whoIndexUrl: '/who',
        billableOnly: false,
        preferCodetypes: ['ICD10WHO'],
      });
      lookup().onPick(cm);
      expect(onAddAssessment).not.toHaveBeenCalled();
      lookup().onPick(who);
      expect(onAddAssessment).toHaveBeenCalledWith({
        label: who.label,
        code: {
          fullid: who.fullid,
          codetype: who.codetype,
          fullcode: who.fullcode,
          purpose: 'clinical',
          version: who.catalogRelease,
        },
      });
      lookup().onPick({
        fullid: 'OSHA|1910.95',
        codetype: 'OSHA',
        fullcode: '1910.95',
        label: 'Hearing conservation',
        catalogRelease: 'unrelated',
      });
      expect(onAddAssessment).toHaveBeenLastCalledWith({
        label: 'Hearing conservation',
        code: { fullid: 'OSHA|1910.95', codetype: 'OSHA', fullcode: '1910.95' },
      });
      expect(onAddOrder).not.toHaveBeenCalled();
    }
  );

  it.each([true, false])(
    'adds a required program test to the plan in legacy Add concern (billableOnly=%s)',
    (billableOnly) => {
      const { lookup, onAddAssessment, onAddOrder } = renderAssessment({
        defaultAddMode: 'problem',
        billableOnly,
      });
      expect(lookup().domains).toEqual(['condition', 'occupational']);
      fireEvent.click(screen.getByText('Pick lab'));
      expect(onAddAssessment).not.toHaveBeenCalled();
      expect(onAddOrder).toHaveBeenCalledWith(
        null,
        expect.objectContaining({ type: 'lab', display: 'Hemoglobin A1c' })
      );
    }
  );

  it.each([{ addModes: ['problem'] as const }, { onAddOrder: undefined }])(
    'keeps concern-only clinical hosts restricted (%j)',
    (restriction) => {
      const { lookup, onAddAssessment, onAddOrder } = renderAssessment({
        assessmentCoding: config,
        defaultAddMode: 'problem',
        ...restriction,
      });
      expect(lookup().domains).toEqual(['condition', 'occupational']);
      expect(lookup().loadDomains).toBeUndefined();
      fireEvent.click(screen.getByText('Pick lab'));
      expect(onAddAssessment).not.toHaveBeenCalled();
      expect(onAddOrder).not.toHaveBeenCalled();
    }
  );

  it.each([undefined, config])(
    'keeps standalone billing restricted to CM and leaves unknown releases unset (config %j)',
    (assessmentCoding) => {
      const { lookup, onAddAssessment } = renderAssessment({
        billableOnly: true,
        assessmentCoding,
      });
      expect(lookup()).toMatchObject({
        codingPurpose: 'billing',
        billableOnly: true,
        preferCodetypes: ['ICD10'],
      });
      expect(lookup().whoIndexUrl).toBeUndefined();
      lookup().onPick(who);
      expect(onAddAssessment).not.toHaveBeenCalled();
      lookup().onPick(cm);
      expect(onAddAssessment.mock.calls[0][0].code).toStrictEqual({
        fullid: cm.fullid,
        codetype: cm.codetype,
        fullcode: cm.fullcode,
        purpose: 'billing',
      });
    }
  );

  it('leaves legacy searches unscoped', () => {
    const { lookup, onAddAssessment } = renderAssessment();
    expect(lookup().codingPurpose).toBeUndefined();
    expect(lookup().whoIndexUrl).toBeUndefined();
    lookup().onPick(cm);
    expect(onAddAssessment.mock.calls[0][0].code).toStrictEqual({
      fullid: cm.fullid,
      codetype: cm.codetype,
      fullcode: cm.fullcode,
    });
  });

  it('preserves Auto order routing and leaves both order forms unscoped', () => {
    const { lookup, onAddOrder } = renderAssessment({
      assessmentCoding: config,
    });
    fireEvent.click(screen.getByText('Pick lab'));
    expect(onAddOrder).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ type: 'lab' })
    );
    fireEvent.change(screen.getByLabelText('What to add'), {
      target: { value: 'order' },
    });
    expect(lookup().whoIndexUrl).toBeUndefined();
    expect(lookup().codingPurpose).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Add order' }));
    const inline = within(
      screen.getByRole('form', { name: /add order for asthma/i })
    );
    fireEvent.click(inline.getByText('Pick lab'));
    expect(onAddOrder).toHaveBeenCalledWith(
      { concernId: 'p1', assertionId: 'a1' },
      expect.objectContaining({ type: 'lab' })
    );
  });
});
