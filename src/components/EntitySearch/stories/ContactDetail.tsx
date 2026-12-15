import * as React from 'react';
import { DateTime } from 'luxon';
import {
  ArrowLeft,
  Bookmark,
  Building2,
  LockKeyhole,
  MapPin,
  ShieldCheck,
  ShieldAlert,
  Smartphone,
  UnlockKeyhole,
  type LucideIcon,
} from 'lucide-react';
import type { ContactIdentifierOption } from '../../ContactImport';
import { identifierDetailFields } from '../demo/identifierCatalog';
import { contactImportLabels } from '../../ContactImport/contactImportLabels';
import { contactDetailFields } from '../../ContactImport/contactMethodLabels';
import { Avatar } from '../../Avatar';
import { Button } from '../../Button';
import './contactDialogs.css';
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
import { createPersonFormatter } from '../personDemographics';
import { clients, type RecordRef } from './useDirectorySearch';
import type { LocalRecord } from './localDirectory';
import type { WorkbenchCopy } from './workbenchLabels';

const sourceIcons: Record<string, LucideIcon> = {
  local: MapPin,
  phone: Smartphone,
  corporate: Building2,
  protected: ShieldCheck,
};

function expired(value: EntitySearchDetail) {
  return (
    value.expiresAt !== undefined &&
    !(DateTime.fromISO(value.expiresAt).toMillis() > DateTime.now().toMillis())
  );
}

