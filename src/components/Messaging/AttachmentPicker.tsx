import * as React from 'react';
import { Pencil } from 'lucide-react';
import { useMessages } from '../../utils/messages';
import { cn } from '../../utils/cn';
import type { AttachmentType, AttachmentState } from './types';
import { formatFileSize } from '../../utils/fileSize';

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Get file type from MIME type.
 */
function getFileType(mimeType: string): AttachmentType {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (
    mimeType.includes('pdf') ||
    mimeType.includes('document') ||
    mimeType.includes('text')
  ) {
    return 'document';
  }
  return 'file';
}

/**
 * Validate file type and size.
 */
function validateFile(
  file: File,
  acceptedTypes?: string[],
  maxSize?: number
): { valid: boolean; error?: string } {
  if (acceptedTypes && acceptedTypes.length > 0) {
    const isAccepted = acceptedTypes.some((type) => {
      if (type.startsWith('.')) {
        return file.name.toLowerCase().endsWith(type.toLowerCase());
      }
      if (type.endsWith('/*')) {
        return file.type.startsWith(type.replace('/*', '/'));
      }
      return file.type === type;
    });
    if (!isAccepted) {
      return { valid: false, error: 'File type not supported' };
    }
  }

  if (maxSize && file.size > maxSize) {
    return {
      valid: false,
      error: `File too large (max ${formatFileSize(maxSize)})`,
    };
  }

  return { valid: true };
}

/**
 * Generate a unique ID for attachments.
 */
