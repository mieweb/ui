import './mobile-build-age';
import React from 'react';
import {
  addons,
  types,
  useStorybookApi,
  useStorybookState,
} from 'storybook/manager-api';
import { create } from 'storybook/theming/create';
import { Button } from 'storybook/internal/components';
import { GithubIcon, MobileIcon, ShareAltIcon } from '@storybook/icons';
import { buildArgsParam } from 'storybook/internal/router';
import { githubSourceUrl } from './github-source';
import { serializeProjectGlobals } from './mobile-preview';

// Brand theme configurations for the Storybook manager UI
const brandThemes = {
  bluehive: {
    name: 'BlueHive',
    primary: '#27aae1',
    secondary: '#1f98ca',
    appBg: '#f0f9ff',
    appBgDark: '#0c1929',
    borderColor: '#b3e6f6',
    borderColorDark: '#1e4a6e',
  },
  ccme: {
    name: 'ccMe',
    primary: '#9ed0c4',
    secondary: '#7ab8ac',
    appBg: '#eef8f6',
    appBgDark: '#0a1f1c',
    borderColor: '#b9e2dc',
    borderColorDark: '#2b6b60',
  },
  mieweb: {
    name: 'MIE Web',
    primary: '#27ae60',
    secondary: '#219c55',
    appBg: '#f0fdf4',
    appBgDark: '#0a1f12',
    borderColor: '#bbf7d0',
    borderColorDark: '#166534',
  },
  webchart: {
    name: 'WebChart',
    primary: '#f5841f',
    secondary: '#ea580c',
    appBg: '#fff7ed',
    appBgDark: '#1c1007',
    borderColor: '#fed7aa',
    borderColorDark: '#7c2d12',
  },
  'enterprise-health': {
    name: 'Enterprise Health',
    primary: '#9333ea',
    secondary: '#7c3aed',
    appBg: '#faf5ff',
    appBgDark: '#1a0a2e',
    borderColor: '#e9d5ff',
    borderColorDark: '#581c87',
  },
  default: {
    name: 'Default',
    primary: '#6b7280',
    secondary: '#4b5563',
    appBg: '#f9fafb',
    appBgDark: '#18181b',
    borderColor: '#e5e7eb',
    borderColorDark: '#3f3f46',
  },
};

type BrandKey = keyof typeof brandThemes;

// Create a theme for a specific brand
function createBrandTheme(brandKey: BrandKey, isDark = false) {
  const brand = brandThemes[brandKey] || brandThemes.bluehive;
  
  if (isDark) {
    return create({
      base: 'dark',

      // Brand
      brandTitle: `MIE Web UI • ${brand.name}`,
      brandUrl: 'https://github.com/mieweb/ui',
      brandImage: 'https://mieweb.org/wp-content/uploads/2024/03/MIE-NEW-1.png',
      brandTarget: '_blank',

      // Colors
      colorPrimary: brand.primary,
      colorSecondary: brand.secondary,

      // UI - Dark mode
      appBg: brand.appBgDark,
      appContentBg: '#18181b',
      appPreviewBg: '#18181b',
      appBorderColor: brand.borderColorDark,
      appBorderRadius: 8,

      // Text colors - Dark mode
      textColor: '#fafafa',
      textInverseColor: '#18181b',
      textMutedColor: '#a1a1aa',

      // Toolbar - Dark mode
      barTextColor: '#d4d4d8',
      barSelectedColor: brand.primary,
      barHoverColor: brand.secondary,
      barBg: '#27272a',

      // Form colors - Dark mode
      inputBg: '#27272a',
      inputBorder: '#3f3f46',
      inputTextColor: '#fafafa',
      inputBorderRadius: 6,

      // Buttons
      buttonBg: brand.primary,
      buttonBorder: brand.secondary,

      // Typography
      fontBase: '"Inter", "Segoe UI", "Roboto", sans-serif',
      fontCode: '"SF Mono", "Monaco", "Consolas", monospace',
    });
  }
  
  return create({
    base: 'light',

    // Brand
    brandTitle: `MIE Web UI • ${brand.name}`,
    brandUrl: 'https://github.com/mieweb/ui',
    brandImage: 'https://mieweb.org/wp-content/uploads/2024/03/MIE-NEW-1.png',
    brandTarget: '_blank',

    // Colors
    colorPrimary: brand.primary,
    colorSecondary: brand.secondary,

    // UI
    appBg: brand.appBg,
    appContentBg: '#ffffff',
    appPreviewBg: '#ffffff',
    appBorderColor: brand.borderColor,
    appBorderRadius: 8,

    // Text colors
    textColor: '#171717',
    textInverseColor: '#ffffff',
    textMutedColor: '#6b7280',

    // Toolbar
    barTextColor: '#525252',
    barSelectedColor: brand.primary,
    barHoverColor: brand.secondary,
    barBg: '#ffffff',

    // Form colors
    inputBg: '#ffffff',
    inputBorder: '#d1d5db',
    inputTextColor: '#171717',
    inputBorderRadius: 6,

    // Buttons
    buttonBg: brand.primary,
    buttonBorder: brand.secondary,

    // Typography
    fontBase: '"Inter", "Segoe UI", "Roboto", sans-serif',
    fontCode: '"SF Mono", "Monaco", "Consolas", monospace',
  });
}

