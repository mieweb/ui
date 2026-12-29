/**
 * Code that runs inside the story's page. Playwright serializes
 * `installPageHelpers` and evaluates it there, so it can't use imports or
 * anything declared outside the function.
 */

export interface ControlInfo {
  /** The control's `data-slot`, or its role or tag after the nearest slot. */
  control: string;
  /**
   * The slot belongs to one component (`select-trigger`), not to a building
   * block that any component may use (`button`, `dropdown-trigger`).
   */
  isOwnSlot: boolean;
  /** What a person would call it, for messages. */
  label: string;
  /** The label without the data in it: "File actions for …", "Page #". */
  stableLabel: string;
}

export type TabStop =
  /** Focus reached the marker after the story: the walk is complete. */
  | { at: 'end' }
  /** Nothing has focus, or nothing had it when Tab was pressed. */
  | { at: 'page' }
  | ({
      at: 'control';
      /** Same element as the last stop. */
      repeated: boolean;
      /** Reached earlier in this walk, with other stops in between. */
      revisited: boolean;
      /** Inside an open modal, where Tab is meant to go round. */
      inModal: boolean;
      /** The only control in its modal, so Tab has nowhere else to go. */
      aloneInModal: boolean;
      /** Tab presses that may stay on this element, such as a date's parts. */
      innerStops: number;
      named: boolean;
      focusShown: boolean;
    } & ControlInfo);

export interface PopupState {
  open: boolean;
  closed: boolean;
  /** `editor` is the text editor that the trigger's toolbar belongs to. */
  focus: 'trigger' | 'popup' | 'editor' | 'elsewhere' | 'page';
  hasActiveOption: boolean;
}

export interface PageHelpers {
  startWalk(): void;
  stop(): Promise<TabStop>;
  endWalk(): void;
  triggers(): (ControlInfo & { isListbox: boolean })[];
  /** `unfocusable` is a visible trigger that the keyboard can never reach. */
  focusTrigger(index: number): 'focused' | 'unfocusable' | 'skipped';
  clickTrigger(index: number): void;
  popupState(index: number): PopupState;
  /** Marks the open popup and waits for its opening animation to finish. */
  markPopup(): Promise<boolean>;
  cleanUp(): void;
}

declare global {
  interface Window {
    __keyboardCheck?: PageHelpers;
  }
}

export const POPUP_MARK = 'data-keyboard-check-popup';

