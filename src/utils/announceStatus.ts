const REGION_SLOT = 'status-announcer';

/** Time for assistive technology to notice a new region before it changes. */
const ANNOUNCE_DELAY_MS = 100;

const LIVE_REGION =
  '[aria-live="polite"], [aria-live="assertive"], [role="status"], [role="alert"], [role="log"]';

const pending = new WeakMap<Element, ReturnType<typeof setTimeout>>();

/** The visually hidden live region directly inside `root`, created on demand. */
function getRegion(root: Element): Element {
  const existing = root.querySelector(`:scope > [data-slot="${REGION_SLOT}"]`);
  if (existing) return existing;
  const region = document.createElement('div');
  region.dataset.slot = REGION_SLOT;
  region.className = 'sr-only';
  region.setAttribute('aria-live', 'polite');
  region.setAttribute('aria-atomic', 'true');
  root.append(region);
  return region;
}

/**
 * Politely announces `message` on behalf of `source`, for a component that
 * can't render its own live region: one inside a button isn't reliably
 * exposed, and a sibling would disturb the consumer's layout.
 *
 * The shared region lives in the modal that contains `source`, since screen
 * readers can ignore the page behind an open modal, or else in the body.
 * Nothing is announced when `source` already sits in a live region.
 *
 * Browser only. Returns a function that withdraws the message.
 */
export function announceStatus(message: string, source: Element): () => void {
  if (source.closest(LIVE_REGION)) return () => {};

  const region = getRegion(
    source.closest('[aria-modal="true"], dialog[open]') ?? document.body
  );
  // Clearing first makes a repeated message a change, so it is read again.
  region.textContent = '';
  clearTimeout(pending.get(region));
  const timer = setTimeout(() => {
    region.textContent = message;
  }, ANNOUNCE_DELAY_MS);
  pending.set(region, timer);

  return () => {
    // Another component may have announced something since.
    if (pending.get(region) !== timer) return;
    clearTimeout(timer);
    region.textContent = '';
  };
}
