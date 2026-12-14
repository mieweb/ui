/**
 * Tool Call Display Component
 *
 * Renders a tool invocation (MCP tool, built-in tool or skill) with status,
 * parameters, and results.
 */

import * as React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '../../utils/cn';
import { CollapsiblePill } from './CollapsiblePill';
import {
  hasRichResult,
  isWrappedText,
  hasToolCallMetadata,
  defaultToolHintLabels,
  ToolCallMetadata,
  type ToolHintLabels,
  defaultToolCallResultLabels,
  type ToolCallResultLabels,
  isSafeHref,
  linkHost,
  containsSummary,
  resultLinks,
  ToolCallResultContent,
} from './ToolCallResultContent';
import type {
  ToolCall,
  ToolCallStatus,
  ToolCallResult,
  MCPResourceLink,
  ToolCallParameter,
} from './types';

type MCPToolCall = ToolCall;
type MCPToolStatus = ToolCallStatus;
type MCPToolResult = ToolCallResult;
type MCPToolParameter = ToolCallParameter;

// ============================================================================
// Status Icon Component
// ============================================================================

const statusIconVariants = cva(
  'flex h-5 w-5 items-center justify-center rounded-full',
  {
    variants: {
      status: {
        pending: 'bg-neutral-200 dark:bg-neutral-700',
        'awaiting-approval': 'bg-amber-100 dark:bg-amber-900/50',
        running: 'bg-primary-100 dark:bg-primary-900/50',
        success: 'bg-green-100 dark:bg-green-900/50',
        error: 'bg-red-100 dark:bg-red-900/50',
        uncertain: 'bg-amber-100 dark:bg-amber-900/50',
        cancelled: 'bg-neutral-200 dark:bg-neutral-700',
        denied: 'bg-neutral-200 dark:bg-neutral-700',
        expired: 'bg-neutral-200 dark:bg-neutral-700',
      },
    },
    defaultVariants: {
      status: 'pending',
    },
  }
);

interface ToolStatusIconProps {
  status: MCPToolStatus;
  className?: string;
}

function ToolStatusIcon({ status, className }: ToolStatusIconProps) {
  return (
    <span
      data-slot="ai-tool-status-icon"
      className={cn(statusIconVariants({ status }), className)}
    >
      {status === 'pending' && (
        <svg
          aria-hidden="true"
          className="h-3 w-3 text-neutral-500"
          fill="currentColor"
          viewBox="0 0 20 20"
        >
          <circle cx="10" cy="10" r="3" />
        </svg>
      )}
      {(status === 'awaiting-approval' || status === 'uncertain') && (
        <svg
          aria-hidden="true"
          className="h-3 w-3 text-amber-600 dark:text-amber-400"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="3"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 7v6m0 4h.01"
          />
        </svg>
      )}
      {status === 'running' && (
        <svg
          aria-hidden="true"
          className="text-primary-800 dark:text-primary-400 h-3 w-3 animate-spin"
          fill="none"
          viewBox="0 0 24 24"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
          />
        </svg>
      )}
      {status === 'success' && (
        <svg
          aria-hidden="true"
          className="h-3 w-3 text-green-600 dark:text-green-400"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="3"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M5 13l4 4L19 7"
          />
        </svg>
      )}
      {status === 'error' && (
        <svg
          aria-hidden="true"
          className="h-3 w-3 text-red-600 dark:text-red-400"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="3"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M6 18L18 6M6 6l12 12"
          />
        </svg>
      )}
      {(status === 'cancelled' ||
        status === 'denied' ||
        status === 'expired') && (
        <svg
          aria-hidden="true"
          className="h-3 w-3 text-neutral-500"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="3"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M18 12H6" />
        </svg>
      )}
    </span>
  );
}

// ============================================================================
// Tool Icon Component
// ============================================================================

