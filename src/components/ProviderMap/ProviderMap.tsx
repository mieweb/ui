import * as React from 'react';

import { cn } from '../../utils/cn';

// =============================================================================
// Types
// =============================================================================

export interface MapCoordinates {
  latitude: number;
  longitude: number;
}

export interface ProviderMapProps {
  coordinates: MapCoordinates;
  providerName: string;
  address: string;
  /** Mapbox access token - required for interactive maps */
  mapboxToken?: string;
  /** Initial zoom level (default: 15) */
  zoom?: number;
  /** Show satellite view toggle */
  showSatelliteToggle?: boolean;
  /** Show fullscreen button */
  showFullscreen?: boolean;
  /** Show zoom controls */
  showZoomControls?: boolean;
  /** Map height (default: aspect-video) */
  height?: string;
  /** Directions URL */
  directionsUrl?: string;
  /** Text for built-in map controls, the embedded map and fallback states. */
  labels?: {
    title?: (providerName: string, address: string) => string;
    loading?: string;
    unavailable?: string;
    mapView?: string;
    satelliteView?: string;
    directions?: string;
  };
  className?: string;
}

// =============================================================================
// Provider Map Component
// =============================================================================

const mapStyles = {
  streets: 'mapbox://styles/mapbox/streets-v12',
  satellite: 'mapbox://styles/mapbox/satellite-streets-v12',
};

/**
 * Interactive map showing provider location.
 * Uses Mapbox GL JS with a token and an embedded OpenStreetMap map without one.
 */
