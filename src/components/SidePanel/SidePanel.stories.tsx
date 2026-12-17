import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PanelRightOpen, RotateCcw } from 'lucide-react';
import { SidePanel } from './SidePanel';
import { useSidePanelDemo } from './storyData';
import { Button } from '../Button';
import { AIChat } from '../AI/AIChat';
import { sampleMessages, suggestedActions } from '../AI/storyData';

const meta: Meta<typeof SidePanel> = {
  id: 'navigation-sidepanel',
  title: 'Components/Navigation/SidePanel',
  component: SidePanel,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `### What it's for

A tabbed panel at the **inline end** of a layout for items the user opens beside their main work — files, previews, records an assistant links to. \`SidePanel\` renders an \`<aside>\` with a horizontally scrolling tab strip (built on [Tabs](?path=/docs/navigation-tabs--docs)), per-tab close (× or Delete), header actions, a hide button and a drag/keyboard resize handle on its inline-start edge. The host owns every piece of state: \`tabs\`, \`activeTabId\`, \`open\` and (optionally) \`width\`. Exported with \`SidePanelTab\`, \`SidePanelLabels\` and \`defaultSidePanelLabels\`.

### Use it when

- Several items should stay open side by side with the main surface — e.g. files and previews next to [AIChat](?path=/docs/chat-aichat--docs).
- Content is expensive to rebuild: every tab's content stays **mounted** across tab switches and while the panel is hidden, so iframes don't reload and form drafts survive.
- The user should be able to resize the panel and set it aside without losing anything.

### Don't use it when

- Peer views of one record in the main column — [Tabs](?path=/docs/navigation-tabs--docs).
- A single task that should take over the screen and can be docked to a strip — [DockablePanel](?path=/docs/overlays-dockablepanel--docs).
- A temporary drawer that blocks the page until dismissed — [Sheet](?path=/docs/overlays-sheet--docs).
- App-wide route navigation — [Sidebar](?path=/docs/overlays-sidebar--docs).

### Example

\`\`\`tsx
const [tabs, setTabs] = useState<SidePanelTab[]>([]);
const [activeTabId, setActiveTabId] = useState<string>();
const [open, setOpen] = useState(false);
const [width, setWidth] = useState(storedWidth);

<div className="relative flex h-full">
  <main className="min-w-0 flex-1">…</main>
  <SidePanel
    tabs={tabs}
    activeTabId={activeTabId}
    onActiveTabChange={setActiveTabId}
    onTabClose={(id) => setTabs((t) => t.filter((tab) => tab.id !== id))}
    open={open}
    onOpenChange={setOpen}
    width={width}
    onWidthChange={setWidth}
    empty={<p className="p-4">Nothing open</p>}
  />
</div>
\`\`\`

### Limitations

- **Accessibility.** An \`<aside>\` labelled \`labels.region\` ("Side panel"); \`tablist\` / \`tab\` / \`tabpanel\` from Tabs with arrow-key navigation. A tablist may only hold tabs, so a closable tab advertises \`aria-keyshortcuts="Delete"\` and **Delete** / **Backspace** on it closes it (the WAI-ARIA tabs pattern); its × is a pointer target, hidden from assistive technology and out of the Tab order, with \`labels.close\` as its tooltip. For touch screen-reader users, who have no Delete key, the header carries a \`labels.close(activeTab.label)\` button for the active tab, outside the tablist and visually hidden until focused. Focus moves to the neighbouring tab once the host removes the closed one. The resize handle is a focusable \`role="separator"\` with \`aria-valuenow\`, arrows, Home / End and double-click to reset. When \`open\` is false the panel keeps its DOM but gets \`hidden\` + \`inert\`.
- **The panel never removes tabs or changes selection itself** — \`onTabClose\` and \`onActiveTabChange\` report intent; an unknown or missing \`activeTabId\` falls back to the first tab.
- **Responsive.** Below \`md\` it is an overlay (\`absolute inset-0\`) over the host's \`relative\` container with no resize handle. While open there, the panel inerts its siblings in the host container (reference-counted; an \`inert\` the host set itself and other side panels are left alone, so give each host container one SidePanel: two open overlays would stack with both reachable) and moves focus to the active tab, or the hide button; **Escape** hides it unless a handler inside called \`preventDefault()\`; hiding or unmounting releases them, and crossing the \`md\` breakpoint while open applies or releases the overlay. At either breakpoint, hiding returns focus to the element focused when the panel opened unless the host has moved it, so keep that opener mounted while the panel is open. Keep anything that must stay reachable outside that container; from \`md\` it is an in-flow column whose width comes from \`--side-panel-width\`, clamped to \`minWidth\`–\`maxWidth\` and never wider than leaves the rest of the parent container 320px (measured with \`ResizeObserver\`; it re-clamps as the container shrinks).
- **RTL.** Logical properties throughout: the panel sits at the inline end (left in RTL), its border and resize handle mirror, ArrowLeft / ArrowRight on the handle follow the visual direction, and the hide icon flips. The sample code tab is an LTR island because source code reads left-to-right.
- **Theming.** Semantic tokens only (\`bg-background\`, \`border-border\`, \`text-muted-foreground\`); dark mode and brands follow.
- **i18n.** English defaults in \`defaultSidePanelLabels\`; override any of them with \`labels\` (\`close\` is a function of the tab label).
- **Dependencies.** \`lucide-react\` icons; no chat, router or data-access dependency.`,
      },
    },
    catalog: {
      entry: '@mieweb/ui',
      relationships: [
        {
          type: 'uses',
          target: 'navigation-tabs',
          why: 'The tab strip and panels are Tabs, with forceMount so content stays alive.',
        },
        {
          type: 'uses',
          target: 'actions-button',
          why: 'The hide control is an icon Button.',
        },
      ],
    },
  },
  tags: ['autodocs', 'scope:general-purpose', 'maturity:experimental'],
  argTypes: {
    tabs: {
      control: false,
      description:
        'Open items: `{ id, label, icon?, content, closable?, actions? }`. Ids may contain any characters.',
    },
    activeTabId: {
      control: false,
      description:
        'Controlled active tab id; falls back to the first tab when undefined or unknown.',
    },
    onActiveTabChange: {
      description: 'Called with the original tab id when a tab is selected.',
    },
    onTabClose: {
      description:
        'Called with the tab id from its close button or Delete / Backspace. Omit to hide every close button.',
    },
    open: {
      control: false,
      description:
        'Controlled visibility. A hidden panel stays mounted (`hidden` + `inert`).',
    },
    onOpenChange: {
      description: 'The hide button calls `onOpenChange(false)`.',
    },
    width: {
      control: false,
      description: 'Controlled width in px; uncontrolled when undefined.',
    },
    defaultWidth: {
      description:
        'Initial uncontrolled width and double-click reset target (px).',
    },
    minWidth: { description: 'Narrowest width the handle allows (px).' },
    maxWidth: { description: 'Widest width the handle allows (px).' },
    onWidthChange: {
      description:
        'Called with the final clamped width after a drag ends or a key press.',
    },
    actions: {
      control: false,
      description: 'Panel-level header actions, rendered before hide.',
    },
    empty: {
      control: false,
      description: 'Rendered when `tabs` is empty.',
    },
    labels: {
      control: false,
      description:
        'Overrides for `region`, `tabList`, `hide`, `close(label)` and `resize`.',
    },
  },
};

