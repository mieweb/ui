'use client';

import * as React from 'react';
import { cn } from '../../utils';
import { Button, buttonVariants } from '../Button';
import { Input } from '../Input';
import { Select, type SelectOption } from '../Select';
import {
  Modal,
  ModalHeader,
  ModalTitle,
  ModalClose,
  ModalBody,
  ModalFooter,
} from '../Modal';

export interface BackgroundCheckCandidate {
  /** Candidate ID */
  id: string;
  /** Candidate name */
  name: string;
  /** Email address */
  email: string;
  /** Phone number */
  phone?: string;
}

export interface BackgroundCheckReport {
  /** Report ID */
  id: string;
  /** Candidate info */
  candidate: BackgroundCheckCandidate;
  /** Report status */
  status: 'pending' | 'running' | 'complete' | 'failed' | 'expired';
  /** Created date */
  createdAt: Date | string;
  /** Completed date */
  completedAt?: Date | string;
  /** Package/tier name */
  packageName?: string;
  /** Result (if complete) */
  result?: 'clear' | 'consider' | 'adverse_action';
  /** URL to view full report (external) */
  reportUrl?: string;
}

export interface CheckrIntegrationProps {
  /** Whether Checkr is connected */
  connected?: boolean;
  /** Account info */
  account?: {
    name?: string;
    plan?: string;
  };
  /** Pending/completed reports */
  reports?: BackgroundCheckReport[];
  /** Hide the report area when the application only offers invitations. */
  showReports?: boolean;
  /** Available packages */
  packages?: Array<{ id: string; name: string; description?: string }>;
  /** Callback to connect Checkr */
  onConnect?: () => void;
  /** Callback to disconnect Checkr */
  onDisconnect?: () => void;
  /** Resolve after acceptance. Reject to keep the form open for correction. */
  onInviteCandidate?: (
    candidate: Omit<BackgroundCheckCandidate, 'id'>,
    packageId: string
  ) => void | Promise<void>;
  /** Uses the hosted invitation form. Takes precedence and collects only an email address. */
  onInviteByEmail?: (email: string, packageId: string) => void | Promise<void>;
  /** Offer the partner dashboard without embedding credentials or report identifiers. */
  dashboard?: 'production' | 'staging';
  /** Callback to view a report */
  onViewReport?: (report: BackgroundCheckReport) => void;
  /** Callback to view selected reports */
  onViewSelected?: (reports: BackgroundCheckReport[]) => void;
  /** Callback to export selected reports */
  onExportSelected?: (reports: BackgroundCheckReport[]) => void;
  /** Callback to refresh reports */
  onRefresh?: () => void;
  /** Loading state */
  loading?: boolean;
  /** Error message */
  error?: string;
  /** Custom class name */
  className?: string;
  /** Labels */
  labels?: {
    dashboard?: string;
    connect?: string;
    disconnect?: string;
    inviteCandidate?: string;
    viewReports?: string;
    noReports?: string;
    refresh?: string;
    pending?: string;
    running?: string;
    complete?: string;
    failed?: string;
    expired?: string;
    clear?: string;
    consider?: string;
    adverseAction?: string;
    name?: string;
    email?: string;
    phone?: string;
    package?: string;
    submit?: string;
    cancel?: string;
    exportSelected?: string;
    viewDetails?: string;
    noReportsSelected?: string;
    connectionHint?: string;
    noPackages?: string;
    sending?: string;
    inviteFailed?: string;
    selectReport?: (name: string) => string;
    selectionCount?: (count: number) => string;
  };
}

