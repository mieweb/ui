import * as React from 'react';

/**
 * The `editor` a ChatComposer uses when its prop is omitted. Internal: not
 * exported from the package, so apps always default to `'plain'`. Storybook's
 * preview provides `'rich'` to show the rich input on every chat story.
 */
export const ChatComposerEditorDefault = React.createContext<'plain' | 'rich'>(
  'plain'
);
