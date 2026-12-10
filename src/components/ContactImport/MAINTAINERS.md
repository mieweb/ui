# Contact import

Use `EntitySearch.contactImport` to open the shared Add workflow from a directory or chart picker. For an independent entry point, mount `ContactImportDialog` from `@mieweb/ui/components/ContactImport` and unmount it in `onClose`. The directory can also supply its own editor through `EntitySearch.onAdd`. [EntitySearch integration](../EntitySearch/MAINTAINERS.md)

## Connect a host

The host supplies writable destinations, readable duplicate candidates and a save operation. The following web example uses the built-in camera and a directory adapter. `searchProps` includes the controlled query, items and selection callback.

```tsx
import {
  EntitySearch,
  type EntitySearchContactImport,
} from '@mieweb/ui/components/EntitySearch';

const contactImport: EntitySearchContactImport = {
  ocrAssetRoot: '/contact-ocr/',
  candidates: directory.readableCandidates,
  destinations: [
    { id: 'local', label: 'Local', kinds: ['person', 'organization'], contactNotes: true },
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

An empty destination list disables creation. Recheck the selected destination and kind when saving. Return `false` for cancellation and resolve with `true` or `undefined` after success. The host owns persistence and any selection of the returned reference. Standalone dialogs report `cancel`, `saved`, or `existing` to `onClose`. The reference HTTP discovery profile is version 0.2.0. Applications implement writes through `onSave`. [Discovery API](../../../docs/masked-entity-search/openapi.yaml)

## Capture and review

The browser checks the camera when Add opens. Manual entry is always visible. A detected camera awaiting permission gets an **Enable camera** action. Once authorized, the chooser displays the formats it can read. On a phone each method gets a full-width row. Opening Add never activates the camera. An HTTPS origin (or localhost) and a document allowed to use the camera are required. An embedding application must delegate camera access to a cross-origin frame when applicable.

- **Contact QR and driver’s license** read live video frames locally using ZXing. Point the camera at a contact QR or the PDF417 barcode on a supported license. A decoded value goes directly into the shared review.
- **Business card** opens a viewfinder. **Capture card** takes one frame and releases the camera. The component uses the browser's text detector where available. To enable local OCR on other browsers, copy `node_modules/@mieweb/ui/dist/contact-ocr/` to a same-origin static directory, then pass its URL as `ocrAssetRoot`. Keep the worker, both WASM files, language data and notices together. Allow same-origin workers and WebAssembly in the site's content security policy. The component fetches the English or Arabic model on capture. A browser without either recognizer omits the method.
- **Cancel**, closing the dialog, or leaving the page stops active capture. Camera frames stay on the device. The host receives reviewed fields only when the user saves.

The Storybook defaults to this browser path. To test a fixed payload without a camera, choose **Sample captures** under **Contact capture** in Controls. The named permission-denial example exercises recovery with a simulated adapter. Contact storage in the examples is in memory.

### Native capture bridge

Supply `adapter` to use a platform scanner, for example VisionKit on iOS. Report per-format support from the platform scanner, camera authorization and availability. Publish again after a settings change, permission request, or a return to the foreground. The component uses capabilities independent of the operating system name.

```ts
const adapter: ContactCaptureAdapter = {
  get capabilities() { return scanner.capabilities; },
  observeCapabilities: (notify) => scanner.subscribeToCapabilities(notify),
  requestCameraAccess: (signal) => scanner.requestAuthorization(signal),
  scan: (mode, locale, signal) => scanner.capture(mode, locale, signal),
  openSettings: () => scanner.openSettings(),
  observeActivity: (notify) => scanner.subscribeToAppActivity(notify),
};
```

`capabilities` maps `businessCard`, `qr` and `driversLicense` to `available`, `requestable`, `denied` or `unavailable`. Omit an unresolved mode. Only `available` produces a scan action. Supply `requestCameraAccess` to offer permission for `requestable` modes. When migrating an older adapter, add a capability snapshot or subscription to expose its supported actions. Its presence alone cannot establish access.

Return `{ status: 'captured', kind: 'text' | 'barcode', value }` with decoded text, or `{ status: 'cancelled' }`. Honor the abort signal. Use `SCAN_PERMISSION`, `SCAN_UNAVAILABLE` or `SCAN_EMPTY` for capture failures and `CONTACT_PERMISSION`, `CONTACT_RESTRICTED` or `CONTACT_UNAVAILABLE` for a failed save. Supply `openSettings` when the platform offers recovery.

Native bridges can implement `observeActivity`. Emit the current state on subscription and return an unsubscribe callback. Report a permission sheet as `inactive` and the return to the app as `active` so pending capture and save operations can resume. Inactivity outside a capture or save handoff clears the visible review. Report actual backgrounding as `background` to abort pending operations and clear the draft. In a web host, document visibility provides the default signal. Dismissing the dialog also aborts pending work.

| Input                    | Suggested fields                                                                                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Business card text       | Recognized name, organization, job title, phones, emails, postal addresses and websites for correction in the editor.                                                            |
| Contact QR barcode       | vCard 3.0/4.0, MECARD, or a single `tel:` or `mailto:` value. HTTP(S) website fields are accepted within a card. A QR containing only a web address opens the plain-text review. |
| Driver’s license barcode | AAMVA versions 1–11. The parser validates the subfile table and maps the name and mailing address from the identity subfile.                                                     |

Manual entry opens an editable draft directly. Capture puts the decoded text in transient review. Calendar events, unsupported card versions and other unrecognized content open full-text review with a blank draft. The typed draft holds only the allowlisted fields. Full details preserve unmapped fields and show control characters as visible escapes. Structured parsing accepts up to 16,384 characters. The original text, the display text and the final edited Notes each have a 32 KiB UTF-8 limit. The capture adapter sends no images to the component.

Declare Notes support with `contactNotes: true` on the writable destination or the capture adapter. An omitted value defers to the other capability. An explicit `false` disables Notes and `null` leaves access unresolved. If both omit the capability, the review does not offer Notes. A user must opt in for the selected destination and confirm the editor before the save callback receives `scanNotes` separately from the draft. Changing destinations clears that choice. Revoking Notes access clears the staged Notes and aborts a pending save that includes them. Honor the save signal and recheck permission when writing. Treat it as sensitive because license numbers and other unmapped data can appear there.

## Manual entry and vCard fields

Manual entry and **Continue to editor** open the same contact editor. Each telephone number, email address, website and postal address has its own row. A person can have both a mobile number and a work number, multiple work emails, or different home and work addresses. Select the type beside each value. Row options let the user choose a preferred entry or remove an entry. A host receives the reviewed values through `onSave`.

### Registration templates

Pass `registrationTemplate` to `ContactImportDialog` or to `EntitySearch.contactImport`. A template describes the starting form for one registration workflow. It applies to manual entry and to the editor reached after a scan. Hosts that omit the template get the existing editor.

For example, a clinic can collect a work email and a home email, preselect an employee numbering system for optional entry, and request an MRN from its registration service. Here `clinicMrn` and `employeeNumber` are entries from the host’s identifier catalog.

```ts
const clinicRegistration: ContactRegistrationTemplate = {
  emails: {
    rows: [{ types: ['work'] }, { types: ['home'] }],
  },
  identifiers: {
    rows: [
      { option: clinicMrn, assignment: 'server' },
      { option: employeeNumber, assignment: 'manual' },
    ],
  },
};

