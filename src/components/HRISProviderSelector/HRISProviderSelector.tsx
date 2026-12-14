'use client';

import * as React from 'react';
import { cn } from '../../utils';
import { Button } from '../Button';
import { Input } from '../Input';

export interface HRISProvider {
  /** Provider ID (from Finch) */
  id: string;
  /** Display name */
  displayName: string;
  /** Logo URL */
  logoUrl?: string;
  /** Whether this provider is currently connected */
  connected?: boolean;
  /** Connection status message */
  statusMessage?: string;
  /** Last sync timestamp */
  lastSync?: Date | string;
}

export interface HRISProviderSelectorProps {
  /** Available HRIS providers */
  providers: HRISProvider[];
  /** Currently connected provider */
  currentProvider?: HRISProvider;
  /** Callback when provider is selected */
  onProviderSelect?: (provider: HRISProvider) => void;
  /** Callback to disconnect current provider */
  onDisconnect?: () => void;
  /** Callback to reconnect/refresh sync */
  onRefreshSync?: () => void;
  /** Whether providers are loading */
  loading?: boolean;
  /** Format dates and normalize searches using the caller's locale. */
  locale?: string;
  /** Controlled search query. Omit for a self-contained search. */
  searchQuery?: string;
  /** Callback when search changes */
  onSearchChange?: (query: string) => void;
  /** Whether to show the CSV import option */
  showCSVOption?: boolean;
  /** Callback for CSV import */
  onCSVImport?: () => void;
  /** Custom class name */
  className?: string;
  /** Labels */
  labels?: {
    search?: string;
    importCSV?: string;
    connected?: string;
    lastSync?: string;
    never?: string;
    disconnect?: string;
    refreshSync?: string;
    noProviders?: string;
    syncPending?: string;
    supportEmail?: string;
  };
}