// Sidebar badges derived from the catalog tags on each Meta (see
// .storybook/taxonomy.json and CONTRIBUTING → "Stories & documentation").
// Scope is expressed by the root (Components / Healthcare / BlueHive), so only
// maturity and demo-only entries get a badge; stable is the default.
const TAG_BADGES: Record<string, { label: string; color: string }> = {
  'maturity:deprecated': { label: 'Deprecated', color: '#dc2626' },
  'maturity:retired': { label: 'Retired', color: '#6b7280' },
  'maturity:experimental': { label: 'Experimental', color: '#d97706' },
  'maturity:alpha': { label: 'Alpha', color: '#d97706' },
  'maturity:beta': { label: 'Beta', color: '#2563eb' },
  'scope:application-local': { label: 'Demo', color: '#6b7280' },
};

function renderSidebarLabel(item: { name: string; tags?: string[]; type: string }) {
  const badges = (item.tags ?? []).filter((tag) => tag in TAG_BADGES);
  // Badge the component node only; its docs/story children repeat the same tags.
  // Standalone docs pages (unattached MDX, e.g. "AI Design Agents") collapse to
  // a single docs row carrying the page name — attached docs children are
  // always named "Docs", so they stay unbadged.
  const standaloneDocs = item.type === 'docs' && item.name !== 'Docs';
  if (badges.length === 0 || (item.type !== 'component' && !standaloneDocs)) {
    return item.name;
  }
  return React.createElement(
    'span',
    {
      style: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        minWidth: 0,
        maxWidth: '100%',
      },
    },
    // Badged rows stay a single line: the name ellipsizes rather than
    // word-wrapping into an oversized row; its full text sits in the tooltip.
    React.createElement(
      'span',
      {
        className: 'mieweb-sidebar-name',
        title: item.name,
        style: {
          minWidth: 0,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        },
      },
      item.name
    ),
    ...badges.map((tag) =>
      React.createElement(
        'span',
        {
          key: tag,
          className: 'mieweb-sidebar-badge',
          'aria-label': TAG_BADGES[tag].label,
          // Tooltip reveals the full text when the badge is truncated. For
          // keyboard users the injected manager CSS un-truncates the badge
          // while its row has :focus-visible (or :hover).
          title: TAG_BADGES[tag].label,
          style: {
            fontSize: 9,
            lineHeight: '14px',
            fontWeight: 700,
            letterSpacing: 0.3,
            textTransform: 'uppercase',
            padding: '0 5px',
            borderRadius: 999,
            color: '#fff',
            background: TAG_BADGES[tag].color,
            // Never wrap; truncate with an ellipsis when space runs out (#533).
            // The huge shrink factor makes the badge give up its space before
            // the component name does.
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            minWidth: 0,
            maxWidth: '100%',
            flexShrink: 9999,
          },
        },
        TAG_BADGES[tag].label
      )
    )
  );
}

// Set initial theme (BlueHive as default)
addons.setConfig({
  theme: createBrandTheme('bluehive'),
  initialActive: 'canvas',
  layoutCustomisations: {
    // In landscape, the desktop manager's bottom panel can leave just 50px
    // for the video. Keep the user's panel setting on all other stories.
    showPanel: (state, visible) =>
      state.storyId?.startsWith('media-mediaplayer--overlay-controls-phone-') &&
      state.layout.panelPosition === 'bottom' &&
      window.matchMedia('(orientation: landscape) and (max-height: 30rem)').matches
        ? false
        : visible,
  },
  sidebar: {
    showRoots: true,
    collapsedRoots: ['bluehive', 'deprecated'],
    renderLabel: renderSidebarLabel,
  },
  toolbar: {
    title: { hidden: false },
    zoom: { hidden: false },
    eject: { hidden: false },
    copy: { hidden: false },
    fullscreen: { hidden: false },
  },
});

