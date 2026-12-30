import type { TransmitRoute } from '../components/Pharmacy/pharmacy';
/** JSON-only prescribing contracts. Drafts deliberately allow incomplete and invalid text. */
export type PrescribingIntent = 'prescribe' | 'history' | 'administration';
export type GateState = 'pass' | 'fail' | 'unknown';
export type ActionStage = 'review' | 'sign' | 'transmit';
/** Coding-system reference for a drug (RxNorm / FDB / NDC …). */
export interface DrugCoding {
  /** Coding system, e.g. 'RxNORM', 'FDB', 'NDC' */
  system: string;
  /** Code within the system */
  code: string;
  /** Human-readable label the code was selected under */
  display?: string;
  /** Coding-system release supplied by the catalog */
  version?: string;
}
/** DEA schedule as supplied by a drug catalog. Schedule I is never prescribable. */
export type ControlledSchedule = 'non-controlled' | 'II' | 'III' | 'IV' | 'V';
export type CatalogSchedule = ControlledSchedule | 'I';
/** Kind of an uncoded (free-text) medication: 'CP' compound, 'SP' supply. */
export type UncodedMedicationType = 'CP' | 'SP';
/** A single ingredient in a compound medication (`uncodedType === 'CP'`). */
export interface CompoundIngredient {
  /** Ingredient display name */
  name: string;
  /** Code reference, if coded via CodeLookup */
  code?: DrugCoding;
  /**
   * DEA schedule from the catalog (CompoundIngredient/DEASchedule). Absent
   * means non-controlled.
   */
  controlledSchedule?: CatalogSchedule;
  /** Dose form, e.g. "powder" (DrugCoded/FormCode) */
  doseForm?: string;
  /** Strength, e.g. "50 mg" (Strength + StrengthUnitOfMeasure) */
  strength?: string;
  /** Quantity of this ingredient in the compound (Quantity/Value) */
  quantity?: string;
  /** Quantity unit of measure (Quantity/QuantityUnitOfMeasure) */
  quantityUnit?: string;
}
/**
 * `transmit` e-prescribes or faxes (see `transmitRoute`), `print` prints for
 * a wet signature, `none` records the prescription only.
 */
export type MedicationTransmission = 'transmit' | 'print' | 'none';
/**
 * Prescription fields following the NCPDP SCRIPT NewRx `MedicationPrescribed`
 * composite. All optional: drafts are always savable.
 */
export interface PrescriptionDetails {
  /** Display name, e.g. "lisinopril 10 mg tablet" (NCPDP DrugDescription) */
  name?: string;
  /** Practitioner sig as written by the prescriber, e.g. "1 tab po bid" */
  sig?: string;
  /** Patient-facing directions (NCPDP Sig/SigText), expanded from `sig` */
  patientSig?: string;
  /** Code reference (NCPDP DrugCoded) */
  code?: DrugCoding;
  /** Catalog product identity, verified by the host's catalog adapter */
  productId?: string;
  /**
   * What an uncoded medication is — 'CP' compound or 'SP' supply. Required
   * to e-transmit an uncoded prescription; cleared once the medication is
   * coded.
   */
  uncodedType?: UncodedMedicationType;
  /**
   * Structured ingredients for a compound medication (`uncodedType ===
   * 'CP'`). Required from NCPDP SCRIPT 2023011 on.
   */
  compoundIngredients?: CompoundIngredient[];
  /** Strength, e.g. "10 mg" (Strength + StrengthUnitOfMeasure) */
  strength?: string;
  /** Dose form, e.g. "tablet" (DrugCoded/FormCode) */
  doseForm?: string;
  dose?: string;
  doseUnit?: string;
  /** Quantity dispensed (Quantity/Value) */
  quantity?: string;
  /** Quantity unit of measure (Quantity/QuantityUnitOfMeasure) */
  quantityUnit?: string;
  /** Days supply (DaysSupply) */
  daysSupply?: string;
  /** Route of administration, e.g. "oral" */
  route?: string;
  /** Administration frequency, e.g. "Twice daily" */
  frequency?: string;
  /** As-needed flag (PRN) */
  prn?: boolean;
  prnReason?: string;
  maxDailyDose?: string;
  /** Number of refills (NumberOfRefills) */
  refills?: string;
  /** Substitution / DAW: '0' permitted, '1' dispense as written */
  substitution?: '0' | '1';
  /** Start date (ISO yyyy-mm-dd) */
  startDate?: string;
  /** End date (ISO yyyy-mm-dd) */
  endDate?: string;
  writtenDate?: string;
  /** Display text for the condition/concern being treated; free text remains savable. */
  indication?: string;
  /** Selected condition coding, independent of the medication's drug code. */
  indicationCode?: DrugCoding;
  /** Durable chart concern identity; the EHR resolves and authorizes this link. */
  concernId?: string;
  /**
   * Prescriber — an option `value` from `prescribers`, or free text. The
   * host maps it to the draft's `prescriberId`.
   */
  prescriber?: string;
  /** Note to pharmacy (Note) */
  pharmacyNotes?: string;
  /**
   * Destination pharmacy (`pharmId`: NCPDP ID, or `"N" + npi` for an
   * NPI-only pharmacy). A string so NPI ids and leading zeros survive.
   */
  pharmacyId?: string;
  /**
   * How the prescriber intends to send it. Saved with the draft; readiness
   * gates decide whether it can be sent, and the host performs it.
   */
  transmission?: MedicationTransmission;
  /**
   * Prescriber marks the prescription as controlled where the catalog misses
   * a jurisdiction's control. Only escalates: transmit then needs EPCS.
   */
  markedRestricted?: boolean;
  /** Optional reason for {@link markedRestricted}. */
  restrictionReason?: string;
}
export interface PrescriptionDraft {
  id?: string;
  contentRevision?: string;
  patientId: string;
  encounterId?: string;
  prescriberId: string;
  pharmacyId?: string;
  intent: PrescribingIntent;
  display: string;
  code?: DrugCoding;
  prescription: PrescriptionDetails;
}
export type Fact<T> =
  | { state: 'known'; value: T; observedAt: string; sourceId: string }
  | { state: 'unknown'; reason: string }
  | { state: 'not-applicable'; reason: string };
