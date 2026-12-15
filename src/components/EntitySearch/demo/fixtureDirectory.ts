import fixtures from '../../../../docs/masked-entity-search/directory-fixtures.json';
import {
  CONTACT_IDENTIFIER_TYPE_SYSTEM,
  createContactIdentifierLookup,
  findContactIdentifierOption,
  type ContactIdentifier,
} from '../../ContactImport';
import { storyIdentifierOptions } from './identifierCatalog';
import { directoryBaseUrl } from '../entitySearchClient';
import { portraitForFixture } from './portraitAssets';
import { protectedPortraitForFixture } from './protectedPortraits';
import type {
  EntitySearchCapabilities,
  EntitySearchDetail,
  EntitySearchPage,
  EntitySearchRow,
  EntitySearchSession,
  EntitySearchRemoteSource,
  EntitySearchSessionPolicy,
} from '../entitySearchClient';

type DiscoveryScope = 'enterprise' | 'partitions' | 'relationship';
type Role = 'clinician' | 'coordinator' | 'auditor';
export interface DirectoryMockOptions {
  baseUrl?: string;
  now?: () => number;
  policy?: {
    discovery: DiscoveryScope;
    breakGlassDiscovery: 'disabled' | 'enterprise' | 'partitions';
    breakGlassDetails: boolean;
  };
  principal?: { id: string; role: Role; partitionIds: string[] };
}
type Contact = (typeof fixtures.contacts)[number];
interface Entry {
  ref: string;
  source: EntitySearchRemoteSource;
  name: string;
  contact?: Contact;
  identifiers?: ContactIdentifier[];
}
interface Cursor {
  source: EntitySearchRemoteSource;
  query: string;
  selector?: string;
  offset: number;
  pageSize: number;
}
export interface AuditEntry {
  action:
    | 'start'
    | 'end'
    | 'expiry'
    | 'search'
    | 'read'
    | 'reveal'
    | 'remask'
    | 'photo';
  at: number;
  actor: string;
  source: EntitySearchRemoteSource;
  sessionId?: string;
  refs?: string[];
}
export class DirectoryProblem extends Error {
  constructor(readonly status: number) {
    super(`Directory request failed (${status})`);
  }
}
const grantDuration = 5 * 60 * 1000;
const newRef = () => globalThis.crypto.randomUUID();
const normalize = (s: string) =>
  s.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();
function maskName(name: string) {
  const words = name.trim().split(/\s+/u);
  const first = Array.from(words[0]).slice(0, 3).join('');
  const last =
    words.length > 1 ? Array.from(words[words.length - 1])[0] : undefined;
  return `${first}•••${last ? ` ${last}.` : ''}`;
}

