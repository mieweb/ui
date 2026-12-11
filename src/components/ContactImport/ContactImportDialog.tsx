import * as React from 'react';
import type { FormDefinition, FormResponse } from '@esheet/core';
import { createPortal } from 'react-dom';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  ContactRound,
  IdCard,
  QrCode,
  UserPlus,
} from 'lucide-react';
import { Button } from '../Button';
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from '../Modal';
import { useKeyboardInset } from '../../hooks/useKeyboardInset';
import {
  ContactDraftEditor,
  ContactDestinationField,
  draftName,
} from './ContactDraftEditor';
import {
  findContactDuplicates,
  type DuplicateCandidate,
} from './contactDuplicates';
import {
  parseScannedContact,
  normalizeContactIdentifierOption,
  type ContactIdentifierOption,
  type ContactIdentifierOptionRequest,
  type ContactIdentifierPickerOptions,
  type ContactCaptureAdapter,
  type ContactScanCapabilities,
  type ContactDraft,
  type ScanMode,
} from './contactImport';
import {
  contactImportLabels,
  type ContactImportLabels,
} from './contactImportLabels';
import { formatScanDetails } from './scanDetails';
import { contactDetailFields } from './contactMethodLabels';
import {
  projectRegistrationDraft,
  type ContactIdentifierRequest,
  type ContactRegistrationPolicy,
} from './contactRegistrationPolicy';
import {
  compileContactRegistrationForm,
  contactRegistrationFormSections,
  projectRegistrationFormScalars,
} from './contactRegistrationForm';
import { RegistrationRuntimeContext } from './registrationRuntime';
import { useBrowserContactCapture } from './useBrowserContactCapture';

export interface NewContact {
  name: string;
  kind: 'person' | 'organization';
  draft: ContactDraft;
  /** Allocate these identifiers at the destination when creating the contact. */
  identifierRequests?: readonly ContactIdentifierRequest[];
  /** Included only when the user elected to copy the full scan into Notes. */
  scanNotes?: string;
  destination?: string;
}
export interface ContactDestination {
  id: string;
  label: string;
  kinds: readonly NewContact['kind'][];
  /** Allows opt-in Notes at this destination, subject to the adapter’s permission. */
  contactNotes?: boolean | null;
}
export type ContactImportCloseReason = 'cancel' | 'saved' | 'existing';
const unknownCapabilities: ContactScanCapabilities = {};
const noCandidates: readonly DuplicateCandidate[] = [];

type Outcome = void | boolean | Promise<void | boolean>;
type CandidateRef = Pick<DuplicateCandidate, 'source' | 'ref'>;
interface PendingRequest {
  controller: AbortController;
  nativeHandoff: boolean;
  captureAdapter?: ContactCaptureAdapter;
  mode?: ScanMode;
  includesNotes?: boolean;
  opening?: CandidateRef;
}

function readableCandidate(
  candidates: readonly DuplicateCandidate[],
  target: CandidateRef
) {
  return candidates.find(
    (item) =>
      item.source === target.source &&
      item.ref === target.ref &&
      item.state === 'visible' &&
      (item.expiresAt === undefined || Date.parse(item.expiresAt) > Date.now())
  );
}

export interface ContactImportDialogProps extends ContactIdentifierPickerOptions {
  locale?: string;
  dir?: React.HTMLAttributes<HTMLDivElement>['dir'];
  labels?: Partial<ContactImportLabels>;
  title?: string;
  initialName?: string;
  /** Native eSheet definition used for manual registration and review of a scan. */
  registrationTemplate?: FormDefinition;
  /** Omit to discover camera and recognition support in the browser. */
  adapter?: ContactCaptureAdapter;
  /** URL of the host’s local OCR assets for browser business-card recognition. */
  ocrAssetRoot?: string;
  /** Currently visible records. Supply refreshed projections when permission changes. */
  candidates?: readonly DuplicateCandidate[];
  destinations?: readonly ContactDestination[];
  captureHint?: string;
  /** Resolve false on cancellation. Reject with CONTACT_PERMISSION or CONTACT_RESTRICTED on denial. */
  onSave: (
    contact: NewContact,
    signal: AbortSignal,
    /** Native answers keyed by the authored question IDs, available for eSheet registrations. */
    registrationResponse?: FormResponse
  ) => Outcome;
  /** Check current permission before showing this contact; false leaves the review open. */
  onViewExisting?: (
    candidate: DuplicateCandidate,
    signal: AbortSignal
  ) => Outcome;
  onClose: (reason: ContactImportCloseReason) => void;
}

