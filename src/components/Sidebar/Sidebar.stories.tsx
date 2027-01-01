import type { Meta, StoryObj } from '@storybook/react-vite';
import React, { useState } from 'react';
import {
  Sidebar,
  SidebarHeader,
  SidebarFooter,
  SidebarContent,
  SidebarNav,
  SidebarNavGroup,
  SidebarNavItem,
  SidebarToggle,
  SidebarMobileToggle,
  SidebarSearch,
  SidebarProvider,
  useSidebar,
} from './index';
import { Button } from '../Button';
// Story-only import. Stories are not tsup entries, so this never reaches dist
// and `motion` stays an optional peer dependency for consumers.
import { MotionProvider } from '../../motion/MotionProvider';

// =============================================================================
// Icons
// =============================================================================

const HomeIcon = () => (
  <svg
    className="h-5 w-5"
    fill="none"
    viewBox="0 0 24 24"
    stroke="currentColor"
    strokeWidth={2}
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
    />
  </svg>
);

const UsersIcon = () => (
  <svg
    className="h-5 w-5"
    fill="none"
    viewBox="0 0 24 24"
    stroke="currentColor"
    strokeWidth={2}
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"
    />
  </svg>
);

const FolderIcon = () => (
  <svg
    className="h-5 w-5"
    fill="none"
    viewBox="0 0 24 24"
    stroke="currentColor"
    strokeWidth={2}
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"
    />
  </svg>
);

const ChartIcon = () => (
  <svg
    className="h-5 w-5"
    fill="none"
    viewBox="0 0 24 24"
    stroke="currentColor"
    strokeWidth={2}
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
    />
  </svg>
);

const CogIcon = () => (
  <svg
    className="h-5 w-5"
    fill="none"
    viewBox="0 0 24 24"
    stroke="currentColor"
    strokeWidth={2}
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
    />
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
    />
  </svg>
);

// =============================================================================
// Demo Components
// =============================================================================

// Logo component that shows just icon when collapsed
function AppLogo() {
  const { isCollapsed, isMobileViewport } = useSidebar();
  const showCollapsed = !isMobileViewport && isCollapsed;

  if (showCollapsed) {
    return (
      <div className="bg-primary-800 flex h-8 w-8 items-center justify-center rounded-lg font-bold text-white">
        M
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <div className="bg-primary-800 flex h-8 w-8 items-center justify-center rounded-lg font-bold text-white">
        M
      </div>
      <div className="font-semibold text-neutral-900 dark:text-white">
        MIE App
      </div>
    </div>
  );
}

// User avatar that shows just avatar when collapsed (clicking expands)
function UserFooter() {
  const { isCollapsed, isMobileViewport, toggleCollapsed } = useSidebar();
  const showCollapsed = !isMobileViewport && isCollapsed;

  if (showCollapsed) {
    return (
      <button
        onClick={toggleCollapsed}
        className="hover:ring-primary-500 rounded-full p-0.5 transition-colors hover:ring-2"
        aria-label="Expand sidebar"
      >
        <div className="h-8 w-8 rounded-full bg-neutral-200 dark:bg-neutral-700" />
      </button>
    );
  }

  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <div className="h-8 w-8 rounded-full bg-neutral-200 dark:bg-neutral-700" />
        <div className="text-sm text-neutral-700 dark:text-neutral-300">
          John Doe
        </div>
      </div>
      <SidebarToggle />
    </div>
  );
}

