import { createContext } from 'react';

/** The optional eSheet entry supplies its loader to the shared contact workflow. */
export const RegistrationRuntimeContext = createContext<
  (() => Promise<typeof import('./ContactRegistrationFields')>) | undefined
>(undefined);
