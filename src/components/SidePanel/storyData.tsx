import * as React from 'react';
import type { SidePanelTab } from './SidePanel';

/** A harmless, network-free iframe document for the preview tab. */
export const previewSrcDoc = `<!doctype html>
<html><body style="font-family: system-ui, sans-serif; padding: 1rem">
<h1 style="font-size: 1.25rem">Preview</h1>
<p>This iframe uses <code>srcdoc</code>, so it never touches the network.
It keeps its state (and does not reload) while you switch tabs or hide the panel.</p>
<button onclick="this.textContent = 'Clicked ' + (++window.n || (window.n = 1)) + ' times'">
Click me</button>
</body></html>`;

export const sampleFile = `export function greet(name: string): string {
  return \`Hello, \${name}!\`;
}
`;

/** The three sample items the stories open in the panel. */
export function sampleTabs(): SidePanelTab[] {
  return [
    {
      id: 'src/greet.ts',
      label: 'greet.ts',
      content: (
        // Source code reads left-to-right even in RTL locales.
        <pre dir="ltr" className="m-0 p-4 font-mono text-sm whitespace-pre">
          {sampleFile}
        </pre>
      ),
    },
    {
      id: 'preview://greet demo',
      label: 'Preview',
      content: (
        <iframe
          title="Greeting preview"
          srcDoc={previewSrcDoc}
          sandbox="allow-scripts"
          className="block h-full min-h-80 w-full border-0 bg-white"
        />
      ),
    },
    {
      id: 'notes',
      label: 'Notes',
      closable: false,
      content: (
        <div className="p-4">
          <textarea
            aria-label="Notes"
            placeholder="Type here, then switch tabs or hide the panel…"
            className="border-border bg-background text-foreground min-h-40 w-full rounded-lg border p-2"
          />
        </div>
      ),
    },
  ];
}

/** Host-owned tab, selection and visibility state, as an app would keep it. */
export function useSidePanelDemo({
  initialOpen = true,
  initialTabId,
}: { initialOpen?: boolean; initialTabId?: string } = {}) {
  const [tabs, setTabs] = React.useState(sampleTabs);
  const [activeTabId, setActiveTabId] = React.useState<string | undefined>(
    initialTabId ?? tabs[0]?.id
  );
  const [open, setOpen] = React.useState(initialOpen);

  const closeTab = (id: string) => {
    const index = tabs.findIndex((t) => t.id === id);
    const next = tabs.filter((t) => t.id !== id);
    setTabs(next);
    if (id === activeTabId)
      setActiveTabId((next[index] ?? next[index - 1])?.id);
  };

  return {
    /** Spread onto `SidePanel`. */
    panel: {
      tabs,
      activeTabId,
      onActiveTabChange: setActiveTabId,
      onTabClose: closeTab,
      open,
      onOpenChange: setOpen,
    },
    reset: () => {
      setTabs(sampleTabs());
      setActiveTabId(sampleTabs()[0]?.id);
    },
  };
}
