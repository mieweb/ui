import * as React from 'react';
import { Button } from '../../Button';
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from '../../Modal';
import type {
  EntitySearchDetail,
  EntitySearchRemoteSource,
} from '../entitySearchClient';
import { clients, type RecordRef } from './useDirectorySearch';
import type { LocalRecord } from './localDirectory';
import type { WorkbenchCopy } from './workbenchLabels';

interface Props {
  record: RecordRef;
  local?: LocalRecord;
  sessionId?: string;
  copy: WorkbenchCopy;
  saved: boolean;
  onToggleSaved: () => void;
  onClose: () => void;
  onAccessChange: () => void;
  onReveal: (ref: string, sessionId?: string) => Promise<EntitySearchDetail>;
  onBreakGlass?: () => void;
}

export function ContactDetail({
  record,
  local,
  sessionId,
  copy,
  saved,
  onToggleSaved,
  onClose,
  onAccessChange,
  onReveal,
  onBreakGlass,
}: Props) {
  const [loaded, setLoaded] = React.useState<EntitySearchDetail>();
  const [error, setError] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [revision, setRevision] = React.useState(0);
  const isLocal = record.source === 'local';
  const client = isLocal
    ? undefined
    : clients[record.source as EntitySearchRemoteSource];
  const live = React.useRef(false);
  const detail = isLocal ? local : loaded;

  React.useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  React.useEffect(() => {
    if (!client) return;
    const controller = new AbortController();
    setLoaded(undefined);
    setError(false);
    void client
      .read(record.ref, sessionId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setLoaded(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [record.ref, client, sessionId, revision]);
  React.useEffect(() => {
    if (!loaded?.expiresAt) return;
    const timeout = window.setTimeout(
      () => {
        setLoaded(undefined);
        setRevision((n) => n + 1);
        onAccessChange();
      },
      Math.max(0, Date.parse(loaded.expiresAt) - Date.now())
    );
    return () => window.clearTimeout(timeout);
  }, [loaded, onAccessChange]);
  async function updateReveal() {
    if (!client || pending || !loaded) return;
    setPending(true);
    try {
      const action = loaded.state === 'masked' ? onReveal : client.remask;
      const value = await action(record.ref, sessionId);
      if (live.current) {
        setLoaded(value);
        setError(false);
        onAccessChange();
      }
    } catch {
      if (live.current) {
        setLoaded(undefined);
        setError(true);
        onAccessChange();
      }
    } finally {
      if (live.current) setPending(false);
    }
  }
  const fields: [string, string | number | undefined][] = [
    [copy.telephone, detail?.phone],
    [copy.email, detail?.email],
    [copy.age, loaded?.age],
    [copy.appointment, loaded?.appointment],
    [copy.complaint, loaded?.complaint],
  ];
  const titleId = React.useId();
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      aria-labelledby={titleId}
    >
      <ModalHeader>
        <ModalTitle id={titleId}>{detail?.label ?? copy.details}</ModalTitle>
      </ModalHeader>
      <ModalBody>
        {error ? (
          <p role="alert">{copy.unavailable}</p>
        ) : !detail ? (
          <p role="status">{copy.read}</p>
        ) : (
          <>
            {detail.context && <p>{detail.context}</p>}
            <dl className="space-y-3">
              {fields.map(([name, value]) =>
                value === undefined ? null : (
                  <div key={name}>
                    <dt className="text-muted-foreground text-sm">{name}</dt>
                    <dd className="break-words">{value}</dd>
                  </div>
                )
              )}
            </dl>
          </>
        )}
      </ModalBody>
      <ModalFooter className="flex-wrap">
        <Button variant="outline" onClick={onClose}>
          {copy.close}
        </Button>
        {detail && (
          <Button
            variant="outline"
            aria-pressed={saved}
            onClick={onToggleSaved}
          >
            {saved ? copy.forget : copy.bookmark}
          </Button>
        )}
        {loaded &&
          (loaded.canReveal ||
            (loaded.expiresAt && !sessionId && loaded.state === 'visible')) && (
            <Button isLoading={pending} onClick={updateReveal}>
              {loaded.state === 'masked' ? copy.unmask : copy.remask}
            </Button>
          )}
        {onBreakGlass && (
          <Button variant="outline" onClick={onBreakGlass}>
            {copy.start}
          </Button>
        )}
      </ModalFooter>
    </Modal>
  );
}
