import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithTheme } from '../../test/test-utils';
import { ProviderMap } from './ProviderMap';

const mock = vi.hoisted(() => ({
  events: {} as Record<string, (event?: object) => void>,
  create: vi.fn(),
  addControl: vi.fn(),
  setStyle: vi.fn(),
  remove: vi.fn(),
  popup: vi.fn(),
}));
vi.mock('mapbox-gl', () => ({
  default: {
    Map: class {
      constructor(options: object) {
        mock.create(options);
      }
      addControl = mock.addControl;
      setStyle = mock.setStyle;
      remove = mock.remove;
      on(event: string, callback: () => void) {
        mock.events[event] = callback;
      }
    },
    Marker: class {
      setLngLat() {
        return this;
      }
      setPopup() {
        return this;
      }
      addTo() {
        return this;
      }
    },
    Popup: class {
      setDOMContent(node: HTMLElement) {
        mock.popup(node);
        return this;
      }
    },
    NavigationControl: class {},
    FullscreenControl: class {},
    GeolocateControl: class {},
  },
}));
const props = {
  coordinates: { latitude: 41, longitude: -85 },
  providerName: '<img src=x onerror=alert(1)>',
  address: '101 Main St',
  directionsUrl: 'https://example.test/directions',
};
describe('ProviderMap', () => {
  beforeEach(() => {
    mock.events = {};
    vi.clearAllMocks();
  });
  it('shows an accessible map frame without a token', () => {
    renderWithTheme(<ProviderMap {...props} />);
    expect(
      screen.getByTitle(`Map showing ${props.providerName}, ${props.address}`)
    ).toHaveAttribute('src', expect.stringContaining('openstreetmap.org'));
    expect(screen.getByRole('link', { name: /directions/i })).toHaveAttribute(
      'href',
      props.directionsUrl
    );
  });
  it('loads controls, switches styles and treats provider names as text', async () => {
    const view = renderWithTheme(
      <ProviderMap {...props} mapboxToken="public-test-token" />
    );
    expect(
      screen.getByRole('status', { name: 'Loading map' })
    ).toBeInTheDocument();
    await waitFor(() => expect(mock.events.load).toBeTypeOf('function'));
    expect(mock.addControl).toHaveBeenCalledTimes(3);
    const popup = mock.popup.mock.calls[0][0] as HTMLElement;
    expect(popup.querySelector('img')).toBeNull();
    expect(popup.textContent).toContain(props.providerName);
    act(() => mock.events.load());
    fireEvent.click(screen.getByRole('button', { name: 'Satellite view' }));
    expect(mock.setStyle).toHaveBeenCalledOnce();
    expect(mock.setStyle).toHaveBeenLastCalledWith(
      'mapbox://styles/mapbox/satellite-streets-v12'
    );
    view.unmount();
    expect(mock.remove).toHaveBeenCalledOnce();
  });
  it('reuses the same map for fresh coordinate objects but moves to another clinic', async () => {
    const renderMap = (latitude: number) => (
      <ProviderMap
        {...props}
        coordinates={{ latitude, longitude: -85 }}
        mapboxToken="public-test-token"
      />
    );
    const view = renderWithTheme(renderMap(41));
    await waitFor(() => expect(mock.events.load).toBeTypeOf('function'));
    act(() => mock.events.load());
    fireEvent.click(screen.getByRole('button', { name: 'Satellite view' }));
    view.rerender(renderMap(41));
    expect(mock.remove).not.toHaveBeenCalled();
    expect(mock.create).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Map view' })).toBeVisible();
    view.rerender(renderMap(42));
    await waitFor(() => expect(mock.create).toHaveBeenCalledTimes(2));
    expect(mock.remove).toHaveBeenCalledOnce();
    expect(mock.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        center: [-85, 42],
        accessToken: 'public-test-token',
      })
    );
  });

  it('retains controls through a source or tile error and ignores late callbacks', async () => {
    const view = renderWithTheme(
      <ProviderMap {...props} mapboxToken="public-test-token" />
    );
    await waitFor(() => expect(mock.events.load).toBeTypeOf('function'));
    act(() => mock.events.error({ sourceId: 'roads' }));
    act(() => mock.events.load());
    act(() => mock.events.error({ tile: {} }));
    expect(
      screen.getByRole('button', { name: 'Satellite view' })
    ).toBeVisible();
    expect(mock.remove).not.toHaveBeenCalled();
    view.unmount();
    act(() => mock.events.error());
    expect(mock.remove).toHaveBeenCalledOnce();
  });

  it('uses the caller’s labels before loading, when toggling and after a failure', async () => {
    const labels = {
      title: (name: string, address: string) => name + ' en ' + address,
      loading: 'Cargando el mapa',
      unavailable: 'Mapa no disponible',
      satelliteView: 'Vista satelital',
      mapView: 'Vista del mapa',
      directions: 'Cómo llegar',
    };
    const view = renderWithTheme(<ProviderMap {...props} labels={labels} />);
    expect(
      screen.getByTitle(labels.title(props.providerName, props.address))
    ).toBeVisible();
    expect(screen.getByRole('link', { name: labels.directions })).toBeVisible();
    view.rerender(
      <ProviderMap {...props} labels={labels} mapboxToken="public-test-token" />
    );
    expect(screen.getByRole('status', { name: labels.loading })).toBeVisible();
    await waitFor(() => expect(mock.events.load).toBeTypeOf('function'));
    act(() => mock.events.load());
    fireEvent.click(screen.getByRole('button', { name: labels.satelliteView }));
    expect(screen.getByRole('button', { name: labels.mapView })).toBeVisible();
    expect(screen.getByRole('link', { name: labels.directions })).toBeVisible();
    act(() => mock.events.error());
    expect(screen.getByRole('alert')).toHaveTextContent(labels.unavailable);
    expect(screen.getByRole('link', { name: labels.directions })).toBeVisible();
    act(() => mock.events.error());
    view.unmount();
    expect(mock.remove).toHaveBeenCalledOnce();
  });

  it('lets a new configuration recover after a fatal load failure', async () => {
    const view = renderWithTheme(<ProviderMap {...props} mapboxToken="old" />);
    await waitFor(() => expect(mock.events.error).toBeTypeOf('function'));
    const firstError = mock.events.error;
    act(() => firstError());
    expect(screen.getByRole('alert')).toBeVisible();
    view.rerender(<ProviderMap {...props} mapboxToken="new" />);
    await waitFor(() => expect(mock.create).toHaveBeenCalledTimes(2));
    act(() => mock.events.load());
    act(() => firstError());
    expect(
      screen.getByRole('button', { name: 'Satellite view' })
    ).toBeVisible();
    expect(mock.remove).toHaveBeenCalledOnce();
  });

  it.each([401, 403])(
    'shows directions when a tile request is denied with status %i',
    async (status) => {
      renderWithTheme(
        <ProviderMap {...props} mapboxToken="public-test-token" />
      );
      await waitFor(() => expect(mock.events.error).toBeTypeOf('function'));
      act(() =>
        mock.events.error({ tile: {}, sourceId: 'roads', error: { status } })
      );
      expect(screen.getByRole('alert')).toHaveTextContent('Map unavailable');
      expect(screen.getByRole('link', { name: /directions/i })).toBeVisible();
      expect(mock.remove).toHaveBeenCalledOnce();
    }
  );

  it('keeps a partial map after one missing tile', async () => {
    renderWithTheme(<ProviderMap {...props} mapboxToken="public-test-token" />);
    await waitFor(() => expect(mock.events.error).toBeTypeOf('function'));
    act(() => mock.events.error({ tile: {}, error: { status: 404 } }));
    act(() => mock.events.load());
    expect(
      screen.getByRole('button', { name: 'Satellite view' })
    ).toBeVisible();
    expect(mock.remove).not.toHaveBeenCalled();
  });

  it('exposes a fallback after an asynchronous provider error', async () => {
    renderWithTheme(<ProviderMap {...props} mapboxToken="public-test-token" />);
    await waitFor(() => expect(mock.events.error).toBeTypeOf('function'));
    act(() => mock.events.error());
    expect(screen.getByRole('alert')).toHaveTextContent('Map unavailable');
    expect(
      screen.getByRole('link', { name: /directions/i })
    ).toBeInTheDocument();
  });
});
