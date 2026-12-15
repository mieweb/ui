import { expect, test } from '@playwright/test';
import { expectDocumentDirection, gotoStory } from './helpers';

for (const direction of ['ltr', 'rtl'] as const) {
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
