import * as React from 'react';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { renderWithTheme } from '../../test/test-utils';
import {
  ResultsEntryForm,
  type ResultsEntryFormRef,
  ResultsEntryModal,
} from './ResultsEntryForm';

const active = { id: 'one', firstName: 'Alex', lastName: 'Example' };
const removed = { id: 'two', firstName: 'Taylor', lastName: 'Example' };

it.each([true, false])(
  'blocks hidden preliminary status when it was initially available (%s)',
  (initiallyVisible) => {
    const ref = React.createRef<ResultsEntryFormRef>();
    const onSubmit = vi.fn();
    const form = (visible: boolean) => (
      <ResultsEntryForm
        ref={ref}
        showSentToLab={visible}
        initialData={{ result: 'sent_to_lab', recommendations: 'Keep this' }}
        onSubmit={onSubmit}
      />
    );
    const { rerender } = renderWithTheme(form(initiallyVisible));
    rerender(form(false));
    act(() => ref.current?.submit());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('Please select a result')).toBeVisible();
    expect(screen.getByLabelText('Passed')).toHaveFocus();
    fireEvent.click(screen.getByLabelText('Passed'));
    act(() => ref.current?.submit());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        result: 'passed',
        recommendations: 'Keep this',
      })
    );
  }
);

it('requires review when a selected clinic contact disappears and keeps the rest of the draft', () => {
  const ref = React.createRef<ResultsEntryFormRef>();
  const submit = vi.fn();
  const form = (contacts: (typeof active)[]) => (
    <ResultsEntryForm
      ref={ref}
      serviceName="Screening"
      providerContacts={contacts}
      onSubmit={submit}
      labels={{
        contactUnavailable: 'Revise los contactos',
        removeUnavailable: 'Quitar contacto no disponible',
      }}
    />
  );
  const { rerender } = renderWithTheme(form([active, removed]));
  fireEvent.click(screen.getByLabelText('Failed'));
  fireEvent.click(screen.getByLabelText('Taylor Example'));
  fireEvent.click(screen.getByLabelText('Alex Example'));
  fireEvent.change(screen.getByLabelText('Provider Recommendations'), {
    target: { value: 'Follow up' },
  });
  rerender(form([active]));
  expect(screen.getByRole('alert')).toHaveTextContent('Revise los contactos');
  ref.current?.submit();
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole('button', { name: 'Quitar contacto no disponible' })
  );
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  ref.current?.submit();
  expect(submit).toHaveBeenCalledWith(
    expect.objectContaining({
      result: 'failed',
      providerContacts: ['one'],
      recommendations: 'Follow up',
    })
  );
});

it('keeps radio choices, checkboxes and labels independent across forms', () => {
  renderWithTheme(
    <>
      {['A', 'B'].map((name) => (
        <section key={name} aria-label={name}>
          <ResultsEntryForm
            serviceName={name}
            providerContacts={[active]}
            onSubmit={vi.fn()}
          />
        </section>
      ))}
    </>
  );
  const first = within(screen.getByRole('region', { name: 'A' }));
  const second = within(screen.getByRole('region', { name: 'B' }));
  fireEvent.click(first.getByLabelText('Passed'));
  fireEvent.click(second.getByLabelText('Failed'));
  fireEvent.click(second.getByText('Alex Example'));
  fireEvent.click(second.getByText('Use results for all services'));
  expect(first.getByLabelText('Passed')).toBeChecked();
  expect(first.getByLabelText('Alex Example')).not.toBeChecked();
  expect(second.getByLabelText('Alex Example')).toBeChecked();
  expect(
    first.getByLabelText('Use results for all services')
  ).not.toBeChecked();
  expect(second.getByLabelText('Use results for all services')).toBeChecked();
});

it('names each remove action, displays each date and validation error once, and focuses the invalid group', () => {
  const submit = vi.fn();
  renderWithTheme(
    <ResultsEntryModal
      open
      serviceName="Screening"
      employeeFirstName="Alex"
      employeeLastName="Example"
      providerContacts={[active]}
      onOpenChange={vi.fn()}
      onSubmit={submit}
      showFileUpload
      labels={{
        removeFile: 'Quitar',
        selectedFiles: 'Archivos',
        provider: 'Profesionales',
        providerDescription: 'Revisa los datos de contacto.',
        employee: 'Empleado',
        noFiles: 'Ninguno',
      }}
      initialData={{
        files: ['example', 'second', 'third'].map(
          (name) => new File([name], name + '.txt')
        ),
      }}
    />
  );
  expect(screen.getByText(/^Empleado/)).toHaveTextContent(
    'Empleado Alex Example'
  );
  expect(
    screen.getByRole('group', { name: 'Profesionales' })
  ).toHaveAccessibleDescription('Revisa los datos de contacto.');
  expect(screen.getAllByText(/^Date Drawn/)).toHaveLength(1);
  expect(screen.getAllByText(/^Date Completed/)).toHaveLength(1);
  const remove = (name: string) =>
    screen.getByRole('button', { name: 'Quitar ' + name + '.txt' });
  remove('second').focus();
  fireEvent.click(remove('second'));
  expect(remove('third')).toHaveFocus();
  fireEvent.click(remove('third'));
  expect(remove('example')).toHaveFocus();
  fireEvent.click(remove('example'));
  expect(screen.getByRole('button', { name: 'Browse' })).toHaveFocus();
  expect(screen.getByLabelText('Archivos')).toHaveAttribute(
    'placeholder',
    'Ninguno'
  );
  expect(screen.getByLabelText('Archivos')).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(screen.getByRole('radio', { name: 'Passed' })).toHaveFocus();
  expect(submit).not.toHaveBeenCalled();
});
