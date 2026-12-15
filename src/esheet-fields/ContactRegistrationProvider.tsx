import { forwardRef, type ReactNode } from 'react';
import {
  ContactImportDialog as SharedContactDialog,
  type ContactImportDialogProps,
} from '../components/ContactImport/ContactImportDialog';
import { RegistrationRuntimeContext } from '../components/ContactImport/registrationRuntime';
import {
  EntitySearch as SharedEntitySearch,
  type EntitySearchProps,
} from '../components/EntitySearch/EntitySearch';

const loadRegistration = () =>
  import('../components/ContactImport/ContactRegistrationFields');

/** Enable authored registration forms for shared contact dialogs anywhere in this tree. */
export function ContactRegistrationProvider({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <RegistrationRuntimeContext.Provider value={loadRegistration}>
      {children}
    </RegistrationRuntimeContext.Provider>
  );
}

export function ContactImportDialog(props: ContactImportDialogProps) {
  return (
    <ContactRegistrationProvider>
      <SharedContactDialog {...props} />
    </ContactRegistrationProvider>
  );
}

export const EntitySearch = forwardRef<HTMLElement, EntitySearchProps>(
  function EntitySearch(props, ref) {
    return (
      <ContactRegistrationProvider>
        <SharedEntitySearch {...props} ref={ref} />
      </ContactRegistrationProvider>
    );
  }
);