/** All authority and backing records live in a single simulated login, isolated per story. */
export function createFixtureDirectory(options: DirectoryMockOptions = {}) {
  const now = options.now ?? Date.now;
  const policy = {
    ...(options.policy ?? {
      discovery: 'relationship',
      breakGlassDiscovery: 'partitions',
      breakGlassDetails: false,
    }),
  };
  const principal = globalThis.structuredClone(
    options.principal ?? fixtures.demoPrincipal
  );
  const entries = new Map<string, Entry>();
  const catalog = storyIdentifierOptions('en');
  function register(
    source: EntitySearchRemoteSource,
    name: string,
    contact?: Contact
  ) {
    const ref = newRef();
    const identifiers = contact?.identifiers?.map(
      ({ system, value, type: code }) => {
        const type = {
          coding: [{ system: CONTACT_IDENTIFIER_TYPE_SYSTEM, code }],
        };
        const option = findContactIdentifierOption(catalog, { system, type });
        if (!option)
          throw new Error('Unknown fixture numbering system: ' + system);
        return {
          system,
          value,
          type: option.type,
          assigner: option.assigner,
          authority: option.authority,
        };
      }
    );
    entries.set(ref, { ref, source, name, contact, identifiers });
  }
  for (const contact of fixtures.contacts) {
    if (contact.realm === 'company')
      register('corporate', contact.name, contact);
    if (contact.realm === 'protected')
      register('protected', contact.name, contact);
  }
  for (const company of new Set(
    fixtures.contacts.map((c) => c.company).filter(Boolean)
  )) {
    if (company) register('corporate', company);
  }

  const grants = new Map<string, number>();
  const photoGrants = new Map<string, { ref: string; sessionId?: string }>();
  const photoRoot = `${(options.baseUrl ?? directoryBaseUrl).replace(/\/$/, '')}/protected/photos`;
  const cursors = new Map<string, Cursor>();
  const ended = new Set<string>();
  let session: EntitySearchSession | undefined;

  const audit: AuditEntry[] = [];
  function record(
    action: AuditEntry['action'],
    source: EntitySearchRemoteSource,
    sessionId?: string,
    refs?: string[]
  ) {
    audit.push({
      action,
      at: now(),
      actor: principal.id,
      source,
      sessionId,
      refs,
    });
  }
  function closeSession(action: 'end' | 'expiry') {
    if (session) {
      record(action, 'protected', session.id);
      ended.add(session.id);
    }
    session = undefined;
    grants.clear();
    photoGrants.clear();
    cursors.clear();
  }
  function revokeOrdinaryGrant(ref: string) {
    if (!grants.delete(ref)) return false;
    for (const [token, grant] of photoGrants) {
      if (grant.ref === ref && !grant.sessionId) photoGrants.delete(token);
    }
    cursors.clear();
    return true;
  }
  function expire() {
    const time = now();
    if (session && Date.parse(session.expiresAt) <= time)
      closeSession('expiry');
    for (const [ref, expiresAt] of grants) {
      if (expiresAt <= time) revokeOrdinaryGrant(ref);
    }
  }
  function checkSelector(source: EntitySearchRemoteSource, selector?: string) {
    expire();
    if (
      selector !== undefined &&
      (source !== 'protected' || !session || selector !== session.id)
    ) {
      throw new DirectoryProblem(403);
    }
  }
  function relationship(c?: Contact) {
    return Boolean(
      c?.relationship && c.relationshipPrincipalId === principal.id
    );
  }
  function inScope(c: Contact | undefined, scope: DiscoveryScope) {
    if (scope === 'enterprise') return true;
    if (scope === 'relationship') return relationship(c);
    return Boolean(
      c?.partitionIds?.some((id) => principal.partitionIds.includes(id))
    );
  }
  function covered(entry: Entry, selector?: string) {
    if (!selector || entry.source !== 'protected') return false;
    const scope =
      policy.breakGlassDiscovery === 'disabled'
        ? policy.discovery
        : policy.breakGlassDiscovery;
    return inScope(entry.contact, scope);
  }
  function discover(entry: Entry, selector?: string) {
    return (
      entry.source === 'corporate' ||
      inScope(entry.contact, policy.discovery) ||
      covered(entry, selector)
    );
  }
  function getEntry(
    source: EntitySearchRemoteSource,
    ref: string,
    selector?: string
  ) {
    checkSelector(source, selector);
    const entry = entries.get(ref);
    if (!entry || entry.source !== source || !discover(entry, selector))
      throw new DirectoryProblem(404);
    return entry;
  }
  function photoUrl(entry: Entry, sessionId?: string) {
    const c = entry.contact;
    if (!c?.photo) return undefined;
    if (entry.source === 'corporate') return portraitForFixture(c.id);
    for (const [token, grant] of photoGrants) {
      if (grant.ref === entry.ref && grant.sessionId === sessionId)
        return `${photoRoot}/${token}`;
    }
    const token = newRef();
    photoGrants.set(token, { ref: entry.ref, sessionId });
    return `${photoRoot}/${token}`;
  }
  function detail(entry: Entry, selector?: string): EntitySearchDetail {
    const c = entry.contact;
    const isProtected = entry.source === 'protected';
    const eligible = isProtected && relationship(c);
    const normalDeadline = grants.get(entry.ref);
    const elevated = covered(entry, selector);
    const sessionDetails = elevated && policy.breakGlassDetails;
    const visible =
      !isProtected || normalDeadline !== undefined || sessionDetails;
    const clinical =
      isProtected &&
      principal.role === 'clinician' &&
      (eligible || sessionDetails);
    const contactMethods =
      visible && (!isProtected || principal.role !== 'auditor');
    const permittedNotes =
      visible && (!isProtected || clinical)
        ? c?.memories
            .filter(
              (note) =>
                note.sharing === 'shared' ||
                (note.sharing === 'personal' &&
                  principal.id === fixtures.demoPrincipal.id)
            )
            .map((note) => note.value)
        : undefined;
    const deadlines: number[] = [];
    if (normalDeadline !== undefined) deadlines.push(normalDeadline);
    if (elevated && session) deadlines.push(Date.parse(session.expiresAt));
    return {
      ref: entry.ref,
      source: entry.source,
      kind: c ? 'person' : 'organization',
      state: visible ? 'visible' : 'masked',
      label: visible ? entry.name : maskName(entry.name),
      canReveal: eligible && !visible,
      ...(normalDeadline !== undefined && !sessionDetails
        ? { canRemask: true }
        : {}),
      ...(visible && c
        ? {
            role: c.role,
            photoUrl: photoUrl(entry, sessionDetails ? selector : undefined),
          }
        : {}),
      ...(clinical && c?.appointment
        ? { context: c.appointment, appointment: c.appointment }
        : {}),
      ...(isProtected && principal.role === 'clinician' && c?.age !== undefined
        ? { age: c.age }
        : {}),
      ...(isProtected && visible && principal.role !== 'auditor' && c?.birthDate
        ? { birthDate: c.birthDate }
        : {}),
      ...(clinical && c?.complaint ? { complaint: c.complaint } : {}),
      ...(!isProtected && c ? { context: c.role, company: c.company } : {}),
      ...(contactMethods && c
        ? { phone: c.phone, email: c.email, secondary: c.phone || c.email }
        : {}),
      ...(contactMethods && entry.identifiers?.length
        ? { identifiers: entry.identifiers }
        : {}),
      ...(permittedNotes?.length ? { notes: permittedNotes } : {}),
      ...(deadlines.length
        ? { expiresAt: new Date(Math.min(...deadlines)).toISOString() }
        : {}),
    };
  }

  function search(
    source: EntitySearchRemoteSource,
    query: string,
    pageSize: number,
    cursor?: string,
    selector?: string
  ): EntitySearchPage {
    checkSelector(source, selector);
    let offset = 0;
    if (cursor !== undefined) {
      const page = cursors.get(cursor);
      if (
        !page ||
        page.source !== source ||
        page.query !== query ||
        page.selector !== selector ||
        page.pageSize !== pageSize
      ) {
        throw new DirectoryProblem(400);
      }
      offset = page.offset;
    }
    const identifierLookup = createContactIdentifierLookup(query, catalog);
    const terms = normalize(query).trim().split(/\s+/u).filter(Boolean);
    const items: EntitySearchRow[] = [];
    for (const entry of entries.values()) {
      if (entry.source !== source || !discover(entry, selector)) continue;
      // Identifier lookup follows discovery policy and never grants a detail read.
      if (
        identifierLookup &&
        (principal.role === 'auditor' || !identifierLookup(entry.identifiers))
      )
        continue;
      const view = detail(entry, selector);
      const c = entry.contact;
      const fields = [
        entry.name,
        c?.firstName,
        c?.lastName,
        c?.role,
        c?.source,
        view.label,
        view.phone,
        view.email,
        view.age,
        view.appointment,
        view.complaint,
        view.context,
      ];
      if (view.notes) fields.push(...view.notes);
      if (view.appointment) fields.push('appointment appointments');
      if (view.state === 'visible' && source === 'corporate') {
        fields.push(c?.company);
      }
      const searchable = normalize(
        fields.filter((field) => field !== undefined).join(' ')
      );
      if (
        !identifierLookup &&
        !terms.every((term) => searchable.includes(term))
      )
        continue;
      const {
        ref,
        kind,
        state,
        label,
        context,
        secondary,
        photoUrl,
        age,
        birthDate,
        expiresAt,
      } = view;
      // A session can supply visible identity independently of an ordinary grant.
      // Only advertise re-masking when ending this record's grant can hide its identity.
      const ordinaryAction = view.canReveal
        ? 'reveal'
        : grants.has(ref) &&
            !(covered(entry, selector) && policy.breakGlassDetails)
          ? 'remask'
          : undefined;
      items.push({
        ...(ordinaryAction && { ordinaryAction }),
        ref,
        source,
        kind,
        state,
        label,
        context,
        secondary,
        photoUrl,
        age,
        birthDate,
        expiresAt,
      });
    }
    const next = offset + pageSize;
    const result: EntitySearchPage = { items: items.slice(offset, next) };
    if (next < items.length) {
      result.nextCursor = newRef();
      cursors.set(result.nextCursor, {
        query,
        source,
        offset: next,
        pageSize,
        selector,
      });
    }
    record(
      'search',
      source,
      selector,
      result.items.map((row) => row.ref)
    );
    return result;
  }
  function capabilities(
    source: EntitySearchRemoteSource
  ): EntitySearchCapabilities {
    const supported =
      source === 'protected' &&
      (policy.breakGlassDiscovery !== 'disabled' || policy.breakGlassDetails);
    const scopes = {
      partitions: 'myPartitions',
      disabled: 'normal',
      enterprise: 'enterprise',
    } as const;
    return {
      supportsNormalReveal: source === 'protected',
      sessionPolicy: supported
        ? {
            discoveryScope: scopes[policy.breakGlassDiscovery],
            mayRevealIdentity: policy.breakGlassDetails,
          }
        : null,
    };
  }
  return {
    capabilities,
    search,
    readAudit: () => globalThis.structuredClone(audit),
    readPhoto(
      source: EntitySearchRemoteSource,
      token: string,
      selector?: string
    ) {
      checkSelector(source, selector);
      const grant = photoGrants.get(token);
      if (source !== 'protected' || !grant) throw new DirectoryProblem(404);
      if (selector !== undefined && selector !== grant.sessionId)
        throw new DirectoryProblem(403);
      const entry = getEntry(source, grant.ref, grant.sessionId);
      const permitted = grant.sessionId
        ? covered(entry, grant.sessionId) && policy.breakGlassDetails
        : grants.has(entry.ref);
      const data =
        permitted &&
        entry.contact &&
        protectedPortraitForFixture(entry.contact.id);
      if (!data) throw new DirectoryProblem(404);
      record('photo', source, grant.sessionId, [entry.ref]);
      return data;
    },
    read(source: EntitySearchRemoteSource, ref: string, selector?: string) {
      const view = detail(getEntry(source, ref, selector), selector);
      record('read', source, selector, [ref]);
      return view;
    },
    reveal(source: EntitySearchRemoteSource, ref: string, selector?: string) {
      const entry = getEntry(source, ref, selector);
      if (source !== 'protected' || !relationship(entry.contact))
        throw new DirectoryProblem(403);
      if (!grants.has(ref) && detail(entry, selector).state !== 'visible') {
        grants.set(ref, now() + grantDuration);
        record('reveal', source, selector, [ref]);
        cursors.clear();
      }
      return detail(entry, selector);
    },
    remask(source: EntitySearchRemoteSource, ref: string, selector?: string) {
      const entry = getEntry(source, ref, selector);
      if (source !== 'protected') throw new DirectoryProblem(403);
      if (revokeOrdinaryGrant(ref)) {
        record('remask', source, selector, [ref]);
      }
      return detail(entry, selector);
    },
    start(
      source: EntitySearchRemoteSource,
      reason: string,
      confirmed: Partial<EntitySearchSessionPolicy>
    ) {
      expire();
      const offered = capabilities(source).sessionPolicy;
      if (!offered) throw new DirectoryProblem(403);
      if (reason.trim().length < 10) throw new DirectoryProblem(400);
      if (
        confirmed.discoveryScope !== offered.discoveryScope ||
        confirmed.mayRevealIdentity !== offered.mayRevealIdentity
      ) {
        throw new DirectoryProblem(409);
      }
      const created = !session;
      if (!session) {
        session = {
          id: newRef(),
          expiresAt: new Date(now() + grantDuration).toISOString(),
          sessionPolicy: offered,
        };
        record('start', source, session.id);
        cursors.clear();
      }
      return { session, created };
    },
    end(source: EntitySearchRemoteSource, id: string) {
      expire();
      if (source !== 'protected') throw new DirectoryProblem(404);
      if (ended.has(id)) return;
      if (!session || session.id !== id) throw new DirectoryProblem(404);
      closeSession('end');
    },
  };
}