export function installPageHelpers(popupMark: string) {
  const MAX_CONTROLS = 300;
  const POPUPS =
    '[role=menu],[role=listbox],[role=dialog],[role=alertdialog],[role=tree],[role=grid],dialog[open]';
  const FOCUSABLE =
    'a[href],button,input,select,textarea,summary,iframe,audio[controls],video[controls],[tabindex],[contenteditable]';
  const TEXT_INPUTS =
    /^(text|search|email|url|tel|password|number|date|time|datetime-local|month|week)$/;

  const root = document.querySelector('#storybook-root') as HTMLElement;
  let start: HTMLElement | null = null;
  let end: HTMLElement | null = null;
  let noTransitions: HTMLStyleElement | null = null;
  let previous: Element | null = null;
  let visited = new Set<Element>();
  let restingLook = new Map<Element, string>();
  let lostBeforeTab = false;
  let triggerElements: HTMLElement[] = [];
  let popupsBefore = new Set<Element>();
  let controlsBefore = new Set<Element>();
  let openPopups: Element[] = [];

  const active = () => {
    let element = document.activeElement;
    while (element?.shadowRoot?.activeElement)
      element = element.shadowRoot.activeElement;
    return element;
  };
  const hasFocus = (element: Element | null): element is Element =>
    !!element &&
    element !== document.body &&
    element !== document.documentElement;
  const isVisible = (element: Element) =>
    element.checkVisibility({ opacityProperty: true, visibilityProperty: true });

  /** Can take focus, even if it's transparent until it does. */
  const isReachable = (element: Element) =>
    element.checkVisibility({ visibilityProperty: true });

  const isTextField = (element: Element) =>
    (element instanceof HTMLInputElement && TEXT_INPUTS.test(element.type)) ||
    element instanceof HTMLTextAreaElement ||
    (element as HTMLElement).isContentEditable;

  // --- Naming a control ---------------------------------------------------

  const describe = (element: Element) => {
    const slot = element.getAttribute('data-slot');
    const owner = element.parentElement?.closest('[data-slot]');
    const tag = element.getAttribute('role') ?? element.tagName.toLowerCase();
    const own = slot ?? tag;
    const parent = owner?.getAttribute('data-slot');
    const label = (
      element.getAttribute('aria-label') ||
      // An editor's text is its content, not its name.
      (!(element as HTMLElement).isContentEditable &&
        (element as HTMLElement).innerText) ||
      element.getAttribute('title') ||
      element.getAttribute('placeholder') ||
      element.getAttribute('name') ||
      element.id ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
    return {
      control: slot || !parent ? own : `${parent} > ${own}`,
      isOwnSlot: !!slot?.includes('-') && !slot.startsWith('dropdown-'),
      label,
      stableLabel: label.replace(/\d+/g, '#').replace(/ for .+/, ' for …'),
    };
  };

  const isNamed = (element: Element) => {
    if ((element as HTMLElement).isContentEditable) {
      // Its text is what someone typed, so only an explicit name counts.
      const labels = (element.getAttribute('aria-labelledby') ?? '')
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent);
      return [
        element.getAttribute('aria-label'),
        element.getAttribute('title'),
        ...labels,
      ].some((name) => name?.trim());
    }
    // Cheap answers first. axe works out the real name only when these fail.
    if (
      element.getAttribute('aria-label')?.trim() ||
      (element as HTMLElement).innerText?.trim() ||
      (element as HTMLInputElement).labels?.length
    )
      return true;
    const { overflowX, overflowY } = getComputedStyle(element);
    const scrolls =
      /auto|scroll/.test(overflowX + overflowY) &&
      (element.scrollHeight > element.clientHeight ||
        element.scrollWidth > element.clientWidth);
    if (scrolls && !element.getAttribute('role')) return true;
    const { axe } = window as unknown as {
      axe?: {
        setup(node: Element): void;
        teardown(): void;
        commons: { text: { accessibleText(node: Element): string } };
      };
    };
    if (!axe) return false;
    try {
      axe.setup(document.body);
      return axe.commons.text.accessibleText(element).trim() !== '';
    } finally {
      axe.teardown();
    }
  };

  // --- Seeing focus -------------------------------------------------------

  const clear = (color: string) =>
    color === 'transparent' || /,\s*0\)$|\/\s*0\)$/.test(color);

  const lookOf = (element: Element, pseudo?: '::before' | '::after') => {
    const style = getComputedStyle(element, pseudo);
    if (pseudo && (style.content === 'none' || style.content === 'normal'))
      return '';
    const outline =
      style.outlineStyle === 'none' ||
      style.outlineWidth === '0px' ||
      clear(style.outlineColor)
        ? ''
        : `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`;
    // Tailwind always writes its ring layers; the unused ones have no color or
    // no size, so drop those.
    const shadow = style.boxShadow
      .split(/,(?![^(]*\))/)
      .filter((layer) => {
        const color = /[a-z-]+\([^)]*\)/.exec(layer)?.[0] ?? '';
        const sizes = layer.replace(color, '').match(/-?[\d.]+px/g) ?? [];
        return !clear(color) && sizes.some((size) => parseFloat(size) !== 0);
      })
      .join();
    const borders = (['Top', 'Right', 'Bottom', 'Left'] as const).map((side) =>
      style[`border${side}Style`] === 'none' ||
      style[`border${side}Width`] === '0px' ||
      clear(style[`border${side}Color`])
        ? ''
        : `${style[`border${side}Width`]} ${style[`border${side}Color`]}`
    );
    return [
      outline,
      shadow,
      borders.join(),
      clear(style.backgroundColor) ? '' : style.backgroundColor,
      style.backgroundImage,
      style.color,
      style.textDecorationLine,
      style.opacity,
      style.visibility,
    ].join('|');
  };

  /**
   * How a control and the elements that may draw its focus ring look now: its
   * ancestors (`focus-within`), siblings (`peer-focus-visible`) and contents.
   */
  const lookAround = (element: Element) => {
    const looks = [
      lookOf(element),
      lookOf(element, '::before'),
      lookOf(element, '::after'),
    ];
    let ancestor = element.parentElement;
    for (let i = 0; i < 6 && ancestor && ancestor !== root; i++) {
      looks.push(lookOf(ancestor), lookOf(ancestor, '::after'));
      ancestor = ancestor.parentElement;
    }
    for (const near of [
      ...[...(element.parentElement?.children ?? [])].slice(0, 12),
      ...[...element.querySelectorAll('*')].slice(0, 12),
      ...((element as HTMLInputElement).labels ?? []),
    ])
      if (near !== element) looks.push(lookOf(near));
    return looks.join('\n');
  };

  const isFocusShown = (element: Element) => {
    // The text cursor shows focus in a text field.
    if (isTextField(element) || element.tagName === 'IFRAME') return true;
    const resting = restingLook.get(element);
    // Added during the walk, so there's nothing to compare it with.
    if (resting === undefined) return true;
    return resting !== lookAround(element);
  };

  // --- Walking with Tab ---------------------------------------------------

  const openModal = (element: Element | null) =>
    element?.closest('[aria-modal=true],dialog:modal') ?? null;

  const isAloneInModal = (element: Element) => {
    const modal = openModal(element);
    return (
      !!modal &&
      ![...modal.querySelectorAll<HTMLElement>(FOCUSABLE)].some(
        (other) =>
          other !== element &&
          other.tabIndex >= 0 &&
          !other.matches(':disabled,[inert] *') &&
          isReachable(other)
      )
    );
  };

  const marker = (name: string) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', name);
    button.style.cssText =
      'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0';
    return button;
  };

  // The browser carries on from where a removed control was, so the next Tab
  // would hide that focus was lost.
  const noteLostFocus = (event: KeyboardEvent) => {
    if (event.key === 'Tab') lostBeforeTab = !!previous && !hasFocus(active());
  };

  const startWalk = () => {
    // A ring that fades in would still look unfocused right after Tab.
    noTransitions = document.createElement('style');
    noTransitions.textContent =
      '*,*::before,*::after{transition:none!important}';
    document.head.append(noTransitions);
    previous = null;
    lostBeforeTab = false;
    visited = new Set();
    window.addEventListener('keydown', noteLostFocus, true);
    const focused = active();
    const inModal = openModal(focused);
    if (!inModal) (focused as HTMLElement | null)?.blur?.();
    restingLook = new Map(
      [...root.querySelectorAll(FOCUSABLE)]
        .slice(0, MAX_CONTROLS)
        .map((element) => [element, lookAround(element)])
    );
    // Still focused inside the modal, so this isn't how it looks at rest.
    if (inModal && focused) restingLook.delete(focused);
    start = marker('Start of story');
    end = marker('End of story');
    root.before(start);
    root.after(end);
    if (!inModal) start.focus();
  };

  const innerStops = (element: Element) => {
    if (element.tagName === 'IFRAME') return Infinity;
    if (/^(AUDIO|VIDEO)$/.test(element.tagName)) return 20;
    if (
      element instanceof HTMLInputElement &&
      /^(date|time|datetime-local|month|week)$/.test(element.type)
    )
      return 10;
    return 1;
  };

  const stop = async (): Promise<TabStop> => {
    // Let the page react to the new focus first.
    await new Promise(requestAnimationFrame);
    if (lostBeforeTab) return { at: 'page' };
    const element = active();
    if (element === end) return { at: 'end' };
    if (!hasFocus(element)) return { at: 'page' };
    const repeated = element === previous;
    const revisited = !repeated && visited.has(element);
    previous = element;
    visited.add(element);
    return {
      at: 'control',
      repeated,
      revisited,
      inModal: !!openModal(element),
      aloneInModal: isAloneInModal(element),
      innerStops: innerStops(element),
      named: isNamed(element),
      focusShown: isFocusShown(element),
      ...describe(element),
    };
  };

  const endWalk = () => {
    window.removeEventListener('keydown', noteLostFocus, true);
    start?.remove();
    end?.remove();
    noTransitions?.remove();
    start = end = noTransitions = null;
    restingLook.clear();
    visited.clear();
  };

  // --- Opening popups -----------------------------------------------------

  const triggers = () => {
    // Many rows can repeat one button, so check the first of each kind: same
    // place, same name.
    const kinds = new Set<string>();
    triggerElements = [
      ...root.querySelectorAll<HTMLElement>(
        '[aria-haspopup]:not([aria-haspopup=false]):not([aria-haspopup=""])'
      ),
    ].filter((element) => {
      if (
        element.matches(
          // Enter types in a field, follows a link and runs a menu item.
          'input,textarea,[contenteditable],a[href],[role^=menuitem],[aria-expanded=true],[aria-disabled=true],:disabled,[inert] *'
        ) ||
        !isReachable(element)
      )
        return false;
      const kind = [element.getAttribute('aria-haspopup')];
      let owner: Element | null | undefined = element;
      for (let i = 0; i < 4 && owner && owner !== root; i++) {
        kind.push(owner.getAttribute('data-slot') ?? owner.tagName);
        owner = owner.parentElement?.closest('[data-slot]');
      }
      kind.push(describe(element).stableLabel);
      const key = kind.join('<');
      if (kinds.has(key)) return false;
      kinds.add(key);
      return true;
    });
    return triggerElements.map((element) => ({
      ...describe(element),
      isListbox:
        element.getAttribute('aria-haspopup') === 'listbox' ||
        element.getAttribute('role') === 'combobox',
    }));
  };

  const visiblePopups = () =>
    [...document.querySelectorAll(POPUPS)].filter(isVisible);

  const reachableControls = () =>
    [...document.querySelectorAll(FOCUSABLE)].filter(isReachable);

  /**
   * The nearest text editor around a trigger, such as its toolbar's. One that
   * shares only the story with it is unrelated.
   */
  const isOwnEditor = (element: Element, trigger: Element) => {
    const editors = 'textarea,[contenteditable]:not([contenteditable=false])';
    let around = trigger.parentElement;
    while (around && around !== root && !around.querySelector(editors))
      around = around.parentElement;
    return (
      !!around &&
      around !== root &&
      around.contains(element) &&
      (element instanceof HTMLTextAreaElement ||
        (element as HTMLElement).isContentEditable)
    );
  };

  const focusTrigger = (index: number) => {
    const trigger = triggerElements[index];
    if (!trigger?.isConnected || !isReachable(trigger)) return 'skipped';
    if (
      !trigger.matches(FOCUSABLE) &&
      !trigger.querySelector(FOCUSABLE) &&
      // Its container may keep focus and point at the active item instead.
      !trigger.closest('[aria-activedescendant]')
    )
      return 'unfocusable';
    popupsBefore = new Set(visiblePopups());
    controlsBefore = new Set(reachableControls());
    openPopups = [];
    trigger.focus();
    return active() === trigger ? 'focused' : 'skipped';
  };

  const popupState = (index: number): PopupState => {
    const trigger = triggerElements[index];
    const expanded = trigger.getAttribute('aria-expanded');
    const added = visiblePopups().filter(
      (popup) => !popupsBefore.has(popup) && !popup.contains(trigger)
    );
    const controlled = document.getElementById(
      trigger.getAttribute('aria-controls') ?? ''
    );
    if (expanded === 'true' && controlled && isVisible(controlled))
      added.unshift(controlled);
    if (added.length) openPopups = added;

    const element = active();
    const option = document.getElementById(
      element?.getAttribute('aria-activedescendant') ?? ''
    );
    let focus: PopupState['focus'] = 'elsewhere';
    if (!hasFocus(element)) focus = 'page';
    else if (openPopups.some((popup) => popup.contains(element)))
      focus = 'popup';
    else if (trigger.contains(element)) focus = 'trigger';
    else if (isOwnEditor(element, trigger)) focus = 'editor';
    // Some popups have no role, so a control that wasn't there before counts.
    else if (!controlsBefore.has(element)) focus = 'popup';
    return {
      open: added.length > 0 || expanded === 'true',
      // The attribute alone could say closed while the popup is still there.
      closed:
        (!trigger.isConnected || expanded !== 'true') &&
        !openPopups.some((popup) => popup.isConnected && isVisible(popup)),
      focus,
      hasActiveOption: !!option && isVisible(option),
    };
  };

  const markPopup = async () => {
    const popup = openPopups[0];
    if (!popup) return false;
    // Some popups animate from JavaScript, so watch how it looks instead of
    // listening for an animation to end. Text that is still fading in would
    // fail axe's contrast check.
    const look = () => {
      const { x, y, width, height } = popup.getBoundingClientRect();
      const opacity = [];
      for (let e: Element | null = popup; e; e = e.parentElement)
        opacity.push(getComputedStyle(e).opacity);
      return [x, y, width, height, ...opacity].join();
    };
    const deadline = performance.now() + 1000;
    let before = '';
    for (let still = 0; still < 5 && performance.now() < deadline; ) {
      await new Promise((resolve) => setTimeout(resolve, 16));
      const now = look();
      still = now === before ? still + 1 : 0;
      before = now;
    }
    popup.setAttribute(popupMark, '');
    return popup.isConnected;
  };

  const cleanUp = () => {
    endWalk();
    // The runner shows the next story in this same page.
    (active() as HTMLElement | null)?.blur?.();
    for (const marked of document.querySelectorAll(`[${popupMark}]`))
      marked.removeAttribute(popupMark);
    delete window.__keyboardCheck;
  };

  window.__keyboardCheck = {
    startWalk,
    stop,
    endWalk,
    triggers,
    focusTrigger,
    clickTrigger: (index) => triggerElements[index].click(),
    popupState,
    markPopup,
    cleanUp,
  };
}
