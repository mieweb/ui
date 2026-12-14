import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderWithTheme } from '../../test/test-utils';
import { MessageList } from './MessageList';

const currentUser = { id: 'me', name: 'Sofia' };
const labels = { history: 'Historial', loading: 'Cargando mensajes' };

describe('MessageList', () => {
  it('names the loading region', () => {
    renderWithTheme(
      <MessageList
        messages={[]}
        currentUser={currentUser}
        isLoading
        labels={labels}
      />
    );
    expect(
      screen.getByRole('status', { name: 'Cargando mensajes' })
    ).toHaveAttribute('aria-busy', 'true');
  });

  it('offers keyboard scrolling with translated names, dates and times', () => {
    const timestamp = new Date();
    timestamp.setHours(16, 25, 0, 0);
    renderWithTheme(
      <MessageList
        labels={labels}
        tabIndex={0}
        locale="es-ES"
        currentUser={currentUser}
        messages={[
          {
            id: 'm',
            type: 'text',
            content: '¿Qué tal?',
            timestamp,
            sender: currentUser,
            status: 'read',
          },
        ]}
      />
    );
    const log = screen.getByRole('log', { name: 'Historial' });
    expect(log).toHaveAttribute('tabindex', '0');
    expect(log).toHaveTextContent('hoy');
    expect(log).toHaveTextContent('16:25');
  });
});
