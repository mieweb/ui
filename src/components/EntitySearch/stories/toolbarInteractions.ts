import { expect, userEvent, within } from 'storybook/test';
import type { DevicePermission } from './localDirectory';
import type { WorkbenchCopy } from './workbenchLabels';

type Directory = 'all' | 'local' | 'corporate' | 'protected' | 'saved';

/** Operate whichever directory toolbar is exposed in this Storybook viewport. */
export function directoryToolbar(element: HTMLElement, copy: WorkbenchCopy) {
  const canvas = within(element);
  async function disclose(open: boolean) {
    const more = canvas.queryByRole('button', { name: copy.moreOptions });
    if (more && (more.getAttribute('aria-expanded') === 'true') !== open) {
      await userEvent.click(more);
    }
  }
  return {
    async selectSource(value: Directory, label = copy[value]) {
      await disclose(true);
      const radios = canvas.queryByRole('radiogroup', { name: copy.source });
      if (radios) {
        await userEvent.click(
          within(radios).getByRole('radio', { name: label })
        );
      } else {
        await userEvent.selectOptions(
          canvas.getByRole('combobox', { name: copy.source }),
          value
        );
      }
      await disclose(false);
    },
    async expectSource(value: Directory) {
      await disclose(true);
      const radios = canvas.queryByRole('radiogroup', { name: copy.source });
      if (radios) {
        await expect(
          within(radios).getByRole('radio', { name: copy[value] })
        ).toBeChecked();
      } else {
        await expect(
          canvas.getByRole('combobox', { name: copy.source })
        ).toHaveValue(value);
      }
      await disclose(false);
    },
    async setPermission(value: DevicePermission) {
      await disclose(true);
      await userEvent.selectOptions(
        canvas.getByRole('combobox', { name: copy.access }),
        value
      );
      await disclose(false);
    },
    async accessAction(name: string) {
      await disclose(true);
      await userEvent.click(await canvas.findByRole('button', { name }));
    },
  };
}