const TOOL_ICONS: Record<string, React.ReactNode> = {
  // Patient tools
  create_patient: (
    <svg
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M18 7.5v3m0 0v3m0-3h3m-3 0h-3m-2.25-4.125a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zM3 19.235v-.11a6.375 6.375 0 0112.75 0v.109A12.318 12.318 0 019.374 21c-2.331 0-4.512-.645-6.374-1.766z"
      />
    </svg>
  ),
  get_patient: (
    <svg
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
      />
    </svg>
  ),
  search_patients: (
    <svg
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"
      />
    </svg>
  ),
  // Appointment tools
  schedule_appointment: (
    <svg
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5m-9-6h.008v.008H12v-.008zM12 15h.008v.008H12V15zm0 2.25h.008v.008H12v-.008zM9.75 15h.008v.008H9.75V15zm0 2.25h.008v.008H9.75v-.008zM7.5 15h.008v.008H7.5V15zm0 2.25h.008v.008H7.5v-.008zm6.75-4.5h.008v.008h-.008v-.008zm0 2.25h.008v.008h-.008V15zm0 2.25h.008v.008h-.008v-.008zm2.25-4.5h.008v.008H16.5v-.008zm0 2.25h.008v.008H16.5V15z"
      />
    </svg>
  ),
  // Document tools
  create_document: (
    <svg
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m3.75 9v6m3-3H9m1.5-12H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
      />
    </svg>
  ),
  // Provider tools
  search_providers: (
    <svg
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z"
      />
    </svg>
  ),
  // Default tool icon
  default: (
    <svg
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085m-1.745 1.437L5.909 7.5H4.5L2.25 3.75l1.5-1.5L7.5 4.5v1.409l4.26 4.26m-1.745 1.437l1.745-1.437m6.615 8.206L15.75 15.75M4.867 19.125h.008v.008h-.008v-.008z"
      />
    </svg>
  ),
};

function getToolIcon(toolName: string): React.ReactNode {
  return TOOL_ICONS[toolName] || TOOL_ICONS.default;
}

// ============================================================================
// Resource Link Component
// ============================================================================

export interface ResourceLinkProps {
  link: MCPResourceLink;
  onClick?: (link: MCPResourceLink) => void;
  className?: string;
}

export function ResourceLink({ link, onClick, className }: ResourceLinkProps) {
  const handleClick = (e: React.MouseEvent) => {
    if (onClick) {
      e.preventDefault();
      onClick(link);
    }
  };

  const linkTypeIcons: Record<string, React.ReactNode> = {
    patient: (
      <svg
        aria-hidden="true"
        className="h-4 w-4"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
        />
      </svg>
    ),
    document: (
      <svg
        aria-hidden="true"
        className="h-4 w-4"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
        />
      </svg>
    ),
    appointment: (
      <svg
        aria-hidden="true"
        className="h-4 w-4"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5"
        />
      </svg>
    ),
    order: (
      <svg
        aria-hidden="true"
        className="h-4 w-4"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z"
        />
      </svg>
    ),
    provider: (
      <svg
        aria-hidden="true"
        className="h-4 w-4"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z"
        />
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z"
        />
      </svg>
    ),
    external: (
      <svg
        aria-hidden="true"
        className="h-4 w-4"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25"
        />
      </svg>
    ),
    internal: (
      <svg
        aria-hidden="true"
        className="h-4 w-4"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244"
        />
      </svg>
    ),
  };

  const icon = link.type ? linkTypeIcons[link.type] : linkTypeIcons.internal;
  const host = linkHost(link.href);

  // A link the browser should not open is shown, but not as a link — even when
  // the host intercepts clicks, so it is never handed an unsafe href. A resource
  // with no URI at all stays clickable for hosts that resolve it themselves.
  const blocked = link.href ? !isSafeHref(link.href) : !onClick;
  if (blocked) {
    return (
      <span
        data-slot="ai-tool-link-unsupported"
        className={cn(
          'inline-flex items-center gap-1.5 text-sm text-neutral-700 dark:text-neutral-300',
          className
        )}
      >
        {icon}
        <bdi>{link.label}</bdi>
        <span className="font-mono text-xs break-all text-neutral-500">
          {link.href}
        </span>
      </span>
    );
  }

  return (
    <a
      href={isSafeHref(link.href) ? link.href : '#'}
      target={host ? '_blank' : undefined}
      rel={host ? 'noopener noreferrer' : undefined}
      onClick={handleClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5',
        'bg-primary-50 text-primary-900 hover:bg-primary-100',
        'dark:bg-primary-900/30 dark:text-primary-300 dark:hover:bg-primary-900/50',
        'text-sm font-medium transition-colors',
        'focus:ring-primary-500 focus:ring-2 focus:ring-offset-2 focus:outline-none',
        'dark:focus:ring-offset-neutral-900',
        className
      )}
    >
      {icon}
      <bdi>{link.label}</bdi>
      {host && <span className="text-xs font-normal opacity-70">({host})</span>}
      {link.type === 'external' && (
        <svg
          aria-hidden="true"
          className="h-3 w-3 opacity-60"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M4.5 19.5l15-15m0 0H8.25m11.25 0v11.25"
          />
        </svg>
      )}
    </a>
  );
}

