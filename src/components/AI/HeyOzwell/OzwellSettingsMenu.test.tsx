import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HeyOzwellToggle } from './HeyOzwellToggle';
import { OzwellSettingsMenu } from './OzwellSettingsMenu';

describe('OzwellSettingsMenu', () => {
  it('is named after the octopus toggle that opens it', () => {
    render(<OzwellSettingsMenu open trigger={<HeyOzwellToggle />} />);
    expect(screen.getByRole('menu')).toHaveAccessibleName(
      'Activate Hey Ozwell'
    );
  });

  it('groups its items under the header', () => {
    render(
      <OzwellSettingsMenu
        open
        trigger={<HeyOzwellToggle />}
        onManageVoices={() => {}}
      />
    );
    const group = screen.getByRole('group', { name: /Ozwell settings/ });
    for (const item of screen.getAllByRole('menuitem'))
      expect(group).toContainElement(item);
  });
});
