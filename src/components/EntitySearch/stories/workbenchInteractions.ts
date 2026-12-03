import { confirmBreakGlass } from './accessInteractions';
import { copyForLocale } from './workbenchLabels';
import { expect, userEvent, waitFor, within } from 'storybook/test';

/** Exercise the same projected HTTP results and session lifecycle from both hosts. */
export async function checkProtectedDiscovery(
  canvasElement: HTMLElement,
  locale?: unknown
) {
  const copy = copyForLocale(locale);
  const canvas = within(canvasElement);
  await userEvent.selectOptions(
    canvas.getByRole('combobox', { name: copy.source }),
    'protected'
  );
  const search = canvas.getByRole('searchbox', { name: copy.search });
  await userEvent.clear(search);
  await userEvent.type(search, 'Patel');
  await canvas.findByText(copy.empty);
  await confirmBreakGlass(canvasElement, copy);
  await canvas.findByRole('button', { name: /Ale••• P\./ });
  await expect(canvas.queryByText('Alex Patel')).not.toBeInTheDocument();
  await userEvent.click(canvas.getByRole('button', { name: copy.end }));
  await canvas.findByText(copy.empty);
  await expect(search).toHaveValue('Patel');
  await waitFor(() =>
    expect(
      canvas.queryByRole('button', { name: /Ale••• P\./ })
    ).not.toBeInTheDocument()
  );
}