const phoneRegistration: ContactRegistrationTemplate = {
  phones: {
    rows: [
      { types: ['cell'], required: true },
      { types: ['work', 'cell'] },
    ],
  },
  emails: { display: 'collapsed' },
};
```

Choose `expanded` to show a section immediately, `collapsed` to let the user open it, or `hidden` to omit its structured values from registration. These settings apply to `phones`, `emails`, `urls`, `addresses`, and `identifiers`. For a workflow that never collects an email field, use `emails: { display: 'hidden' }`. Full scan Notes are governed separately by the destination’s `contactNotes` permission and the user’s explicit choice.

Method rows can carry a value, vCard types, a custom label, and a preference. A blank row prompts for a value. Optional blank rows are omitted from the saved draft. A scan fills matching slots with its real values and retains other methods in enabled sections. Set `required: true` on a slot when registration needs that particular type of entry. Each contact starts with a fresh draft. Each section supports up to eight configured rows. Manual and server-assigned identifiers share that limit. If an enabled section exceeds the limit or names an invalid numbering system, the editor displays a configuration error and blocks Save.

When `identifiers.rows` is supplied, it defines which numbering systems apply to this registration. A manual row takes an optional initial `value` and can be required. A server row names the system and shows that a number will be assigned on save. The user can complete registration before that number exists.

#### Saving server-assigned identifiers

`onSave(contact, signal)` receives entered values in `contact.draft.identifiers` and value-free assignment requests in `contact.identifierRequests`. A request carries the system and type, with issuer or authority metadata when supplied. The same digits can have different meanings in different systems. Resolve the request against the destination’s registered systems and its own assignment policy. Allocate the number in the same operation that creates the contact. On a retry, return the original registration. Populate the saved card from the provider’s response so it shows the assigned value, including leading zeros.

The EHR example sends `POST /api/demo/clinic-registrations` with the reviewed `NewContact` as JSON and an `Idempotency-Key` header. Its in-memory handler returns the saved `ref` and authoritative `identifiers`. It returns 201 on creation, 200 on an identical retry, 409 on reuse of a key with a different body, and 403 for a disallowed identifier. This route demonstrates a writable clinic destination. A production host connects `onSave` to its own registration service. The device example demonstrates required mobile entry and a collapsed email section. [EHR registration](http://localhost:6007/?path=/story/records-entity-search--ehr-registration) · [Phone registration](http://localhost:6008/?path=/story/records-entity-search-device--phone-registration)

### Reading a saved draft

A contact with two numbers can supply the following data in `contact.draft`.

```json
{
  "firstName": "Avery",
  "lastName": "Jordan",
  "phones": ["+1 317-555-0132", "+1 317-555-0178"],
  "methods": {
    "phones": [
      { "value": "+1 317-555-0132", "types": ["cell"] },
      { "value": "+1 317-555-0178", "types": ["work"], "preference": 1 }
    ]
  }
}
```

Use `getContactMethods(draft, 'phones')` when mapping a draft to a contact store. It reads the structured entries when present and accepts older drafts that supply only `phones`. The same helper supports `emails` and `urls`. Set a category in `methods` to replace its entries, including an empty array to clear it. `normalizeContactDraft` also projects the values into the existing string arrays for hosts that consume those.

Preserve the list of types when writing a vCard or native contact. For example, a work mobile number can carry both `work` and `cell`. A custom display label is separate from the standard type identifiers. In vCard 4.0 the lowest numeric `PREF` wins, with 1 the highest preference and 100 the lowest. The importer also recognizes vCard 3.0’s `TYPE=PREF`. Postal entries carry their own type, label and preference alongside their structured address components. [vCard 4.0 preference and type parameters](https://www.rfc-editor.org/rfc/rfc6350#section-5.3) · [Postal addresses](https://www.rfc-editor.org/rfc/rfc6350#section-6.3.1) · [Phone numbers and email addresses](https://www.rfc-editor.org/rfc/rfc6350#section-6.4.1) · [vCard 3.0 telephone types](https://www.rfc-editor.org/rfc/rfc2426#section-3.3.1)

## Identifiers and assigning authorities

Pass `identifierOptions` on `EntitySearch.contactImport` or directly on `ContactImportDialog`. Each option names a numbering system and an identifier type. Users choose its friendly label and enter a value, preserving leading zeros. They can add several identifiers to a person or organization. The identifier section appears when the host supplies choices or enables creating them.

```ts
import {
  CONTACT_IDENTIFIER_TYPE_SYSTEM,
  type ContactIdentifierOption,
} from '@mieweb/ui/components/ContactImport';

