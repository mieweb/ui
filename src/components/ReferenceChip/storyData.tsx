import * as React from 'react';
import type { Reference, ReferenceTrigger } from './references';

const personHref = (id: string) => `/people/${encodeURIComponent(id)}`;
const ticketHref = (id: string) => `/tickets/${encodeURIComponent(id)}`;

const person = (id: string, name: string) => ({
  kind: 'person',
  id,
  name,
  label: `@${name}`,
  href: personHref(id),
});

const ticket = (id: string, key: string, title: string, status: string) => ({
  kind: 'ticket',
  id,
  key,
  label: `${key}: ${title}`,
  meta: status,
  href: ticketHref(id),
});

/** The in-memory database shared by the example thread and its pickers. */
export const sampleReferenceDatabase = {
  people: {
    ann: person('u-ann', 'Ann Lee'),
    annMarie: person('u-annmarie', 'Ann-Marie Jones'),
    raj: person('u-raj', 'Raj Patel'),
    sofia: person('u-sofia', 'Sofía Martínez'),
  },
  tickets: {
    login: ticket('t-12', 'TH-12', 'Fix login on phones', 'Open'),
    safety: ticket(
      't-15',
      'TH-15',
      'Quarterly fire-safety check',
      'In progress'
    ),
    catalog: ticket(
      't-21',
      'TH-21',
      'Update the catalog page with this year’s paper prices',
      'Open'
    ),
  },
};

export const sampleReferenceLink = ({ label, href }: Reference) =>
  `[${label}](${href})`;

const initials = (name: string) =>
  name
    .split(/[\s-]+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2);

export function PersonIcon({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="bg-primary-800 inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-semibold text-white"
    >
      {initials(name)}
    </span>
  );
}

const pathId = (prefix: string) => (href: string) =>
  href.startsWith(prefix)
    ? decodeURIComponent(href.slice(prefix.length))
    : null;

/** `@` for people, `#` for tickets — the way a host would declare them. */
export const sampleTriggers: ReferenceTrigger[] = [
  {
    kind: 'person',
    char: '@',
    label: 'People',
    search: (query) => {
      const q = query.toLowerCase();
      return Object.values(sampleReferenceDatabase.people)
        .filter((p) => p.name.toLowerCase().includes(q))
        .map((p) => ({ ...p, icon: <PersonIcon name={p.name} /> }));
    },
    toHref: personHref,
    fromHref: pathId('/people/'),
  },
  {
    kind: 'ticket',
    char: '#',
    label: 'Tickets',
    search: async (query) => {
      // Stands in for a server search.
      await new Promise((resolve) => setTimeout(resolve, 150));
      const q = query.toLowerCase();
      return Object.values(sampleReferenceDatabase.tickets).filter((t) =>
        t.label.toLowerCase().includes(q)
      );
    },
    toHref: ticketHref,
    fromHref: pathId('/tickets/'),
  },
];
