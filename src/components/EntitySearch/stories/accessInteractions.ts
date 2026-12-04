import { expect, userEvent, waitFor, within } from 'storybook/test';
import { contactImportLabels } from '../../ContactImport/contactImportLabels';
import { copyForLocale } from './workbenchLabels';
import { directoryToolbar } from './toolbarInteractions';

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
  const toolbar = directoryToolbar(canvasElement, copy);
  const query = canvas.getByRole('searchbox', { name: copy.search });
  return {
    copy,
    canvas,
    page,
    async searchProtected(value: string) {
      await toolbar.selectSource('protected');
      await userEvent.clear(query);
      await userEvent.type(query, value);
    },
    async restore() {
      await userEvent.clear(query);
      await toolbar.selectSource('all');
      await canvas.findByRole('button', { name: /Phil Dunphy/ });
    },
  };
}

export async function confirmBreakGlass(
  canvasElement: HTMLElement,
  copy: Copy
) {
  const page = within(canvasElement.ownerDocument.body);
  await directoryToolbar(canvasElement, copy).accessAction(copy.start);
  const prompt = within(await page.findByRole('dialog', { name: copy.start }));
  const confirm = prompt.getByRole('button', { name: copy.confirm });
  await expect(confirm).toBeDisabled();
  await userEvent.type(
    prompt.getByRole('textbox', { name: copy.reason }),
    'Synthetic care coordination'
  );
  await userEvent.click(confirm);
  await page.findByRole('status', { name: copy.start });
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
    canvas.queryByRole('status', { name: copy.start })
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
  await directoryToolbar(canvasElement, copy).accessAction(copy.end);
  await canvas.findByRole('button', { name: /Dou••• H\./ });
  await expect(
    canvas.queryByRole('button', { name: /Alex Patel/ })
  ).not.toBeInTheDocument();
  await restore();
}

/** Run the picker acceptance flow in its own story so both entry points stay ready for typing. */
export async function checkPickerAccess(
  canvasElement: HTMLElement,
  locale: unknown
) {
  const copy = copyForLocale(locale);
  const canvas = within(canvasElement);
  const page = within(canvasElement.ownerDocument.body);
  const chart = await canvas.findByRole('combobox', { name: copy.chart });
  const reason = canvas.getByRole('textbox', { name: copy.encounterReason });
  await userEvent.type(reason, 'Care coordination');
  await userEvent.click(await canvas.findByRole('button', { name: copy.add }));
  const editor = within(await page.findByRole('dialog', { name: copy.add }));
  const labels = contactImportLabels(String(locale ?? 'en'));
  await userEvent.click(editor.getByRole('button', { name: labels.manual }));
  await userEvent.type(
    editor.getByRole('textbox', { name: labels.name }),
    'Northside Care'
  );
  await userEvent.selectOptions(
    editor.getByRole('combobox', { name: labels.kind }),
    'organization'
  );
  await userEvent.click(editor.getByRole('button', { name: labels.save }));
  await waitFor(() => expect(chart).toHaveValue('Northside Care'));
  await expect(reason).toHaveValue('Care coordination');
  await userEvent.clear(chart);
  await userEvent.type(chart, 'Horner');
  const grid = await page.findByRole('grid', { name: copy.results });
  const masked = await within(grid).findByRole('row', { name: /Dou••• H\./ });
  await checkDemographics(masked, locale, horner, 'masked');
  await userEvent.click(
    await within(masked).findByRole('button', { name: copy.unmask })
  );
  const revealed = await page.findByRole('row', { name: /Doug Horner/ });
  await checkDemographics(revealed, locale, horner, 'visible');
  await expect(chart).toHaveValue('Horner');
  await expect(reason).toHaveValue('Care coordination');
  await expect(
    canvas.queryByRole('region', { name: copy.selectedChart })
  ).not.toBeInTheDocument();
  await userEvent.click(
    within(revealed).getByRole('button', { name: copy.remask })
  );
  const remasked = await page.findByRole('row', { name: /Dou••• H\./ });
  await checkDemographics(remasked, locale, horner, 'masked');
  await userEvent.click(
    within(remasked).getByRole('button', { name: /Dou••• H\./ })
  );
  await expect(chart).toHaveValue('Dou••• H.');
  await userEvent.clear(chart);
  await userEvent.type(chart, 'Patel');
  await page.findByText(copy.empty, { exact: true });
  await confirmBreakGlass(canvasElement, copy);
  const discovered = await page.findByRole('row', { name: /Ale••• P\./ });
  await checkDemographics(
    discovered,
    locale,
    { age: 36, birthDate: '1990-08-21' },
    'masked'
  );
  await expect(
    within(discovered).queryByRole('button', { name: copy.unmask })
  ).not.toBeInTheDocument();
  await userEvent.click(
    within(discovered).getByRole('button', { name: /Ale••• P\./ })
  );
  await expect(chart).toHaveValue('Ale••• P.');
  await expect(
    canvas.queryByRole('button', { name: copy.unmask })
  ).not.toBeInTheDocument();
  await directoryToolbar(canvasElement, copy).accessAction(copy.end);
  await waitFor(() =>
    expect(
      canvas.queryByRole('region', { name: copy.selectedChart })
    ).not.toBeInTheDocument()
  );
  await waitFor(() => expect(chart).toHaveValue('Patel'));
  await userEvent.clear(chart);
  await userEvent.type(chart, 'Horner');
  await page.findByRole('row', { name: /Dou••• H\./ });
  await directoryToolbar(canvasElement, copy).accessAction(copy.unmaskAll);
  const bulkResult = await page.findByRole('row', { name: /Doug Horner/ });
  await checkDemographics(bulkResult, locale, horner, 'visible');
  await expect(chart).toHaveFocus();
  await expect(chart).toHaveValue('Horner');
  await expect(
    canvas.queryByRole('region', { name: copy.selectedChart })
  ).not.toBeInTheDocument();
  await userEvent.clear(chart);
  await userEvent.type(chart, 'patient');
  await page.findByRole('row', { name: /Doug Horner/ });
  await page.findByRole('row', { name: /Ril••• C\./ });
  await expect(
    page.queryByRole('row', { name: /Ale••• P\./ })
  ).not.toBeInTheDocument();
  await expect(reason).toHaveValue('Care coordination');
}
