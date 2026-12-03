import { expect, userEvent, waitFor, within } from 'storybook/test';
import { copyForLocale } from './workbenchLabels';

type Copy = ReturnType<typeof copyForLocale>;

// Check both the readable civil date and machine-readable attributes after a projection changes.
export async function checkDemographics(
  element: HTMLElement,
  locale: unknown,
  { age, birthDate }: { age: number; birthDate: string },
  state: 'masked' | 'visible'
) {
  const language = String(locale ?? 'en');
  const copy = copyForLocale(language);
  const years = new Intl.NumberFormat(language).format(age);
  const date = new Intl.DateTimeFormat(language, {
    dateStyle: element.getAttribute('role') === 'dialog' ? 'long' : 'medium',
    calendar: 'gregory',
    timeZone: 'UTC',
  }).format(new Date(birthDate + 'T00:00:00Z'));
  await expect(element).toHaveTextContent(
    new RegExp(copy.age + '\\s*' + years)
  );
  if (state === 'visible') {
    await expect(element).toHaveTextContent(copy.birthDate);
    await expect(element).toHaveTextContent(date);
  } else {
    await expect(element).not.toHaveTextContent(copy.birthDate);
    await expect(element.outerHTML).not.toContain(date);
    await expect(element.outerHTML).not.toContain(birthDate);
  }
}

const horner = { age: 48, birthDate: '1978-03-14' };

function directoryControls(canvasElement: HTMLElement, locale: unknown) {
  const copy = copyForLocale(locale);
  const canvas = within(canvasElement);
  const page = within(canvasElement.ownerDocument.body);
  const scope = canvas.getByRole('combobox', { name: copy.source });
  const query = canvas.getByRole('searchbox', { name: copy.search });
  return {
    copy,
    canvas,
    page,
    async searchProtected(value: string) {
      await userEvent.selectOptions(scope, 'protected');
      await userEvent.clear(query);
      await userEvent.type(query, value);
    },
    async restore() {
      await userEvent.clear(query);
      await userEvent.selectOptions(scope, 'all');
      await canvas.findByRole('button', { name: /Phil Dunphy/ });
    },
  };
}

export async function confirmBreakGlass(
  canvasElement: HTMLElement,
  copy: Copy
) {
  const canvas = within(canvasElement);
  const page = within(canvasElement.ownerDocument.body);
  await userEvent.click(
    await canvas.findByRole('button', { name: copy.start })
  );
  const prompt = within(await page.findByRole('dialog', { name: copy.start }));
  const confirm = prompt.getByRole('button', { name: copy.confirm });
  await expect(confirm).toBeDisabled();
  await userEvent.type(
    prompt.getByRole('textbox', { name: copy.reason }),
    'Synthetic care coordination'
  );
  await userEvent.click(confirm);
  await canvas.findByRole('button', { name: copy.end });
}

export async function openAuthorizedChart(
  canvasElement: HTMLElement,
  locale: unknown
) {
  const { copy, canvas, page, searchProtected } = directoryControls(
    canvasElement,
    locale
  );
  await searchProtected('Horner');
  const maskedRow = await canvas.findByRole('button', { name: /Dou••• H\./ });
  await checkDemographics(maskedRow, locale, horner, 'masked');
  await userEvent.click(maskedRow);
  const maskedCard = await page.findByRole('dialog', { name: 'Dou••• H.' });
  await checkDemographics(maskedCard, locale, horner, 'masked');
  await expect(maskedCard.querySelector('img')).toBeNull();
  const masked = within(maskedCard);
  await expect(
    masked.queryByText('doug.horner@example.com')
  ).not.toBeInTheDocument();
  await userEvent.click(masked.getByRole('button', { name: copy.unmask }));
  const visibleCard = await page.findByRole('dialog', { name: 'Doug Horner' });
  const revealed = within(visibleCard);
  await revealed.findByText('doug.horner@example.com');
  await checkDemographics(visibleCard, locale, horner, 'visible');
  const visibleRow = await canvas.findByRole('button', { name: /Doug Horner/ });
  await checkDemographics(visibleRow, locale, horner, 'visible');
  await waitFor(() => {
    const photo = visibleCard.querySelector('img');
    expect(photo?.naturalWidth).toBeGreaterThan(0);
  });
  return visibleCard;
}

export async function checkOrdinaryReveal(
  canvasElement: HTMLElement,
  locale: unknown,
  finish: 'masked-card' | 'results' = 'masked-card'
) {
  const { page, canvas, copy } = directoryControls(canvasElement, locale);
  const revealed = within(await openAuthorizedChart(canvasElement, locale));
  await userEvent.click(revealed.getByRole('button', { name: copy.remask }));
  const remaskedCard = await page.findByRole('dialog', { name: 'Dou••• H.' });
  await checkDemographics(remaskedCard, locale, horner, 'masked');
  await expect(remaskedCard.querySelector('img')).toBeNull();
  const remasked = within(remaskedCard);
  await expect(
    remasked.queryByText('doug.horner@example.com')
  ).not.toBeInTheDocument();
  await userEvent.click(remasked.getByRole('button', { name: copy.close }));
  const row = await canvas.findByRole('button', { name: /Dou••• H\./ });
  await checkDemographics(row, locale, horner, 'masked');
  await expect(
    canvas.queryByRole('button', { name: copy.end })
  ).not.toBeInTheDocument();
  if (finish === 'masked-card') {
    await userEvent.click(row);
    const card = await page.findByRole('dialog', { name: 'Dou••• H.' });
    await checkDemographics(card, locale, horner, 'masked');
    await expect(
      within(card).getByRole('button', { name: copy.unmask })
    ).toBeEnabled();
  }
}

export async function checkScopedSessionDetails(
  canvasElement: HTMLElement,
  locale: unknown
) {
  const { copy, canvas, page, searchProtected, restore } = directoryControls(
    canvasElement,
    locale
  );
  await searchProtected('patient');
  await canvas.findByRole('button', { name: /Dou••• H\./ });
  await expect(
    canvas.queryByRole('button', { name: /Patel/ })
  ).not.toBeInTheDocument();
  await confirmBreakGlass(canvasElement, copy);
  // Both US records are readable under one exception, including the normally undiscoverable Patel.
  for (const name of ['Alex Patel', 'Doug Horner']) {
    await userEvent.click(
      await canvas.findByRole('button', { name: new RegExp(name) })
    );
    const detail = within(await page.findByRole('dialog', { name }));
    await detail.findByText(
      name.toLowerCase().replace(' ', '.') + '@example.com'
    );
    await userEvent.click(detail.getByRole('button', { name: copy.close }));
  }
  // The normal UK relationship makes Chen discoverable but the US session does not unmask her.
  await userEvent.click(
    await canvas.findByRole('button', { name: /Ril••• C\./ })
  );
  const outside = within(
    await page.findByRole('dialog', { name: 'Ril••• C.' })
  );
  await expect(
    outside.queryByText('riley.chen@example.com')
  ).not.toBeInTheDocument();
  await userEvent.click(outside.getByRole('button', { name: copy.close }));
  await userEvent.click(canvas.getByRole('button', { name: copy.end }));
  await canvas.findByRole('button', { name: /Dou••• H\./ });
  await expect(
    canvas.queryByRole('button', { name: /Alex Patel/ })
  ).not.toBeInTheDocument();
  await restore();
}