export function HRISProviderSelector({
  providers,
  currentProvider,
  onProviderSelect,
  onDisconnect,
  onRefreshSync,
  loading = false,
  searchQuery,
  locale,
  onSearchChange,
  showCSVOption = true,
  onCSVImport,
  className,
  labels = {},
}: HRISProviderSelectorProps) {
  const {
    search = 'Search HR Providers...',
    importCSV = 'Import from CSV',
    lastSync = 'Last HRIS Sync',
    never = 'Never',
    disconnect = 'Disconnect',
    refreshSync = 'Update Employees',
    noProviders = 'No providers found',
    syncPending = 'We are still waiting on data from your HRIS Provider. Please check back later.',
    supportEmail = 'support@bluehive.com',
  } = labels;

  const [localSearch, setLocalSearch] = React.useState('');
  const query = searchQuery ?? localSearch;
  const filteredProviders = React.useMemo(() => {
    const term = query.trim().toLocaleLowerCase(locale);
    if (!term) return providers;
    return providers.filter((p) =>
      p.displayName.toLocaleLowerCase(locale).includes(term)
    );
  }, [providers, query, locale]);

  const formatLastSync = (date?: Date | string) => {
    if (!date) return never;
    const d = typeof date === 'string' ? new Date(date) : date;
    return Number.isFinite(d.getTime()) ? d.toLocaleString(locale) : never;
  };

  // If there's a connected provider, show the connection status
  if (currentProvider) {
    return (
      <div
        className={cn('hris-provider-selector', className)}
        aria-busy={loading}
      >
        <div
          className="border-border bg-muted/50 rounded-lg border p-4"
          data-slot="hris-connected-card"
        >
          <div
            className="flex flex-col gap-4 md:flex-row md:items-center"
            data-slot="hris-connected-row"
          >
            {/* Provider Logo */}
            {currentProvider.logoUrl && (
              <div className="flex-shrink-0">
                <img
                  src={currentProvider.logoUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-16 w-auto max-w-full object-contain"
                  data-slot="hris-connected-logo"
                />
              </div>
            )}

            {/* Provider Info */}
            <div className="min-w-0 flex-1 break-words">
              <h4
                className="text-foreground text-lg font-bold"
                data-slot="hris-connected-title"
              >
                {currentProvider.displayName}
              </h4>
              <p
                className="text-muted-foreground text-sm"
                data-slot="hris-connected-desc"
              >
                {currentProvider.statusMessage ?? (
                  <>
                    Your data will automatically sync as we receive updates from{' '}
                    {currentProvider.displayName}. For issues, change requests,
                    or additional information regarding your HRIS connection,
                    please email{' '}
                    <a
                      href={`mailto:${supportEmail}`}
                      className="text-primary-800 dark:text-primary-300 underline"
                    >
                      {supportEmail}
                    </a>
                    .
                  </>
                )}
              </p>

              <div className="mt-2 text-sm" data-slot="hris-connected-sync">
                <strong>{lastSync}:</strong>{' '}
                <span className="text-primary-800 dark:text-primary-300">
                  {formatLastSync(currentProvider.lastSync)}
                </span>
              </div>

              {!currentProvider.lastSync && syncPending && (
                <div
                  className="mt-3 flex items-center gap-2 rounded-lg border border-yellow-400 bg-yellow-50 p-3 text-yellow-800 dark:border-yellow-600 dark:bg-yellow-900/30 dark:text-yellow-300"
                  data-slot="hris-connected-alert"
                >
                  <i className="fas fa-exclamation-triangle text-lg" />
                  <span className="text-sm">{syncPending}</span>
                </div>
              )}
            </div>
          </div>

          {(onDisconnect || onRefreshSync) && (
            <div
              className="mt-4 flex flex-wrap gap-2"
              data-slot="hris-connected-actions"
            >
              {onDisconnect && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={loading}
                  onClick={onDisconnect}
                  data-slot="hris-connected-btn"
                >
                  {disconnect}
                </Button>
              )}
              {onRefreshSync && (
                <Button
                  type="button"
                  disabled={loading}
                  onClick={onRefreshSync}
                  data-slot="hris-connected-btn-primary"
                >
                  {refreshSync}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Show provider selection grid
  return (
    <div
      className={cn('hris-provider-selector', className)}
      aria-busy={loading}
    >
      {/* Search Input */}
      <div className="mb-4" data-slot="hris-search-wrapper">
        <Input
          type="search"
          aria-label={search}
          placeholder={search}
          value={query}
          onChange={(e) => {
            if (searchQuery === undefined) setLocalSearch(e.target.value);
            onSearchChange?.(e.target.value);
          }}
          data-slot="hris-search-input"
        />
      </div>

      {/* Provider Grid */}
      <div
        className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4"
        data-slot="hris-grid"
      >
        {/* CSV Import Option */}
        {showCSVOption && (
          <button
            type="button"
            disabled={loading || !onCSVImport}
            onClick={onCSVImport}
            className="focus-visible:ring-ring border-border bg-card dark:hover:bg-muted/50 flex flex-col items-center justify-center rounded-lg border p-4 shadow-sm transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-offset-2"
            data-slot="hris-card"
          >
            <div
              className="mb-3 flex h-16 w-16 items-center justify-center"
              aria-hidden="true"
              data-slot="hris-card-icon"
            >
              <i className="fas fa-file-csv text-muted-foreground text-4xl" />
            </div>
            <span
              className="text-foreground max-w-full text-center text-sm font-medium break-words"
              data-slot="hris-card-label"
            >
              {importCSV}
            </span>
          </button>
        )}

        {/* Loading State */}
        {loading && (
          <>
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="border-border bg-card flex flex-col items-center justify-center rounded-lg border p-4 shadow-sm"
                data-slot="hris-card"
              >
                <div
                  className="bg-muted mb-3 h-16 w-16 animate-pulse rounded-lg"
                  aria-hidden="true"
                  data-slot="hris-card-icon"
                />
                <div className="bg-muted h-4 w-20 animate-pulse rounded" />
              </div>
            ))}
          </>
        )}

        {/* Provider Cards */}
        {!loading &&
          filteredProviders.map((provider) => (
            <button
              key={provider.id}
              type="button"
              disabled={!onProviderSelect}
              onClick={() => onProviderSelect?.(provider)}
              className="focus-visible:ring-ring border-border bg-card dark:hover:bg-muted/50 flex flex-col items-center justify-center rounded-lg border p-4 shadow-sm transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-offset-2"
              data-slot="hris-card"
            >
              <div
                className="mb-3 flex h-16 w-16 items-center justify-center"
                aria-hidden="true"
                data-slot="hris-card-icon"
              >
                {provider.logoUrl ? (
                  <>
                    <img
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      src={provider.logoUrl}
                      alt=""
                      className="max-h-full max-w-full object-contain"
                      onError={(e) => {
                        // Hide broken image and show fallback
                        e.currentTarget.style.display = 'none';
                        const fallback = e.currentTarget.nextElementSibling;
                        if (fallback) fallback.classList.remove('hidden');
                      }}
                    />
                    <div className="bg-muted text-muted-foreground hidden h-12 w-12 items-center justify-center rounded-lg text-lg font-bold">
                      {provider.displayName
                        .split(' ')
                        .map((w) => w[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </div>
                  </>
                ) : (
                  <div className="bg-muted text-muted-foreground flex h-12 w-12 items-center justify-center rounded-lg text-lg font-bold">
                    {provider.displayName
                      .split(' ')
                      .map((w) => w[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                )}
              </div>
              <span
                className="text-foreground max-w-full text-center text-sm font-medium break-words"
                data-slot="hris-card-label"
              >
                {provider.displayName}
              </span>
            </button>
          ))}

        {/* No Results */}
        {!loading && filteredProviders.length === 0 && (
          <div
            className="text-muted-foreground col-span-full py-8 text-center"
            role="status"
            data-slot="hris-no-results"
          >
            {noProviders}
          </div>
        )}
      </div>
    </div>
  );
}

export default HRISProviderSelector;