// ============================================================================
// Tool Result Component
// ============================================================================

interface ToolResultDisplayProps {
  result: MCPToolResult;
  onLinkClick?: (link: MCPResourceLink) => void;
  resultLabels?: ToolCallResultLabels;
  className?: string;
}

function ToolResultDisplay({
  result,
  onLinkClick,
  resultLabels,
  className,
}: ToolResultDisplayProps) {
  const wrappedText =
    result.type !== 'error' && isWrappedText(result)
      ? (result.data as string)
      : null;
  return (
    <div className={cn('space-y-2', className)}>
      {result.type === 'error' && (
        <div className="mt-2 rounded-md bg-red-50 p-3 dark:bg-red-900/20">
          <p className="text-sm text-red-700 dark:text-red-300">
            {typeof result.data === 'string'
              ? String(result.data)
              : result.summary || 'Tool call failed without an error message'}
          </p>
        </div>
      )}
      {result.type !== 'error' &&
        result.summary &&
        !containsSummary(wrappedText, result.summary) && (
          <p className="text-sm text-neutral-700 dark:text-neutral-300">
            {result.summary}
          </p>
        )}
      {wrappedText && (
        // The structured copy is hidden as a duplicate, so the text shows here.
        <p className="text-sm break-words whitespace-pre-wrap text-neutral-700 dark:text-neutral-300">
          <bdi dir="auto">{wrappedText}</bdi>
        </p>
      )}

      <ToolResultLinks result={result} onLinkClick={onLinkClick} />

      {hasRichResult(result) && (
        <ToolCallResultContent result={result} labels={resultLabels} />
      )}
    </div>
  );
}

/** True when a result carries a `link`, `links` or `resources` to render. */
export function hasToolResultLinks(result: MCPToolResult | undefined): boolean {
  return resultLinks(result).length > 0;
}

interface ToolResultLinksProps {
  result: MCPToolResult;
  onLinkClick?: (link: MCPResourceLink) => void;
}

/** A result's `link`, `links` and `resources` as {@link ResourceLink}s. */
export function ToolResultLinks({ result, onLinkClick }: ToolResultLinksProps) {
  const links = resultLinks(result);
  if (!links.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {links.map((link, index) => (
        <ResourceLink
          key={`${index}:${link.href}`}
          link={link}
          onClick={onLinkClick}
        />
      ))}
    </div>
  );
}

// ============================================================================
// MCP Tool Call Component
// ============================================================================