function generateAttachmentId(): string {
  return `attachment-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * MessageComposer's historical attachment validation defaults. Shared so
 * hosts that mount `ChatComposer` (which leaves file types and size
 * unrestricted) can apply the same limits — `MessageThread` does, and
 * `AIChat` does for legacy `composerProps` consumers.
 */
const DEFAULT_ACCEPTED_FILE_TYPES = [
  'image/*',
  'video/*',
  '.pdf',
  '.doc',
  '.docx',
];
const DEFAULT_MAX_FILE_SIZE = 25 * 1024 * 1024;

// ============================================================================
// Attachment Preview Item Component
// ============================================================================

export interface AttachmentPreviewItemProps {
  /** The attachment to preview */
  attachment: {
    id: string;
    file: File;
    previewUrl?: string;
    type: AttachmentType;
    state: AttachmentState;
    progress?: number;
    error?: string;
  };
  /** Called when remove is clicked */
  onRemove: () => void;
  /** Called when retry is clicked */
  onRetry?: () => void;
  /** Opens image annotation when supplied. */
  onEdit?: () => void;
  /** Accessible image-edit action name. */
  editLabel?: string;
  /** Allows resizing the image preview without modifying its file. */
  resizable?: boolean;
  /** Disables the remove/retry actions. */
  disabled?: boolean;
  /** Accessible name of the progress bar while uploading. @default `Uploading ${file.name}` */
  progressLabel?: string;
  /** Shown instead of the percent once progress reaches 100 while still uploading (the host finishing). */
  processingLabel?: string;
  /** The retry button's text. @default 'Retry' */
  retryLabel?: string;
  /** The remove button's accessible name. @default `Remove ${file.name}` */
  removeLabel?: string;
  className?: string;
}

/**
 * Preview item for a pending attachment.
 */
function AttachmentPreviewItem({
  attachment,
  onRemove,
  onRetry,
  onEdit,
  editLabel,
  resizable = false,
  disabled = false,
  progressLabel,
  processingLabel,
  retryLabel = 'Retry',
  removeLabel,
  className,
}: AttachmentPreviewItemProps) {
  const { file, previewUrl, type, state, progress } = attachment;
  const processing =
    processingLabel !== undefined && progress !== undefined && progress >= 100;
  const isImage = type === 'image';
  const isVideo = type === 'video';
  const isUploading = state === 'uploading';
  const isFailed = state === 'failed';
  const m = useMessages();
  const frameRef = React.useRef<HTMLDivElement>(null);
  const [imageRatio, setImageRatio] = React.useState(1);
  const [previewWidth, setPreviewWidth] = React.useState(160);
  const resizeDrag = React.useRef<{
    x: number;
    width: number;
    rtl: boolean;
    start: boolean;
  } | null>(null);
  const canResize = resizable && isImage && !!previewUrl;
  const resizePreview = (width: number) => {
    const parent = frameRef.current?.parentElement;
    const style = parent ? getComputedStyle(parent) : undefined;
    const available = parent
      ? Math.max(
          0,
          parent.clientWidth -
            (parseFloat(style!.paddingInlineStart) || 0) -
            (parseFloat(style!.paddingInlineEnd) || 0)
        )
      : 160;
    setPreviewWidth(
      Math.max(Math.min(64, available), Math.min(width, available))
    );
  };

  return (
    // The remove button sits over the corner, outside the clipped frame.
    <div
      data-slot="attachment-preview"
      ref={frameRef}
      className={cn('group relative', canResize && 'max-w-full', className)}
      style={
        canResize ? { width: previewWidth, alignSelf: 'flex-start' } : undefined
      }
    >
      <div
        className={cn(
          'relative overflow-hidden rounded-lg',
          'bg-neutral-100 dark:bg-neutral-800',
          'border border-neutral-200 dark:border-neutral-700',
          isFailed && 'border-red-500'
        )}
      >
        {/* Image/Video preview */}
        {(isImage || isVideo) && previewUrl ? (
          <div
            className={cn(
              'relative',
              canResize ? 'max-h-[min(16rem,35dvh)] w-full' : 'h-20 w-20'
            )}
            style={canResize ? { aspectRatio: imageRatio } : undefined}
          >
            {isVideo ? (
              <video
                src={previewUrl}
                aria-label={file.name}
                muted
                playsInline
                preload="metadata"
                className={cn(
                  'h-full w-full object-cover',
                  (isUploading || isFailed) && 'opacity-50'
                )}
              />
            ) : (
              <img
                src={previewUrl}
                alt={file.name}
                onLoad={(event) => {
                  const image = event.currentTarget;
                  if (image.naturalWidth && image.naturalHeight)
                    setImageRatio(image.naturalWidth / image.naturalHeight);
                }}
                className={cn(
                  'h-full w-full',
                  canResize ? 'object-contain' : 'object-cover',
                  (isUploading || isFailed) && 'opacity-50'
                )}
              />
            )}
            {/* The play mark, only at rest: the upload's spinner takes its place. */}
            {isVideo && !isUploading && !isFailed && (
              <div className="absolute inset-0 flex items-center justify-center">
                <svg
                  aria-hidden="true"
                  className="h-6 w-6 text-white drop-shadow"
                  fill="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path d="M8 5v14l11-7z" />
                </svg>
              </div>
            )}
          </div>
        ) : (
          /* File preview */
          <div className="flex h-20 w-20 flex-col items-center justify-center p-2">
            <svg
              aria-hidden="true"
              className="h-8 w-8 text-neutral-500"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
            <span className="mt-1 max-w-full truncate px-1 text-xs text-neutral-600 dark:text-neutral-400">
              {file.name.split('.').pop()?.toUpperCase()}
            </span>
          </div>
        )}

        {/* Upload progress overlay */}
        {isUploading && progress !== undefined && (
          <div
            role="progressbar"
            aria-label={progressLabel ?? `Uploading ${file.name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            aria-valuetext={processing ? processingLabel : `${progress}%`}
            className="absolute inset-0 bg-black/50 text-white"
          >
            {/* Centred on the tile, as the play mark is; the label sits below it. */}
            <svg
              aria-hidden="true"
              className="absolute inset-0 m-auto h-6 w-6 animate-spin"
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
            <span className="absolute inset-x-0 top-1/2 mt-4 truncate px-0.5 text-center text-[11px] leading-tight">
              {processing ? processingLabel : `${progress}%`}
            </span>
          </div>
        )}

        {/* Error overlay */}
        {isFailed && (
          // Why it failed: on hover, and read out with the tile.
          <div
            className="absolute inset-0 flex items-center justify-center bg-black/50"
            title={attachment.error}
          >
            {attachment.error && (
              <span className="sr-only">{`${file.name}: ${attachment.error}`}</span>
            )}
            <div className="text-center">
              <svg
                aria-hidden="true"
                className="mx-auto h-6 w-6 text-red-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  disabled={disabled}
                  aria-label={`${retryLabel} ${file.name}`}
                  className="mt-1 text-xs text-white underline hover:no-underline disabled:no-underline disabled:opacity-50"
                >
                  {retryLabel}
                </button>
              )}
            </div>
          </div>
        )}

        {/* File name tooltip on hover */}
        <div
          className={cn(
            'absolute start-0 end-0 bottom-0',
            'bg-black/70 px-1 py-0.5',
            'opacity-0 group-hover:opacity-100',
            'transition-opacity'
          )}
        >
          <p className="truncate text-xs text-white">{file.name}</p>
        </div>
      </div>

      {isImage && previewUrl && onEdit && (
        <button
          type="button"
          onClick={onEdit}
          disabled={disabled}
          aria-label={editLabel ?? `Edit ${file.name}`}
          style={canResize ? { top: 12, insetInlineEnd: 12 } : undefined}
          className={cn(
            'absolute end-1 top-1 flex h-7 w-7 items-center justify-center rounded-lg border shadow-sm',
            'border-neutral-200 bg-white/90 text-neutral-700 hover:bg-white',
            'dark:border-neutral-600 dark:bg-neutral-800/90 dark:text-neutral-200 dark:hover:bg-neutral-800',
            'focus-visible:ring-primary-500 focus-visible:ring-2 focus-visible:outline-none'
          )}
        >
          <Pencil aria-hidden="true" className="h-4 w-4" />
        </button>
      )}

      {canResize &&
        (['top-start', 'top-end', 'bottom-start', 'bottom-end'] as const).map(
          (corner) => (
            <button
              key={corner}
              type="button"
              data-slot="attachment-resize-handle"
              aria-label={m('Resize image preview {name} ({corner})', {
                name: file.name,
                corner: m(corner),
              })}
              title={m(
                'Drag to resize, or use arrow keys. Home sets the smallest size and End fits the available width.'
              )}
              disabled={disabled}
              className={cn(
                'focus-visible:ring-primary-500 absolute z-10 flex h-5 w-5 touch-none items-center justify-center focus-visible:ring-2 focus-visible:outline-none',
                corner === 'top-start' || corner === 'bottom-end'
                  ? 'cursor-nwse-resize rtl:cursor-nesw-resize'
                  : 'cursor-nesw-resize rtl:cursor-nwse-resize'
              )}
              style={{
                [corner.startsWith('top') ? 'top' : 'bottom']: 0,
                [corner.endsWith('start')
                  ? 'insetInlineStart'
                  : 'insetInlineEnd']: 0,
              }}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.stopPropagation();
                event.currentTarget.focus();
                event.currentTarget.setPointerCapture(event.pointerId);
                resizeDrag.current = {
                  x: event.clientX,
                  width:
                    frameRef.current?.getBoundingClientRect().width ??
                    previewWidth,
                  rtl:
                    getComputedStyle(event.currentTarget).direction === 'rtl',
                  start: corner.endsWith('start'),
                };
              }}
              onPointerMove={(event) => {
                const drag = resizeDrag.current;
                if (!drag || disabled) return;
                resizePreview(
                  drag.width +
                    (event.clientX - drag.x) *
                      (drag.rtl ? -1 : 1) *
                      (drag.start ? -1 : 1)
                );
              }}
              onPointerUp={() => {
                resizeDrag.current = null;
              }}
              onPointerCancel={() => {
                resizeDrag.current = null;
              }}
              onLostPointerCapture={() => {
                resizeDrag.current = null;
              }}
              onKeyDown={(event) => {
                const rtl =
                  getComputedStyle(event.currentTarget).direction === 'rtl';
                const grow = rtl ? 'ArrowLeft' : 'ArrowRight';
                const shrink = rtl ? 'ArrowRight' : 'ArrowLeft';
                if (
                  ![
                    grow,
                    shrink,
                    'ArrowUp',
                    'ArrowDown',
                    'Home',
                    'End',
                  ].includes(event.key)
                )
                  return;
                event.preventDefault();
                event.stopPropagation();
                resizePreview(
                  event.key === 'Home'
                    ? 64
                    : event.key === 'End'
                      ? Infinity
                      : previewWidth +
                        ([grow, 'ArrowDown'].includes(event.key) ? 16 : -16)
                );
              }}
            >
              <span
                aria-hidden="true"
                className="bg-primary-500 h-2 w-2 rounded-full border border-white"
              />
            </button>
          )
        )}

      {canResize && (
        <div
          className="absolute flex gap-1"
          style={{ bottom: 24, insetInlineStart: 4 }}
        >
          {([-16, 16] as const).map((change) => (
            <button
              key={change}
              type="button"
              aria-label={m(
                change < 0
                  ? 'Make preview smaller {name}'
                  : 'Make preview larger {name}',
                { name: file.name }
              )}
              disabled={disabled}
              title={m(change < 0 ? 'Smaller' : 'Larger')}
              className="focus-visible:ring-primary-500 flex h-6 w-6 items-center justify-center rounded bg-white text-xs text-neutral-900 shadow-sm focus-visible:ring-2 focus-visible:outline-none"
              onClick={() => resizePreview(previewWidth + change)}
            >
              <span aria-hidden="true">{change < 0 ? '−' : '+'}</span>
            </button>
          ))}
        </div>
      )}

      {/* Remove button */}
      <button
        type="button"
        onClick={onRemove}
        disabled={disabled}
        style={canResize ? { insetInlineStart: '50%', top: -10 } : undefined}
        className={cn(
          'absolute z-10',
          canResize ? '-top-3' : '-top-1.5',
          !canResize &&
            (isImage && previewUrl && onEdit ? '-start-1.5' : '-end-1.5'),
          'rounded-full p-1',
          'bg-neutral-900 text-white',
          // Shown on hover or focus, and always where there's no hover (touch).
          'opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100',
          'focus:ring-primary-500 focus:opacity-100 focus:ring-2 focus:outline-none',
          'transition-opacity',
          'disabled:cursor-not-allowed disabled:group-hover:opacity-0'
        )}
        aria-label={removeLabel ?? `Remove ${file.name}`}
      >
        <svg
          aria-hidden="true"
          className="h-3 w-3"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M6 18L18 6M6 6l12 12"
          />
        </svg>
      </button>
    </div>
  );
}

