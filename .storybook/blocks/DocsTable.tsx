import { createElement, type ComponentProps } from 'react';
import { Markdown } from '@storybook/addon-docs/blocks';

export function DocsTable(props: ComponentProps<'table'>) {
  return (
    <div
      className="docs-table-scroll"
      role="group"
      aria-label="Documentation table"
      tabIndex={0}
    >
      <table {...props} />
    </div>
  );
}

// Imported READMEs use Storybook's Markdown renderer, outside the MDX component map.
export function DocsMarkdown({ children }: { children: string }) {
  return (
    <Markdown
      options={{
        createElement: (tag, props, ...children) =>
          createElement(tag === 'table' ? DocsTable : tag, props, ...children),
      }}
    >
      {children}
    </Markdown>
  );
}