// Human-readable tool names
const TOOL_FRIENDLY_NAMES: Record<string, string> = {
  create_patient: 'Creating patient',
  get_patient: 'Looking up patient',
  search_patients: 'Searching patients',
  update_patient: 'Updating patient',
  delete_patient: 'Removing patient',
  schedule_appointment: 'Scheduling appointment',
  cancel_appointment: 'Canceling appointment',
  update_appointment: 'Updating appointment',
  create_document: 'Creating document',
  upload_document: 'Uploading document',
  get_document: 'Retrieving document',
  search_documents: 'Searching documents',
  create_order: 'Creating order',
  send_message: 'Sending message',
  search: 'Searching',
  search_providers: 'Searching for providers',
};

function getToolFriendlyName(toolName: string, status: MCPToolStatus): string {
  const baseName = TOOL_FRIENDLY_NAMES[toolName] || toolName.replace(/_/g, ' ');

  // Adjust tense based on status
  if (status === 'success') {
    // Past tense approximation — check longer prefixes first to avoid
    // partial matches (e.g. "Searching for" before "Searching")
    if (baseName.startsWith('Creating'))
      return baseName.replace('Creating', 'Created');
    if (baseName.startsWith('Scheduling'))
      return baseName.replace('Scheduling', 'Scheduled');
    if (baseName.startsWith('Searching for'))
      return baseName.replace('Searching for', 'Found');
    if (baseName.startsWith('Searching'))
      return baseName.replace('Searching', 'Found');
    if (baseName.startsWith('Looking'))
      return baseName.replace('Looking', 'Found');
    if (baseName.startsWith('Updating'))
      return baseName.replace('Updating', 'Updated');
    if (baseName.startsWith('Removing'))
      return baseName.replace('Removing', 'Removed');
    if (baseName.startsWith('Canceling'))
      return baseName.replace('Canceling', 'Canceled');
    if (baseName.startsWith('Retrieving'))
      return baseName.replace('Retrieving', 'Retrieved');
    if (baseName.startsWith('Uploading'))
      return baseName.replace('Uploading', 'Uploaded');
    if (baseName.startsWith('Sending'))
      return baseName.replace('Sending', 'Sent');
  }
  return baseName;
}

// Generate a user-friendly summary from parameters
function getParameterSummary(
  toolName: string,
  params: MCPToolParameter[]
): string | null {
  const paramMap = Object.fromEntries(params.map((p) => [p.name, p.value]));

  // Patient creation
  if (
    toolName === 'create_patient' &&
    paramMap.firstName &&
    paramMap.lastName
  ) {
    return `${paramMap.firstName} ${paramMap.lastName}`;
  }

  // Search
  if (toolName.includes('search') && paramMap.query) {
    return `"${paramMap.query}"`;
  }

  // Appointment
  if (toolName.includes('appointment') && paramMap.patientName) {
    const date = paramMap.preferredDate || paramMap.date;
    return date
      ? `${paramMap.patientName} on ${date}`
      : String(paramMap.patientName);
  }

  // Provider search
  if (toolName === 'search_providers' && paramMap.zipcode) {
    const service = paramMap.service;
    return service
      ? `${service} near ${paramMap.zipcode}`
      : `near ${paramMap.zipcode}`;
  }

  return null;
}

// Pill header colors per status (Ozwell-style status pill)
const statusPillClasses: Record<MCPToolStatus, string> = {
  pending:
    'bg-neutral-100 border-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-400',
  'awaiting-approval':
    'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-900/20 dark:border-amber-800 dark:text-amber-300',
  running:
    'bg-primary-50 border-primary-200 text-primary-800 dark:bg-primary-900/20 dark:border-primary-800 dark:text-primary-300',
  success:
    'bg-green-50 border-green-200 text-green-700 dark:bg-green-900/20 dark:border-green-800 dark:text-green-300',
  error:
    'bg-red-50 border-red-200 text-red-700 dark:bg-red-900/20 dark:border-red-800 dark:text-red-300',
  uncertain:
    'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-900/20 dark:border-amber-800 dark:text-amber-300',
  cancelled:
    'bg-neutral-100 border-neutral-200 text-neutral-400 opacity-60 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-400',
  denied:
    'bg-neutral-100 border-neutral-200 text-neutral-400 opacity-60 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-400',
  expired:
    'bg-neutral-100 border-neutral-200 text-neutral-400 opacity-60 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-400',
};

