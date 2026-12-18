import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderWithTheme } from '../../test/test-utils';
import { MessageList } from './MessageList';

const currentUser = { id: 'me', name: 'Sofia' };
const labels = { history: 'Historial', loading: 'Cargando mensajes' };

describe('MessageList', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function receiptFixture() {
    const entries: {
      notify: (ratio: number) => void;
      disconnect: ReturnType<typeof vi.fn>;
    }[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        disconnect = vi.fn();
        unobserve = vi.fn();
        constructor(
          private callback: globalThis.IntersectionObserverCallback
        ) {}
        observe(node: Element) {
          entries.push({
            disconnect: this.disconnect,
            notify: (ratio) =>
              this.callback(
                [
                  {
                    target: node,
                    isIntersecting: ratio > 0,
                    intersectionRatio: ratio,
                  } as IntersectionObserverEntry,
                ],
                this as unknown as IntersectionObserver
              ),
          });
        }
      }
    );
    const incoming = {
      id: 'first',
      type: 'text' as const,
      content: 'Hello',
      timestamp: new Date(),
      sender: { id: 'other', name: 'Test Clinic' },
      status: 'sent' as const,
    };
    const list = (
      onReadReceipt?: (id: string) => void,
      viewer = currentUser
    ) => (
      <MessageList
        currentUser={viewer}
        messages={[
          incoming,
          { ...incoming, id: 'mine', sender: viewer },
          { ...incoming, id: 'read', status: 'read' },
        ]}
        onReadReceipt={onReadReceipt}
      />
    );
    return { entries, list };
  }

  it('observes the first unread incoming message and waits until half of it is visible', () => {
    const { entries, list } = receiptFixture();
    const send = vi.fn();
    renderWithTheme(list(send));
    expect(entries).toHaveLength(1);
    entries[0].notify(0.1);
    expect(send).not.toHaveBeenCalled();
    entries[0].notify(0.5);
    entries[0].notify(1);
    expect(send.mock.calls).toEqual([['first']]);
  });

  it('drops pending visibility notifications when receipts are disabled or the view closes', () => {
    const { entries, list } = receiptFixture();
    const send = vi.fn();
    const view = renderWithTheme(list(send));
    view.rerender(list(send));
    const last = entries[entries.length - 1];
    expect(last).toBeDefined();
    view.rerender(list());
    expect(last.disconnect).toHaveBeenCalled();
    last.notify(1);
    expect(send).not.toHaveBeenCalled();
    const next = vi.fn();
    view.rerender(list(next));
    const current = entries[entries.length - 1];
    expect(current).not.toBe(last);
    view.unmount();
    current.notify(1);
    expect(next).not.toHaveBeenCalled();
  });

  it('does not reuse pending or sent receipts across viewers', () => {
    const { entries, list } = receiptFixture();
    const first = vi.fn();
    const next = vi.fn();
    const view = renderWithTheme(list(first));
    entries[0].notify(1);
    view.rerender(list(next, { id: 'second', name: 'Avery' }));
    entries[0].notify(1);
    expect(next).not.toHaveBeenCalled();
    entries[entries.length - 1].notify(1);
    expect(first.mock.calls).toEqual([['first']]);
    expect(next.mock.calls).toEqual([['first']]);
  });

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
