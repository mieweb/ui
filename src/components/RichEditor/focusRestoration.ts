// Weak keys keep dismissed editors from retaining detached DOM trees.
const dismissalVersions = new WeakMap<HTMLElement, number>();

export function focusDismissalVersion(input: HTMLElement): number {
  return dismissalVersions.get(input) ?? 0;
}

/** An intentional dismissal must also cancel pending document-load refocus. */
export function dismissEditorFocus(input: HTMLElement): void {
  dismissalVersions.set(input, focusDismissalVersion(input) + 1);
  input.blur();
}