// Keep the catalog in Storybook; open the exact current story at the top level
// for real viewport/keyboard testing. Same-tab navigation makes browser Back
// work for complete examples and the chrome-free full-screen mode, too.
addons.register('mieweb-mobile-preview', (api) => {
  // The packaged catalog lives in an iframe. Its preview cannot enter
  // top-level sandbox mode or provide the link back to the manager.
  if (window.frameElement?.hasAttribute('data-mobile-catalog')) return;
  addons.add('mieweb-mobile-preview/tool', {
    type: types.TOOL,
    title: 'Open mobile sandbox',
    match: ({ viewMode, tabId }) => viewMode === 'story' && !tabId,
    render: () => React.createElement(Button, {
      variant: 'ghost',
      size: 'small',
      padding: 'small',
      ariaLabel: 'Open mobile sandbox',
      className: 'mieweb-mobile-sandbox',
      onClick: () => {
        const story = api.getCurrentStoryData();
        if (story?.type !== 'story' || story.refId) return;
        const { managerHref, previewHref } = api.getStoryHrefs(story.id, {
          inheritArgs: false,
          inheritGlobals: false,
          queryParams: {
            args: buildArgsParam(story.initialArgs, story.args ?? {}),
            globals: serializeProjectGlobals(api.getUserGlobals()),
          },
        });
        const url = new URL(previewHref, window.location.href);
        url.searchParams.set('mobilePreview', 'sandbox');
        url.searchParams.set('returnTo', managerHref);
        window.location.assign(url.href);
      },
    }, React.createElement(MobileIcon)),
  });
});

// Inject CSS custom properties for dynamic theming
const styleId = 'mieweb-manager-theme';

