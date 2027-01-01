/** How long (ms) after a letter the next one still adds to the search. */
const TYPE_AHEAD_WINDOW = 500;

export const MENU_ITEM = '[role^="menuitem"]';

/** The items of `menu` that can take focus, leaving out its submenus' items. */
export function menuItemsIn(
  menu: Element | null | undefined
): HTMLButtonElement[] {
  return Array.from(
    menu?.querySelectorAll<HTMLButtonElement>(MENU_ITEM) ?? []
  ).filter(
    (item) =>
      !item.matches(':disabled') &&
      item.closest('[role="menu"]') === menu &&
      // Hidden by CSS, such as an item shown only on small screens.
      (item.checkVisibility?.({ visibilityProperty: true }) ?? true)
  );
}

/** The letters typed so far, kept by the caller between key presses. */
export interface TypeAhead {
  text: string;
  at: number;
  /** The menu they were typed in: a submenu starts a new search. */
  menu?: Element | null;
}

/**
 * The item a key pressed on `active` goes to, or `undefined` when the key
 * isn't one that moves between items. Arrow keys wrap. Letters go to the next
 * item that starts with them; the same letter again goes to the one after.
 */
export function menuItemForKey(
  key: string,
  active: HTMLElement,
  typeAhead: TypeAhead
): HTMLElement | undefined {
  const menu = active.closest('[role="menu"]');
  const items = menuItemsIn(menu);
  const index = items.findIndex((item) => item === active);
  if (index === -1) return undefined;
  if (key === 'ArrowDown') return items[(index + 1) % items.length];
  if (key === 'ArrowUp') return items.at(index - 1);
  if (key === 'Home') return items[0];
  if (key === 'End') return items.at(-1);
  // Space presses the item.
  if (key.length !== 1 || key === ' ') return undefined;

  const now = Date.now();
  const continues =
    menu === typeAhead.menu && now - typeAhead.at < TYPE_AHEAD_WINDOW;
  const text = continues ? typeAhead.text + key : key;
  Object.assign(typeAhead, { text, at: now, menu });
  const repeated = Array.from(text).every((letter) => letter === key);
  const query = repeated ? key : text;
  // A longer search can stay on the item it's already on.
  const from = repeated ? index + 1 : index;
  return [...items.slice(from), ...items.slice(0, from)].find(
    (item) =>
      (item.textContent ?? '')
        .trim()
        .slice(0, query.length)
        .localeCompare(query, undefined, { sensitivity: 'base' }) === 0
  );
}