interface Props {
  record: RecordRef;
  local?: LocalRecord;
  localDirectory?: 'local' | 'phone';
  identifierOptions: readonly ContactIdentifierOption[];
  locale?: string;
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
  localDirectory = 'local',
  identifierOptions,
  locale = 'en',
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
  // Withdraw identity while the server processes an explicit re-mask.
  const remasking = pending && loaded?.state === 'visible';
  const remoteDetail =
    remasking || (loaded && expired(loaded)) ? undefined : loaded;
  const detail = isLocal ? local : remoteDetail;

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
        if (!controller.signal.aborted) {
          setLoaded(expired(value) ? undefined : value);
          setError(expired(value));
        }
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
        setLoaded(expired(value) ? undefined : value);
        setError(expired(value));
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
  const titleId = React.useId();
  const formatPerson = React.useMemo(
    () => createPersonFormatter(locale, 'long'),
    [locale]
  );
  const { age, birthDate } = formatPerson(detail);
  const visible = detail?.state === 'visible';
  const directory = isLocal
    ? localDirectory
    : (record.source as EntitySearchRemoteSource);
  const SourceIcon = sourceIcons[directory];
  const contactFields = isLocal && visible ? local?.contactFields : undefined;
  const structuredName =
    contactFields &&
    [
      contactFields.namePrefix,
      contactFields.firstName,
      contactFields.middleName,
      contactFields.lastName,
      contactFields.nameSuffix,
    ]
      .filter(Boolean)
      .join(' ');
  const importLabels = contactImportLabels(locale);
  const groups = [
    {
      label: copy.personalDetails,
      fields: [
        [
          copy.name,
          structuredName !== detail?.label ? structuredName : undefined,
        ],
        [copy.age, age],
        [copy.birthDate, birthDate],
      ],
    },
    {
      label: copy.methods,
      fields: contactFields
        ? contactDetailFields(contactFields, importLabels)
        : [
            [copy.telephone, visible ? detail?.phone : undefined],
            [copy.email, visible ? detail?.email : undefined],
          ],
    },
    {
      label: importLabels.identifiers,
      fields: identifierDetailFields(
        visible
          ? (contactFields?.identifiers ?? remoteDetail?.identifiers)
          : undefined,
        identifierOptions
      ),
    },
    {
      label: copy.clinical,
      fields: [
        [copy.appointment, remoteDetail?.appointment],
        [copy.complaint, remoteDetail?.complaint],
      ],
    },
  ];
  // A row summary may repeat a labeled detail (e.g. the appointment or phone).
  const values = new Set(
    groups.flatMap((group) =>
      group.fields.flatMap(([, value]) => value?.split('\n') ?? [])
    )
  );
  const summary = [
    ...new Set([
      ...(visible ? [detail?.role, detail?.company, detail?.secondary] : []),
      detail?.context,
    ]),
  ].filter((value) => value && !values.has(value) && value !== detail?.label);
  const notes = visible ? detail?.notes : undefined;
  return (
    <Modal
      open
      size={directory === 'protected' ? '3xl' : 'xl'}
      className="entity-dialog entity-contact-detail"
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      aria-labelledby={titleId}
    >
      <ModalBody
        role="region"
        aria-label={copy.details}
        tabIndex={0}
        className="entity-dialog__scroll focus-visible:outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        <ModalHeader className="entity-contact-detail__profile">
          {detail && (
            <Avatar
              className="entity-contact-detail__portrait"
              data-state={detail.state}
              aria-hidden="true"
              alt=""
              name={visible ? detail.label : undefined}
              src={visible ? detail.photoUrl : undefined}
              fallback={
                !visible ? (
                  <LockKeyhole />
                ) : detail.kind === 'organization' ? (
                  <Building2 />
                ) : undefined
              }
            />
          )}
          <div className="entity-contact-detail__identity">
            <div className="entity-contact-detail__source">
              <span>
                <SourceIcon aria-hidden="true" />
                {copy[directory]}
              </span>
              {detail?.state === 'masked' && (
                <span className="entity-contact-detail__masked">
                  {copy.masked}
                </span>
              )}
            </div>
            <ModalTitle className="entity-dialog__title" id={titleId}>
              {detail?.label ?? copy.details}
            </ModalTitle>
            {summary.length > 0 && (
              <p>
                {summary.map((value, index) => (
                  <React.Fragment key={value}>
                    {index > 0 && <span aria-hidden="true"> · </span>}
                    <span>{value}</span>
                  </React.Fragment>
                ))}
              </p>
            )}
          </div>
        </ModalHeader>
        {error ? (
          <p className="entity-dialog__message" role="alert">
            {copy.unavailable}
          </p>
        ) : !detail ? (
          <p className="entity-dialog__message" role="status">
            {copy.read}
          </p>
        ) : (
          <div className="entity-contact-detail__body">
            {detail.state === 'masked' && (
              <p className="entity-contact-detail__notice">
                <LockKeyhole aria-hidden="true" />
                {copy.maskedIdentity}
              </p>
            )}
            {groups.map(({ label, fields }) => {
              const shown = fields.filter(
                ([, value]) => value !== undefined && value !== ''
              );
              return shown.length ? (
                <section className="entity-contact-detail__section" key={label}>
                  <h3>{label}</h3>
                  <dl>
                    {shown.map(([name, value], index) => (
                      <div key={index}>
                        <dt>{name}</dt>
                        <dd dir="auto" className="whitespace-pre-line">
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ) : null;
            })}
            {notes && notes.length > 0 && (
              <section className="entity-contact-detail__section">
                <h3>{copy.notes}</h3>
                <ul className="entity-contact-detail__notes">
                  {notes.map((note, index) => (
                    <li key={index} className="whitespace-pre-wrap">
                      {note}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {loaded?.expiresAt && (
              <p className="entity-contact-detail__expiry">
                {copy.expires}{' '}
                <time dateTime={loaded.expiresAt}>
                  {new Date(loaded.expiresAt).toLocaleTimeString(locale)}
                </time>
              </p>
            )}
          </div>
        )}
      </ModalBody>
      <ModalFooter className="entity-dialog__footer">
        <Button
          variant="outline"
          leftIcon={
            <ArrowLeft
              className="entity-dialog__back-icon"
              aria-hidden="true"
            />
          }
          onClick={onClose}
        >
          {copy.close}
        </Button>
        {detail && (
          <Button
            variant="outline"
            aria-pressed={saved}
            leftIcon={
              <Bookmark
                fill={saved ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
            }
            onClick={onToggleSaved}
          >
            {saved ? copy.forget : copy.bookmark}
          </Button>
        )}
        {detail &&
          loaded &&
          (loaded.canReveal ||
            (loaded.state === 'visible' &&
              (loaded.canRemask ?? (!!loaded.expiresAt && !sessionId)))) && (
            <Button
              isLoading={pending}
              leftIcon={
                visible ? (
                  <LockKeyhole aria-hidden="true" />
                ) : (
                  <UnlockKeyhole aria-hidden="true" />
                )
              }
              onClick={updateReveal}
            >
              {loaded.state === 'masked' ? copy.unmask : copy.remask}
            </Button>
          )}
        {onBreakGlass && (
          <Button
            variant="outline"
            data-action="access"
            leftIcon={<ShieldAlert aria-hidden="true" />}
            onClick={onBreakGlass}
          >
            {copy.start}
          </Button>
        )}
      </ModalFooter>
    </Modal>
  );
}