function injectBrandCSS(brandKey: BrandKey, isDark = false) {
  const brand = brandThemes[brandKey] || brandThemes.bluehive;
  
  // Remove existing style
  const existingStyle = document.getElementById(styleId);
  if (existingStyle) {
    existingStyle.remove();
  }
  
  // Dark mode colors
  const bgColor = isDark ? brand.appBgDark : brand.appBg;
  const borderColor = isDark ? brand.borderColorDark : brand.borderColor;
  const contentBg = isDark ? '#18181b' : '#ffffff';
  const textColor = isDark ? '#fafafa' : '#171717';
  const textMuted = isDark ? '#a1a1aa' : '#6b7280';
  const barBg = isDark ? '#27272a' : '#ffffff';
  const inputBg = isDark ? '#27272a' : '#ffffff';
  const inputBorder = isDark ? '#3f3f46' : '#d1d5db';
  
  // Create new style with brand colors
  const style = document.createElement('style');
  style.id = styleId;
  style.textContent = `
    /* Dynamic brand theming for Storybook manager */
    /* Keep native form controls (radios, checkboxes) in sync with the app
       theme instead of the OS theme. Storybook's app root sets
       "color-scheme: light dark" on #root > div, so override there too. */
    :root, #root, #root > div {
      color-scheme: ${isDark ? 'dark' : 'light'};
    }

    :root {
      --mieweb-manager-primary: ${brand.primary};
      --mieweb-manager-secondary: ${brand.secondary};
      --mieweb-manager-bg: ${bgColor};
      --mieweb-manager-border: ${borderColor};
      --mieweb-manager-content-bg: ${contentBg};
      --mieweb-manager-text: ${textColor};
      --mieweb-manager-text-muted: ${textMuted};
    }

    /* Keep the device-testing action visible beside the scrolling mobile
       toolbar. Reserve its width so every other tool can still scroll into
       view. The same button remains in the normal toolbar on desktop. */
    @media (max-width: 599px) {
      .sb-bar:has(.mieweb-mobile-sandbox) {
        max-width: calc(100% - 48px);
      }

      [role="toolbar"] .mieweb-mobile-sandbox {
        position: fixed;
        top: 0;
        right: 0;
        z-index: 2;
        box-sizing: border-box;
        width: 48px;
        min-width: 48px !important;
        height: 40px;
        border-radius: 0;
        border-left: 1px solid var(--mieweb-manager-border);
        background: var(--mieweb-manager-content-bg) !important;
        color: var(--mieweb-manager-text) !important;
      }
    }
    
    /* Selected story item highlight */
    [data-selected="true"] {
      background-color: ${isDark ? `${brand.primary}30` : `${brand.primary}15`} !important;
      border-right: none !important;
    }
    
    [data-selected="true"]::before {
      background-color: ${brand.primary} !important;
    }
    
    /* Selected sidebar item text styling. Badges keep their own white-on-color
       text (a standalone docs page can be the selected row itself, unlike
       component nodes whose children get selected). */
    [data-selected="true"] span:not(.mieweb-sidebar-badge),
    [data-selected="true"] a,
    [data-selected="true"] button {
      color: ${textColor} !important;
      font-weight: 700 !important;
    }
    
    [data-selected="true"] svg {
      color: ${isDark ? textColor : textMuted} !important;
    }
    
    /*
     * Context menu (3-dot) buttons - transparent bg, no box-shadow.
     * The doubled attribute selector [attr][attr] is intentional: Storybook uses
     * emotion-generated class selectors (e.g. .css-1eylbss) with high specificity
     * that override single attribute selectors even with !important. Doubling the
     * attribute selector raises our specificity to match.
     */
    [data-testid="context-menu"][data-testid="context-menu"],
    [data-testid="context-menu"][data-testid="context-menu"]:hover,
    [data-testid="context-menu"][data-testid="context-menu"]:active,
    [data-testid="context-menu"][data-testid="context-menu"]:focus {
      background: transparent !important;
      box-shadow: none !important;
      outline: none !important;
      border: none !important;
    }
    
    /* Restore keyboard focus indicator for accessibility */
    [data-testid="context-menu"][data-testid="context-menu"]:focus-visible {
      outline: 2px solid ${isDark ? '#e5e7eb' : brand.primary} !important;
      outline-offset: 2px;
    }
    
    /* Sidebar item hover - row level so hovering 3-dot also highlights the row */
    [data-nodetype]:not([data-selected="true"]):hover {
      background-color: ${isDark ? `${brand.primary}20` : `${brand.primary}10`} !important;
    }

    /* Catalog badges (renderSidebarLabel) truncate first to keep the name
       readable; hovering the row or keyboard-focusing its button flips the
       shrink priority so badges reveal their text and the name ellipsizes
       instead (#533 asks for the tooltip to be focus-reachable too). Badges
       stay shrinkable (never flex-shrink: 0 / unbounded width), so even
       multi-badge rows can't overflow the nav — they just share the space.
       !important outranks the badge's inline flex-shrink. */
    [data-nodetype]:hover .mieweb-sidebar-name,
    [data-nodetype] :is(button, a):focus-visible .mieweb-sidebar-name {
      flex-shrink: 9999;
    }
    [data-nodetype]:hover .mieweb-sidebar-badge,
    [data-nodetype] :is(button, a):focus-visible .mieweb-sidebar-badge {
      flex-shrink: 1 !important;
    }
    
    /* Toolbar selected button */
    [role="toolbar"] button[aria-pressed="true"],
    [role="toolbar"] button[data-active="true"] {
      color: ${brand.primary} !important;
    }

    /* Brand-theme switcher reflects the active brand (higher specificity than
       the generic muted toolbar-button rule, so it wins in both light/dark). */
    [role="toolbar"] button[aria-label*="brand themes"],
    [class*="toolbar"] button[aria-label*="brand themes"],
    [class*="bar"] button[aria-label*="brand themes"] {
      color: ${brand.primary} !important;
    }
    
    /* Links */
    a[href]:hover {
      color: ${brand.primary} !important;
    }
    
    /* Focus rings */
    *:focus-visible {
      outline-color: ${brand.primary} !important;
    }
    
    /* Control buttons in addon panel (args table) */
    .docblock-argstable button,
    .docblock-argstable-body button {
      background-color: ${brand.primary} !important;
      border-color: ${brand.secondary} !important;
      color: #ffffff !important;
    }
    
    /* Ensure hover state also has white text */
    .docblock-argstable button:hover,
    .docblock-argstable-body button:hover {
      color: #ffffff !important;
    }
    
    /* Progress indicators and spinners */
    [role="progressbar"] {
      background-color: ${brand.primary} !important;
    }
    
    /* Onboarding checklist progress */
    [class*="progress"] {
      stroke: ${brand.primary} !important;
    }
    
    /* Tab underline */
    [role="tab"][aria-selected="true"]::after {
      background-color: ${brand.primary} !important;
    }
    
    /* ============================================
       DARK MODE OVERRIDES FOR MANAGER UI
       ============================================ */
    ${isDark ? `
    /*
     * Sidebar background - The :not() exclusions are necessary because
     * sidebar-item elements also match [class*="sidebar"] (they have
     * class="sidebar-item"). Without these, the !important bg override
     * would clobber both the selected state and hover highlights.
     */
    [class*="sidebar"]:not([data-selected="true"]):not(:hover) {
      background-color: ${bgColor} !important;
    }
    
    /* Main content area */
    [class*="main"] {
      background-color: ${contentBg} !important;
    }
    
    /* Panel/addons area */
    [class*="panel"] {
      background-color: ${barBg} !important;
    }
    
    /* All text in sidebar */
    [class*="sidebar"] span,
    [class*="sidebar"] button,
    [class*="sidebar"] a {
      color: ${textColor} !important;
    }
    
    /* Toolbar */
    [role="toolbar"],
    [class*="toolbar"] {
      background-color: ${barBg} !important;
      border-color: ${borderColor} !important;
    }
    
    [role="toolbar"] button,
    [class*="toolbar"] button {
      color: ${textMuted} !important;
    }
    
    /* Input fields (skip radios/checkboxes: painting native pickers breaks
       their rendering) */
    input:not([type="radio"]):not([type="checkbox"]), select, textarea {
      background-color: ${inputBg} !important;
      border-color: ${inputBorder} !important;
      color: ${textColor} !important;
    }
    
    /* Dividers */
    hr, [class*="separator"], [class*="divider"] {
      border-color: ${borderColor} !important;
      background-color: ${borderColor} !important;
    }
    
    /* ============================================
       BOOLEAN TOGGLE CONTROL FIX
       The toggle has dark bg that hides text.
       :has(input[role="switch"]) scopes this to boolean toggles only —
       radio controls share the label[for^="control-"] pattern.
       ============================================ */
    /* Toggle switch background */
    label[for^="control-"]:has(input[role="switch"]) {
      background-color: #52525b !important;
    }
    
    /* "False" span (left side, selected by default) */
    label[for^="control-"]:has(input[role="switch"]) > span:first-of-type {
      color: #e4e4e7 !important;
      background-color: #71717a !important;
    }
    
    /* "True" span (right side, unselected by default) */
    label[for^="control-"]:has(input[role="switch"]) > span:last-of-type {
      color: #a1a1aa !important;
    }
    
    /* When checked: "True" becomes active */
    label[for^="control-"]:has(input[role="switch"]) input:checked ~ span:last-of-type {
      color: #e4e4e7 !important;
      background-color: #71717a !important;
    }
    
    label[for^="control-"]:has(input[role="switch"]) input:checked ~ span:first-of-type {
      background-color: transparent !important;
      color: #a1a1aa !important;
    }
    
    /* Make checkbox input transparent so it doesn't cover text */
    label[for^="control-"]:has(input[role="switch"]) input[type="checkbox"] {
      background: transparent !important;
    }
    ` : ''}
  `;
  
  document.head.appendChild(style);
}

