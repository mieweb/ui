import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithTheme } from '../../test/test-utils';
import { OTPInput } from './OTPInput';

function Harness({
  onComplete,
  length,
  initial = '',
  pattern,
}: {
  onComplete?: (value: string) => void;
  length?: number;
  initial?: string;
  pattern?: RegExp;
}) {
  const [value, setValue] = useState(initial);
  return (
    <OTPInput
      label="Verification code"
      pattern={pattern}
      value={value}
      onChange={setValue}
      onComplete={onComplete}
      length={length}
    />
  );
}

describe('OTPInput', () => {
  it.each([/\d/g, /\d/y])(
    'accepts repeated characters with stateful pattern %s',
    async (pattern) => {
      const user = userEvent.setup();
      const onComplete = vi.fn();
      renderWithTheme(
        <Harness length={4} pattern={pattern} onComplete={onComplete} />
      );
      screen.getAllByRole('textbox')[0].focus();
      await user.keyboard('1111');
      expect(onComplete).toHaveBeenCalledWith('1111');
    }
  );

  it.each([/\d/g, /\d/y])(
    'pastes every digit with stateful pattern %s',
    (pattern) => {
      const onComplete = vi.fn();
      renderWithTheme(
        <Harness length={4} pattern={pattern} onComplete={onComplete} />
      );
      fireEvent.paste(screen.getAllByRole('textbox')[0], {
        clipboardData: { getData: () => '1a234' },
      });
      expect(onComplete).toHaveBeenCalledWith('1234');
    }
  );

  it('accepts a complete code from browser autofill and submits it once', () => {
    const onComplete = vi.fn();
    renderWithTheme(<Harness onComplete={onComplete} />);
    const digits = screen.getAllByRole('textbox');
    expect(digits[0]).toHaveAttribute('maxlength', '6');
    fireEvent.change(digits[0], { target: { value: '019873' } });
    expect(
      digits.map((cell) => (cell as HTMLInputElement).value).join('')
    ).toBe('019873');
    expect(digits[5]).toHaveFocus();
    expect(onComplete).toHaveBeenCalledExactlyOnceWith('019873');
  });

  it('corrects the first digit without discarding the rest after the caret moves', () => {
    const onComplete = vi.fn();
    renderWithTheme(<Harness initial="056712" onComplete={onComplete} />);
    const digits = screen.getAllByRole('textbox');
    fireEvent.input(digits[0], {
      target: { value: '90' },
      inputType: 'insertText',
      data: '9',
    });
    expect(digits[0]).toHaveValue('9');
    expect(digits[1]).toHaveValue('5');
    expect(digits[1]).toHaveFocus();
    expect(onComplete).toHaveBeenCalledExactlyOnceWith('956712');
  });

  it('redirects a later empty cell to the first unfilled position', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Harness initial="01" />);
    const digits = screen.getAllByRole('textbox');
    await user.click(digits[5]);
    expect(digits[2]).toHaveFocus();
    await user.keyboard('3');
    expect(digits[2]).toHaveValue('3');
    expect(digits[3]).toHaveFocus();
    expect(digits[5]).toHaveValue('');
  });

  it('retains a partial value when filtered autofill has no matching digits', () => {
    renderWithTheme(<Harness initial="01" />);
    const digits = screen.getAllByRole('textbox');
    fireEvent.change(digits[0], { target: { value: 'xxx' } });
    expect(digits[0]).toHaveValue('0');
    expect(digits[1]).toHaveValue('1');
  });

  it('permits localized names for each cell', () => {
    renderWithTheme(
      <OTPInput
        label="Código"
        value=""
        onChange={vi.fn()}
        cellLabel={(position, count) => 'Dígito ' + position + ' de ' + count}
      />
    );
    expect(
      screen.getByRole('textbox', { name: 'Dígito 2 de 6' })
    ).toBeInTheDocument();
  });

  it('renders one cell per length', () => {
    renderWithTheme(<Harness length={4} />);
    expect(screen.getAllByRole('textbox')).toHaveLength(4);
  });

  it('defaults to six cells', () => {
    renderWithTheme(<Harness />);
    expect(screen.getAllByRole('textbox')).toHaveLength(6);
  });

  it('types digits, advances focus, and fires onComplete', async () => {
    const user = userEvent.setup();
    const onComplete = vi.fn();
    renderWithTheme(<Harness length={4} onComplete={onComplete} />);

    const cells = screen.getAllByRole('textbox');
    cells[0].focus();
    await user.keyboard('1234');

    expect(cells[0]).toHaveValue('1');
    expect(cells[3]).toHaveValue('4');
    expect(onComplete).toHaveBeenCalledWith('1234');
  });

  it('ignores non-numeric characters by default', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Harness length={4} />);

    const cells = screen.getAllByRole('textbox');
    cells[0].focus();
    await user.keyboard('a5');

    expect(cells[0]).toHaveValue('5');
  });

  it('moves to the previous cell on backspace when empty', async () => {
    const user = userEvent.setup();
    renderWithTheme(<Harness length={4} initial="12" />);

    const cells = screen.getAllByRole('textbox');
    cells[2].focus();
    await user.keyboard('{Backspace}');

    expect(cells[1]).toHaveValue('');
    expect(cells[1]).toHaveFocus();
  });

  it('fills cells from a pasted code', async () => {
    const onComplete = vi.fn();
    renderWithTheme(<Harness length={6} onComplete={onComplete} />);

    const cells = screen.getAllByRole('textbox');
    cells[0].focus();
    fireEvent.paste(cells[0], {
      clipboardData: { getData: () => '654321' },
    });

    expect(cells[5]).toHaveValue('1');
    expect(onComplete).toHaveBeenCalledWith('654321');
  });

  it('exposes an accessible group and error alert', () => {
    renderWithTheme(
      <OTPInput
        label="Verification code"
        value="0000"
        onChange={() => {}}
        error="Invalid code"
      />
    );

    expect(
      screen.getByRole('group', { name: /verification code/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid code');
  });
});