AttachmentPreviewItem.displayName = 'AttachmentPreviewItem';

// ============================================================================
// Attachment Picker Component
// ============================================================================

export interface AttachmentPickerProps {
  /** Called when files are selected */
  onFilesSelected: (files: File[]) => void;
  /** Accepted file types (MIME types or extensions) */
  acceptedTypes?: string[];
  /** Maximum file size in bytes */
  maxFileSize?: number;
  /** Maximum number of files */
  maxFiles?: number;
  /** Whether multiple files can be selected */
  multiple?: boolean;
  /** Whether the picker is disabled */
  disabled?: boolean;
  /** Called when an error occurs */
  onError?: (error: string) => void;
  className?: string;
  children?: React.ReactNode;
}

/**
 * A button/trigger component for selecting attachments.
 */
const AttachmentPicker = React.forwardRef<
  HTMLInputElement,
  AttachmentPickerProps
>(
  (
    {
      onFilesSelected,
      acceptedTypes = DEFAULT_ACCEPTED_FILE_TYPES,
      maxFileSize = DEFAULT_MAX_FILE_SIZE,
      maxFiles = 10,
      multiple = true,
      disabled = false,
      onError,
      className,
      children,
    },
    ref
  ) => {
    const inputRef = React.useRef<HTMLInputElement>(null);

    // Combine refs
    React.useImperativeHandle(ref, () => inputRef.current!);

    const handleClick = () => {
      inputRef.current?.click();
    };

    const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files || []);
      if (files.length === 0) return;

      // Validate files
      const validFiles: File[] = [];
      for (const file of files.slice(0, maxFiles)) {
        const validation = validateFile(file, acceptedTypes, maxFileSize);
        if (validation.valid) {
          validFiles.push(file);
        } else if (onError) {
          onError(`${file.name}: ${validation.error}`);
        }
      }

      if (files.length > maxFiles && onError) {
        onError(`Maximum ${maxFiles} files allowed`);
      }

      if (validFiles.length > 0) {
        onFilesSelected(validFiles);
      }

      // Reset input
      event.target.value = '';
    };

    return (
      <>
        <input
          ref={inputRef}
          type="file"
          accept={acceptedTypes.join(',')}
          multiple={multiple}
          onChange={handleChange}
          disabled={disabled}
          className="sr-only"
          aria-label="Select files to attach"
        />
        <button
          type="button"
          onClick={handleClick}
          disabled={disabled}
          data-slot="attachment-picker-button"
          className={cn(
            'inline-flex items-center justify-center',
            'rounded-full p-2',
            'text-neutral-500 hover:text-neutral-700',
            'dark:text-neutral-400 dark:hover:text-neutral-200',
            'hover:bg-neutral-100 dark:hover:bg-neutral-800',
            'focus:ring-primary-500 focus:ring-2 focus:outline-none',
            'disabled:cursor-not-allowed disabled:opacity-50',
            'transition-colors',
            className
          )}
          aria-label="Attach files"
        >
          {children || (
            <svg
              aria-hidden="true"
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13"
              />
            </svg>
          )}
        </button>
      </>
    );
  }
);