export default meta;
type Story = StoryObj<typeof SidePanel>;

const frame = 'relative flex h-[560px] overflow-hidden border-border border-b';

function MainArea({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children?: React.ReactNode;
}) {
  return (
    <main className="flex min-w-0 flex-1 flex-col gap-3 p-6">
      <div className="flex items-center gap-2">
        <h2 className="text-lg font-semibold">Workspace</h2>
        {/* Stays mounted while the panel is open: the panel returns focus
            here when it hides. */}
        <Button
          variant="outline"
          size="sm"
          aria-pressed={open}
          onClick={() => onOpenChange(!open)}
          leftIcon={
            <PanelRightOpen aria-hidden="true" className="rtl:-scale-x-100" />
          }
        >
          Panel
        </Button>
      </div>
      {children}
    </main>
  );
}

/** Three tabs: source code, a sandboxed `srcdoc` iframe, and pinned notes. */
export const Default: Story = {
  render: function Render(args) {
    const { panel, reset } = useSidePanelDemo();
    return (
      <div className={frame}>
        <MainArea open={panel.open} onOpenChange={panel.onOpenChange}>
          <p className="text-muted-foreground max-w-prose text-sm">
            Drag the panel&apos;s edge or focus it and use the arrow keys. Close
            a tab with its × button or Delete.
          </p>
        </MainArea>
        <SidePanel
          {...args}
          {...panel}
          actions={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Reopen sample tabs"
              title="Reopen sample tabs"
              onClick={reset}
            >
              <RotateCcw aria-hidden="true" />
            </Button>
          }
        />
      </div>
    );
  },
};

/** No open items: the `empty` slot renders below the header. */
export const Empty: Story = {
  render: function Render(args) {
    const [open, setOpen] = React.useState(true);
    return (
      <div className={frame}>
        <MainArea open={open} onOpenChange={setOpen} />
        <SidePanel
          {...args}
          tabs={[]}
          onActiveTabChange={() => {}}
          open={open}
          onOpenChange={setOpen}
          empty={
            <p className="text-muted-foreground p-6 text-sm">
              Nothing open. Items you open appear here.
            </p>
          }
        />
      </div>
    );
  },
};

/**
 * Starts hidden. Type in the Notes tab, hide the panel, then show it again:
 * the text and the iframe survive because the panel never unmounts.
 */
export const Hidden: Story = {
  render: function Render(args) {
    const { panel } = useSidePanelDemo({
      initialOpen: false,
      initialTabId: 'notes',
    });
    return (
      <div className={frame}>
        <MainArea open={panel.open} onOpenChange={panel.onOpenChange} />
        <SidePanel {...args} {...panel} />
      </div>
    );
  },
};

/** The panel beside `AIChat`, opened and closed from the chat's toolbar. */
export const BesideAIChat: Story = {
  render: function Render(args) {
    const { panel } = useSidePanelDemo();
    return (
      <div className={frame}>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="border-border flex items-center justify-end border-b p-2">
            <Button
              variant="ghost"
              size="sm"
              aria-pressed={panel.open}
              onClick={() => panel.onOpenChange(!panel.open)}
              leftIcon={
                <PanelRightOpen
                  aria-hidden="true"
                  className="rtl:-scale-x-100"
                />
              }
            >
              Files
            </Button>
          </div>
          <div className="min-h-0 flex-1">
            <AIChat
              messages={sampleMessages}
              suggestions={suggestedActions}
              height="100%"
              onSendMessage={() => {}}
            />
          </div>
        </div>
        <SidePanel {...args} {...panel} />
      </div>
    );
  },
};

/** Below `md` the panel overlays its container and the resize handle is hidden. */
export const Mobile: Story = {
  ...Default,
  globals: { viewport: { value: 'mobile1', isRotated: false } },
};