/** How `transmit` reaches a pharmacy; `null` when it can only be printed. */
export type { TransmitRoute };
/** Destination pharmacy as verified by the host (see `toPharmacyFact`). */
export interface PharmacyFact {
  id: string;
  route: TransmitRoute | null;
  /** Accepts electronic prescriptions for controlled substances */
  epcs: boolean;
}
export interface PrescriptionValidationContext {
  revision: string;
  patient?: Fact<{
    id: string;
    name: string;
    address: string;
    birthDate?: string;
  }>;
  prescriber?: Fact<{
    id: string;
    name: string;
    address: string;
    authorized: boolean;
    networkEnrolled: boolean;
    deaRegistration?: string;
    epcsAuthorized?: boolean;
  }>;
  /** An unknown fact means the route is unconfirmed; it blocks only transmit. */
  pharmacy?: Fact<PharmacyFact>;
  /** Catalog schedule of the product (ignored for a compound with ingredients). */
  controlledSchedule?: Fact<ControlledSchedule>;
  /** Jurisdiction's schedule when the host knows one; the stricter schedule wins. */
  jurisdictionSchedule?: Fact<ControlledSchedule>;
  product?: Fact<{
    id: string;
    coding: DrugCoding[];
    conceptSpecificity: 'product' | 'ingredient' | 'compound';
    strength: string;
    doseForm: string;
    quantityUnits: string[];
  }>;
}
export interface PrescriptionValidationInput {
  draft: PrescriptionDraft;
  orderId: string;
  orderRevision: string;
  context: PrescriptionValidationContext;
  evaluatedAt: string;
}
export interface PrescriptionIssue {
  code: string;
  ruleId: string;
  ruleSource:
    | 'product'
    | 'network'
    | 'federal'
    | 'jurisdiction'
    | 'organization'
    | 'clinical-provider'
    | 'payer'
    | 'pdmp-provider';
  fieldPath?: string;
  message: string;
  severity: 'warning' | 'error';
  blocks: ActionStage[];
  remediation:
    | 'edit-prescription'
    | 'patient'
    | 'prescriber'
    | 'pharmacy'
    | 'clinical-review'
    | 'pdmp'
    | 'coverage'
    | 'prior-authorization'
    | 'sign'
    | 'system';
}
export interface PrescriptionValidationResult {
  orderId: string;
  orderRevision: string;
  contextRevision: string;
  policyVersion: string;
  evaluatedAt: string;
  dataState: 'incomplete' | 'invalid' | 'complete' | 'unknown';
  checks: { review: GateState; transmit: GateState };
  issues: PrescriptionIssue[];
  /**
   * The intent the draft was evaluated for. `print` and `none` never go
   * through signing or transmission. Absent means `transmit`.
   */
  transmission?: MedicationTransmission;
}
export interface PrescriptionReadiness {
  validation: PrescriptionValidationResult;
  source: 'client-preview' | 'simulated-server' | 'server-confirmed';
  workflow: {
    evaluationId: string;
    evaluationRevision: string;
    inputFingerprint: string;
    workflowFingerprint: string;
    projectedAt: string;
    expiresAt: string | null;
    validity: 'current' | 'stale' | 'expired';
    gates: Record<ActionStage, GateState>;
    issues: PrescriptionIssue[];
  } | null;
  signing: 'not-signed' | 'signed' | 'unknown';
  delivery: 'not-sent' | 'sending' | 'sent' | 'failed' | 'unknown';
}
/** Editor/row host input. Construct fresh trusted context on the server. */
export interface PrescribingConfiguration {
  references?: { patientId: string; prescriberId: string; pharmacyId?: string };
  input: Omit<PrescriptionValidationInput, 'draft'>;
  policy: import('./policy').PrescriptionPolicy;
}
