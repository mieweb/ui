# Prescribing core maintainer notes

How to change `src/prescribing/` — the pure validator behind the `@mieweb/ui/prescribing` entry. Consumers use it through `validatePrescription(input, policy)`; components (PrescriptionReadiness, MedicationEditor) run the same function for an instant preview while the EHR runs it on the server.

## Layers

```mermaid
graph TB
    Host["EHR / host<br/>(facts, policy, persistence)"] -->|PrescriptionValidationInput| Validate[validate.ts]
    Policy["policy.ts<br/>(PrescriptionPolicy)"] --> Validate
    Validate --> Schedule["schedule.ts<br/>(compound schedule)"]
    Host --> PharmacyFact["pharmacy.ts<br/>toPharmacyFact"]
    PharmacyFact --> Rules["components/Pharmacy/pharmacy.ts<br/>transmitRoute, classifyPharmacy"]
    Types["types.ts<br/>PrescriptionDetails"] --> Medication["MedicationList<br/>Medication extends PrescriptionDetails"]
    Validate -->|PrescriptionValidationResult| Host
    classDef pure fill:#e8f5e9,stroke:#2e7d32
    classDef host fill:#fff3e0,stroke:#ef6c00
    class Validate,Policy,Schedule,PharmacyFact,Rules,Types pure
    class Host host
```

- **Pure and deterministic.** No React, no DOM, no clock: time enters through `evaluatedAt`, context through `Fact`s. `pnpm test:prescribing:node` runs the tests in Node, and `pnpm check:prescribing-entries` (after `pnpm build`) fails if the built entry imports React or touches `window` / `document` / `navigator`. Only import pure modules here — `components/Pharmacy/pharmacy.ts` qualifies; a `.tsx` file never does.
- **`PrescriptionDetails` is the single home for prescription fields.** `Medication` extends it, and `prescriptionDetailFields` in `policy.ts` must list every key (the validator type-checks each one). Adding a field means: the type, `prescriptionDetailFields`, the `fieldLabels` entry in `validate.ts`, and the type check in the `FIELD_TYPE` loop if it isn't a string.
- **Issues carry codes, not words.** Hosts key on `code` and `fieldPath`; `message` is a default English rendering.

## Stages and intent

Every issue lists the stages it `blocks`. Most block all three (`review`, `sign`, `transmit`) and drive `dataState`; transmit-only issues set the `transmit*` flags so review and signing can proceed while the route is being sorted out.

| Rule                                                            | Blocks         | Notes                                                                     |
| --------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------- |
| Required fields, types, units, dates, product match             | all            | `dataState` invalid / incomplete / unknown                                |
| Missing `patientSig`                                            | all            | The expanded directions (NCPDP Sig/SigText). `sig` is optional shorthand. |
| No pharmacy, unconfirmed route, no route                        | transmit       | Only when `transmission === 'transmit'` (or unset)                        |
| Controlled or `markedRestricted` → fax-only / non-EPCS pharmacy | transmit       | `EPCS_ROUTE_REQUIRED`, `PHARMACY_EPCS`                                    |
| EPCS prescriber authority                                       | sign, transmit | Only for transmit intent                                                  |
| DEA registration                                                | all            | Controlled + print / none (wet signature)                                 |

`print` and `none` never evaluate pharmacy or EPCS rules. An unset `transmission` is treated as `transmit`, the strictest intent.

## Compound and supply pathways

The pathway is `product` unless the drug is uncoded and `uncodedType` is `CP` or `SP`. `pathwayExemptFields` lists the required fields each pathway skips; neither needs `context.product`.

- **SCRIPT version.** `policy.scriptVersion >= '2023011'` requires `compoundIngredients`, each with name, strength, quantity and unit. Under 2017071 they're optional.
- **Schedule.** `compoundSchedule()` returns the most restrictive ingredient schedule (`DrugCoded/DEASchedule`); refill limits and EPCS use it. An ingredient without a schedule counts as non-controlled (the host supplies schedules for controlled ingredients; local controls use `markedRestricted` or a jurisdiction schedule); an unrecognized schedule is `unknown`, Schedule I is not prescribable, and a controlled ingredient must be coded. A compound listing no ingredients falls back to `context.controlledSchedule`.
- **Jurisdiction.** `context.jurisdictionSchedule`, when present, is merged with `stricterSchedule()`. `markedRestricted` only adds EPCS transmit requirements; it never triggers schedule refill limits.

## Tests

`validate.test.ts` covers each rule above; add a case beside the rule you change. Fixtures in `fixtures.ts` are plain JSON so the entry check can load them in both ESM and CommonJS.