// Listen for global changes to update manager theme
addons.register('mieweb-brand-sync', (api) => {
  // Get initial brand from URL or use default
  const initialGlobals = api.getGlobals();
  const initialBrand = (initialGlobals?.brand || 'bluehive') as BrandKey;
  const initialDark = initialGlobals?.theme === 'dark';
  
  // Apply initial theme
  injectBrandCSS(initialBrand, initialDark);
  if (initialDark) {
    api.setOptions({ theme: createBrandTheme(initialBrand, true) });
  }
  
  // Listen for global changes
  api.on('globalsUpdated', ({ globals }) => {
    const brand = (globals?.brand || 'bluehive') as BrandKey;
    const isDark = globals?.theme === 'dark';
    
    // Update CSS and theme
    injectBrandCSS(brand, isDark);
    api.setOptions({ theme: createBrandTheme(brand, isDark) });
  });
});

addons.register('mieweb-loco-locale-reset', (api) => {
  let previousLocoMode: unknown = api.getGlobals()?.locoMode;

  // 'setGlobals' fires once when the preview boots with the initial globals
  // (from the URL); 'globalsUpdated' fires on every toolbar change.
  api.on('setGlobals', ({ globals }: { globals?: Record<string, unknown> }) => {
    previousLocoMode = globals?.locoMode;
  });
  api.on('globalsUpdated', ({ globals }) => {
    const locoMode = globals?.locoMode;
    // Changing the Loco mode resets the locale to English so every mode
    // starts from the untranslated baseline.
    if (previousLocoMode !== undefined && locoMode !== previousLocoMode && globals?.locale !== 'en') {
      api.updateGlobals({ locale: 'en' });
    }
    previousLocoMode = locoMode;
  });
});