export function ProviderMap({
  coordinates,
  providerName,
  address,
  mapboxToken,
  zoom = 15,
  showSatelliteToggle = true,
  showFullscreen = true,
  showZoomControls = true,
  height,
  directionsUrl,
  labels,
  className,
}: ProviderMapProps) {
  const { latitude, longitude } = coordinates;
  const mapContainerRef = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<MapboxMap | null>(null);
  const [mapLoaded, setMapLoaded] = React.useState(false);
  const [mapStyle, setMapStyle] =
    React.useState<keyof typeof mapStyles>('streets');
  const [error, setError] = React.useState(false);

  // Load Mapbox GL JS dynamically
  React.useEffect(() => {
    let cancelled = false;
    setMapLoaded(false);
    setError(false);
    if (!mapboxToken) {
      return;
    }

    const dispose = () => {
      cancelled = true;
      const map = mapRef.current;
      mapRef.current = null;
      map?.remove();
    };
    const fail = () => {
      if (cancelled) return;
      dispose();
      setError(true);
    };

    const loadMapbox = async () => {
      try {
        // Load CSS (always needed regardless of JS loading method)
        if (
          typeof window !== 'undefined' &&
          !document.querySelector('link[href*="mapbox-gl"]')
        ) {
          const link = document.createElement('link');
          link.href =
            'https://api.mapbox.com/mapbox-gl-js/v3.3.0/mapbox-gl.css';
          link.rel = 'stylesheet';
          document.head.appendChild(link);
        }

        // Strategy 1: Try dynamic import (works when mapbox-gl is an npm dependency)
        let mapboxgl: MapboxGLTypes | undefined;
        try {
          const mod = await import('mapbox-gl');
          const defaultExport = (mod.default ||
            mod) as unknown as MapboxGLTypes;
          if (defaultExport && typeof defaultExport.Map === 'function') {
            mapboxgl = defaultExport;
          }
        } catch {
          // npm module not available — fall through to CDN
        }

        // Strategy 2: Check if already loaded on window (e.g. from previous CDN load)
        if (!mapboxgl) {
          const win = window as unknown as { mapboxgl?: MapboxGLTypes };
          if (win.mapboxgl) {
            mapboxgl = win.mapboxgl;
          }
        }

        // Strategy 3: Load from CDN as last resort
        if (!mapboxgl) {
          await new Promise<void>((resolve, reject) => {
            const script = document.createElement('script');
            script.src =
              'https://api.mapbox.com/mapbox-gl-js/v3.3.0/mapbox-gl.js';
            script.onload = () => resolve();
            script.onerror = reject;
            document.head.appendChild(script);
          });
          await new Promise((resolve) => setTimeout(resolve, 100));
          mapboxgl = (window as unknown as { mapboxgl: MapboxGLTypes })
            .mapboxgl;
        }

        if (!mapboxgl) {
          throw new Error('Mapbox GL JS failed to load');
        }

        if (cancelled) return;

        if (mapContainerRef.current && !mapRef.current) {
          const map = new mapboxgl.Map({
            container: mapContainerRef.current,
            accessToken: mapboxToken,
            style: mapStyles[mapStyle],
            center: [longitude, latitude],
            zoom,
          });
          mapRef.current = map;

          // Provider data must stay text, never executable popup markup.
          const popup = document.createElement('div');
          const heading = document.createElement('strong');
          heading.textContent = providerName;
          popup.append(
            heading,
            document.createElement('br'),
            document.createTextNode(address)
          );
          // Add marker
          new mapboxgl.Marker({ color: '#0ea5e9' })
            .setLngLat([longitude, latitude])
            .setPopup(new mapboxgl.Popup({ offset: 25 }).setDOMContent(popup))
            .addTo(map);

          // Add navigation controls
          if (showZoomControls) {
            map.addControl(new mapboxgl.NavigationControl(), 'bottom-right');
          }

          // Add fullscreen control
          if (showFullscreen) {
            map.addControl(new mapboxgl.FullscreenControl(), 'bottom-right');
          }

          // Add geolocation control
          map.addControl(
            new mapboxgl.GeolocateControl({
              positionOptions: { enableHighAccuracy: true },
              trackUserLocation: false,
              showUserHeading: false,
            }),
            'bottom-right'
          );

          map.on('load', () => {
            if (!cancelled) setMapLoaded(true);
          });
          map.on('error', (event) => {
            // A missing tile can recover. A denied request or an unavailable
            // source needs the directions fallback even when tagged as a tile.
            const status = event?.error?.status;
            const fatal =
              status === 400 ||
              status === 401 ||
              status === 403 ||
              status === 410 ||
              (status === 404 && !event?.tile);
            const partial =
              event?.sourceId ||
              event?.source ||
              event?.tile ||
              event?.dataType === 'source';
            if (fatal || !partial) fail();
          });
        }
      } catch {
        // Provider errors can include a request URL and its access token.
        fail();
      }
    };

    loadMapbox();
    return dispose;
    // The toggle changes the existing map's style without rebuilding the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mapboxToken,
    latitude,
    longitude,
    zoom,
    providerName,
    address,
    showZoomControls,
    showFullscreen,
  ]);

  function toggleStyle() {
    const next = mapStyle === 'streets' ? 'satellite' : 'streets';
    mapRef.current?.setStyle(mapStyles[next]);
    setMapStyle(next);
  }

  // Fallback to static map if no token
  if (!mapboxToken) {
    return (
      <div
        className={cn(
          'relative overflow-hidden rounded-lg bg-gray-100 dark:bg-gray-800',
          height || 'aspect-video',
          className
        )}
      >
        <StaticMapFallback
          coordinates={coordinates}
          providerName={providerName}
          address={address}
          directionsUrl={directionsUrl}
          labels={labels}
        />
      </div>
    );
  }

  if (error) {
    return (
      <div
        key="map-error"
        className={cn(
          'relative flex items-center justify-center overflow-hidden rounded-lg bg-gray-100 dark:bg-gray-800',
          height || 'aspect-video',
          className
        )}
      >
        <div
          role="alert"
          className="text-center text-gray-700 dark:text-gray-200"
        >
          <p>{labels?.unavailable ?? 'Map unavailable'}</p>
          {directionsUrl && (
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary-900 hover:text-primary-950 dark:text-primary-200 dark:hover:text-primary-100 mt-2 inline-block"
            >
              {labels?.directions ?? 'Get Directions'}{' '}
              <span aria-hidden="true">→</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      key="interactive-map"
      className={cn(
        'relative overflow-hidden rounded-lg',
        height || 'aspect-video',
        className
      )}
    >
      {/* Map Container */}
      <div ref={mapContainerRef} className="absolute inset-0" />

      {/* Satellite Toggle */}
      {showSatelliteToggle && mapLoaded && (
        <button
          type="button"
          onClick={toggleStyle}
          className="absolute end-2 top-2 z-10 rounded bg-white px-2 py-1 text-xs font-medium text-gray-700 shadow hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
        >
          {mapStyle === 'streets'
            ? (labels?.satelliteView ?? 'Satellite view')
            : (labels?.mapView ?? 'Map view')}
        </button>
      )}

      {/* Directions Link */}
      {directionsUrl && mapLoaded && (
        <a
          href={directionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="bg-primary-800 hover:bg-primary-900 absolute start-2 top-2 z-10 rounded px-3 py-1.5 text-xs font-medium text-white shadow"
        >
          {labels?.directions ?? 'GET DIRECTIONS'}
        </a>
      )}

      {/* Loading State */}
      {!mapLoaded && (
        <div
          role="status"
          aria-label={labels?.loading ?? 'Loading map'}
          className="absolute inset-0 flex items-center justify-center bg-gray-100 dark:bg-gray-800"
        >
          <div className="border-primary-600 h-8 w-8 animate-spin rounded-full border-2 border-t-transparent" />
        </div>
      )}
    </div>
  );
}

// =============================================================================
// Static Map Fallback
// =============================================================================

type StaticMapFallbackProps = Pick<
  ProviderMapProps,
  'coordinates' | 'providerName' | 'address' | 'directionsUrl' | 'labels'
>;

function StaticMapFallback({
  coordinates,
  providerName,
  address,
  directionsUrl,
  labels,
}: StaticMapFallbackProps) {
  // Use OpenStreetMap static tiles as fallback
  const staticMapUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${coordinates.longitude - 0.01}%2C${coordinates.latitude - 0.01}%2C${coordinates.longitude + 0.01}%2C${coordinates.latitude + 0.01}&layer=mapnik&marker=${coordinates.latitude}%2C${coordinates.longitude}`;

  return (
    <div className="relative h-full w-full">
      <iframe
        title={
          labels?.title?.(providerName, address) ??
          `Map showing ${providerName}, ${address}`
        }
        src={staticMapUrl}
        className="h-full w-full border-0"
        loading="lazy"
        referrerPolicy="no-referrer"
      />
      {directionsUrl && (
        <a
          href={directionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="bg-primary-800 hover:bg-primary-900 absolute start-2 top-2 z-10 rounded px-3 py-1.5 text-xs font-medium text-white shadow"
        >
          {labels?.directions ?? 'GET DIRECTIONS'}
        </a>
      )}
    </div>
  );
}

// =============================================================================
// Mapbox GL Types (minimal for type safety)
// =============================================================================

interface MapboxGLTypes {
  Map: new (options: {
    accessToken: string;
    container: HTMLElement;
    style: string;
    center: [number, number];
    zoom: number;
  }) => MapboxMap;
  Marker: new (options?: { color?: string }) => MapboxMarker;
  Popup: new (options?: { offset?: number }) => MapboxPopup;
  NavigationControl: new () => unknown;
  FullscreenControl: new () => unknown;
  GeolocateControl: new (options?: {
    positionOptions?: { enableHighAccuracy?: boolean };
    trackUserLocation?: boolean;
    showUserHeading?: boolean;
  }) => unknown;
}

interface MapboxMap {
  addControl: (control: unknown, position?: string) => void;
  on: (
    event: string,
    callback: (event?: {
      source?: unknown;
      sourceId?: string;
      error?: { status?: number };
      tile?: unknown;
      dataType?: string;
    }) => void
  ) => void;
  setStyle: (style: string) => void;
  remove: () => void;
}

interface MapboxMarker {
  setLngLat: (lngLat: [number, number]) => MapboxMarker;
  setPopup: (popup: MapboxPopup) => MapboxMarker;
  addTo: (map: MapboxMap) => MapboxMarker;
}

interface MapboxPopup {
  setDOMContent: (node: HTMLElement) => MapboxPopup;
}

export default ProviderMap;
