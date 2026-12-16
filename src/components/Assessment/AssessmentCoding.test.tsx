import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { MessagesProvider } from '../../utils/messages';
import {
  Assessment,
  type AssessmentProps,
  type RenderOrderSearch,
} from './Assessment';

const whoPick = {
  fullid: 'ICD10WHO|J45.0',
  codetype: 'ICD10WHO',
  fullcode: 'J45.0',
  label: 'Predominantly allergic asthma',
  catalogRelease: '2019-covid-expanded',
};
const cmPick = {
  fullid: 'ICD10|J45.20',
  codetype: 'ICD10',
  fullcode: 'J45.20',
  label: 'Mild intermittent asthma, uncomplicated',
};
const coding = { whoIndexUrl: '/who' };

const renderSearch: RenderOrderSearch = (args) => (
  <div
    data-testid="lookup"
    data-purpose={args.codingPurpose}
    data-index={args.whoIndexUrl}
    data-billable={String(args.billableOnly)}
  >
    <input key="mock-search" aria-label="Diagnosis" />
    <button type="button" onClick={() => args.onPick(whoPick)}>
      WHO
    </button>
    <button type="button" onClick={() => args.onPick(cmPick)}>
      CM
    </button>
    <button
      type="button"
      onClick={() =>
        args.onPick({
          fullid: 'OSHA|1910.95',
          codetype: 'OSHA',
          fullcode: '1910.95',
          label: 'Hearing conservation',
          catalogRelease: 'unrelated',
        })
      }
    >
      Program
    </button>
    <button
      type="button"
      onClick={() =>
        args.onPick({
          fullid: 'LOINC|4548-4',
          codetype: 'LOINC',
          fullcode: '4548-4',
          label: 'Hemoglobin A1c',
          catalogRelease: 'unrelated',
        })
      }
    >
      Lab
    </button>
  </div>
);

function assessment(props: Partial<AssessmentProps> = {}) {
  return (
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
      onAddAssessment={vi.fn()}
      onAddOrder={vi.fn()}
      renderOrderSearch={renderSearch}
      assessmentCoding={coding}
      {...props}
    />
  );
}