// Collapse toggle button that works in both states
function CollapseToggle() {
  const { isCollapsed, toggleCollapsed, isMobileViewport } = useSidebar();
  const showCollapsed = !isMobileViewport && isCollapsed;

  return (
    <button
      onClick={toggleCollapsed}
      className="w-full rounded-lg py-2 text-sm text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
      aria-label={showCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
    >
      {showCollapsed ? '→' : '← Collapse'}
    </button>
  );
}

function CollapsibleDemo() {
  const [activePage, setActivePage] = useState('dashboard');

  return (
    <div className="flex h-[600px] w-full overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-950">
      <Sidebar>
        <SidebarHeader>
          <AppLogo />
        </SidebarHeader>

        <SidebarContent>
          <SidebarNav>
            <SidebarNavItem
              label="Dashboard"
              icon={<HomeIcon />}
              isActive={activePage === 'dashboard'}
              onClick={() => setActivePage('dashboard')}
            />
            <SidebarNavItem
              label="Analytics"
              icon={<ChartIcon />}
              isActive={activePage === 'analytics'}
              onClick={() => setActivePage('analytics')}
            />
            <SidebarNavItem
              label="Users"
              icon={<UsersIcon />}
              isActive={activePage === 'users'}
              onClick={() => setActivePage('users')}
            />
            <SidebarNavItem
              label="Settings"
              icon={<CogIcon />}
              isActive={activePage === 'settings'}
              onClick={() => setActivePage('settings')}
            />
          </SidebarNav>
        </SidebarContent>

        <SidebarFooter>
          <CollapseToggle />
        </SidebarFooter>
      </Sidebar>

      <div className="flex-1 p-6">
        <h1 className="mb-4 text-xl font-semibold text-neutral-900 capitalize dark:text-white">
          {activePage}
        </h1>
        <p className="text-muted-foreground">
          Try clicking the collapse button in the sidebar footer to see the
          collapsed state.
        </p>
      </div>
    </div>
  );
}

// =============================================================================
// Types for Stories
// =============================================================================

interface SidebarStoryArgs {
  /** Width when expanded */
  expandedWidth: string;
  /** Width when collapsed */
  collapsedWidth: string;
  /** Show search in sidebar */
  showSearch: boolean;
  /** Default expanded group */
  defaultExpandedGroup: string;
  /** Show badges on nav items */
  showBadges: boolean;
  /** Dark mode simulation */
  darkMode: boolean;
}

// =============================================================================
// Configurable Demo Components
// =============================================================================

function ConfigurableSidebarDemo({
  expandedWidth,
  collapsedWidth,
  showSearch,
  showBadges,
}: Omit<SidebarStoryArgs, 'defaultExpandedGroup' | 'darkMode'>) {
  const [activePage, setActivePage] = useState('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const { isCollapsed, isMobileViewport } = useSidebar();
  const showCollapsed = !isMobileViewport && isCollapsed;

  return (
    <div className="flex h-[600px] w-full overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-950">
      <Sidebar expandedWidth={expandedWidth} collapsedWidth={collapsedWidth}>
        <SidebarHeader>
          <AppLogo />
        </SidebarHeader>

        <SidebarContent>
          {showSearch && !showCollapsed && (
            <SidebarSearch
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search menu"
            />
          )}

          <SidebarNav>
            <SidebarNavGroup
              label="Main"
              icon={<HomeIcon />}
              groupId="main"
              defaultExpanded
            >
              <SidebarNavItem
                label="Dashboard"
                icon={<HomeIcon />}
                isActive={activePage === 'dashboard'}
                onClick={() => setActivePage('dashboard')}
              />
              <SidebarNavItem
                label="Analytics"
                icon={<ChartIcon />}
                isActive={activePage === 'analytics'}
                onClick={() => setActivePage('analytics')}
                badge={showBadges ? 12 : undefined}
              />
            </SidebarNavGroup>

            <SidebarNavGroup
              label="Management"
              icon={<UsersIcon />}
              groupId="management"
            >
              <SidebarNavItem
                label="Users"
                icon={<UsersIcon />}
                isActive={activePage === 'users'}
                onClick={() => setActivePage('users')}
                badge={showBadges ? 3 : undefined}
              />
              <SidebarNavItem
                label="Projects"
                icon={<FolderIcon />}
                isActive={activePage === 'projects'}
                onClick={() => setActivePage('projects')}
              />
            </SidebarNavGroup>

            <SidebarNavGroup
              label="Settings"
              icon={<CogIcon />}
              groupId="settings"
            >
              <SidebarNavItem
                label="General"
                icon={<CogIcon />}
                isActive={activePage === 'general'}
                onClick={() => setActivePage('general')}
              />
              <SidebarNavItem
                label="Security"
                isActive={activePage === 'security'}
                onClick={() => setActivePage('security')}
              />
            </SidebarNavGroup>
          </SidebarNav>
        </SidebarContent>

        <SidebarFooter>
          <UserFooter />
        </SidebarFooter>
      </Sidebar>

      {/* Main content area */}
      <div className="flex-1 p-6">
        <div className="mb-6 flex items-center gap-4">
          <SidebarMobileToggle />
          <h1 className="text-xl font-semibold text-neutral-900 capitalize dark:text-white">
            {activePage}
          </h1>
        </div>
        <div className="rounded-lg border border-neutral-200 bg-white p-6 dark:border-neutral-700 dark:bg-neutral-800">
          <p className="text-muted-foreground">
            Content for the {activePage} page goes here. Click navigation items
            to change pages.
          </p>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// Meta
// =============================================================================

const meta: Meta<SidebarStoryArgs> = {
  id: 'overlays-sidebar',
  title: 'Components/Overlays/Sidebar',
  component: Sidebar,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `### What it's for

The application's primary navigation rail. \`SidebarProvider\` holds collapsed / mobile-open / expanded-group state (\`useSidebar()\` reads it); \`Sidebar\` renders a \`<nav aria-label="Main navigation">\` sized by \`expandedWidth\` / \`collapsedWidth\`, composed from \`SidebarHeader\`, \`SidebarSearch\`, \`SidebarContent\` › \`SidebarNav\` › \`SidebarNavGroup\` / \`SidebarNavItem\`, and \`SidebarFooter\`. \`SidebarToggle\` collapses it to icons on desktop; on small viewports it becomes a fixed drawer opened by \`SidebarMobileToggle\` over a backdrop.

### Use it when

- The app has a persistent set of top-level destinations (5–15) that should stay reachable on every screen.
- Groups of links need accordion behaviour and an active-item indicator.

### Don't use it when

- Navigation is transient or contextual (filters, a record's details) — \`Sheet\`.
- There are only a few destinations — \`Tabs\` or an \`AppHeader\` menu is lighter.
- Navigating within one long page — \`TableOfContents\` / \`SectionSpyNav\`.

### Example

\`\`\`tsx
<SidebarProvider>
  <div className="flex min-h-screen">
    <Sidebar>
      <SidebarHeader><Logo /></SidebarHeader>
      <SidebarContent>
        <SidebarNav>
          <SidebarNavItem icon={<Home />} label="Dashboard" href="/" isActive={path === '/'} />
          <SidebarNavGroup label="Orders" icon={<ClipboardList />} groupId="orders">
            <SidebarNavItem label="Open" href="/orders/open" badge={<CountBadge count={open} />} />
            <SidebarNavItem label="Completed" href="/orders/done" />
          </SidebarNavGroup>
        </SidebarNav>
      </SidebarContent>
      <SidebarFooter><SidebarToggle /></SidebarFooter>
    </Sidebar>
    <main className="flex-1">
      <SidebarMobileToggle />
      {children}
    </main>
  </div>
</SidebarProvider>
\`\`\`

### Limitations

- Collapsed items expose their label through \`aria-label\`; icons are decorative. On mobile, Tab and Shift+Tab stay inside the open drawer. Escape closes it and returns focus to the navigation toggle.
- Active state is controlled (\`isActive\`); the sidebar does not read the router.
- Positioned with logical properties (\`start-0\`), so it mirrors in RTL; widths are CSS strings you supply.
- Only one group expands at a time (accordion); \`defaultExpanded\` seeds the initial one.

### Link activation

A SidebarNavItem with an href follows the link even when its onClick handler records a visit. Call event.preventDefault() to let a client router handle the click. The browser handles modified clicks. PortalShell does this for its navigation callbacks.

### Group items: unmounted by default

\`SidebarNavGroup\` **unmounts** its items while collapsed. That is what keeps collapsed links out of the tab order and the accessibility tree, and it is why the group can animate to its real height rather than a hard-coded \`max-height\` ceiling.

The cost is that anything inside a collapsed group loses DOM state: uncontrolled inputs, media playback position, an editor instance, scroll position.

Pass \`forceMount\` when that matters:

\`\`\`tsx
<SidebarNavGroup label="Filters" forceMount>
  <input placeholder="Search orders…" />
</SidebarNavGroup>
\`\`\`

\`forceMount\` keeps the items in the DOM and hides them with \`hidden\` instead — through the group's own collapse *and* the desktop rail collapsing. \`hidden\` is \`display: none\`, so the items still stay out of the tab order and the accessibility tree.

Two things it does **not** do:

- It does not make collapsed items findable by in-page search. Browsers do not match text inside \`display: none\`. (\`hidden="until-found"\` would, but it is not portable enough to build the API on yet.)
- It does not animate. An animated height cannot run through \`display: none\`, and dropping \`hidden\` for the animation's duration would let keyboard users tab into content they cannot see. Pick state preservation or the animation, not both.

Either way the trigger carries \`aria-expanded\`, and \`aria-controls\` whenever the panel is in the DOM.

### Group vs. Collapsible

\`SidebarNavGroup\` is a *navigation* disclosure: it is styled for the rail, participates in the sidebar's accordion (\`groupId\`), collapses to an icon when the rail does, and expects \`SidebarNavItem\` children.

Reach for [\`Collapsible\`](?path=/docs/layout-collapsible--docs) instead when you want a disclosure that is not navigation — an unstyled, headless single section you compose yourself, anywhere in the page. It offers the same \`forceMount\` trade-off and the same measured-height animation, without the rail behaviour or the accordion coupling.

Rule of thumb: inside \`SidebarNav\`, use \`SidebarNavGroup\`. Anywhere else, use \`Collapsible\`.

### Motion

An app that opts into [\`@mieweb/ui/motion\`](?path=/docs/foundations-motion--docs) gets animation on both layouts, and they are different animations:

- **Desktop** — labels, badges and group chevrons fade as the rail collapses instead of vanishing on the first frame while the width is still moving. See the **Motion** story.
- **Mobile** — the drawer springs in and its backdrop fades on both enter and exit. On the CSS path the drawer still slides, as a 300ms transform transition, but the backdrop appears and disappears instantly. See **Motion Drawer**.
- **Group expand / collapse** — \`SidebarNavGroup\` animates its items to their measured height. Without the motion entry the items simply appear and disappear; there is no CSS fallback for this one, because the only way to fake it in CSS is the \`max-height\` clamp this replaced, which stalls on short groups and clips tall ones.

The split is deliberate. Motion holds elements at rest with a \`transform\`, and a transformed nav would become the containing block for every \`position: fixed\` descendant inside it — so on desktop the nav itself opts out and its *contents* animate instead. Desktop collapse still animates \`width\` on both paths.

One consequence of opting in: crossing the mobile breakpoint remounts the nav, resetting local state inside it (an uncontrolled search input, scroll position). State that must survive a breakpoint cross — like the provider's own \`isCollapsed\` and \`isMobileOpen\` — belongs above the sidebar. The CSS path never remounts.`,
      },
    },
    catalog: {
      entry: '@mieweb/ui',
      relationships: [
        {
          type: 'alternative to',
          target: 'overlays-sheet',
          why: 'Sheet is a transient edge panel; Sidebar is the persistent navigation rail (drawer only on mobile).',
        },
        {
          type: 'alternative to',
          target: 'navigation-tabs',
          why: 'Sidebar is the persistent app navigation rail between routes; Tabs switch peer views inside one page (local state).',
        },
        {
          type: 'composes with',
          target: 'layout-appheader',
          why: 'Sidebar + AppHeader form the app shell: the rail owns route navigation, the header owns brand, search and account triggers (SidebarMobileToggle lives in the header).',
        },
        {
          type: 'composes with',
          target: 'foundations-motion',
          why: 'MotionProvider fades the rail\u2019s labels on desktop collapse and upgrades the mobile drawer to a spring slide with a fading backdrop.',
        },
      ],
    },
  },
  tags: ['autodocs', 'scope:general-purpose', 'maturity:stable'],
  argTypes: {
    expandedWidth: {
      control: 'text',
      description: 'Width when expanded',
      table: { category: 'Dimensions' },
    },
    collapsedWidth: {
      control: 'text',
      description: 'Width when collapsed',
      table: { category: 'Dimensions' },
    },
    showSearch: {
      control: 'boolean',
      description: 'Show search input in sidebar',
      table: { category: 'Features' },
    },
    defaultExpandedGroup: {
      control: 'select',
      options: ['main', 'management', 'settings', 'none'],
      description: 'Which nav group is expanded by default',
      table: { category: 'Features' },
    },
    showBadges: {
      control: 'boolean',
      description: 'Show notification badges on nav items',
      table: { category: 'Features' },
    },
    darkMode: {
      control: 'boolean',
      description: 'Toggle dark mode preview',
      table: { category: 'Appearance' },
    },
  },
  args: {
    expandedWidth: '280px',
    collapsedWidth: '80px',
    showSearch: true,
    defaultExpandedGroup: 'main',
    showBadges: true,
    darkMode: false,
  },
};

export default meta;
type Story = StoryObj<SidebarStoryArgs>;

// =============================================================================
// Stories
// =============================================================================

export const Default: Story = {
  render: (args) => (
    <SidebarProvider
      defaultExpandedGroup={
        args.defaultExpandedGroup === 'none'
          ? undefined
          : args.defaultExpandedGroup
      }
    >
      <div className={args.darkMode ? 'dark' : ''}>
        <ConfigurableSidebarDemo
          expandedWidth={args.expandedWidth}
          collapsedWidth={args.collapsedWidth}
          showSearch={args.showSearch}
          showBadges={args.showBadges}
        />
      </div>
    </SidebarProvider>
  ),
};

export const Collapsible: Story = {
  render: (args) => (
    <SidebarProvider
      defaultExpandedGroup={
        args.defaultExpandedGroup === 'none'
          ? undefined
          : args.defaultExpandedGroup
      }
    >
      <div className={args.darkMode ? 'dark' : ''}>
        <CollapsibleDemo />
      </div>
    </SidebarProvider>
  ),
  args: {
    showSearch: false,
    showBadges: false,
  },
  argTypes: {
    // Hide controls that don't apply to the CollapsibleDemo
    expandedWidth: { table: { disable: true } },
    collapsedWidth: { table: { disable: true } },
    showSearch: { table: { disable: true } },
    showBadges: { table: { disable: true } },
    defaultExpandedGroup: { table: { disable: true } },
  },
  parameters: {
    docs: {
      description: {
        story:
          'The sidebar can be collapsed to save screen space. Icons remain visible in collapsed state. This demo uses flat navigation without groups to focus on the collapse behavior.',
      },
    },
  },
};

export const MobileView: Story = {
  render: (args) => (
    <SidebarProvider
      defaultExpandedGroup={
        args.defaultExpandedGroup === 'none'
          ? undefined
          : args.defaultExpandedGroup
      }
    >
      <div className={args.darkMode ? 'dark' : ''}>
        <ConfigurableSidebarDemo
          expandedWidth={args.expandedWidth}
          collapsedWidth={args.collapsedWidth}
          showSearch={args.showSearch}
          showBadges={args.showBadges}
        />
      </div>
    </SidebarProvider>
  ),
  parameters: {
    viewport: {
      defaultViewport: 'mobile1',
    },
    docs: {
      description: {
        story:
          'On mobile viewports, the sidebar becomes a slide-out drawer with a backdrop.',
      },
    },
  },
};

// ============================================================================
// Motion
// ============================================================================

/**
 * A/B harness for the motion opt-in.
 *
 * Identical to `Default` apart from the switch — same provider, same
 * `ConfigurableSidebarDemo`, no breakpoint override — so both stories below
 * show the component as it is actually documented.
 *
 * Flipping `disabled` remounts the `Animated` elements (they swap between
 * motion components and plain tags), so compare by repeating the gesture with
 * the switch set each way rather than flipping it mid-animation.
 */
function MotionDemo(args: SidebarStoryArgs & { hint: string }) {
  const [motionEnabled, setMotionEnabled] = React.useState(true);

  return (
    <MotionProvider disabled={!motionEnabled}>
      <SidebarProvider
        defaultExpandedGroup={
          args.defaultExpandedGroup === 'none'
            ? undefined
            : args.defaultExpandedGroup
        }
      >
        <div className={args.darkMode ? 'dark' : ''}>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setMotionEnabled((enabled) => !enabled)}
              aria-pressed={motionEnabled}
            >
              Motion: {motionEnabled ? 'on' : 'off'}
            </Button>
            <p className="text-muted-foreground text-xs">{args.hint}</p>
          </div>
          <ConfigurableSidebarDemo
            expandedWidth={args.expandedWidth}
            collapsedWidth={args.collapsedWidth}
            showSearch={args.showSearch}
            showBadges={args.showBadges}
          />
        </div>
      </SidebarProvider>
    </MotionProvider>
  );
}

