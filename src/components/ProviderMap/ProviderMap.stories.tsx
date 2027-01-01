import type { Meta, StoryObj } from '@storybook/react-vite';
import { ProviderMap } from './ProviderMap';

const meta: Meta<typeof ProviderMap> = {
  id: 'providers-providermap',
  title: 'BlueHive/Provider discovery/ProviderMap',
  component: ProviderMap,
  tags: ['autodocs', 'scope:product-specific', 'maturity:beta'],
  parameters: {
    layout: 'padded',
    catalog: {
      entry: '@mieweb/ui/components/ProviderMap',
      peers: ['mapbox-gl (optional)'],
      relationships: [
        {
          type: 'alternative to',
          target: 'providers-nearbyprovidercard',
          why: 'Use the map for directions; use the card to compare clinics in a list.',
        },
      ],
    },
    docs: {
      description: {
        component: `### What it's for

A clinic location map with optional directions and Mapbox navigation controls.

### Use it when

Someone needs to locate a selected clinic before visiting.

### Don't use it when

Use NearbyProviderCard to compare clinics in a list. Always provide the address outside the map as well.

### Example

The page supplies coordinates and a directionsUrl. Add a public, origin-restricted mapboxToken for interactive controls. Omit it to show the OpenStreetMap fallback. Use labels for translated directions, layer buttons, loading, failures and the frame title. The Spanish example shows both the translated link and the clinic address in the frame title.

### Limitations

Import the component from @mieweb/ui/components/ProviderMap and install mapbox-gl if your bundler resolves the optional import at build time. Both map providers receive the clinic coordinates. Only mount the map when the portal allows that third-party request. Keep patient and order details out of map URLs. A missing tile leaves the rest of the map usable. An access denial, an unavailable source or a provider failure shows the directions link instead. Interactive uses a placeholder token. Geolocation requires browser permission.`,
      },
    },
  },
  args: {
    coordinates: { latitude: 41.0793, longitude: -85.1394 },
    providerName: 'Midwest Occupational Health',
    address: '101 Main Street, Fort Wayne, IN',
    directionsUrl:
      'https://www.openstreetmap.org/directions?to=41.0793%2C-85.1394',
    height: 'h-80',
  },
  argTypes: {
    mapboxToken: {
      control: 'text',
      description:
        'Public origin-restricted Mapbox token; omit for OpenStreetMap.',
    },
  },
};
export default meta;
type Story = StoryObj<typeof ProviderMap>;
export const Default: Story = {};
export const Spanish: Story = {
  args: {
    labels: {
      title: (name, address) => `Mapa de ${name} en ${address}`,
      directions: 'Cómo llegar',
      satelliteView: 'Vista satelital',
      mapView: 'Vista del mapa',
      loading: 'Cargando el mapa',
      unavailable: 'Mapa no disponible',
    },
  },
};
export const Interactive: Story = {
  args: { mapboxToken: 'pk.replace-with-your-public-token' },
};
export const Unavailable: Story = {
  args: { mapboxToken: 'invalid-storybook-token' },
};
export const Dark: Story = {
  decorators: [
    (Story) => (
      <div className="dark bg-background rounded-xl p-4">
        <Story />
      </div>
    ),
  ],
};