AttachmentPicker.displayName = 'AttachmentPicker';

// ============================================================================
// Drag Drop Zone Component
// ============================================================================

export interface DragDropZoneProps {
  /** Called when files are dropped */
  onFilesDropped: (files: File[]) => void;
  /** Accepted file types */
  acceptedTypes?: string[];
  /** Maximum file size */
  maxFileSize?: number;
  /** Maximum number of files */
  maxFiles?: number;
  /** Whether the zone is disabled */
  disabled?: boolean;
  /** Called when an error occurs */
  onError?: (error: string) => void;
  /** Overlay text shown while dragging files over the zone. @default 'Drop files here' */
  overlayLabel?: string;
  /** Children to render inside the zone */
  children: React.ReactNode;
  className?: string;
}

/**
 * A wrapper component that accepts drag-and-drop files.
 */
function DragDropZone({
  onFilesDropped,
  acceptedTypes,
  maxFileSize,
  maxFiles = 10,
  disabled = false,
  onError,
  overlayLabel = 'Drop files here',
  children,
  className,
}: DragDropZoneProps) {
  const [isDragging, setIsDragging] = React.useState(false);
  const dragCounterRef = React.useRef(0);

  const handleDragEnter = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (disabled) return;

    dragCounterRef.current++;
    if (event.dataTransfer.items && event.dataTransfer.items.length > 0) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (disabled) return;

    dragCounterRef.current--;
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (disabled) return;

    setIsDragging(false);
    dragCounterRef.current = 0;

    const files = Array.from(event.dataTransfer.files);
    if (files.length === 0) return;

    // Validate files
    const validFiles: File[] = [];
    for (const file of files.slice(0, maxFiles)) {
      const validation = validateFile(file, acceptedTypes, maxFileSize);
      if (validation.valid) {
        validFiles.push(file);
      } else if (onError) {
        onError(`${file.name}: ${validation.error}`);
      }
    }

    if (files.length > maxFiles && onError) {
      onError(`Maximum ${maxFiles} files allowed`);
    }

    if (validFiles.length > 0) {
      onFilesDropped(validFiles);
    }
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className={cn('relative', className)}
    >
      {children}

      {/* Drag overlay */}
      {isDragging && (
        <div
          className={cn(
            'absolute inset-0 z-50',
            'flex items-center justify-center',
            'bg-primary-50/90 dark:bg-primary-900/90',
            'border-primary-500 border-2 border-dashed',
            'rounded-2xl'
          )}
        >
          {/* A row, not a stack: the zone can be a one-line composer pill. */}
          <div className="flex min-w-0 items-center gap-2 px-3">
            <svg
              aria-hidden="true"
              className="text-primary-800 h-6 w-6 shrink-0"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
              />
            </svg>
            <p className="text-primary-700 dark:text-primary-300 min-w-0 truncate text-sm font-medium">
              {overlayLabel}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

DragDropZone.displayName = 'DragDropZone';

// ============================================================================
// Camera Button Component (Mobile)
// ============================================================================

export interface CameraButtonProps {
  /** Called when a photo is captured */
  onCapture: (file: File) => void;
  /** Whether to use front camera */
  useFrontCamera?: boolean;
  /** Whether the button is disabled */
  disabled?: boolean;
  className?: string;
}

/**
 * Button to capture photos from camera (mobile).
 */
function CameraButton({
  onCapture,
  useFrontCamera = false,
  disabled = false,
  className,
}: CameraButtonProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);

  const handleClick = () => {
    inputRef.current?.click();
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onCapture(file);
    }
    event.target.value = '';
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture={useFrontCamera ? 'user' : 'environment'}
        onChange={handleChange}
        disabled={disabled}
        className="sr-only"
        aria-label="Take a photo"
      />
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled}
        className={cn(
          'inline-flex items-center justify-center',
          'rounded-full p-2',
          'text-neutral-500 hover:text-neutral-700',
          'dark:text-neutral-400 dark:hover:text-neutral-200',
          'hover:bg-neutral-100 dark:hover:bg-neutral-800',
          'focus:ring-primary-500 focus:ring-2 focus:outline-none',
          'disabled:cursor-not-allowed disabled:opacity-50',
          'transition-colors',
          className
        )}
        aria-label="Take a photo"
      >
        <svg
          aria-hidden="true"
          className="h-5 w-5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"
          />
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"
          />
        </svg>
      </button>
    </>
  );
}

CameraButton.displayName = 'CameraButton';

export {
  AttachmentPicker,
  AttachmentPreviewItem,
  DragDropZone,
  CameraButton,
  DEFAULT_ACCEPTED_FILE_TYPES,
  DEFAULT_MAX_FILE_SIZE,
  getFileType,
  formatFileSize,
  validateFile,
  generateAttachmentId,
};
