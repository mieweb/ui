import { useEffect, useLayoutEffect } from 'react';

/**
 * Layout timing in the browser, passive on the server: React's server
 * renderer warns on every useLayoutEffect call, even for a disabled listener
 * in a closed overlay.
 */
export const useIsomorphicLayoutEffect =
  typeof document !== 'undefined' ? useLayoutEffect : useEffect;