describe('Assessment coding purpose', () => {
  it('routes WHO and Billing diagnoses to concerns, leaving orders and programs alone', () => {
    const onAddAssessment = vi.fn();
    const onAddOrder = vi.fn();
    renderWithTheme(assessment({ onAddAssessment, onAddOrder }));
    const purpose = screen.getByRole('combobox', { name: 'Coding purpose' });
    expect(purpose).toHaveValue('clinical');
    expect(screen.getByTestId('lookup')).toHaveAttribute('data-index', '/who');
    fireEvent.click(screen.getByText('WHO'));
    expect(onAddAssessment).toHaveBeenCalledWith({
      label: whoPick.label,
      code: {
        fullid: whoPick.fullid,
        codetype: 'ICD10WHO',
        fullcode: 'J45.0',
        version: whoPick.catalogRelease,
        purpose: 'clinical',
      },
    });
    expect(onAddOrder).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Diagnosis'), {
      target: { value: 'J45.20' },
    });
    fireEvent.change(purpose, { target: { value: 'billing' } });
    expect(screen.getByLabelText('Diagnosis')).toHaveValue('J45.20');
    expect(screen.getByTestId('lookup')).toHaveAttribute(
      'data-billable',
      'true'
    );
    fireEvent.click(screen.getByText('WHO'));
    expect(onAddAssessment).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('CM'));
    expect(onAddAssessment).toHaveBeenLastCalledWith({
      label: cmPick.label,
      code: {
        fullid: cmPick.fullid,
        codetype: 'ICD10',
        fullcode: 'J45.20',
        purpose: 'billing',
      },
    });
    fireEvent.click(screen.getByText('Program'));
    expect(onAddAssessment).toHaveBeenLastCalledWith({
      label: 'Hearing conservation',
      code: { fullid: 'OSHA|1910.95', codetype: 'OSHA', fullcode: '1910.95' },
    });
    fireEvent.click(screen.getByText('Lab'));
    expect(onAddOrder).toHaveBeenCalledWith(null, {
      type: 'lab',
      display: 'Hemoglobin A1c',
      code: { fullid: 'LOINC|4548-4', codetype: 'LOINC', fullcode: '4548-4' },
    });
  });

  it('keeps the separate order pickers unscoped, including per-concern Auto', () => {
    const onAddOrder = vi.fn();
    renderWithTheme(assessment({ onAddOrder }));
    const mode = screen.getByLabelText('What to add');
    fireEvent.change(mode, { target: { value: 'problem' } });
    expect(screen.getByLabelText('Coding purpose')).toHaveValue('clinical');
    fireEvent.change(mode, { target: { value: 'order' } });
    expect(screen.queryByLabelText('Coding purpose')).not.toBeInTheDocument();
    expect(screen.getByTestId('lookup')).not.toHaveAttribute('data-purpose');
    fireEvent.change(mode, { target: { value: 'auto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add order' }));
    const inline = within(
      screen.getByRole('form', { name: /add order for asthma/i })
    );
    expect(inline.queryByLabelText('Coding purpose')).not.toBeInTheDocument();
    expect(inline.getByTestId('lookup')).not.toHaveAttribute('data-index');
    expect(inline.getByTestId('lookup')).not.toHaveAttribute('data-purpose');
    fireEvent.click(inline.getByRole('button', { name: 'Lab' }));
    expect(onAddOrder).toHaveBeenCalledWith(
      { concernId: 'p1', assertionId: 'a1' },
      expect.objectContaining({ type: 'lab' })
    );
  });

  it('remembers the explicit choice for that user and organization only', () => {
    const persist = vi.spyOn(window.Storage.prototype, 'setItem');
    const scoped = { ...coding, preferenceKey: 'org1/user1' };
    try {
      const { rerender, unmount } = renderWithTheme(
        assessment({ assessmentCoding: scoped })
      );
      fireEvent.change(screen.getByLabelText('Diagnosis'), {
        target: { value: 'secret query' },
      });
      fireEvent.change(screen.getByLabelText('Coding purpose'), {
        target: { value: 'billing' },
      });
      expect(persist).toHaveBeenCalledWith(
        'mieweb:assessment:coding-purpose:org1/user1',
        'billing'
      );
      expect(JSON.stringify(persist.mock.calls)).not.toContain('secret query');
      rerender(
        assessment({
          assessmentCoding: { ...coding, preferenceKey: 'org2/user1' },
        })
      );
      expect(screen.getByLabelText('Coding purpose')).toHaveValue('clinical');
      unmount();
      renderWithTheme(assessment({ assessmentCoding: scoped }));
      expect(screen.getByLabelText('Coding purpose')).toHaveValue('billing');
    } finally {
      persist.mockRestore();
      localStorage.removeItem('mieweb:assessment:coding-purpose:org1/user1');
    }
  });

  it('uses a localized label and the host default without persisting an anonymous choice', () => {
    const persist = vi.spyOn(window.Storage.prototype, 'setItem');
    try {
      renderWithTheme(
        <MessagesProvider
          messages={{
            labels: {
              'Coding purpose': 'Objet du codage',
              Billing: 'Facturation',
            },
          }}
        >
          {assessment({
            assessmentCoding: { ...coding, defaultPurpose: 'billing' },
          })}
        </MessagesProvider>
      );
      const purpose = screen.getByLabelText('Objet du codage');
      expect(purpose).toHaveValue('billing');
      expect(
        screen.getByRole('option', { name: 'Facturation' })
      ).toBeInTheDocument();
      fireEvent.change(purpose, { target: { value: 'clinical' } });
      expect(purpose).toHaveValue('clinical');
      expect(persist).not.toHaveBeenCalled();
    } finally {
      persist.mockRestore();
    }
  });

  it('leaves billing-only and unconfigured hosts unchanged', () => {
    const { rerender } = renderWithTheme(assessment({ billableOnly: true }));
    expect(screen.queryByLabelText('Coding purpose')).not.toBeInTheDocument();
    expect(screen.getByTestId('lookup')).toHaveAttribute(
      'data-purpose',
      'billing'
    );
    rerender(assessment({ assessmentCoding: undefined }));
    expect(screen.queryByLabelText('Coding purpose')).not.toBeInTheDocument();
    expect(screen.getByTestId('lookup')).not.toHaveAttribute('data-purpose');
    rerender(assessment({ renderOrderSearch: false, onAddCoding: vi.fn() }));
    expect(screen.queryByLabelText('Coding purpose')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Add coding' })
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('Add as free text')).toBeInTheDocument();
  });
});
