import { checkDemographics, confirmBreakGlass } from './accessInteractions';
import { copyForLocale } from './workbenchLabels';
import { directoryToolbar } from './toolbarInteractions';
import { expect, userEvent, waitFor, within } from 'storybook/test';

/** Exercise the same projected HTTP results and session lifecycle from both hosts. */
export async function checkProtectedDiscovery(
  canvasElement: HTMLElement,
  locale?: unknown
) {
  const copy = copyForLocale(locale);
  const canvas = within(canvasElement);
  const toolbar = directoryToolbar(canvasElement, copy);
  await toolbar.selectSource('protected');
  const search = canvas.getByRole('searchbox', { name: copy.search });
  await userEvent.clear(search);
  await userEvent.type(search, 'Patel');
  await canvas.findByText(copy.empty);
  await confirmBreakGlass(canvasElement, copy);
  const row = await canvas.findByRole('button', { name: /Ale••• P\./ });
  const patel = { age: 36, birthDate: '1990-08-21' };
  await checkDemographics(row, locale, patel, 'masked');
  await expect(canvas.queryByText('Alex Patel')).not.toBeInTheDocument();
  await userEvent.click(row);
  const card = await within(canvasElement.ownerDocument.body).findByRole(
    'dialog',
    { name: 'Ale••• P.' }
  );
  await checkDemographics(card, locale, patel, 'masked');
  await expect(
    within(card).queryByRole('button', { name: copy.unmask })
  ).not.toBeInTheDocument();
  await userEvent.click(within(card).getByRole('button', { name: copy.close }));
  await toolbar.accessAction(copy.end);
  await canvas.findByText(copy.empty);
  await expect(search).toHaveValue('Patel');
  await waitFor(() =>
    expect(
      canvas.queryByRole('button', { name: /Ale••• P\./ })
    ).not.toBeInTheDocument()
  );
}

export async function openContactCard(
  canvasElement: HTMLElement,
  contact: { name: string; email: string }
) {
  const row = await within(canvasElement).findByRole('button', {
    name: new RegExp(contact.name),
  });
  await userEvent.click(row);
  const card = await within(canvasElement.ownerDocument.body).findByRole(
    'dialog',
    { name: contact.name }
  );
  await within(card).findByText(contact.email, { exact: true });
  // A broken image can still reserve space in both the list and the detail.
  await waitFor(() => {
    const portrait = card.querySelector('img');
    expect(portrait?.naturalWidth).toBeGreaterThan(0);
  });
}
