import * as React from 'react';
import { ExternalLink } from 'lucide-react';
import type {
  AIRenderTextContent,
  SuperChatLinkPreview,
  SuperChatLinkPreviewMode,
  SuperChatLinkPreviewResolver,
  SuperChatMessage,
} from './types';

interface Destination {
  href: string;
  hostname: string;
}

interface PreviewRequest extends Destination {
  mode: Exclude<SuperChatLinkPreviewMode, 'url'>;
  resolve: SuperChatLinkPreviewResolver;
}

/** Use the renderer's links, avoiding a second, potentially different Markdown parse. */
function firstDestination(bubble: HTMLElement | null): Destination | undefined {
  if (!bubble) return;
  const links = bubble.querySelectorAll(
    '[data-superchat-text] a[data-superchat-link][href]'
  );
  for (const link of links) {
    // Reading .href would turn relative application links into absolute URLs.
    const href = link.getAttribute('href');
    if (!href || !/^https?:\/\//i.test(href)) continue;
    if (
      link.closest(
        'pre, code, [hidden], [aria-hidden="true"], [data-slot="reference-chip"]'
      )
    )
      continue;
    try {
      const { hostname, username, password } = new URL(href);
      if (!username && !password) return { href, hostname };
    } catch {
      // Malformed link. A later link may still be eligible.
    }
  }
}

interface MessageLinkPreviewProps {
  bubbleRef: React.RefObject<HTMLElement | null>;
  message: SuperChatMessage;
  renderText: AIRenderTextContent;
  resolve: SuperChatLinkPreviewResolver;
}

/** A sibling of the copied, editable bubble, scoped to one mounted message. */
export function MessageLinkPreview({
  bubbleRef,
  message,
  renderText,
  resolve,
}: MessageLinkPreviewProps) {
  const messageId = message.id;
  const mode = message.linkPreviewMode === 'image' ? 'image' : 'text';
  const [request, setRequest] = React.useState<PreviewRequest>();
  const [result, setResult] = React.useState<{
    request: PreviewRequest;
    preview: Omit<SuperChatLinkPreview, 'image'>;
    imageSrc?: string;
  }>();

  // Check the committed text before paint. Edits and renderer changes can
  // replace a link without changing the message id. Unchanged links keep
  // their in-flight request, even if the host recreates the message object.
  // Pair the URL and resolver here so a new resolver never sees an old URL.
  React.useLayoutEffect(() => {
    const next = firstDestination(bubbleRef.current);
    setRequest((current) => {
      if (!next) return undefined;
      if (
        current?.href === next.href &&
        current.resolve === resolve &&
        current.mode === mode
      )
        return current;
      return { ...next, resolve, mode };
    });
  }, [bubbleRef, message, mode, renderText, resolve]);

  React.useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const { signal } = controller;
    let imageSrc: string | undefined;
    async function load(link: PreviewRequest) {
      try {
        const preview = await link.resolve(link.href, {
          messageId,
          signal,
          mode: link.mode,
        });
        if (signal.aborted || !preview?.title.trim()) return;
        const { image, ...metadata } = preview;
        // Only the host fetches thumbnails. A web page cannot supply an img src.
        if (
          link.mode === 'image' &&
          image instanceof Blob &&
          image.size &&
          /^image\/(png|jpeg|webp|gif|avif)$/i.test(image.type)
        ) {
          try {
            imageSrc = URL.createObjectURL(image);
          } catch {
            // Text remains useful in environments without object URLs.
          }
        }
        setResult({ request: link, preview: metadata, imageSrc });
      } catch {
        // A rejected or cancelled preview leaves the original link intact.
      }
    }
    void load(request);
    return () => {
      controller.abort();
      if (imageSrc) URL.revokeObjectURL(imageSrc);
    };
  }, [request, messageId]);

  if (!request || result?.request !== request) return null;
  const { title, description, siteName } = result.preview;
  return (
    <a
      data-slot="superchat-link-preview"
      href={request.href}
      target="_blank"
      rel="noopener noreferrer"
      className="border-border bg-background text-foreground hover:bg-muted focus-visible:ring-ring flex w-80 max-w-[85%] flex-col gap-1 rounded-xl border px-3 py-2 text-start [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:outline-none"
    >
      {result.imageSrc && (
        <img
          data-slot="superchat-link-preview-image"
          className="bg-muted aspect-video w-full rounded-lg object-contain"
          src={result.imageSrc}
          alt={result.preview.imageAlt ?? ''}
          onError={() =>
            setResult((current) =>
              current === result ? { ...current, imageSrc: undefined } : current
            )
          }
        />
      )}
      <span className="text-muted-foreground flex items-start gap-2 text-xs">
        <bdi
          dir="ltr"
          className="text-primary-800 dark:text-primary-200 font-medium"
        >
          {request.hostname}
        </bdi>
        {siteName && <bdi className="min-w-0 truncate">{siteName}</bdi>}
        <ExternalLink
          aria-hidden="true"
          className="ms-auto size-3.5 shrink-0"
        />
      </span>
      <span dir="auto" className="line-clamp-2 text-sm font-semibold">
        {title}
      </span>
      {description && (
        <span dir="auto" className="text-muted-foreground line-clamp-2 text-xs">
          {description}
        </span>
      )}
    </a>
  );
}
