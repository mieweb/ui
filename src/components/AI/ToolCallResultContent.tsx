/**
 * Rich tool-call result content: structured fields, labeled links, media
 * previews and embedded resources. Shared by `ToolCallDisplay` and
 * `ToolCallGroup` rows so both render results the same way.
 *
 * Everything here is untrusted tool output: it is rendered as text (React
 * escapes it), links open only on click and only for http(s) or same-origin
 * paths, and media is limited to inline-safe formats.
 */

import * as React from 'react';
import { cn } from '../../utils/cn';
import { Badge } from '../Badge';
import type {
  MCPResourceLink,
  ToolBehaviorHints,
  ToolCall,
  ToolCallEmbeddedResource,
  ToolCallMedia,
  ToolCallResult,
} from './types';

export type ToolHintLabels = Record<keyof ToolBehaviorHints, string>;

/** Hints are the provider's claims, so the wording describes, never reassures. */
export const defaultToolHintLabels: ToolHintLabels = {
  readOnly: 'Read-only',
  destructive: 'May change or delete data',
  idempotent: 'Provider says repeating has no extra effect',
  openWorld: 'Reaches external services',
};

/** A call's description and provider hints, shown before it runs. */
export function ToolCallMetadata({
  toolCall,
  hintLabels = defaultToolHintLabels,
  hintsLead = 'Provider notes:',
}: {
  toolCall: ToolCall;
  hintLabels?: ToolHintLabels;
  /** Introduces the hints as the provider's claims. */
  hintsLead?: string;
}) {
  const hints = toolCall.hints;
  const shown = hints
    ? (Object.keys(hintLabels) as (keyof ToolBehaviorHints)[]).filter(
        (key) => hints[key]
      )
    : [];
  if (!toolCall.description && shown.length === 0) return null;
  return (
    <>
      {toolCall.description && (
        <p
          data-slot="ai-tool-call-description"
          className="text-xs break-words text-neutral-600 dark:text-neutral-400"
        >
          <bdi dir="auto">{toolCall.description}</bdi>
        </p>
      )}
      {shown.length > 0 && (
        <div
          data-slot="ai-tool-call-hints"
          className="flex flex-wrap items-center gap-1"
        >
          <span className="text-xs text-neutral-500 dark:text-neutral-400">
            {hintsLead}
          </span>
          <ul className="contents">
            {shown.map((key) => (
              <li key={key}>
                <Badge variant="secondary" size="sm">
                  {hintLabels[key]}
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** True when a call has a description or any declared hint to show. */
export function hasToolCallMetadata(toolCall: ToolCall): boolean {
  return Boolean(
    toolCall.description ||
    (toolCall.hints && Object.values(toolCall.hints).some(Boolean))
  );
}

/** True when `data` is only the JSON text of `structured`, so showing both repeats it. */
export function isStructuredTwin(result: ToolCallResult): boolean {
  if (result.structured === undefined) return false;
  if (typeof result.data !== 'string') return result.data === result.structured;
  try {
    return (
      JSON.stringify(JSON.parse(result.data)) ===
      JSON.stringify(result.structured)
    );
  } catch {
    return false;
  }
}

/** True when `text` already carries the summary, which hosts may shorten with "…". */
export function containsSummary(text: string | null, summary: string): boolean {
  if (!text) return false;
  const core = summary.replace(/…$/, '').trim();
  return core !== '' && text.includes(core);
}

/**
 * True when the structured content is only the result text wrapped in one
 * unlabeled field, e.g. `{ result: "<same text>" }`; the text alone says it
 * all. A field with a host label carries meaning (units, what it is) and stays.
 */
export function isWrappedText(result: ToolCallResult): boolean {
  const { structured, data } = result;
  if (!isPlainObject(structured) || typeof data !== 'string') return false;
  const entries = Object.entries(structured);
  if (entries.length !== 1) return false;
  const [key, value] = entries[0];
  return (
    ownLabel(result.fieldLabels, key) === undefined &&
    typeof value === 'string' &&
    value.trim() !== '' &&
    value.trim() === data.trim()
  );
}

/** The structured value worth rendering, if any. */
function shownStructured(result: ToolCallResult): unknown {
  return isWrappedText(result) ? undefined : result.structured;
}

/** Strings the rich result renders; hosts translate them. */
export interface ToolCallResultLabels {
  /** Heading for structured fields. */
  fields: string;
  /** Fallback shown in place of media that cannot be previewed. */
  mediaUnsupported: (mimeType: string) => string;
  /** Download control for an embedded binary resource. */
  download: string;
  /** Notice listing content types the host could not present. */
  unsupportedContent: (types: string[]) => string;
  /** Notice when a list or table was cut short. */
  truncated: (shown: number, total: number) => string;
  /** Notice when table columns were cut short. */
  columnsTruncated: (shown: number, total: number) => string;
  /** Download control for the complete structured result. */
  downloadFull: string;
  /** Shown when structured data cannot be displayed. */
  structuredUnavailable: string;
  /** Alt text for a tool image that came without a description. */
  imageAlt: string;
  /** Notice when the host dropped or shortened parts of the result. */
  incomplete: string;
}

export const defaultToolCallResultLabels: ToolCallResultLabels = {
  fields: 'Fields',
  mediaUnsupported: (mimeType) => `Preview not available (${mimeType})`,
  download: 'Download',
  unsupportedContent: (types) =>
    types.length === 1
      ? "1 item can't be displayed here"
      : `${types.length} items can't be displayed here`,
  truncated: (shown, total) => `Showing ${shown} of ${total}`,
  columnsTruncated: (shown, total) => `Showing ${shown} of ${total} columns`,
  downloadFull: 'Download full result (JSON)',
  structuredUnavailable: 'This result cannot be displayed',
  imageAlt: 'Image returned by the tool',
  incomplete: 'Part of this result was too large to keep and is not shown.',
};

const MAX_FIELDS = 20;
const MAX_ROWS = 10;
const MAX_COLUMNS = 6;
const MAX_CELL_CHARS = 200;
const MAX_FALLBACK_ITEMS = 50;
const MAX_FALLBACK_CHARS = 5000;

const IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
]);
const AUDIO_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
]);
const BASE64 = /^[A-Za-z0-9+/]+=*$/;

/** True for links the browser may open: http(s) URLs and same-origin paths. */
export function isSafeHref(href: string): boolean {
  // Browsers strip tabs/newlines and treat `\` as `/`, turning a path into another origin.
  if (/[\\\t\n\r]/.test(href)) return false;
  if (href.startsWith('/') && !href.startsWith('//')) return true;
  try {
    const { protocol } = new URL(href);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/** The destination host of an absolute browser link, else null. */
export function linkHost(href: string): string | null {
  // Parsed the same way as isSafeHref, so leading whitespace cannot hide the host.
  try {
    const url = new URL(href);
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.host
      : null;
  } catch {
    return null;
  }
}

/** A label the host supplied for this exact key, ignoring inherited properties. */
function ownLabel(
  labels: Record<string, string> | undefined,
  key: string
): string | undefined {
  return labels && Object.prototype.hasOwnProperty.call(labels, key)
    ? labels[key]
    : undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** JSON text, or null for values JSON cannot represent (BigInt, cycles). */
export function safeStringify(value: unknown, indent?: number): string | null {
  try {
    return JSON.stringify(value, null, indent) ?? String(value);
  } catch {
    return null;
  }
}

function cellText(value: unknown): string {
  const text =
    typeof value === 'string' ? value : (safeStringify(value) ?? '…');
  return text.length > MAX_CELL_CHARS
    ? `${text.slice(0, MAX_CELL_CHARS)}…`
    : text;
}

/** Every link a result carries, in display order. */
export function resultLinks(
  result: ToolCallResult | undefined
): MCPResourceLink[] {
  if (!result) return [];
  return [
    ...(result.link ? [result.link] : []),
    ...(result.links ?? []),
    ...(result.resources ?? []).map((resource) => ({
      href: resource.uri || '',
      label: resource.name,
      type: resource.type as MCPResourceLink['type'],
    })),
  ];
}

/** True when a result has anything beyond its text to render. */
export function hasRichResult(result: ToolCallResult | undefined): boolean {
  return Boolean(
    result &&
    (shownStructured(result) !== undefined ||
      result.truncated ||
      result.media?.length ||
      result.embedded?.length ||
      result.unsupported?.length)
  );
}

function StructuredFields({
  value,
  fieldLabels,
  labels,
}: {
  value: unknown;
  fieldLabels?: Record<string, string>;
  labels: ToolCallResultLabels;
}) {
  if (isPlainObject(value)) {
    const entries = Object.entries(value);
    const shown = entries.slice(0, MAX_FIELDS);
    return (
      <div data-slot="ai-tool-result-fields">
        <h4 className="mb-1 text-xs font-medium text-neutral-600 dark:text-neutral-400">
          {labels.fields}
        </h4>
        <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">
          {shown.map(([key, field]) => (
            <React.Fragment key={key}>
              <dt className="font-medium break-words text-neutral-600 dark:text-neutral-400">
                {ownLabel(fieldLabels, key) ?? key}
              </dt>
              <dd className="break-words">
                <bdi dir="auto">{cellText(field)}</bdi>
              </dd>
            </React.Fragment>
          ))}
        </dl>
        {entries.length > shown.length && (
          <p className="mt-1 text-xs text-neutral-500">
            {labels.truncated(shown.length, entries.length)}
          </p>
        )}
      </div>
    );
  }

  if (Array.isArray(value) && value.length > 0 && value.every(isPlainObject)) {
    const rows = value.slice(0, MAX_ROWS) as Record<string, unknown>[];
    const allColumns = Array.from(new Set(rows.flatMap(Object.keys)));
    const columns = allColumns.slice(0, MAX_COLUMNS);
    return (
      <div
        data-slot="ai-tool-result-table"
        className="w-fit max-w-full overflow-x-auto rounded border border-neutral-200 dark:border-neutral-700"
      >
        <table className="text-start text-xs">
          <thead className="bg-neutral-50 dark:bg-neutral-800">
            <tr className="border-b border-neutral-200 dark:border-neutral-700">
              {columns.map((column) => (
                <th
                  key={column}
                  scope="col"
                  className="px-2 py-1 text-start font-semibold whitespace-nowrap text-neutral-700 dark:text-neutral-300"
                >
                  {ownLabel(fieldLabels, column) ?? column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {rows.map((row, index) => (
              <tr key={index}>
                {columns.map((column) => (
                  <td
                    key={column}
                    dir="auto"
                    className={cn(
                      'px-2 py-1 align-top',
                      typeof row[column] === 'number' && 'text-end tabular-nums'
                    )}
                  >
                    {row[column] === undefined ? '' : cellText(row[column])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {value.length > rows.length && (
          <p className="mt-1 text-xs text-neutral-500">
            {labels.truncated(rows.length, value.length)}
          </p>
        )}
        {allColumns.length > columns.length && (
          <p className="mt-1 text-xs text-neutral-500">
            {labels.columnsTruncated(columns.length, allColumns.length)}
          </p>
        )}
      </div>
    );
  }

  // Large arrays and strings are previewed in part; the download has the rest.
  const total = Array.isArray(value) ? value.length : undefined;
  const preview =
    Array.isArray(value) && value.length > MAX_FALLBACK_ITEMS
      ? value.slice(0, MAX_FALLBACK_ITEMS)
      : value;
  const fullJson = safeStringify(preview, 2);
  if (fullJson === null) {
    return (
      <p className="text-xs text-neutral-500">{labels.structuredUnavailable}</p>
    );
  }
  const json =
    fullJson.length > MAX_FALLBACK_CHARS
      ? `${fullJson.slice(0, MAX_FALLBACK_CHARS)}…`
      : fullJson;
  return (
    <>
      <pre
        dir="ltr"
        className="max-h-60 overflow-auto rounded bg-neutral-100 p-2 text-xs whitespace-pre-wrap dark:bg-neutral-900"
      >
        {json}
      </pre>
      {total !== undefined && total > MAX_FALLBACK_ITEMS && (
        <p className="mt-1 text-xs text-neutral-500">
          {labels.truncated(MAX_FALLBACK_ITEMS, total)}
        </p>
      )}
    </>
  );
}

/** The complete structured result as a JSON download, beyond the bounded preview. */
function FullResultDownload({
  value,
  labels,
}: {
  value: unknown;
  labels: ToolCallResultLabels;
}) {
  // Serialized only when the user asks, so large results cost nothing to render.
  const download = () => {
    const json = safeStringify(value, 2);
    if (json === null) return;
    const url = URL.createObjectURL(
      new Blob([json], { type: 'application/octet-stream' })
    );
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'result.json';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  return (
    <button
      type="button"
      onClick={download}
      className="text-primary-700 dark:text-primary-300 text-xs underline"
    >
      {labels.downloadFull}
    </button>
  );
}

function MediaPreview({
  media,
  labels,
}: {
  media: ToolCallMedia;
  labels: ToolCallResultLabels;
}) {
  const mimeType = media.mimeType.toLowerCase();
  const valid = BASE64.test(media.data);
  const src = `data:${mimeType};base64,${media.data}`;
  if (valid && media.type === 'image' && IMAGE_TYPES.has(mimeType)) {
    return (
      <img
        src={src}
        alt={media.alt || labels.imageAlt}
        className="max-h-60 max-w-full rounded border border-neutral-200 dark:border-neutral-700"
      />
    );
  }
  if (valid && media.type === 'audio' && AUDIO_TYPES.has(mimeType)) {
    // Tool-returned audio carries no caption track to offer.
    // eslint-disable-next-line jsx-a11y/media-has-caption
    return <audio controls preload="none" src={src} className="max-w-full" />;
  }
  return (
    <p className="text-xs text-neutral-500">
      {labels.mediaUnsupported(media.mimeType)}
    </p>
  );
}

function EmbeddedResource({
  resource,
  labels,
}: {
  resource: ToolCallEmbeddedResource;
  labels: ToolCallResultLabels;
}) {
  const name = resource.uri.split('/').pop() || resource.uri;
  return (
    <div
      data-slot="ai-tool-result-embedded"
      className="overflow-hidden rounded border border-neutral-200 text-xs dark:border-neutral-700"
    >
      <p
        title={resource.uri}
        className="flex items-center gap-2 border-b border-neutral-200 bg-neutral-50 px-2 py-1 dark:border-neutral-700 dark:bg-neutral-800"
      >
        <bdi className="truncate font-medium">{name}</bdi>
        {resource.mimeType && (
          <span className="shrink-0 text-neutral-500">{resource.mimeType}</span>
        )}
      </p>
      {resource.text !== undefined && (
        <pre
          dir="auto"
          className="max-h-40 overflow-auto p-2 whitespace-pre-wrap"
        >
          {resource.text}
        </pre>
      )}
      {resource.blob && BASE64.test(resource.blob) && (
        // Served as an opaque download so the browser never renders it inline.
        <a
          href={`data:application/octet-stream;base64,${resource.blob}`}
          download={name}
          className="text-primary-700 dark:text-primary-300 block p-2 underline"
        >
          {labels.download} <bdi>{name}</bdi>
        </a>
      )}
    </div>
  );
}

export interface ToolCallResultContentProps {
  result: ToolCallResult;
  labels?: ToolCallResultLabels;
}

/**
 * Structured fields, media, embedded resources and unsupported-content notice.
 * Links and the text summary are rendered by the caller.
 */
export function ToolCallResultContent({
  result,
  labels = defaultToolCallResultLabels,
}: ToolCallResultContentProps) {
  return (
    <div data-slot="ai-tool-result-content" className="space-y-2">
      {shownStructured(result) !== undefined && (
        <>
          <StructuredFields
            value={result.structured}
            fieldLabels={result.fieldLabels}
            labels={labels}
          />
          <FullResultDownload value={result.structured} labels={labels} />
        </>
      )}
      {result.media?.map((media, index) => (
        <MediaPreview key={index} media={media} labels={labels} />
      ))}
      {result.embedded?.map((resource, index) => (
        <EmbeddedResource key={index} resource={resource} labels={labels} />
      ))}
      {result.unsupported && result.unsupported.length > 0 && (
        <p
          title={result.unsupported.join(', ')}
          className="text-xs text-neutral-500"
        >
          {labels.unsupportedContent(result.unsupported)}
        </p>
      )}
      {result.truncated && (
        <p
          data-slot="ai-tool-result-incomplete"
          className="text-xs text-amber-700 dark:text-amber-400"
        >
          {labels.incomplete}
        </p>
      )}
    </div>
  );
}