export interface ToolCallDisplayProps {
  /** The tool call to display */
  toolCall: MCPToolCall;
  /** Compact (condensed) sizing — tighter pill and box */
  compact?: boolean;
  /** Whether to include raw parameters inside the detail box */
  showParameters?: boolean;
  /** Whether clicking the pill can expand/collapse the entire detail box */
  collapsible?: boolean;
  /** Default collapsed state. By default, completed tool calls start expanded. */
  defaultCollapsed?: boolean;
  /** Hide the whole tool-call display (mirrors Ozwell's debug flag) */
  hidden?: boolean;
  /** Callback when a resource link is clicked */
  onLinkClick?: (link: MCPResourceLink) => void;
  /** Text shown for an `uncertain` call; pass a translation. */
  uncertainNotice?: string;
  /** Translations for provider behavior hints. */
  hintLabels?: Partial<ToolHintLabels>;
  /** Translations for structured, media and embedded result content. */
  resultLabels?: Partial<ToolCallResultLabels>;
  /** Additional class name */
  className?: string;
}

/**
 * Displays a tool call with its status, parameters, and results.
 * Shows a user-friendly summary by default, with technical details available on expand.
 */
export function ToolCallDisplay({
  toolCall,
  showParameters = true,
  collapsible = true,
  defaultCollapsed,
  compact,
  hidden = false,
  onLinkClick,
  uncertainNotice = 'Could not confirm completion. The action may have taken effect, so check before retrying.',
  hintLabels,
  resultLabels,
  className,
}: ToolCallDisplayProps) {
  const formatDuration = (ms?: number) => {
    if (!ms) return null;
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  // Host text may be in another script than the page; isolate it so neutral
  // characters such as a trailing "/" keep their place.
  const friendlyName: React.ReactNode = toolCall.displayName ? (
    <bdi>{toolCall.displayName}</bdi>
  ) : (
    getToolFriendlyName(toolCall.toolName, toolCall.status)
  );
  const durationLabel = formatDuration(toolCall.duration);
  // A host-supplied display name already names what the call acted on.
  const paramSummary = toolCall.displayName
    ? null
    : getParameterSummary(toolCall.toolName, toolCall.parameters);

  // While running, show the input summary in the pill (e.g. "Creating patient
  // · John Smith"). On success the name already appears as the result link, so
  // show the duration instead to avoid duplication.
  const detailBit =
    toolCall.status === 'success'
      ? durationLabel
      : (paramSummary ?? durationLabel);
  const pillLabel = detailBit ? (
    <>
      {friendlyName} · {detailBit}
    </>
  ) : (
    friendlyName
  );

  const hasParams = showParameters && toolCall.parameters.length > 0;
  const hasMetadata = hasToolCallMetadata(toolCall);
  const hasBoxContent = Boolean(
    toolCall.result || toolCall.error || hasParams || hasMetadata
  );
  const isAwaitingApproval = toolCall.status === 'awaiting-approval';
  const isCompleted =
    toolCall.status === 'success' ||
    toolCall.status === 'error' ||
    toolCall.status === 'uncertain';
  const effectiveDefaultCollapsed =
    defaultCollapsed ?? !(isCompleted || isAwaitingApproval);

  if (hidden) return null;

  // Everything the pill reveals in one click: result, links, and raw params.
  const box = (
    <div
      className={cn(
        'w-full max-w-md space-y-2 rounded-lg border border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800/50',
        compact ? 'p-2' : 'p-3'
      )}
    >
      {hasMetadata && (
        <ToolCallMetadata
          toolCall={toolCall}
          hintLabels={{ ...defaultToolHintLabels, ...hintLabels }}
        />
      )}

      {/* Result Summary & Links */}
      {toolCall.result && (
        <div data-slot="ai-tool-result">
          <ToolResultDisplay
            result={toolCall.result}
            onLinkClick={onLinkClick}
            resultLabels={{ ...defaultToolCallResultLabels, ...resultLabels }}
          />
        </div>
      )}

      {/* Error */}
      {toolCall.error && (
        <div className="rounded-md bg-red-100 p-2 dark:bg-red-900/30">
          <p className="text-sm text-red-700 dark:text-red-300">
            {toolCall.error}
          </p>
        </div>
      )}

      {/* Raw parameters — revealed together with the box */}
      {hasParams && (
        <div
          data-slot="ai-tool-parameters"
          className="rounded-md bg-neutral-100 p-2 dark:bg-neutral-800"
        >
          <h4 className="mb-1.5 text-xs font-medium tracking-wide text-neutral-600 uppercase dark:text-neutral-400">
            Parameters
          </h4>
          <div className="space-y-0.5">
            {toolCall.parameters.map((param) => (
              <div key={param.name} className="flex items-start gap-2 text-xs">
                <span className="font-mono text-neutral-600 dark:text-neutral-400">
                  {param.label ?? param.name}:
                </span>
                <span className="font-mono text-neutral-700 dark:text-neutral-300">
                  {typeof param.value === 'string'
                    ? param.value
                    : JSON.stringify(param.value)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const staticPill = (
    <span
      data-slot="ai-tool-pill"
      className={cn(
        'inline-flex items-center gap-1.5 border font-medium',
        compact
          ? 'rounded-[8px] px-2 py-0.5 text-[10px]'
          : 'rounded-[10px] px-[11px] py-1 text-[11px]',
        statusPillClasses[toolCall.status]
      )}
    >
      <ToolStatusIcon status={toolCall.status} />
      <span>{pillLabel}</span>
    </span>
  );

  return (
    <div data-slot="ai-tool-call" className={className}>
      {!hasBoxContent ? (
        staticPill
      ) : collapsible ? (
        // Pill click reveals the whole box (result + params) in one go.
        <CollapsiblePill
          label={pillLabel}
          leadingIcon={<ToolStatusIcon status={toolCall.status} />}
          density={compact ? 'condensed' : 'standard'}
          // CollapsiblePill re-syncs on change, so entering approval opens it in place.
          defaultOpen={isAwaitingApproval || !effectiveDefaultCollapsed}
          pillClassName={statusPillClasses[toolCall.status]}
          title="Toggle details"
        >
          {box}
        </CollapsiblePill>
      ) : (
        // Non-collapsible: pill + box always visible.
        <div className="space-y-1.5">
          {staticPill}
          {box}
        </div>
      )}
      {toolCall.status === 'uncertain' && (
        <p
          data-slot="ai-tool-call-uncertain"
          className="mt-1 text-xs text-amber-700 dark:text-amber-400"
        >
          {uncertainNotice}
        </p>
      )}
      {toolCall.status === 'success' && toolCall.result?.summary && (
        // One line beside the pill; the expanded box keeps the full text.
        <p
          data-slot="ai-tool-call-summary"
          className="mt-1 line-clamp-1 text-xs text-neutral-600 dark:text-neutral-400"
        >
          <bdi dir="auto">{toolCall.result.summary}</bdi>
        </p>
      )}
    </div>
  );
}

/** @deprecated Use {@link ToolCallDisplay}. */
export const MCPToolCallDisplay = ToolCallDisplay;
/** @deprecated Use {@link ToolCallDisplayProps}. */
export type MCPToolCallDisplayProps = ToolCallDisplayProps;

export { ToolStatusIcon, getToolIcon };