type Screen =
  | { stage: 'choose' }
  | { stage: 'review'; draft: ContactDraft; text: string; unmapped: boolean }
  | { stage: 'edit'; draft: ContactDraft; notes?: string };
type Problem =
  | 'cameraDenied'
  | 'cameraUnavailable'
  | 'emptyScan'
  | 'scanFailed'
  | 'saveDenied'
  | 'saveUnavailable'
  | 'numberingSystemFailed'
  | 'saveFailed'
  | 'notesRevoked'
  | 'settingsFailed'
  | 'existingUnavailable';
const modes = [
  { mode: 'manual', hint: 'manualHint', Icon: UserPlus },
  { mode: 'businessCard', hint: 'businessCardHint', Icon: ContactRound },
  { mode: 'qr', hint: 'qrHint', Icon: QrCode },
  { mode: 'driversLicense', hint: 'driversLicenseHint', Icon: IdCard },
] as const;

function problemFor(reason: unknown, capture: boolean): Problem {
  const code =
    typeof reason === 'object' && reason && 'code' in reason
      ? reason.code
      : reason instanceof Error
        ? reason.message
        : reason;
  if (capture) {
    if (code === 'SCAN_PERMISSION') return 'cameraDenied';
    if (code === 'SCAN_UNAVAILABLE') return 'cameraUnavailable';
    if (
      [
        'SCAN_EMPTY',
        'scanInvalid',
        'scanUnsupported',
        'scanNoContactDetails',
      ].includes(String(code))
    )
      return 'emptyScan';
    return 'scanFailed';
  }
  if (
    [
      'CONTACT_PERMISSION',
      'CONTACT_DENIED',
      'CONTACT_RESTRICTED',
      'denied',
      'restricted',
    ].includes(String(code))
  )
    return 'saveDenied';
  if (code === 'CONTACT_UNAVAILABLE' || code === 'unavailable')
    return 'saveUnavailable';
  return 'saveFailed';
}

/** Mount while adding. A change in the host’s writable scope discards the current draft. */
export function ContactImportDialog(props: ContactImportDialogProps) {
  const form = props.registrationTemplate;
  const loadRuntime = React.useContext(RegistrationRuntimeContext);
  const [runtime, setRuntime] = React.useState<
    typeof import('./ContactRegistrationFields') | null
  >();
  React.useEffect(() => {
    if (!form || !loadRuntime || runtime !== undefined) return;
    let active = true;
    loadRuntime().then(
      (module) => {
        if (active)
          setRuntime(module.registrationRendererAvailable ? module : null);
      },
      () => {
        if (active) setRuntime(null);
      }
    );
    return () => {
      active = false;
    };
  }, [form, loadRuntime, runtime]);
  const registration = React.useMemo(() => {
    if (form === undefined) return undefined;
    if (!form) return 'invalid' as const;
    if (!loadRuntime) return 'unavailable' as const;
    if (runtime === undefined) return 'loading' as const;
    if (runtime === null) return 'unavailable' as const;
    try {
      const parsed = runtime.formDefinitionSchema.safeParse(form);
      if (parsed.success) {
        return compileContactRegistrationForm(
          parsed.data,
          props.identifierOptions
        );
      }
    } catch {
      /* A malformed binding or an unavailable issuer blocks registration. */
    }
    return 'invalid' as const;
  }, [form, loadRuntime, runtime, props.identifierOptions]);
  const scope = JSON.stringify([
    props.initialName,
    form,
    typeof registration === 'object' ? registration.identifiers : undefined,
    props.destinations?.map(({ id, kinds }) => [id, kinds]),
  ]);
  // The dialog portals into the owning document after hydration.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  return mounted ? (
    <ContactImportSession
      key={scope}
      {...props}
      registration={registration}
      registrationFields={runtime?.default}
    />
  ) : null;
}