export const Motion: Story = {
  render: (args) => (
    <MotionDemo
      {...args}
      hint="Collapse the rail with the chevron in the footer, then flip the switch and collapse it again."
    />
  ),
  parameters: {
    docs: {
      description: {
        story:
          'The desktop rail, at the same width and composition as Default. With motion on, labels and badges fade as the rail collapses; with it off they vanish on the first frame while the width is still animating. The provider is normally mounted once at the app root — it is local here so the comparison can be toggled. See Motion Drawer for the mobile half.',
      },
    },
  },
};

export const MotionDrawer: Story = {
  render: (args) => (
    <MotionDemo
      {...args}
      hint="Open the drawer with the menu button, then flip the switch and open it again. Dismiss by clicking the backdrop."
    />
  ),
  parameters: {
    viewport: {
      defaultViewport: 'mobile1',
    },
    docs: {
      description: {
        story:
          'The same demo at a mobile viewport, where the sidebar is an off-canvas drawer. With motion on, the drawer springs in and its backdrop fades on both enter and exit. With it off the drawer still slides, on a 300ms CSS transform transition, but the backdrop appears and disappears instantly — it has no CSS fallback, because an element that unmounts on close cannot fade out. The drawer is the one element that opts out of motion above this breakpoint, so that a transformed nav never becomes the containing block for `position: fixed` descendants — which is why the desktop story animates labels instead.',
      },
    },
  },
};