export function CheckrIntegration({
  connected = false,
  account,
  reports = [],
  packages = [],
  showReports = true,
  onConnect,
  onDisconnect,
  onInviteCandidate,
  onInviteByEmail,
  dashboard,
  onViewReport,
  onViewSelected,
  onExportSelected,
  onRefresh,
  loading = false,
  error,
  className,
  labels = {},
}: CheckrIntegrationProps) {
  const {
    connect = 'Connect Checkr',
    disconnect = 'Disconnect',
    inviteCandidate = 'Invite Candidate',
    viewReports = 'View Reports',
    noReports = 'No background checks yet',
    refresh = 'Refresh',
    pending = 'Pending',
    running = 'Running',
    complete = 'Complete',
    failed = 'Failed',
    expired = 'Expired',
    clear = 'Clear',
    consider = 'Consider',
    adverseAction = 'Adverse Action',
    dashboard: dashboardLabel = 'Open Checkr dashboard',
    name = 'Full Name',
    email = 'Email',
    phone = 'Phone',
    package: packageLabel = 'Package',
    submit = 'Send Invitation',
    cancel = 'Cancel',
    exportSelected = 'Export Selected',
    viewDetails = 'View Details',
    noReportsSelected = 'No reports selected',
    connectionHint = 'Connect your Checkr account to run background checks on candidates.',
    noPackages = 'No screening packages are available. Refresh to check again.',
    sending = 'Sending invitation…',
    inviteFailed = 'The invitation could not be sent. Check the details and try again.',
    selectReport = (candidate: string) => `Select ${candidate}`,
    selectionCount = (count: number) =>
      `${count} report${count === 1 ? '' : 's'} selected`,
  } = labels;

  const [showInviteModal, setShowInviteModal] = React.useState(false);
  const [candidateName, setCandidateName] = React.useState('');
  const [candidateEmail, setCandidateEmail] = React.useState('');
  const [candidatePhone, setCandidatePhone] = React.useState('');
  const [selectedPackage, setSelectedPackage] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [failedInvite, setFailedInvite] = React.useState(false);
  const inFlight = React.useRef(false);
  const [selectedReports, setSelectedReports] = React.useState<Set<string>>(
    new Set()
  );

  // Reset selected reports when the available reports change
  // or when the integration is disconnected to avoid stale selections.
  React.useEffect(() => {
    setSelectedReports((prev) => (prev.size > 0 ? new Set() : prev));
  }, [reports, connected]);

  const statusLabels: Record<string, string> = {
    pending,
    running,
    complete,
    failed,
    expired,
  };

  const resultLabels: Record<string, string> = {
    clear,
    consider,
    adverse_action: adverseAction,
  };

  // Status badge styles using design system tokens
  const statusStyles: Record<string, string> = {
    pending:
      'border-warning text-warning-700 bg-warning/10 dark:text-warning-300',
    running:
      'border-warning text-warning-700 bg-warning/10 dark:text-warning-300',
    complete:
      'border-success text-success-700 bg-success/10 dark:text-success-300',
    failed:
      'border-destructive text-destructive-700 bg-destructive/10 dark:text-destructive-300',
    expired: 'border-muted-foreground text-muted-foreground bg-muted',
  };

  // Result text colors using design system tokens
  const resultStyles: Record<string, string> = {
    clear: 'text-success-700 dark:text-success-300',
    consider: 'text-warning-700 dark:text-warning-300',
    adverse_action: 'text-destructive-700 dark:text-destructive-300',
  };

  // Status dot colors for summary
  const statusDotColors: Record<string, string> = {
    pending: 'bg-warning',
    running: 'bg-warning',
    complete: 'bg-success',
    failed: 'bg-destructive',
    expired: 'bg-muted-foreground',
  };

  // Calculate status counts
  const statusCounts = React.useMemo(() => {
    const counts: Record<string, number> = {
      pending: 0,
      running: 0,
      complete: 0,
      failed: 0,
      expired: 0,
    };
    reports.forEach((report) => {
      if (counts[report.status] !== undefined) {
        counts[report.status]++;
      }
    });
    return counts;
  }, [reports]);

  // Convert packages to SelectOption format
  const packageOptions: SelectOption[] = packages.map((pkg) => ({
    value: pkg.id,
    label: pkg.name,
  }));

  const clearInvite = React.useCallback(() => {
    setShowInviteModal(false);
    setCandidateName('');
    setCandidateEmail('');
    setCandidatePhone('');
    setSelectedPackage('');
    setFailedInvite(false);
  }, []);

  React.useEffect(() => {
    if (!connected) clearInvite();
  }, [connected, clearInvite]);

  function openInvitation() {
    setSelectedPackage(packages[0]?.id ?? '');
    setShowInviteModal(true);
  }

  const validPackage = packages.some(
    (pkg) => pkg.id && pkg.id === selectedPackage
  );
  const canInvite = Boolean(onInviteByEmail || onInviteCandidate);
  const canSubmit = Boolean(
    canInvite &&
    (onInviteByEmail || candidateName.trim()) &&
    candidateEmail.trim() &&
    validPackage &&
    !loading &&
    !submitting
  );
  async function handleInviteSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setFailedInvite(false);
    try {
      if (onInviteByEmail) {
        await onInviteByEmail(candidateEmail.trim(), selectedPackage);
      } else if (onInviteCandidate) {
        await onInviteCandidate(
          {
            name: candidateName.trim(),
            email: candidateEmail.trim(),
            phone: candidatePhone.trim() || undefined,
          },
          selectedPackage
        );
      }
      clearInvite();
    } catch {
      // Partner responses can contain private candidate details.
      setFailedInvite(true);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  const handleToggleReport = (reportId: string) => {
    setSelectedReports((prev) => {
      const next = new Set(prev);
      if (next.has(reportId)) {
        next.delete(reportId);
      } else {
        next.add(reportId);
      }
      return next;
    });
  };

  const handleViewSelected = () => {
    const selected = reports.filter((r) => selectedReports.has(r.id));
    if (onViewSelected) {
      onViewSelected(selected);
    } else if (selected.length === 1 && onViewReport) {
      onViewReport(selected[0]);
    }
  };

  const handleExportSelected = () => {
    const selected = reports.filter((r) => selectedReports.has(r.id));
    onExportSelected?.(selected);
  };

  const formatDate = (date?: Date | string) => {
    if (!date) return '';
    const d = typeof date === 'string' ? new Date(date) : date;
    return d.toLocaleDateString();
  };

  return (
    <div
      data-slot="checkr-integration"
      className={cn('checkr-integration', className)}
    >
      {/* Header */}
      <div
        data-slot="checkr-header"
        className="mb-6 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3">
          <div
            data-slot="checkr-header-icon"
            className="bg-success/10 flex h-12 w-12 items-center justify-center rounded-lg"
          >
            <svg
              aria-hidden="true"
              className="text-success-700 dark:text-success-300 h-6 w-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
              />
            </svg>
          </div>
          <div>
            <h3 className="text-foreground text-lg font-semibold">Checkr</h3>
            {connected && account?.name && (
              <p className="text-muted-foreground text-sm">
                {account.name}
                {account.plan && (
                  <span className="ms-2 text-xs">({account.plan})</span>
                )}
              </p>
            )}
          </div>
        </div>

        {connected ? (
          <Button
            variant="outline"
            disabled={!onDisconnect || loading || submitting}
            onClick={onDisconnect}
          >
            {disconnect}
          </Button>
        ) : error ? (
          <Button
            variant="primary"
            disabled={!onConnect || loading}
            onClick={onConnect}
          >
            <svg
              aria-hidden="true"
              className="me-2 h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
              />
            </svg>
            {connect}
          </Button>
        ) : null}
      </div>

      {/* Error State */}
      {error && (
        <div
          data-slot="checkr-error"
          role="alert"
          className="bg-destructive/10 border-destructive/20 text-destructive-700 dark:text-destructive-300 mb-4 rounded-lg border p-4"
        >
          <svg
            aria-hidden="true"
            className="me-2 inline-block h-4 w-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          {error}
        </div>
      )}

      {/* Connected State */}
      {connected && (
        <>
          {/* Status Summary */}
          {showReports && reports.length > 0 && (
            <div
              data-slot="checkr-status-summary"
              className="text-muted-foreground mb-4 flex flex-wrap items-center gap-4 text-sm"
            >
              {Object.entries(statusCounts)
                .filter(([, count]) => count > 0)
                .map(([status, count]) => (
                  <div key={status} className="flex items-center gap-2">
                    <span
                      className={cn(
                        'h-2.5 w-2.5 rounded-full',
                        statusDotColors[status]
                      )}
                    />
                    <span>
                      {count} {statusLabels[status]?.toLowerCase()}
                    </span>
                  </div>
                ))}
            </div>
          )}

          {/* Actions */}
          <div data-slot="checkr-actions" className="mb-6 flex flex-wrap gap-3">
            <Button
              variant="primary"
              disabled={
                !canInvite || loading || !packages.some((pkg) => pkg.id)
              }
              onClick={openInvitation}
            >
              <svg
                aria-hidden="true"
                className="me-2 h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"
                />
              </svg>
              {inviteCandidate}
            </Button>
            <Button
              variant="outline"
              disabled={!onRefresh || loading}
              onClick={onRefresh}
            >
              <svg
                aria-hidden="true"
                className="me-2 h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
              {refresh}
            </Button>
            {dashboard && (
              <a
                className={buttonVariants({ variant: 'outline' })}
                href={
                  dashboard === 'production'
                    ? 'https://dashboard.checkr.com/'
                    : 'https://dashboard.checkrhq-staging.net/'
                }
                target="_blank"
                rel="noopener noreferrer"
              >
                {dashboardLabel}
              </a>
            )}
          </div>

          {canInvite && !loading && !packages.some((pkg) => pkg.id) && (
            <p role="status" className="text-muted-foreground mb-4 text-sm">
              {noPackages}
            </p>
          )}
          {/* Reports Card */}
          {showReports && (
            <div
              data-slot="checkr-reports-card"
              className="bg-card border-border overflow-hidden rounded-lg border"
            >
              <div
                data-slot="checkr-reports-header"
                className="border-border border-b px-4 py-3"
              >
                <h4 className="text-card-foreground font-medium">
                  {viewReports}
                </h4>
              </div>

              {loading ? (
                <div className="flex items-center justify-center p-8">
                  <div className="border-primary h-8 w-8 animate-spin rounded-full border-4 border-t-transparent" />
                </div>
              ) : reports.length > 0 ? (
                <>
                  <div className="divide-border divide-y">
                    {reports.map((report) => (
                      <div
                        key={report.id}
                        data-slot="checkr-report-row"
                        className="hover:bg-muted/50 flex items-center justify-between px-4 py-4 transition-colors"
                      >
                        <div className="flex items-center gap-4">
                          {/* Selection Checkbox */}
                          <button
                            type="button"
                            onClick={() => handleToggleReport(report.id)}
                            className={cn(
                              'flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors',
                              selectedReports.has(report.id)
                                ? 'border-primary bg-primary'
                                : 'border-muted-foreground/40 hover:border-muted-foreground'
                            )}
                            aria-label={selectReport(report.candidate.name)}
                            aria-checked={selectedReports.has(report.id)}
                            role="checkbox"
                          >
                            {selectedReports.has(report.id) && (
                              <svg
                                aria-hidden="true"
                                className="text-primary-foreground h-3 w-3"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                                strokeWidth={3}
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  d="M5 13l4 4L19 7"
                                />
                              </svg>
                            )}
                          </button>

                          {/* Candidate Info */}
                          <div>
                            <p className="text-card-foreground font-medium">
                              {report.candidate.name}
                            </p>
                            <p className="text-muted-foreground text-sm">
                              {report.candidate.email}
                            </p>
                            {report.packageName && (
                              <p className="text-muted-foreground text-xs">
                                {report.packageName}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Status & Date */}
                        <div className="text-end">
                          <span
                            className={cn(
                              'inline-block rounded-full border px-3 py-0.5 text-xs font-medium',
                              statusStyles[report.status]
                            )}
                          >
                            {statusLabels[report.status] || report.status}
                          </span>
                          {report.result && (
                            <p
                              className={cn(
                                'mt-1 text-sm font-medium',
                                resultStyles[report.result]
                              )}
                            >
                              {resultLabels[report.result] || report.result}
                            </p>
                          )}
                          <p className="text-muted-foreground mt-1 text-xs">
                            {formatDate(report.completedAt || report.createdAt)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Footer */}
                  <div
                    data-slot="checkr-reports-footer"
                    className="border-border bg-muted/30 flex items-center justify-between border-t px-4 py-3"
                  >
                    <span className="text-muted-foreground text-sm">
                      {selectedReports.size > 0
                        ? selectionCount(selectedReports.size)
                        : noReportsSelected}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleExportSelected}
                        disabled={
                          selectedReports.size === 0 || !onExportSelected
                        }
                      >
                        {exportSelected}
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={handleViewSelected}
                        disabled={
                          selectedReports.size === 0 ||
                          (!onViewSelected && !onViewReport)
                        }
                      >
                        {viewDetails}
                      </Button>
                    </div>
                  </div>
                </>
              ) : (
                <div
                  data-slot="checkr-empty-state"
                  className="text-muted-foreground py-8 text-center"
                >
                  <svg
                    aria-hidden="true"
                    className="text-muted-foreground/30 mx-auto mb-2 h-12 w-12"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"
                    />
                  </svg>
                  <p>{noReports}</p>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Not Connected State */}
      {!connected && !error && (
        <div
          data-slot="checkr-not-connected"
          className="border-border rounded-lg border border-dashed p-8 text-center"
        >
          <svg
            aria-hidden="true"
            className="text-muted-foreground/30 mx-auto mb-4 h-12 w-12"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
            />
          </svg>
          <p className="text-muted-foreground mb-4">{connectionHint}</p>
          <Button
            variant="primary"
            disabled={!onConnect || loading}
            onClick={onConnect}
          >
            <svg
              aria-hidden="true"
              className="me-2 h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
              />
            </svg>
            {connect}
          </Button>
        </div>
      )}

      {/* Invite Modal */}
      <Modal
        open={connected && showInviteModal}
        onOpenChange={(open) => {
          if (!open && !inFlight.current) clearInvite();
        }}
        size="md"
      >
        <ModalHeader>
          <ModalTitle>{inviteCandidate}</ModalTitle>
          <ModalClose disabled={submitting} aria-label={cancel} />
        </ModalHeader>
        <form
          onSubmit={handleInviteSubmit}
          aria-busy={submitting}
          autoComplete="off"
        >
          <ModalBody>
            <div className="space-y-4">
              {!onInviteByEmail && (
                <Input
                  label={name}
                  disabled={submitting}
                  value={candidateName}
                  onChange={(e) => setCandidateName(e.target.value)}
                  required
                />
              )}
              <Input
                label={email}
                type="email"
                disabled={submitting}
                value={candidateEmail}
                onChange={(e) => setCandidateEmail(e.target.value)}
                required
              />
              {!onInviteByEmail && (
                <Input
                  label={phone}
                  type="tel"
                  disabled={submitting}
                  value={candidatePhone}
                  onChange={(e) => setCandidatePhone(e.target.value)}
                />
              )}
              <Select
                label={packageLabel}
                options={packageOptions}
                disabled={submitting}
                value={selectedPackage}
                onValueChange={setSelectedPackage}
              />
              {failedInvite && (
                <p
                  role="alert"
                  className="text-destructive-700 dark:text-destructive-300 text-sm"
                >
                  {inviteFailed}
                </p>
              )}
            </div>
          </ModalBody>
          <ModalFooter>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={clearInvite}
            >
              {cancel}
            </Button>
            <Button type="submit" variant="primary" disabled={!canSubmit}>
              {submitting ? sending : submit}
            </Button>
          </ModalFooter>
        </form>
      </Modal>
    </div>
  );
}

export default CheckrIntegration;
