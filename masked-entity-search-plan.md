# Mask-first search for person and organization charts

Implementation plan for [#852](https://github.com/mieweb/ui/issues/852).

A chart or contact is a record for an **entity**. It can represent a person or an organization. In the prototype, a permitted surname lookup could find a synthetic contact while its identity stayed masked. A separate decision controls what the caller can read. The proposed `EntitySearch` module extends that interaction to organizations and lets each host choose its terminology.

For example, searching **Rowan** could return a selectable “Protected person” and a visible “Rowan Workshop.” When policy also protects the workshop's identity, the same component can show “Protected organization.” If the caller cannot discover either chart, it contributes no row, count, suggestion, sort position, or duplicate hint.

## Prototype screenshots

These iOS Simulator captures use synthetic contacts. The `patient` search shows multiple masked results. In a separate search for `Patel`, the tester enters a reason and confirms Break Glass. The session makes one matching contact discoverable while its identity stays masked.

<p>
  <a href="docs/masked-entity-search/masked-search-results.png"><img src="docs/masked-entity-search/masked-search-results.png" width="220" alt="Protected search for patient returns 12 results. Visible rows have lock icons and partial names." /></a>
  <a href="docs/masked-entity-search/break-glass-confirmation.png"><img src="docs/masked-entity-search/break-glass-confirmation.png" width="220" alt="Break Glass for search with a synthetic reason entered and Cancel and Confirm Break Glass buttons." /></a>
  <a href="docs/masked-entity-search/break-glass-search-result.png"><img src="docs/masked-entity-search/break-glass-search-result.png" width="220" alt="Search for Patel returns one masked row. The status says exceptional search was granted and contact details remain protected." /></a>
</p>

## What crosses the component boundary

Follow MIE UI’s controlled collection pattern. The host supplies the query, ordered result rows, loading/error state, available actions, and active session. Each row has an opaque, source-scoped reference, a display state, and a permitted label. Include entity kind and context only when they may be disclosed. Apply the caller’s rights even when a directory connector uses a more privileged service account. Preserve source roles and identifiers inside the adapter. Two sources can describe the same human in different roles, and a company can have its own chart independent of its employees.

- **Search and select.** Build on `Autocomplete` for pickers. Omit its local filter so that “Protected person” survives a server-authorized surname match. Selection passes the reference back to the host. The detail read rechecks the same policy. Keep hidden values out of props, accessible labels, and highlights. `PhiMask` is useful for obscuring a value the caller may already receive. [Autocomplete](https://github.com/mieweb/ui/tree/main/src/components/Autocomplete) · [PhiMask guidance](https://github.com/mieweb/ui/blob/main/src/components/PhiMask/PhiMask.stories.tsx)
- **Ordinary reveal.** Offer it on eligible rows. The server checks normal access to that entity and returns only the fields allowed now.
- **Break Glass.** Show the source's permitted scope before collecting a reason and confirmation. A source may offer a single-record exception or a session over a defined population. Expanded discovery can still return masked rows. Document access, export, and creation retain independent permissions. End, expiry, or revocation clears temporary views and re-evaluates the current query. Ignore late responses from the previous access state.
- **Optional Add.** A host callback opens its authorized editor and chooses the allowed entity kinds and destination. Cancel restores query and focus. Confirmed creation refreshes the destination and selects a new reference when discoverable. Add availability depends on creation rights, including when a search returns zero rows.

## Proposed server contract

Publish a versioned OpenAPI profile with synthetic request/response pairs for a reference HTTP adapter. The React module accepts data and callbacks so native and existing server adapters can participate. [MIE UI module conventions](https://github.com/mieweb/ui/blob/main/CONTRIBUTING.md#modules-headless-data-components)

| Operation                                                         | Agreement between client and server                                                                                                                                                                                |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /capabilities`                                               | Describe supported actions and exceptional scope for this caller and source, independently of the current query.                                                                                                   |
| `POST /search`                                                    | Put the query and optional cursor in the body. Authorize discovery, permitted lookup fields, and display fields separately. Return only permitted rows and an optional continuation. Recheck access on every page. |
| `GET /entities/{ref}`                                             | Return the current permitted view. Use the same unavailable response for an unknown and an undiscoverable reference.                                                                                               |
| `POST /entities/{ref}/reveal`, `DELETE /entities/{ref}/reveal`    | Request or end ordinary temporary access for one entity. Return the permitted view and its deadline on grant.                                                                                                      |
| `POST /break-glass-sessions`, `DELETE /break-glass-sessions/{id}` | Start or end exceptional access. Verify the actor, tenant, source, justification and confirmed scope. Return the granted scope and expiry. A reference or session ID alone conveys no authority.                   |

For a synthetic source, `POST /search` with `{"q":"Rowan"}` might return this page. The opaque reference is sufficient for selection and an authorized follow-up read.

```json
{
  "items": [
    {
      "ref": "r_a1",
      "kind": "person",
      "state": "masked",
      "label": "Protected person"
    },
    {
      "ref": "r_b2",
      "kind": "organization",
      "state": "visible",
      "label": "Rowan Workshop"
    }
  ]
}
```

Use the server's clock for expiry. Record the opening decision and link elevated disclosures and closure to that event so a reviewer can reconstruct who accessed what, under which authority, and when. Keep search terms, reasons, and returned values out of general telemetry. Mark protected responses `Cache-Control: no-store`.

## How the standards fit

| Source           | What the adapter adopts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| LDAP             | LDAP search returns entries and attributes subject to access controls. OpenLDAP distinguishes permission to filter on an attribute from permission to read its value. Apply that distinction to both personal and organization names. [LDAP search](https://datatracker.ietf.org/doc/html/rfc4511#section-4.5) · [OpenLDAP access levels](https://www.openldap.org/doc/admin26/access-control.html#The%20access%20to%20grant)                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| SCIM             | A workforce adapter can translate to `POST /Users/.search` for supported filters and map permitted fields from the results. Body-based search keeps sensitive terms out of URLs. Reauthorize each page. SCIM user creation provisions an identity and requires a destination explicitly offering that workflow. [Search requests](https://www.rfc-editor.org/rfc/rfc7644.html#section-3.4.3) · [Sensitive filters](https://www.rfc-editor.org/rfc/rfc7644.html#section-7.5.2) · [Cursor authorization](https://www.rfc-editor.org/rfc/rfc9865.html#section-5.2) · [Create](https://www.rfc-editor.org/rfc/rfc7644.html#section-3.3)                                                                                                                                                                                                                                |
| HL7 FHIR and IHE | Preserve the source resource type, such as Patient, Practitioner, or Organization. FHIR’s `masked` absent reason describes a withheld element when signaling that fact is permitted. FHIR describes the Break Glass purpose and audit events. IHE profiles how that purpose can be carried in consent and access tokens. The source decides who may invoke it and what it permits. [Organization](https://hl7.org/fhir/R5/organization.html) · [Person and roles](https://hl7.org/fhir/R5/person.html) · [Masked element](https://terminology.hl7.org/6.3.0/CodeSystem-data-absent-reason.html#data-absent-reason-masked) · [Break Glass and AuditEvent](https://hl7.org/fhir/R5/security-labels.html#break-the-glass) · [IHE Privacy Consent on FHIR](https://profiles.ihe.net/ITI/PCF/volume-1.html#153235-explicit-intermediate-additional-purposeofuse-option) |
| HHS              | For regulated systems handling ePHI, 45 CFR §164.312(a)(2)(ii) requires emergency access procedures and §164.312(b) requires mechanisms to record and examine activity. The Privacy Rule's minimum-necessary standard has exceptions, including disclosures to or requests by a provider for treatment. Each organization sets applicable field policy, reason handling, review, and access duration. [Technical safeguards](https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-C/part-164/subpart-C/section-164.312) · [HHS minimum-necessary guidance](https://www.hhs.gov/hipaa/for-professionals/privacy/guidance/minimum-necessary-requirement/index.html)                                                                                                                                                                                           |

Three documented implementations illustrate these decisions. PingAuthorize can narrow a SCIM search and apply its direct-read policy to each result. NHS patient search suppresses restricted patients entirely for certain location filters. WebChart documents temporary emergency access to an individual patient. A single-patient source must keep that boundary when used from a multi-result picker. [PingAuthorize search processing](https://docs.pingidentity.com/pingauthorize/11.1/pingauthorize_server_administration_guide/paz_scim_search_policy.html) · [NHS PDS search contract](https://digital.nhs.uk/restapi/oas/320398) · [WebChart emergency access](https://docs.webchartnow.com/features/system-administration/system-controls/emergency-access-for-limited-access-users/)

## Implementation and acceptance

1. **Contract and fixtures.** Agree on the row and capability shapes, error responses, and session lifecycle. Publish the OpenAPI examples and a conformance suite runnable against a synthetic server. Include both entity kinds, one undiscoverable record, an ordinary reveal, and a discovery-only exception.
2. **Controlled module and Storybook.** Implement search, select, ordinary reveal, start/end session, and optional Add. Use localized labels, pending and error states, and host rendering slots. Mock the reference adapter's HTTP exchanges with MSW. Provide Empty, Loading, Error, and Mobile stories. In interaction tests, operate by accessible name, check announcements and focus after cancellation, and exercise bottom actions with the keyboard open, enlarged text, and RTL. [Storybook network mocking](https://storybook.js.org/docs/writing-stories/mocking-data-and-modules/mocking-network-requests)
3. **Verify the full flow.** Search for Rowan, start a permitted session, and repeat the same query. Check that a discovery-only session leaves identity masked and a record-scoped grant reveals only that record. Hold a page request open, end the session, and release the response. The UI must keep the current view. The real server must reject a stale elevated cursor and withhold protected fields in raw search and detail responses. Also exercise denied access and Add disabled, canceled, and saved for each supported kind. Run the same fixtures through the reference adapter and a directory adapter before claiming interoperability.