function ContactImportSession({
  locale = 'en',
  dir,
  labels,
  title,
  initialName = '',
  registrationTemplate: registrationForm,
  registration,
  registrationFields,
  adapter: hostAdapter,
  ocrAssetRoot,
  candidates = noCandidates,
  destinations,
  captureHint,
  identifierOptions,
  onCreateIdentifierOption,
  onViewExisting,
  onSave,
  onClose,
}: ContactImportDialogProps & {
  registration?:
    | ContactRegistrationPolicy
    | 'loading'
    | 'invalid'
    | 'unavailable';
  registrationFields?: typeof import('./ContactRegistrationFields').default;
}) {
  useKeyboardInset();
  const copy = { ...contactImportLabels(locale), ...labels };
  const registrationPolicy =
    typeof registration === 'object' ? registration : undefined;
  const templateValid = typeof registration !== 'string';
  const [cameraActions, setCameraActions] =
    React.useState<HTMLDivElement | null>(null);
  const browser = useBrowserContactCapture({
    enabled: !hostAdapter,
    labels: copy,
    actionContainer: cameraActions,
    ocrAssetRoot,
  });
  const adapter = hostAdapter ?? browser.adapter;
  const [screen, setScreen] = React.useState<Screen>({ stage: 'choose' });
  const [expanded, setExpanded] = React.useState(false);
  const [includeNotes, setIncludeNotes] = React.useState(false);
  const [busy, setBusy] = React.useState<
    'scanning' | 'saving' | 'checking' | 'addingNumberingSystem'
  >();
  const [creatingFor, setCreatingFor] = React.useState<number>();
  const [problem, setProblem] = React.useState<Problem>();
  const [unavailable, setUnavailable] = React.useState<string[]>([]);
  const [destination, setDestination] = React.useState(destinations?.[0]?.id);
  const destinationNotes = destinations?.find(
    (entry) => entry.id === destination
  )?.contactNotes;
  const collectNotes =
    !registrationForm ||
    (templateValid &&
      contactRegistrationFormSections(registrationForm).some(
        ({ part }) => part === 'notes'
      ));
  const contactNotes = !collectNotes
    ? undefined
    : destinationNotes === false || adapter.contactNotes === false
      ? false
      : destinationNotes === null || adapter.contactNotes === null
        ? null
        : (destinationNotes ?? adapter.contactNotes);
  const [clock, tick] = React.useReducer((n) => n + 1, 0);
  const request = React.useRef<PendingRequest | undefined>(undefined);
  const latestCandidates = React.useRef(candidates);
  const activity = React.useRef<'active' | 'inactive' | 'background'>('active');
  const [inactive, setInactive] = React.useState(false);
  const resume = React.useRef<(() => void) | undefined>(undefined);
  const cancelRequest = React.useCallback(() => {
    request.current?.controller.abort();
    request.current = undefined;
    resume.current?.();
    resume.current = undefined;
  }, []);
  const [observed, setObserved] = React.useState<{
    owner: ContactCaptureAdapter;
    initial?: ContactScanCapabilities;
    value: ContactScanCapabilities;
  }>();
  const initial = adapter.capabilities;
  const capabilities =
    observed?.owner === adapter &&
    (adapter.observeCapabilities || observed.initial === initial)
      ? observed.value
      : (initial ?? unknownCapabilities);
  const checkCapture = React.useCallback(
    (value: ContactScanCapabilities) => {
      const pending = request.current;
      if (!pending?.captureAdapter) return;
      if (
        pending.captureAdapter !== adapter ||
        (pending.mode && value[pending.mode] !== 'available')
      ) {
        cancelRequest();
        setBusy(undefined);
        setProblem(
          pending.mode && value[pending.mode] === 'denied'
            ? 'cameraDenied'
            : 'cameraUnavailable'
        );
      }
    },
    [adapter, cancelRequest]
  );
  React.useLayoutEffect(() => {
    let subscribed = true;
    const unsubscribe = adapter.observeCapabilities?.((value) => {
      if (!subscribed) return;
      if (Object.values(value).includes('available')) {
        setProblem((current) =>
          current === 'cameraDenied' || current === 'cameraUnavailable'
            ? undefined
            : current
        );
      }
      checkCapture(value);
      setObserved({ owner: adapter, initial: adapter.capabilities, value });
    });
    return () => {
      subscribed = false;
      unsubscribe?.();
    };
  }, [adapter, checkCapture]);
  React.useLayoutEffect(
    () => checkCapture(capabilities),
    [capabilities, checkCapture]
  );
  const withdrawExisting = React.useCallback(() => {
    cancelRequest();
    setBusy(undefined);
    setProblem('existingUnavailable');
  }, [cancelRequest]);
  React.useLayoutEffect(() => {
    latestCandidates.current = candidates;
    const opening = request.current?.opening;
    if (opening && !readableCandidate(candidates, opening)) withdrawExisting();
  }, [candidates, clock, withdrawExisting]);
  const clearNotes = React.useCallback(() => {
    setIncludeNotes(false);
    setScreen((current) =>
      current.stage === 'edit' && current.notes !== undefined
        ? { ...current, notes: undefined }
        : current
    );
  }, []);
  React.useLayoutEffect(() => {
    if (contactNotes === true) return;
    clearNotes();
    if (request.current?.includesNotes) {
      cancelRequest();
      setBusy(undefined);
      setProblem('notesRevoked');
    }
  }, [contactNotes, cancelRequest, clearNotes]);
  function changeDestination(id: string) {
    if (id === destination) return;
    clearNotes();
    setDestination(id);
  }
  const heading = React.useRef<HTMLHeadingElement>(null);
  const id = React.useId();
  const previousStage = React.useRef(screen.stage);
  const previousBusy = React.useRef(busy);
  const scanMode = React.useRef<ScanMode | undefined>(undefined);
  const detailRegion = React.useRef<HTMLElement>(null);
  const leaveNumberingSystem = React.useCallback(() => {
    cancelRequest();
    setBusy(undefined);
    setProblem(undefined);
    setCreatingFor(undefined);
  }, [cancelRequest]);
  React.useLayoutEffect(() => {
    if (!onCreateIdentifierOption && creatingFor !== undefined)
      leaveNumberingSystem();
  }, [onCreateIdentifierOption, creatingFor, leaveNumberingSystem]);
  const reset = React.useCallback(() => {
    setCreatingFor(undefined);
    setScreen({ stage: 'choose' });
    setIncludeNotes(false);
    setUnavailable([]);
    setExpanded(false);
    setProblem(undefined);
    setBusy(undefined);
  }, []);
  // Native permission sheets may suspend an unfinished camera or save operation.
  // A real background transition always invalidates both the request and its UI.
  React.useEffect(() => {
    function update(state: typeof activity.current) {
      activity.current = state;
      setInactive(state !== 'active');
      if (state === 'active') {
        resume.current?.();
        resume.current = undefined;
      } else if (state === 'background' || !request.current?.nativeHandoff) {
        cancelRequest();
        reset();
      }
    }
    if (adapter.observeActivity) {
      let subscribed = true;
      const unsubscribe = adapter.observeActivity((state) => {
        if (subscribed) update(state);
      });
      return () => {
        subscribed = false;
        unsubscribe();
      };
    }
    const visibility = () =>
      update(document.visibilityState === 'hidden' ? 'background' : 'active');
    visibility();
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [adapter, cancelRequest, reset]);
  React.useEffect(() => cancelRequest, [cancelRequest]);
  async function canFinish(signal: AbortSignal) {
    if (!signal.aborted && activity.current === 'inactive') {
      await new Promise<void>((resolve) => {
        resume.current = resolve;
      });
    }
    return !signal.aborted && activity.current === 'active';
  }
  React.useEffect(() => {
    // Permission and preview controls can disappear while they own keyboard focus.
    const lostCaptureFocus =
      previousBusy.current && !busy && document.activeElement === document.body;
    if (!inactive) {
      if (
        previousBusy.current === 'scanning' &&
        !busy &&
        screen.stage === 'choose'
      ) {
        const method =
          document.getElementById(id + '-choice-' + scanMode.current) ??
          document.getElementById(id + '-choice-manual');
        method?.focus();
      } else if (previousStage.current !== screen.stage || lostCaptureFocus) {
        heading.current?.focus({ preventScroll: true });
      }
    }
    previousStage.current = screen.stage;
    previousBusy.current = busy;
  }, [screen.stage, busy, inactive, id]);
  React.useEffect(() => {
    if (expanded) detailRegion.current?.scrollIntoView?.({ block: 'nearest' });
  }, [expanded]);
  React.useEffect(() => {
    if (screen.stage !== 'review') return;
    const now = Date.now();
    const earliest = candidates.reduce((deadline, candidate) => {
      const expiry = Date.parse(candidate.expiresAt ?? '');
      return expiry > now ? Math.min(deadline, expiry) : deadline;
    }, Infinity);
    if (!Number.isFinite(earliest)) return;
    const timer = window.setTimeout(
      tick,
      Math.min(earliest - now, 2_147_483_647)
    );
    return () => window.clearTimeout(timer);
  }, [candidates, screen.stage, clock]);
  const matches =
    screen.stage === 'review'
      ? findContactDuplicates(screen.draft, candidates).filter(
          ({ contact }) =>
            !unavailable.includes(JSON.stringify([contact.source, contact.ref]))
        )
      : [];
  const strong = matches.some((match) => match.strength === 'strong');
  function close(reason: ContactImportCloseReason = 'cancel') {
    if (reason === 'cancel') cancelRequest();
    request.current = undefined;
    reset();
    onClose(reason);
  }
  async function perform(
    task: NonNullable<typeof busy>,
    action: (signal: AbortSignal) => Promise<void>,
    failure: (reason: unknown) => Problem,
    context?: Partial<Omit<PendingRequest, 'controller'>>
  ) {
    if (request.current || activity.current !== 'active') return;
    const controller = new AbortController();
    request.current = {
      controller,
      nativeHandoff: task === 'scanning' || task === 'saving',
      ...context,
    };
    setBusy(task);
    setProblem(undefined);
    try {
      await action(controller.signal);
    } catch (error) {
      if (await canFinish(controller.signal)) setProblem(failure(error));
    } finally {
      if (request.current?.controller === controller) {
        request.current = undefined;
        setBusy(undefined);
      }
    }
  }
  function captureProblem(reason: unknown, mode?: ScanMode): Problem {
    const issue = problemFor(reason, true);
    if (issue === 'cameraDenied' || issue === 'cameraUnavailable') {
      const status = issue === 'cameraDenied' ? 'denied' : 'unavailable';
      const value: ContactScanCapabilities =
        issue === 'cameraUnavailable' && mode
          ? { ...capabilities, [mode]: status }
          : { qr: status, businessCard: status, driversLicense: status };
      setObserved({ owner: adapter, initial: adapter.capabilities, value });
    }
    return issue;
  }
  const canRequestCamera =
    !!adapter.requestCameraAccess &&
    Object.values(capabilities).includes('requestable');
  function enableCamera() {
    if (!canRequestCamera) return;
    void perform(
      'checking',
      async (signal) => {
        await adapter.requestCameraAccess?.(signal);
      },
      (reason) => captureProblem(reason),
      { captureAdapter: adapter, nativeHandoff: true }
    );
  }
  function capture(mode: ScanMode) {
    if (!templateValid || capabilities[mode] !== 'available') return;
    scanMode.current = mode;
    void perform(
      'scanning',
      async (signal) => {
        const result = await adapter.scan(mode, locale, signal);
        if (!(await canFinish(signal)) || result.status === 'cancelled') return;
        const { displayText } = formatScanDetails(mode, result);
        let draft: ContactDraft = {};
        try {
          const collected = projectRegistrationDraft(
            parseScannedContact(mode, result),
            registrationPolicy
          );
          const kind =
            collected.company && !draftName(collected)
              ? 'organization'
              : 'person';
          draft = registrationForm
            ? projectRegistrationFormScalars(collected, registrationForm, kind)
            : collected;
        } catch {
          /* Unsupported content remains available as inert text for review. */
        }
        const unmapped = Object.keys(draft).length === 0;
        setIncludeNotes(false);
        setUnavailable([]);
        setExpanded(unmapped);
        setScreen({ stage: 'review', draft, text: displayText, unmapped });
      },
      (reason) => captureProblem(reason, mode),
      { captureAdapter: adapter, mode }
    );
  }
  function view(source: string, ref: string) {
    if (screen.stage !== 'review' || !onViewExisting) return;
    const allowed = findContactDuplicates(screen.draft, candidates).some(
      (match) => match.contact.source === source && match.contact.ref === ref
    );
    const target = { source, ref };
    const candidate = allowed && readableCandidate(candidates, target);
    if (!candidate) {
      setProblem('existingUnavailable');
      return;
    }
    void perform(
      'checking',
      async (signal) => {
        const ok = await onViewExisting(candidate, signal);
        if (signal.aborted) return;
        if (!readableCandidate(latestCandidates.current, target)) {
          withdrawExisting();
          return;
        }
        if (ok === false) {
          setUnavailable((current) => [
            ...current,
            JSON.stringify([source, ref]),
          ]);
          setProblem('existingUnavailable');
        } else close('existing');
      },
      () => 'existingUnavailable',
      { opening: target }
    );
  }
  function createNumberingSystem(
    input: ContactIdentifierOptionRequest,
    select: (option: ContactIdentifierOption) => void
  ) {
    if (!onCreateIdentifierOption) return;
    void perform(
      'addingNumberingSystem',
      async (signal) => {
        const result = await onCreateIdentifierOption(input, signal);
        if (signal.aborted) return;
        if (result !== null) {
          const option = normalizeContactIdentifierOption(result);
          if (!option) throw new Error('numberingSystemFailed');
          select(option);
        }
        setCreatingFor(undefined);
      },
      () => 'numberingSystemFailed'
    );
  }
  function save(contact: NewContact, response?: FormResponse) {
    if (!templateValid) return;
    void perform(
      'saving',
      async (signal) => {
        const ok =
          response === undefined
            ? await onSave(contact, signal)
            : await onSave(contact, signal, response);
        if ((await canFinish(signal)) && ok !== false) close('saved');
      },
      (reason) => problemFor(reason, false),
      { includesNotes: contact.scanNotes !== undefined }
    );
  }
  const preview = !hostAdapter && busy === 'scanning' ? browser.preview : null;
  const formId = id + '-editor';
  const detailsId = id + '-details';
  const summary =
    screen.stage === 'review'
      ? [
          [copy.name, draftName(screen.draft)],
          [copy.company, screen.draft.company],
          [copy.jobTitle, screen.draft.jobTitle],
          ...contactDetailFields(screen.draft, copy),
        ].filter((row): row is [string, string] => !!row[1])
      : [];
  return createPortal(
    <div
      className="contact-import"
      dir={dir ?? (locale.startsWith('ar') ? 'rtl' : 'ltr')}
      lang={locale}
      hidden={inactive}
      onSubmit={(e) => e.stopPropagation()}
    >
      <Modal
        open
        size="lg"
        className="contact-import__dialog"
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        <ModalHeader className="contact-import__header">
          <ModalTitle
            className="contact-import__title"
            tabIndex={-1}
            ref={heading}
          >
            {creatingFor !== undefined
              ? copy.addNumberingSystem
              : screen.stage === 'review'
                ? copy.review
                : (title ?? copy.title)}
          </ModalTitle>
        </ModalHeader>
        <ModalBody
          className="contact-import__body"
          role="region"
          aria-label={copy.contactDetails}
          tabIndex={0}
        >
          {screen.stage === 'choose' && !preview && (
            <div className="contact-import__intro">
              {captureHint && <p>{captureHint}</p>}
              <p>{copy.beforeSave}</p>
              {capabilities.driversLicense === 'available' && (
                <p className="text-muted-foreground">{copy.licenseHint}</p>
              )}
            </div>
          )}
          {screen.stage === 'review' && (
            <>
              <p className="text-muted-foreground">{copy.coverage}</p>
              {strong && (
                <p role="status" className="contact-import__advisory">
                  <strong>{copy.duplicate}</strong> {copy.duplicateHint}
                </p>
              )}
              {matches.length > 0 && (
                <section
                  className="contact-import__matches"
                  aria-label={copy.existing}
                >
                  {matches.map(({ contact, strength }) => (
                    <div
                      className="contact-import__match"
                      key={JSON.stringify([contact.source, contact.ref])}
                    >
                      <div className="contact-import__identity">
                        <strong>
                          <bdi>{contact.label}</bdi>
                        </strong>
                        <small>
                          {strength === 'strong' ? copy.matching : copy.similar}{' '}
                          · <bdi>{contact.source}</bdi>
                        </small>
                      </div>
                      {onViewExisting && (
                        <Button
                          type="button"
                          variant="outline"
                          aria-label={copy.viewNamed(contact.label)}
                          disabled={!!busy}
                          onClick={() => view(contact.source, contact.ref)}
                        >
                          {copy.view}
                        </Button>
                      )}
                    </div>
                  ))}
                </section>
              )}
              {screen.unmapped && <p role="status">{copy.noFields}</p>}
              {summary.length > 0 && (
                <dl className="contact-import__summary">
                  {summary.map(([label, value], index) => (
                    <div className="contact-import__summary-field" key={index}>
                      <dt>{label}</dt>
                      <dd>
                        <bdi>{value}</bdi>
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              <section
                className="contact-import__details"
                ref={detailRegion}
                id={detailsId}
                // Keyboard users must be able to scroll the decoded text independently.
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
                hidden={!expanded}
                aria-label={copy.fullDetails}
              >
                <pre dir="ltr">{screen.text}</pre>
              </section>
              {destinations && destinations.length > 1 && (
                <fieldset disabled={!!busy} className="contact-import__fields">
                  <ContactDestinationField
                    destinations={destinations}
                    value={destination}
                    label={copy.destination}
                    onChange={changeDestination}
                  />
                </fieldset>
              )}
              {contactNotes ? (
                <div className="contact-import__notes">
                  <label>
                    <input
                      type="checkbox"
                      checked={includeNotes}
                      disabled={!!busy}
                      onChange={(event) =>
                        setIncludeNotes(event.target.checked)
                      }
                      aria-describedby={id + '-notes-hint'}
                    />
                    {copy.includeNotes}
                  </label>
                  <p id={id + '-notes-hint'}>{copy.notesHint}</p>
                </div>
              ) : contactNotes === false ? (
                <p className="text-muted-foreground">{copy.notesUnavailable}</p>
              ) : null}
            </>
          )}
          {registration === 'loading' && (
            <p role="status">{copy.loadingRegistration}</p>
          )}
          {(registration === 'invalid' || registration === 'unavailable') && (
            <p role="alert" className="contact-import__entry-error">
              {registration === 'unavailable'
                ? copy.registrationUnavailable
                : copy.invalidRegistrationTemplate}
            </p>
          )}
          {screen.stage === 'edit' && templateValid && (
            <ContactDraftEditor
              formId={formId}
              initial={screen.draft}
              registrationForm={registrationForm}
              registrationFields={registrationFields}
              registrationPolicy={registrationPolicy}
              notes={contactNotes === true ? screen.notes : undefined}
              onNotesChange={(value) => setScreen({ ...screen, notes: value })}
              copy={copy}
              destinations={destinations}
              destination={destination}
              onDestinationChange={changeDestination}
              identifierOptions={identifierOptions}
              creatingFor={creatingFor}
              onStartOption={
                onCreateIdentifierOption &&
                ((index) => {
                  setProblem(undefined);
                  setCreatingFor(index);
                })
              }
              onSubmitOption={createNumberingSystem}
              disabled={!!busy}
              onSave={save}
            />
          )}
          {preview ?? (busy && <p role="status">{copy[busy]}</p>)}
          {problem && (
            <p role="alert" className="contact-import__advisory">
              {copy[problem]}
            </p>
          )}
        </ModalBody>
        <ModalFooter className="contact-import__footer">
          {screen.stage === 'choose' && !preview && (
            <div className="contact-import__choices">
              {modes
                .filter(
                  ({ mode }) =>
                    mode === 'manual' || capabilities[mode] === 'available'
                )
                .map(({ mode, hint, Icon }) => (
                  <Button
                    type="button"
                    className="contact-import__choice"
                    key={mode}
                    id={id + '-choice-' + mode}
                    variant="outline"
                    aria-label={copy[mode]}
                    aria-describedby={id + '-' + mode}
                    leftIcon={<Icon size={19} aria-hidden="true" />}
                    disabled={!!busy || !templateValid}
                    onClick={() => {
                      if (mode === 'manual') {
                        setProblem(undefined);
                        setScreen({
                          stage: 'edit',
                          draft: initialName ? { firstName: initialName } : {},
                        });
                      } else capture(mode);
                    }}
                  >
                    <strong>{copy[mode]}</strong>
                    <small id={id + '-' + mode}>{copy[hint]}</small>
                  </Button>
                ))}
              {canRequestCamera && (
                <Button
                  type="button"
                  className="contact-import__choice"
                  variant="outline"
                  leftIcon={<Camera size={19} aria-hidden="true" />}
                  disabled={!!busy}
                  onClick={enableCamera}
                >
                  <strong>{copy.enableCamera}</strong>
                </Button>
              )}
            </div>
          )}
          {screen.stage === 'review' && (
            <Button
              className="contact-import__details-toggle"
              type="button"
              variant="outline"
              aria-expanded={expanded}
              aria-controls={detailsId}
              rightIcon={
                expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />
              }
              onClick={() => setExpanded(!expanded)}
            >
              {copy.fullDetails}
            </Button>
          )}
          {adapter.openSettings &&
            (problem === 'cameraDenied' || problem === 'saveDenied') && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void perform(
                    'checking',
                    async () => {
                      await adapter.openSettings?.();
                    },
                    () => 'settingsFailed'
                  );
                }}
              >
                {copy.settings}
              </Button>
            )}
          <div
            className="contact-import__actions"
            data-camera-actions={preview ? true : undefined}
            ref={setCameraActions}
          >
            {screen.stage !== 'choose' && (
              <Button
                type="button"
                variant="ghost"
                aria-label={
                  creatingFor !== undefined
                    ? copy.backToContact
                    : copy.backToOptions
                }
                disabled={!!busy && creatingFor === undefined}
                onClick={
                  creatingFor !== undefined ? leaveNumberingSystem : reset
                }
              >
                {copy.back}
              </Button>
            )}
            {!preview && (
              <Button type="button" variant="outline" onClick={() => close()}>
                {copy.cancel}
              </Button>
            )}
            {screen.stage === 'review' && (
              <Button
                type="button"
                disabled={!!busy}
                onClick={() => {
                  setProblem(undefined);
                  setScreen({
                    stage: 'edit',
                    draft: screen.draft,
                    notes:
                      contactNotes && includeNotes ? screen.text : undefined,
                  });
                  setIncludeNotes(false);
                  setExpanded(false);
                }}
              >
                {strong ? copy.addAnyway : copy.continue}
              </Button>
            )}
            {screen.stage === 'edit' && (
              <Button
                form={formId}
                type="submit"
                disabled={
                  !!busy || !templateValid || destinations?.length === 0
                }
              >
                {creatingFor !== undefined
                  ? copy.addNumberingSystem
                  : copy.save}
              </Button>
            )}
          </div>
        </ModalFooter>
      </Modal>
    </div>,
    document.body
  );
}
