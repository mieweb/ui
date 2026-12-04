# Contact import

Use `EntitySearch.contactImport` to open the shared Add workflow from a directory or chart picker. For an independent entry point, mount `ContactImportDialog` from `@mieweb/ui/components/ContactImport` and unmount it in `onClose`. The directory can also supply its own editor through `EntitySearch.onAdd`. [EntitySearch integration](../EntitySearch/MAINTAINERS.md)

## Connect a host

The host supplies its capture bridge, writable destinations, readable duplicate candidates, and save operation. In this example `scanner` and `directory` are application adapters. `searchProps` includes the controlled query, items and selection callback.

```tsx
import {
  EntitySearch,
  type EntitySearchContactImport,
} from '@mieweb/ui/components/EntitySearch';

const contactImport: EntitySearchContactImport = {
  adapter: {
    contactNotes: scanner.canWriteNotes,
    scan: (mode, locale, signal) => scanner.capture(mode, locale, signal),
    openSettings: () => scanner.openSettings(),
    observeActivity: (notify) => scanner.subscribeToAppActivity(notify),
  },
  candidates: directory.readableCandidates,
  destinations: [
    { id: 'local', label: 'Local', kinds: ['person', 'organization'] },
  ],
  onSave: async (contact, signal) => {
    const saved = await directory.save(contact, signal);
    if (!saved || signal.aborted) return false;
    await directory.refresh(signal);
    return true;
  },
  onViewExisting: (candidate, signal) =>
    directory.openIfReadable(candidate.source, candidate.ref, signal),
};

<EntitySearch {...searchProps} contactImport={contactImport} />;
```

Supply `locale` for capture and translated copy. English and Arabic are included. Use `labels` for additional translations and `dir` to set text direction.

An empty destination list disables creation. Recheck the selected destination and kind when saving. Return `false` for cancellation and resolve with `true` or `undefined` after success. The host owns persistence and any selection of the returned reference. Standalone dialogs report `cancel`, `saved`, or `existing` to `onClose`. The reference HTTP discovery profile is version 0.1.0. Applications implement writes through `onSave`. [Discovery API](../../../docs/masked-entity-search/openapi.yaml)

## Capture and review

Request camera access on a scan action. Return `{ status: 'captured', kind: 'text' | 'barcode', value }` with the decoded string or `{ status: 'cancelled' }`. Honor the optional abort signal to stop native capture. Use `SCAN_PERMISSION`, `SCAN_UNAVAILABLE`, or `SCAN_EMPTY` to distinguish capture failures. Use `CONTACT_PERMISSION`, `CONTACT_RESTRICTED`, or `CONTACT_UNAVAILABLE` for a failed save. If the platform offers a settings shortcut, supply `openSettings` for permission recovery.

Native bridges can implement `observeActivity`. Emit the current state on subscription and return an unsubscribe callback. Report a permission sheet as `inactive` and the return to the app as `active` so pending capture and save operations can resume. Inactivity outside a capture or save handoff clears the visible review. Report actual backgrounding as `background` to abort pending operations and clear the draft. In a web host, document visibility provides the default signal. Dismissing the dialog also aborts pending work.

| Input                    | Suggested fields                                                                                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Business card text       | Recognized name, organization, job title, phones, emails, postal addresses and websites for correction in the editor.                                                            |
| Contact QR barcode       | vCard 3.0/4.0, MECARD, or a single `tel:` or `mailto:` value. HTTP(S) website fields are accepted within a card. A QR containing only a web address opens the plain-text review. |
| Driver’s license barcode | AAMVA versions 1–11. The parser validates the subfile table and maps the name and mailing address from the identity subfile.                                                     |

Manual entry opens an editable draft directly. Capture puts the decoded text in transient review. Calendar events, unsupported card versions and other unrecognized content open full-text review with a blank draft. The typed draft holds only the allowlisted fields. Full details preserve unmapped fields and show control characters as visible escapes. Structured parsing accepts up to 16,384 characters. The original text, the display text and the final edited Notes each have a 32 KiB UTF-8 limit. The capture adapter sends no images to the component.

Set `adapter.contactNotes` to `true` when the host can write Notes, `false` when unavailable, or `null` while checking. Each destination can narrow this capability through its own `contactNotes` value. Omit it to inherit the adapter setting, use `false` to disable Notes or `null` while checking destination access. Even when a destination supports Notes, the adapter must also allow them. A user must opt in for the selected destination and confirm the editor before the save callback receives `scanNotes` separately from the draft. Changing destinations clears that choice. Revoking Notes access clears the staged Notes and aborts a pending save that includes them. Honor the save signal and recheck permission when writing. Treat it as sensitive because license numbers and other unmapped data can appear there.

## Duplicate review

Pass up-to-date projections from the directories the user can read, including permitted secondary numbers and email addresses. Exact email or full phone matches, including extensions, produce a duplicate advisory. A full-name match is a weaker suggestion. Matching skips masked and expired candidates. The dialog aborts a pending open if its candidate disappears, becomes masked, or expires. Honor the abort signal and recheck the source and opaque reference immediately before displaying the record. Return `false` when it is no longer readable. Honor the signal passed to `onViewExisting`. Removing or masking the candidate, or reaching its expiry, cancels an unfinished open.

## Verification

Run `pnpm exec vitest run src/components/ContactImport` for format, bounds and duplicate tests. Run `pnpm build` to generate the published ESM, CommonJS, declarations and CSS. The full `@mieweb/ui/styles.css` and Tailwind 4 `@mieweb/ui/init.css` include the dialog layout. A Tailwind 3 host that compiles its own utilities can load `@mieweb/ui/components/ContactImport/styles.css` alongside its preset.