// Redirect old/broken story bookmarks to the Introduction page
addons.register('mieweb-404-redirect', (api) => {
  const FALLBACK_ID = 'introduction--docs';

  const selectFallbackIfAvailable = () => {
    const fallbackStory = api.getData?.(FALLBACK_ID as any);
    if (fallbackStory) {
      api.selectStory(FALLBACK_ID);
    }
  };

  api.on('storyMissing', () => {
    selectFallbackIfAvailable();
  });

  // Poll for a limited time on initial load so slower environments
  // don't trigger an unnecessary redirect.
  const MAX_WAIT_MS = 5000;
  const POLL_INTERVAL_MS = 200;
  let elapsedMs = 0;

  const pollForStory = setInterval(() => {
    const current = api.getCurrentStoryData();

    if (current) {
      clearInterval(pollForStory);
      return;
    }

    elapsedMs += POLL_INTERVAL_MS;

    if (elapsedMs >= MAX_WAIT_MS) {
      clearInterval(pollForStory);
      selectFallbackIfAvailable();
    }
  }, POLL_INTERVAL_MS);
});

// Keep the source link in the manager so full-height stories and MDX pages
// can open their exact source file without needing a footer in the preview.
function GitHubSourceTool() {
  // Subscribe to navigation and index loading so the link follows the page.
  useStorybookState();
  const api = useStorybookApi();
  const sourcePath = api.getCurrentStoryData()?.importPath
    ?.replace(/\\/g, '/')
    .replace(/^\.\//, '');

  if (!sourcePath) return null;

  const githubUrl = githubSourceUrl(sourcePath);

  return React.createElement(
    Button,
    {
      asChild: true,
      variant: 'ghost',
      size: 'small',
      padding: 'small',
      ariaLabel: 'View source on GitHub',
    },
    React.createElement(
      'a',
      { href: githubUrl, target: '_blank', rel: 'noopener noreferrer' },
      React.createElement(GithubIcon)
    )
  );
}

addons.register('mieweb-github-source', () => {
  addons.add('mieweb-github-source/tool', {
    type: types.TOOL,
    title: 'View source on GitHub',
    match: ({ viewMode, tabId }) =>
      (viewMode === 'story' || viewMode === 'docs') && !tabId,
    render: () => React.createElement(GitHubSourceTool),
  });
});

// Storybook 10 moved "Open canvas in new tab" into the Share menu; restore a
// one-click toolbar button that opens the bare story iframe (current globals
// preserved) in a new tab.
addons.register('mieweb-open-in-new-tab', (api) => {
  addons.add('mieweb-open-in-new-tab/tool', {
    type: types.TOOL,
    title: 'Open canvas in new tab',
    match: ({ viewMode, tabId }) => viewMode === 'story' && !tabId,
    render: () =>
      React.createElement(
        Button,
        {
          key: 'mieweb-open-in-new-tab',
          variant: 'ghost',
          size: 'small',
          padding: 'small',
          ariaLabel: 'Open canvas in new tab',
          onClick: () => {
            const { storyId } = api.getUrlState();
            if (!storyId) return;
            const url = new URL('iframe.html', window.location.href);
            url.searchParams.set('id', storyId);
            url.searchParams.set('viewMode', 'story');
            const globalsParam = serializeProjectGlobals(api.getGlobals() ?? {});
            if (globalsParam) url.searchParams.set('globals', globalsParam);
            window.open(url.toString(), '_blank', 'noopener,noreferrer');
          },
        },
        React.createElement(ShareAltIcon)
      ),
  });
});
