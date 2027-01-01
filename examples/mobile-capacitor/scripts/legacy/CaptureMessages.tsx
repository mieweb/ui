import type { ReactNode } from 'react';

// #935 predates the public MessagesProvider export in #939.
export function CaptureMessages({
  children,
}: {
  lang: string;
  children: ReactNode;
}) {
  return children;
}
