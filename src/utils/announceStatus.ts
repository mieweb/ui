const REGION_SLOT = 'status-announcer';

/** Time for assistive technology to notice a new region before it changes. */
const ANNOUNCE_DELAY_MS = 100;

/** The visually hidden live region directly inside `root`, created on demand. */
function getRegion(root: Element): Element {
  const existing = root.querySelector(`:scope > [data-slot="${REGION_SLOT}"]`);
  if (existing) return existing;
  const region = document.createElement('div');
  region.dataset.slot = REGION_SLOT;
  region.className = 'sr-only';
  region.setAttribute('aria-live', 'polite');
  root.append(region);
  return region;
}

/**
 * Politely announces `message` on behalf of `source`, for a component that
 * can't render its own live region: one inside a busy button can be silenced
 * by `aria-busy`, and a sibling would disturb the consumer's layout.
 *
 * The shared region lives in the modal that contains `source`, since screen
 * readers can ignore the page behind an open modal, or else in the body. Each
 * message gets its own element, so overlapping ones don't replace each other.
 *
 * Browser only. Returns a function that withdraws the message.
 */
export function announceStatus(message: string, source: Element): () => void {
  const region = getRegion(
    source.closest('[aria-modal="true"], dialog[open]') ?? document.body
  );
  const entry = document.createElement('div');
  entry.textContent = message;
  const timer = setTimeout(() => region.append(entry), ANNOUNCE_DELAY_MS);

  return () => {
    clearTimeout(timer);
    entry.remove();
  };
}
