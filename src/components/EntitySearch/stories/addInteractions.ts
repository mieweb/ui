import { userEvent, within } from 'storybook/test';
import { copyForLocale } from './workbenchLabels';

export async function openAddChooser(
  canvasElement: HTMLElement,
  locale: unknown
): Promise<ReturnType<typeof within>> {
  const copy = copyForLocale(locale);
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: copy.add }));
  return within(
    await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: copy.add,
    })
  );
}
