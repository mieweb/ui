import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithTheme } from '../../test/test-utils';
import {
  MedicationEditor,
  type MedicationEditorProps,
} from './MedicationEditor';
import type { Medication } from './MedicationList';
import {
  completeUiPrescription,
  prescribingUiConfiguration,
} from '../PrescriptionReadiness/storyData';
import {
  createFakePharmacySource,
  storyPharmacies as P,
} from '../Pharmacy/storyData';

// The story configuration validates order 'rx-ui-1', revision '1'. Without
// a shorthand sig, the patient directions start empty (a missing field).
const draft: Medication = {
  ...completeUiPrescription,
  id: 'rx-ui-1',
  name: 'SimDrug A',
  status: 'unreconciled',
  sig: undefined,
  patientSig: undefined,
};

function renderEditor(overrides: Partial<MedicationEditorProps> = {}) {
  const onSave = vi.fn<MedicationEditorProps['onSave']>();
  const onClose = vi.fn();
  renderWithTheme(
    <MedicationEditor
      open
      medication={draft}
      codeLookup={false}
      prescribing={prescribingUiConfiguration}
      onClose={onClose}
      onSave={onSave}
      {...overrides}
    />
  );
  return { onSave, onClose };
}

const summary = () =>
  document.querySelector('[data-slot="prescription-issue-summary"]');
const patientSig = () => screen.getByLabelText('Sig (patient directions)');
const saveButton = () => screen.getByRole('button', { name: 'Save' });

describe('MedicationEditor readiness', () => {
  it('shows nothing extra without prescribing or readiness', () => {
    renderEditor({ prescribing: undefined });
    expect(summary()).toBeNull();
    expect(patientSig()).not.toHaveAttribute('aria-invalid');
  });

  it('shows a missing field beside its input, and still saves the draft', () => {
    const { onSave } = renderEditor();
    expect(summary()).toHaveTextContent('Needs prescription details');
    expect(patientSig()).toHaveAttribute('aria-invalid', 'true');
    // The library inputs draw their error border from hasError.
    expect(patientSig().className).toMatch(/border-destructive/);
    expect(patientSig()).toHaveAccessibleDescription(
      'Directions is required to complete the prescription.'
    );

    expect(saveButton()).toBeEnabled();
    fireEvent.click(saveButton());
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'rx-ui-1', name: 'SimDrug A' })
    );
  });

  it('clears the issue as the prescriber fills the field', () => {
    renderEditor();
    fireEvent.change(patientSig(), {
      target: { value: 'Take one tablet by mouth daily.' },
    });
    expect(patientSig()).not.toHaveAttribute('aria-invalid');
    expect(summary()).toBeNull(); // complete: the floating summary hides
  });

  it('focuses the field named by initialIssueField', () => {
    renderEditor({ initialIssueField: 'prescription.patientSig' });
    expect(patientSig()).toHaveFocus();
  });

  it('holds the dialog while an async save settles, and keeps it open on failure', async () => {
    let reject!: (error: Error) => void;
    const { onClose } = renderEditor({
      onSave: () =>
        new Promise<void>((_, r) => {
          reject = r;
        }),
    });
    fireEvent.click(saveButton());
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(patientSig()).toBeDisabled();

    await act(async () => reject(new Error('The server is unavailable.')));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The server is unavailable.'
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(patientSig()).toBeEnabled();
  });

  it('closes once an async save resolves', async () => {
    const { onClose } = renderEditor({ onSave: async () => {} });
    fireEvent.click(saveButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('is display-only when readOnly, with issues still visible', () => {
    renderEditor({ readOnly: true });
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(patientSig()).toBeDisabled();
    expect(summary()).toHaveTextContent('Needs prescription details');
  });

  it('reports a pending pharmacy as a transmit-only issue instead of the note', async () => {
    renderEditor({
      medication: {
        ...draft,
        patientSig: 'Take one tablet daily.',
        pharmacyId: P.main.pharmId,
        transmission: 'transmit',
      },
      pharmacy: {
        source: createFakePharmacySource({ delayMs: 300 }),
        patId: 'preferred-and-recent',
      },
    });
    // Details are complete; only sending waits for the pharmacy.
    expect(summary()).toHaveTextContent('Details complete');
    expect(summary()).toHaveTextContent('1 issue');
    expect(screen.queryByText(/isn’t confirmed yet/)).toBeNull();

    // The lookup resolves an e-prescribing pharmacy: nothing left to show.
    await waitFor(() => expect(summary()).toBeNull());
  });
});
