import { useRef } from 'react';
import {
  getContactMethods,
  type ContactImportDialogProps,
  type DuplicateCandidate,
} from '../../ContactImport';
import type {
  EntitySearchDetail,
  EntitySearchRow,
} from '../entitySearchClient';
import {
  useStoryContactCapture,
  type DemoImportScenario,
} from '../demo/contactImport';
import { useStoryIdentifierCatalog } from '../demo/identifierCatalog';
import { sameRecord, type LocalRecord } from './localDirectory';
import { clients, type RecordRef } from './useDirectorySearch';

function active(signal: AbortSignal) {
  return !signal.aborted && document.visibilityState !== 'hidden';
}

function visibleNow(row: EntitySearchRow) {
  return (
    row.state === 'visible' &&
    (row.expiresAt === undefined || Date.parse(row.expiresAt) > Date.now())
  );
}

function candidate(
  row: EntitySearchRow | LocalRecord | EntitySearchDetail
): DuplicateCandidate {
  const fields = 'contactFields' in row ? row.contactFields : undefined;
  // Only a detail read supplies phone/email; a search row can offer a permitted
  // secondary value. Never consult the mock's underlying contact database here.
  const phone = 'phone' in row ? row.phone : row.secondary;
  const email = 'email' in row ? row.email : row.secondary;
  return {
    ref: row.ref,
    source: row.source,
    label: row.label,
    state: 'visible',
    phones: fields
      ? getContactMethods(fields, 'phones').map(({ value }) => value)
      : phone
        ? [phone]
        : [],
    emails: fields
      ? getContactMethods(fields, 'emails').map(({ value }) => value)
      : email
        ? [email]
        : [],
    firstName: fields?.firstName,
    lastName: fields?.lastName,
    expiresAt: 'expiresAt' in row ? row.expiresAt : undefined,
  };
}

interface Props {
  locale: string;
  local: readonly LocalRecord[];
  remote: readonly EntitySearchRow[];
  sessionId?: string;
  scenario?: DemoImportScenario;
  allowNewIdentifierSystems?: boolean;
  onSave: ContactImportDialogProps['onSave'];
  onExisting: (record: EntitySearchRow) => void;
}

export function useDirectoryContactImport(props: Props) {
  const { locale, local, remote, sessionId, scenario } = props;
  const capture = useStoryContactCapture(locale, scenario);
  const catalog = useStoryIdentifierCatalog(
    locale,
    props.allowNewIdentifierSystems ?? false
  );
  const latest = useRef(props);
  latest.current = props;
  const available = [...local, ...remote].filter(visibleNow);
  async function viewExisting(target: RecordRef, signal: AbortSignal) {
    const current = () => {
      const { local, remote } = latest.current;
      return [...local, ...remote].find(
        (row) => sameRecord(target, row) && visibleNow(row)
      );
    };
    let row = current();
    if (!row || !active(signal)) return false;
    if (row.source === 'corporate' || row.source === 'protected') {
      // Access may have changed at the provider while the review was open.
      const result = await clients[row.source].read(
        row.ref,
        row.source === 'protected' ? sessionId : undefined,
        signal
      );
      if (
        !active(signal) ||
        !current() ||
        (row.source === 'protected' &&
          latest.current.sessionId !== sessionId) ||
        !sameRecord(result, target) ||
        !visibleNow(result)
      )
        return false;
      row = result;
    }
    latest.current.onExisting(row);
    return true;
  }
  return {
    ...catalog,
    locale,
    adapter: capture.adapter,
    ocrAssetRoot: capture.ocrAssetRoot,
    captureHint: capture.captureHint,
    destinations: [capture.localDestination],
    candidates: available.map(candidate),
    onViewExisting: viewExisting,
    onSave(contact, signal, response) {
      if (!active(signal)) return false;
      capture.checkSave?.();
      return latest.current.onSave(contact, signal, response);
    },
  } satisfies Omit<ContactImportDialogProps, 'initialName' | 'onClose'>;
}
