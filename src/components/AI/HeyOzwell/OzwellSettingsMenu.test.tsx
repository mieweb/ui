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
});
