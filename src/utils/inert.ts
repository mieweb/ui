/**
 * Reference-counted `inert` claims, shared by components that make the rest
 * of a page or container unreachable (DockablePanel, SidePanel). Overlapping
 * claimants may inert the same element, and it must stay inert until the
 * *last* one lets go. Internal: not exported from the package.
 */
const inertClaims = new WeakMap<Element, number>();

/**
 * False for an element made inert by something other than these helpers:
 * that inert is not ours to count or to remove.
 */
export function canClaimInert(element: Element): boolean {
  return inertClaims.has(element) || !element.hasAttribute('inert');
}

export function claimInert(element: Element): void {
  const claims = inertClaims.get(element) ?? 0;
  if (claims === 0) element.setAttribute('inert', '');
  inertClaims.set(element, claims + 1);
}

export function releaseInert(element: Element): void {
  const claims = inertClaims.get(element) ?? 0;
  if (claims === 0) return;
  if (claims === 1) {
    inertClaims.delete(element);
    element.removeAttribute('inert');
  } else {
    inertClaims.set(element, claims - 1);
  }
}