// Illustrative UUID for the directory in this example.
const uuid = '0a0334bb-6b87-4eaf-bd97-e8bb83b67e87';
const identifierOptions: ContactIdentifierOption[] = [{
  label: 'Enterprise Health · Medical record number',
  system: 'urn:uuid:' + uuid,
  type: { coding: [{ system: CONTACT_IDENTIFIER_TYPE_SYSTEM, code: 'MR' }] },
  assigner: { display: 'Enterprise Health' },
  authority: { uuid, longName: 'Enterprise Health', shortName: 'EH' },
}];
```

The EHR supplies a curated list. To also offer **Add a numbering system…**, supply `onCreateIdentifierOption(request, signal)`. The editor sends the full issuer name in `issuer`, the short lookup prefix in `shortName`, the coded `type` and an optional `oid`. The host returns a registered option, or allocates and persists a UUID once when creating a system. Return `null` to cancel or reject the promise to permit a retry. Honor the abort signal. The device story keeps the registry for the current story session.

**Link an OID later.** Keep the same UUID and system when a trusted registry confirms an OID. Supply the dotted-decimal OID in `authority.oid` alongside the UUID. Existing contacts keep their stored namespace and value. In the device example, add a system for **River Hospital** with short name **RH**, save **000813**, then register the same issuer, prefix and type again with its OID. Search **RH-000813** to find the original contact. The demo accepts a fictional mapping in memory. A production host must verify who controls a namespace before associating it with another authority. The fixture makes no claim about an official Enterprise Health OID.

**Display and exchange.** The editor stores `1826648` in `value`, displays **EH-1826648**, and shows **Enterprise Health** as the issuer in the readable details. `system` identifies the numbering system and `assigner` identifies the issuing organization. On a FHIR write, send the standard Identifier fields and retain the UI’s `authority` metadata in the directory registry. A FHIR NamingSystem can publish a UUID, OID and URI for the same namespace. Each source resolves its short names locally. The existing system and type remain usable for options that omit authority metadata. [FHIR R4 NamingSystem](https://hl7.org/fhir/R4/namingsystem.html) · [Qualified lookup and access](../EntitySearch/MAINTAINERS.md#authority-qualified-lookup)

**HL7 exchange.** In HL7 v2 CX, CX.1 gives the value, CX.4 the assigning authority and CX.5 the type. Check what the authority identifies before mapping it to a FHIR system or issuing organization. Resolve a local namespace code in the context of its sending interface. Use an existing registered URI when available. For example, the Indiana driver’s license system has the preferred URI `urn:oid:2.16.840.1.113883.4.3.18`. HL7 Table 0203 supplies the types MR (medical record number), EI (employee number) and DL (driver’s license number). [FHIR R4 Identifier](https://hl7.org/fhir/R4/datatypes.html#Identifier) · [HL7 v2 CX mapping](https://hl7.org/fhir/uv/v2mappings/ConceptMap-datatype-cx-to-identifier.html) · [HL7 identifier types](https://terminology.hl7.org/6.5.0/CodeSystem-v2-0203.html) · [Indiana driver’s license namespace](https://terminology.hl7.org/6.5.0/NamingSystem-IndianaDLN.html)

## Duplicate review

Pass up-to-date projections from the directories the user can read, including permitted secondary numbers and email addresses. Exact email or full phone matches, including extensions, produce a duplicate advisory. A full-name match is a weaker suggestion. Matching skips masked and expired candidates. The dialog aborts a pending open if its candidate disappears, becomes masked, or expires. Honor the abort signal and recheck the source and opaque reference immediately before displaying the record. Return `false` when it is no longer readable. Honor the signal passed to `onViewExisting`. Removing or masking the candidate, or reaching its expiry, cancels an unfinished open.

## Verification

Run `pnpm exec vitest run src/components/ContactImport` for format, bounds and duplicate tests. Run `pnpm exec playwright test tests/visual/contact-camera.spec.ts` against a built Storybook to exercise actual recognition from fictional camera frames. Run `pnpm build` to generate the published ESM, CommonJS, declarations and CSS. The full `@mieweb/ui/styles.css` and Tailwind 4 `@mieweb/ui/init.css` include the dialog layout. A Tailwind 3 host that compiles its own utilities can load `@mieweb/ui/components/ContactImport/styles.css` alongside its preset.
