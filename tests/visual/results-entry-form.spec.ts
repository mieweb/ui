import { expect, test } from '@playwright/test';
import { expectDocumentDirection, gotoStory } from './helpers';

for (const direction of ['ltr', 'rtl'] as const) {
  test(`a clinician can choose a translated result at phone and tablet widths (${direction})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await gotoStory(page, 'operations-resultsentryform--custom-labels', {
      globals: `direction:${direction}`,
    });
    await expectDocumentDirection(page, direction);
    const group = page.getByRole('radiogroup', {
      name: 'Resultados de la Prueba',
    });
    const pending = group.getByRole('radio', {
      name: 'Enviado al laboratorio',
    });
    await expect(pending).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 360, 640, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await expect
        .poll(
          () =>
            group.evaluate((field) => {
              const column = field.parentElement!.getBoundingClientRect();
              return Array.from(field.querySelectorAll('label')).every(
                (label) => {
                  const rect = label.getBoundingClientRect();
                  return (
                    rect.left >= column.left - 1 &&
                    rect.right <= column.right + 1
                  );
                }
              );
            }),
          { message: `Result labels must stay in the column at ${width}px` }
        )
        .toBe(true);
      await pending.check();
      await expect(pending).toBeChecked();
      await page.keyboard.press('ArrowUp');
      await expect(group.getByRole('radio', { name: 'Fallido' })).toBeChecked();
    }
  });

  test(`a clinician can identify and remove a file from the Spanish result form (${direction})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStory(page, 'operations-resultsentryform--custom-labels', {
      globals: `direction:${direction}`,
    });
    await expectDocumentDirection(page, direction);
    const form = page.locator('[data-slot="ref-form"]');
    await expect(form.getByText(/^Fecha de Extracción/)).toHaveCount(1);
    await expect(form.getByText(/^Fecha de Finalización/)).toHaveCount(1);
    await expect(
      form.getByRole('group', { name: 'Proveedor' })
    ).toHaveAccessibleDescription(
      'Selecciona al profesional que realizó el servicio.'
    );
    await form.getByText('Aprobado', { exact: true }).click();
    const name = 'example-' + 'review'.repeat(15) + '.txt';
    await form.locator('input[type=file]').setInputFiles({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.from('Synthetic file'),
    });
    const file = form.getByLabel('Archivos de resultados');
    await expect(file).toHaveValue(name);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(390);
    const remove = form.getByRole('button', { name: 'Quitar archivo ' + name });
    await remove.focus();
    await page.keyboard.press('Enter');
    await expect(file).toHaveValue('');
    await expect(file).toHaveAttribute(
      'placeholder',
      'Ningún archivo seleccionado'
    );
    await expect(form.getByRole('radio', { name: 'Aprobado' })).toBeChecked();
  });
}
