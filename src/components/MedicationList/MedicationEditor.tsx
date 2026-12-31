'use client';

import { useMessages } from '../../utils/messages';
import {
  dateToDisplayFormat,
  displayFormatToDateString,
} from '../../utils/date';

/**
 * MedicationEditor — prescription editor modal for a `Medication`.
 *
 * Captures the NCPDP SCRIPT NewRx `MedicationPrescribed` field set and codes
 * the drug via `CodeLookup` (RxNorm / FDB, offline). Used by
 * `MedicationReconciliation` for both **Correct** (edit) and **Add
 * Medication**, and usable directly:
 *
 * ```tsx
 * <MedicationEditor
 *   open={editing !== null}
 *   medication={editing ?? undefined}
 *   codeLookup={{ indexUrl: '/codify' }}
 *   onClose={() => setEditing(null)}
 *   onSave={(med) => upsert(med)}
 * />
 * ```
 *
 * NCPDP mapping (NewRx / MedicationPrescribed):
 *
 * | Editor field   | NCPDP element                          |
 * |----------------|----------------------------------------|
 * | Medication     | DrugDescription                        |
 * | Code           | DrugCoded (ProductCode / DrugDBCode)   |
 * | Strength       | Strength + StrengthUnitOfMeasure       |
 * | Dose form      | DrugCoded/FormCode                     |
 * | Quantity       | Quantity/Value                         |
 * | Quantity unit  | Quantity/QuantityUnitOfMeasure         |
 * | Days supply    | DaysSupply                             |
 * | Sig            | — (practitioner sig, expanded below)   |
 * | Patient sig    | Sig/SigText                            |
 * | Refills        | NumberOfRefills                        |
 * | Substitution   | Substitutions (0 permitted / 1 DAW)    |
 * | Start date     | WrittenDate / EffectiveDate            |
 * | Indication     | Diagnosis/Primary                      |
 * | Prescriber     | Prescriber                             |
 * | Pharmacy notes | Note                                   |
 * | Pharmacy       | Pharmacy (with `pharmacy` prop)        |
 * | Transmission   | — (host acts on the saved choice)      |
 */

import * as React from 'react';
import {
  Modal,
  ModalHeader,
  ModalTitle,
  ModalClose,
  ModalBody,
  ModalFooter,
} from '../Modal';
import { Button, type ButtonProps } from '../Button';
import { Input } from '../Input';
import { Textarea } from '../Textarea';
import { Label } from '../Label';
import { Checkbox } from '../Checkbox';
import { RadioGroup, Radio } from '../Radio';
import { DateInput } from '../DateInput';
import { Select, type SelectOption } from '../Select';
import { MinusIcon, PlusIcon, TrashIcon } from '../Icons';
import type {
  Medication,
  MedicationCode,
  UncodedMedicationType,
  CompoundIngredient,
} from './MedicationList';
import {
  UNCODED_TYPE_LABELS,
  UNCODED_MEDICATION_TYPES,
} from './MedicationList';
import {
  calculateQuantity,
  expandSig,
  parseDurationDays,
  parseSig,
  parseSigDose,
  sigDoseFor,
  type QuantityCalcFailure,
  type SigTerm,
} from './sig';
import {
  doseFormToQuantityUnit,
  formToUnit,
  parseMedicationLabel,
} from './medicationLabel';

export { doseFormToQuantityUnit, parseMedicationLabel };
import { Calculator } from 'lucide-react';
import { Autocomplete } from '../Autocomplete';
import { cn } from '../../utils/cn';
import { useCodeLookupConfig } from '../CodeLookup/context';
import {
  MedicationPharmacyFields,
  type MedicationPharmacyConfig,
} from './MedicationPharmacyFields';
import type { PharmacyCandidate } from '../Pharmacy';
import {
  PrescriptionIssueSummary,
  type PrescriptionValidationOptions,
} from '../PrescriptionReadiness';
import type {
  PrescriptionIssue,
  PrescriptionReadiness,
} from '../../prescribing/types';
import {
  editorIssueField,
  FieldIssues,
  useEditorReadiness,
} from './MedicationEditorReadiness';

// =============================================================================
// Types
// =============================================================================

/** Minimal shape of a CodeLookup selection the editor consumes. */
export interface MedicationLookupResult {
  label: string;
  codetype: string;
  fullcode: string;
}

/**
 * Structural subset of `CodeLookupProps` the editor uses. `CodeLookup`
 * satisfies this — it is injected (not imported) because its Web Worker
 * keeps it out of the library build (see CodeLookup/index.ts).
 */
export interface MedicationLookupProps {
  indexUrl: string;
  locale?: string;
  domains?: ('med' | 'condition')[];
  searchCodetypes?: string[];
  bare?: boolean;
  clearOnSelect?: boolean;
  placeholder?: string;
  initialQuery?: string;
  initialSearch?: boolean;
  onSelect?: (result: MedicationLookupResult) => void;
  /** The pick's family members (forms & strengths) — see `CodeLookup`. */
  onSelectFamily?: (
    members: MedicationLookupResult[],
    picked: MedicationLookupResult
  ) => void;
  onFreeText?: (text: string) => void;
}

/** CodeLookup wiring for the editor (component injected by the consumer). */
export interface CodeLookupConfig {
  /** The CodeLookup component: `import { CodeLookup } from '…/CodeLookup'` */
  component: React.ComponentType<MedicationLookupProps>;
  /** Base URL of the codify index, e.g. '/codify' */
  indexUrl: string;
  /** Shard locale (default 'en') */
  locale?: string;
}

/** One-click directions preset: chip label + the timing it fills in. The
 * editor puts the dose form's dose and route in front ("1 tab po", "apply
 * topically", "__ ml po" …), or uses the timing alone for an unknown form. */
export interface SigPreset {
  /** Chip text, e.g. "Twice a day with food" */
  label: string;
  /** Timing shorthand, e.g. "bid with food" */
  sig: string;
}

export interface MedicationEditorProps {
  /** Whether the editor is open */
  open: boolean;
  /** Medication being edited — omit for "add" mode */
  medication?: Medication;
  /**
   * Codify shard location for RxNorm/FDB coding. Defaults to the ambient
   * `CodeLookupProvider`; pass `false` to force a plain name input.
   */
  codeLookup?: CodeLookupConfig | false;
  /** Require a catalog selection for new or renamed medications; retain legacy entries. */
  requireCode?: boolean;
  /** Directions presets shown as chips above the sig (omit to hide) */
  sigPresets?: SigPreset[];
  /** Days-supply presets shown beside the field (default: 30, 90) */
  durationPresets?: number[];
  /** Prescribers to choose from — omit for a free-text prescriber input */
  prescribers?: SelectOption[];
  /**
   * Extra sig dictionary terms (e.g. rows from `rxlist_frequencies`), added
   * to — and overriding — the built-in vocabulary used to expand the sig,
   * derive route / frequency, and calculate quantity.
   */
  sigTerms?: SigTerm[];
  /**
   * Whether to collect structured ingredients for a compound medication
   * (`uncodedType === 'CP'`).
   */
  collectCompoundIngredients?: boolean;
  /**
   * Adds Pharmacy (`PharmacyField`) and Transmission (Transmit / Print / None)
   * rows above the pharmacy notes, saved as `pharmacyId` and `transmission`.
   * Omit to leave the editor as is.
   */
  pharmacy?: MedicationPharmacyConfig;
  /** Called when the editor is dismissed without saving */
  onClose: () => void;
  /**
   * Called with the complete medication on save. Return a promise to keep
   * the dialog open (and its fields disabled) until the host has saved it;
   * a rejection keeps the dialog open and shows its message.
   */
  onSave: (medication: Medication) => void | Promise<void>;
  /**
   * Shared validator inputs (`@mieweb/ui/prescribing`). When set, the editor
   * previews readiness as the prescriber types and shows issues beside their
   * fields. Saving is never blocked: drafts are always savable.
   */
  prescribing?: PrescriptionValidationOptions;
  /** The host's latest result for this draft; replaced by the local preview once edited. */
  readiness?: PrescriptionReadiness;
  /** Fixed ISO clock for simulations and tests. */
  prescriptionNow?: string;
  /** Field path to focus on open, e.g. an issue's `fieldPath`. */
  initialIssueField?: string;
  /**
   * Host navigation for issues the form can't fix (patient, prescriber,
   * pharmacy, clinical review). Field issues focus their field instead.
   */
  onIssueAction?: (issue: PrescriptionIssue) => void;
  /** Show the prescription without editing; issues stay visible. */
  readOnly?: boolean;
}

/** Shared editor options `MedicationReconciliation` passes through. */
export type MedicationEditorOptions = Pick<
  MedicationEditorProps,
  | 'sigPresets'
  | 'durationPresets'
  | 'prescribers'
  | 'sigTerms'
  | 'collectCompoundIngredients'
>;

// =============================================================================
// Quantity units and label-derived fields (parsers: ./medicationLabel)
// =============================================================================

/** "tablet" → "tablets", "patch" → "patches", "suppository" →
 * "suppositories"; "each" stays. */
function pluralUnit(unit: string): string {
  if (unit === 'each') return unit;
  if (/(?:s|x|ch|sh)$/.test(unit)) return `${unit}es`;
  if (/[^aeiou]y$/.test(unit)) return `${unit.slice(0, -1)}ies`;
  return `${unit}s`;
}

/** "tablet" → "Tablets" for a unit select option label. */
function unitLabel(unit: string): string {
  const plural = pluralUnit(unit);
  return plural.charAt(0).toUpperCase() + plural.slice(1);
}

/** Selectable quantity units (NCPDP QuantityUnitOfMeasure) — the dose
 * form's implied unit (via {@link formToUnit}) is the default, but some
 * providers prefer to dispense in a different unit (e.g. grams of a cream
 * instead of applications). */
/** Common dose units offered in the Dose unit field (free text is allowed). */
const DOSE_UNITS = [
  'tablet',
  'capsule',
  'mg',
  'mcg',
  'g',
  'mL',
  'drop',
  'puff',
  'spray',
  'patch',
  'unit',
];

const QUANTITY_UNITS = [
  'tablet',
  'capsule',
  'patch',
  'suppository',
  'spray',
  'drop',
  'each',
  'milliliter',
  'gram',
  'milligram',
  'microgram',
  'unit',
];

/** Unit select options, plus the current value if it isn't one of the
 * known units (e.g. an unrecognized dose form, or legacy data). */
function quantityUnitOptions(current?: string): SelectOption[] {
  const units =
    current && !QUANTITY_UNITS.includes(current)
      ? [current, ...QUANTITY_UNITS]
      : QUANTITY_UNITS;
  return units.map((unit) => ({ value: unit, label: unitLabel(unit) }));
}

/** Whether a quantity unit should keep following its dose form — unset, or
 * still equal to what that dose form implies (hasn't been manually
 * overridden via the unit dropdown). */
function unitFollowsForm(doseForm?: string, quantityUnit?: string): boolean {
  return !quantityUnit || quantityUnit === formToUnit(doseForm ?? '');
}

/** A preset's practitioner sig for a dose form, e.g. 'bid with food' on a
 * tablet → '1 tab po bid with food'. */
function presetSig(preset: SigPreset, doseForm?: string): string {
  return [sigDoseFor(doseForm), preset.sig].filter(Boolean).join(' ');
}

/**
 * Derive the label-parsed Medication fields — strength, dose form, and the
 * form-implied quantity unit — from a drug display label,
 * e.g. "lisinopril 10 mg tablet" → { strength: '10 mg', doseForm: 'tablet',
 * quantityUnit: 'tablet' }.
 */
export function labelToMedicationFields(label: string): Partial<Medication> {
  const { strength, doseForm } = parseMedicationLabel(label);
  return {
    ...(strength && { strength }),
    ...(doseForm && {
      doseForm,
      quantityUnit: doseFormToQuantityUnit(doseForm),
    }),
  };
}

/**
 * Whether a code identifies one product, so its catalog label's strength and
 * dose form are catalog data. An FDB product code (codetype `FDB`, the MEDID)
 * is tied to one strength and dose form; an FDB drug-name code (`FDB MEDNAME`)
 * is not, and RxNorm codes come at every level (ingredient, dose form,
 * product) without telling them apart — their labels only suggest values.
 */
export function isCatalogProductCode(system: string | undefined): boolean {
  return system?.trim().toUpperCase() === 'FDB';
}

/** Code reference for a CodeLookup pick. */
function lookupCode(result: MedicationLookupResult): MedicationCode {
  return {
    system: result.codetype,
    code: result.fullcode,
    display: result.label,
  };
}

/**
 * Derive Medication fields from a CodeLookup pick: name and code reference,
 * plus — for a product code ({@link isCatalogProductCode}) — the strength,
 * dose form, and quantity unit its label names. Other picks leave those for
 * the prescriber to confirm. A coded medication has no uncoded type. Used by
 * the editor and by inline add-search flows.
 */
export function lookupToMedicationFields(
  result: MedicationLookupResult
): Partial<Medication> {
  return {
    name: result.label,
    code: lookupCode(result),
    uncodedType: undefined,
    ...(isCatalogProductCode(result.codetype) &&
      labelToMedicationFields(result.label)),
  };
}

/** A specific coded product of a drug, keyed by its strength + dose form. */
interface ProductOption {
  product: MedicationLookupResult;
  strength: string;
  doseForm: string;
}

/** Products in a pick's family — members whose label names both a strength
 * and a dose form (drops drug-name rows like "Xanax" / "Xanax Pill"). The
 * first member wins when two share a strength + dose form. */
function productOptions(members: MedicationLookupResult[]): ProductOption[] {
  const byKey = new Map<string, ProductOption>();
  for (const product of members) {
    const { strength, doseForm } = parseMedicationLabel(product.label);
    if (!strength || !doseForm) continue;
    const key = `${strength}|${doseForm}`;
    if (!byKey.has(key)) byKey.set(key, { product, strength, doseForm });
  }
  return [...byKey.values()];
}

const sameText = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** Distinct `pick` values of the options, narrowed by the other field when it
 * holds one of the option values. */
function distinctOptions(
  options: ProductOption[],
  pick: 'strength' | 'doseForm',
  other: string
): string[] {
  const otherKey = pick === 'strength' ? 'doseForm' : 'strength';
  const narrowed = options.some((o) => sameText(o[otherKey], other))
    ? options.filter((o) => sameText(o[otherKey], other))
    : options;
  const values = [...new Set(narrowed.map((o) => o[pick]))];
  return pick === 'strength'
    ? values.sort((a, b) => parseFloat(a) - parseFloat(b))
    : values.sort((a, b) => a.localeCompare(b));
}

function newId(): string {
  return `med-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// Medication dates persist as ISO `yyyy-mm-dd`; the editor's date inputs edit
// MM/DD/YYYY. Convert at the editor boundary, passing through unrecognized
// values unchanged.
function isoDateToDisplay(value?: string): string | undefined {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? dateToDisplayFormat(value)
    : value;
}

function displayDateToIso(value?: string): string | undefined {
  return value ? displayFormatToDateString(value) : value;
}

const DEFAULT_DURATION_PRESETS = [30, 90];

const QUANTITY_MESSAGES: Record<
  QuantityCalcFailure | 'no-form' | 'needs-input',
  string
> = {
  form: "Quantity can't be calculated for this dose form — enter it manually",
  blank: 'Fill in the __ amounts in the sig to calculate quantity',
  unparsed: 'Unable to calculate quantity',
  'no-form': 'Choose a dose form to calculate quantity',
  'needs-input': 'Enter the sig and days supply to calculate quantity',
};

/** What quantity is calculated from — a change triggers a recalculation. */
function calcInputs(med: Medication): string {
  return JSON.stringify([
    med.name,
    med.code?.code,
    med.strength,
    med.doseForm,
    med.sig || med.patientSig,
    parseDurationDays(med.daysSupply ?? ''),
  ]);
}
/** NCPDP NumberOfRefills is two digits. */
const MAX_REFILLS = 99;
const MAX_REFILLS_DIGITS = String(MAX_REFILLS).length;

/** Toggle-style preset button (directions / duration chips). */
function PresetChip({
  selected,
  className,
  ...props
}: Omit<ButtonProps, 'variant' | 'size'> & { selected: boolean }) {
  return (
    <Button
      type="button"
      size="sm"
      variant={selected ? 'primary' : 'outline'}
      aria-pressed={selected}
      className={cn('shrink-0 rounded-full', className)}
      {...props}
    />
  );
}

/** A parsed value the prescriber can accept into its field. */
interface Suggestion {
  key: string;
  /** The field's label, e.g. "Strength" */
  field: string;
  value: string;
  onAccept: () => void;
}

/**
 * Values parsed from the medication name or the directions. The parsers are
 * heuristics, so nothing is filled in until the prescriber accepts a value.
 */
function SuggestionChips({
  title,
  suggestions,
}: {
  title: string;
  suggestions: Suggestion[];
}) {
  const m = useMessages();
  return (
    // Always mounted so the polite region announces suggestions as they appear.
    <div aria-live="polite">
      {suggestions.length > 0 && (
        <div
          role="group"
          aria-label={title}
          className="flex flex-wrap items-center gap-2"
        >
          <span className="text-muted-foreground text-xs">{title}</span>
          {suggestions.map(({ key, field, value, onAccept }) => (
            <Button
              key={key}
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0 rounded-full"
              // starts with the visible text so voice control works
              aria-label={m('{field}: {value}, use suggestion', {
                field,
                value,
              })}
              onClick={onAccept}
            >
              {m('{field}: {value}', { field, value })}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Compound / Supply toggles for an uncoded medication (pick one or none). */
function UncodedTypePicker({
  value,
  onChange,
}: {
  value?: UncodedMedicationType;
  onChange: (value: UncodedMedicationType | undefined) => void;
}) {
  const hintId = React.useId();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <div
        role="group"
        aria-label="Uncoded medication type"
        aria-describedby={hintId}
        className="flex gap-2"
      >
        {UNCODED_MEDICATION_TYPES.map((type) => (
          <PresetChip
            key={type}
            selected={value === type}
            onClick={() => onChange(value === type ? undefined : type)}
          >
            {UNCODED_TYPE_LABELS[type]}
          </PresetChip>
        ))}
      </div>
      <p id={hintId} className="text-muted-foreground text-xs">
        To e-send an uncoded prescription, mark it as a compound or a supply.
      </p>
    </div>
  );
}

/** Text input that becomes an autocomplete when there are suggestions. */
function SuggestField({
  id,
  value,
  suggestions,
  placeholder,
  onChange,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
  hasError,
}: {
  id: string;
  value: string;
  suggestions: string[];
  placeholder: string;
  onChange: (value: string) => void;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  hasError?: boolean;
}) {
  if (suggestions.length === 0) {
    return (
      <Input
        id={id}
        hasError={hasError}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }
  // Holding a suggestion lists them all, so switching needs no clearing.
  const showAll = suggestions.some((s) => sameText(s, value));
  return (
    <Autocomplete<string>
      items={suggestions}
      getItemKey={(s) => s}
      renderItem={(s) => s}
      filter={(s, q) =>
        showAll || s.toLowerCase().includes(q.trim().toLowerCase())
      }
      value={value}
      onValueChange={onChange}
      onSelect={onChange}
      minQueryLength={0}
      clearOnSelect={false}
      placeholder={placeholder}
      aria-label={ariaLabel}
      // Same error border Input draws for hasError.
      inputClassName={
        hasError ? 'border-destructive focus:ring-destructive' : undefined
      }
      inputProps={{
        id,
        'aria-invalid': ariaInvalid,
        'aria-describedby': ariaDescribedBy,
      }}
    />
  );
}

/**
 * One row of a compound medication's structured ingredients: drug, form,
 * strength, quantity, and quantity unit. Drug uses the same injected
 * `CodeLookup` (or plain input) as the main medication field; form and
 * strength use the same autocomplete-capable `SuggestField` — without the
 * main field's drug-family (product) narrowing, since each ingredient is
 * coded independently.
 */
function CompoundIngredientRow({
  ingredient,
  index,
  codeLookup,
  onChange,
  onRemove,
}: {
  ingredient: CompoundIngredient;
  index: number;
  codeLookup?: CodeLookupConfig;
  onChange: (fields: Partial<CompoundIngredient>) => void;
  onRemove: () => void;
}) {
  const label = `ingredient ${index + 1}`;
  // The name's parsed strength / form are offered in each field's list.
  const parsed = isCatalogProductCode(ingredient.code?.system)
    ? {}
    : parseMedicationLabel(ingredient.name);
  const offer = (value: string | undefined) => (value ? [value] : []);

  const handleDoseFormChange = (doseForm: string) => {
    onChange({
      doseForm,
      ...(unitFollowsForm(ingredient.doseForm, ingredient.quantityUnit) && {
        quantityUnit: formToUnit(doseForm.toLowerCase().trim()) || undefined,
      }),
    });
  };

  return (
    <div
      role="group"
      aria-label={`Ingredient ${index + 1}`}
      className="grid grid-cols-[2fr_1fr_1fr_0.8fr_1fr_2rem] items-center gap-2"
    >
      {codeLookup ? (
        <codeLookup.component
          indexUrl={codeLookup.indexUrl}
          locale={codeLookup.locale}
          domains={['med']}
          bare
          clearOnSelect={false}
          placeholder="Search RxNorm / FDB"
          initialQuery={ingredient.name || undefined}
          onSelect={(result) =>
            onChange({
              strength: undefined,
              doseForm: undefined,
              quantityUnit: undefined,
              ...lookupToMedicationFields(result),
            })
          }
          onFreeText={(text) => onChange({ name: text, code: undefined })}
        />
      ) : (
        <Input
          aria-label={`Drug, ${label}`}
          value={ingredient.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      )}
      <SuggestField
        id={`ingredient-${index}-form`}
        aria-label={`Form, ${label}`}
        value={ingredient.doseForm ?? ''}
        suggestions={offer(parsed.doseForm)}
        placeholder="Form"
        onChange={handleDoseFormChange}
      />
      <SuggestField
        id={`ingredient-${index}-strength`}
        aria-label={`Strength, ${label}`}
        value={ingredient.strength ?? ''}
        suggestions={offer(parsed.strength)}
        placeholder="Strength"
        onChange={(strength) => onChange({ strength })}
      />
      <Input
        aria-label={`Quantity, ${label}`}
        inputMode="decimal"
        className="min-w-0"
        value={ingredient.quantity ?? ''}
        onChange={(e) => onChange({ quantity: e.target.value })}
      />
      <Select
        label={`Quantity unit, ${label}`}
        hideLabel
        placeholder="Unit"
        options={quantityUnitOptions(ingredient.quantityUnit)}
        value={ingredient.quantityUnit}
        onValueChange={(quantityUnit) => onChange({ quantityUnit })}
      />
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={`Remove ${label}`}
        onClick={onRemove}
      >
        <TrashIcon className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

/** Refills count (0–99) with −/+ buttons; the input stays typeable. */
function RefillsStepper({
  id,
  value,
  onChange,
  hasError,
  ...aria
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  hasError?: boolean;
}) {
  const parsed = Number.parseInt(value, 10);
  const count = Number.isFinite(parsed) ? parsed : 0;
  const step = (delta: number) =>
    onChange(String(Math.min(MAX_REFILLS, Math.max(0, count + delta))));

  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="shrink-0"
        aria-label="Decrease refills"
        aria-controls={id}
        disabled={count <= 0}
        onClick={() => step(-1)}
      >
        <MinusIcon className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Input
        id={id}
        {...aria}
        hasError={hasError}
        inputMode="numeric"
        maxLength={MAX_REFILLS_DIGITS}
        className="w-11 px-2 text-center"
        value={value}
        // Digits only; the length cap keeps typed values within 0–99.
        onChange={(e) =>
          onChange(
            e.target.value.replace(/\D/g, '').slice(0, MAX_REFILLS_DIGITS)
          )
        }
      />
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="shrink-0"
        aria-label="Increase refills"
        aria-controls={id}
        disabled={count >= MAX_REFILLS}
        onClick={() => step(1)}
      >
        <PlusIcon className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

// =============================================================================
// MedicationEditor
// =============================================================================

export function MedicationEditor({
  open,
  medication,
  codeLookup,
  requireCode = false,
  sigPresets,
  durationPresets = DEFAULT_DURATION_PRESETS,
  prescribers,
  sigTerms,
  collectCompoundIngredients,
  pharmacy,
  onClose,
  onSave,
  prescribing,
  readiness,
  prescriptionNow,
  initialIssueField,
  onIssueAction,
  readOnly = false,
}: MedicationEditorProps): React.JSX.Element | null {
  const m = useMessages();
  // Default the lookup to the ambient provider; `false` forces plain text.
  const ambientCodeLookup = useCodeLookupConfig();
  const effectiveCodeLookup: CodeLookupConfig | undefined =
    codeLookup === false
      ? undefined
      : (codeLookup ?? ambientCodeLookup ?? undefined);

  // Sig expansion with the host's dictionary terms
  const expand = (shorthand: string) => expandSig(shorthand, sigTerms);

  const [draft, setDraft] = React.useState<Medication>(() =>
    medication
      ? {
          ...medication,
          startDate: isoDateToDisplay(medication.startDate),
          endDate: isoDateToDisplay(medication.endDate),
          // Records saved before `patientSig` existed only carry `sig`.
          ...(medication.patientSig === undefined &&
            medication.sig && { patientSig: expand(medication.sig) }),
        }
      : { id: newId(), name: '', status: 'unreconciled' }
  );

  // NOTE: draft state is seeded once per mount — give the editor a `key`
  // (e.g. the medication id) so a different target remounts it.

  // The patient sig follows the expansion of the practitioner sig until
  // edited by hand. A patient sig that didn't come from it is never
  // overwritten.
  const [patientSigFollows, setPatientSigFollows] = React.useState(
    () =>
      !medication?.patientSig ||
      medication.patientSig === expand(medication.sig ?? '')
  );

  const bodyRef = React.useRef<React.ComponentRef<'fieldset'>>(null);
  /** Focus a field's first enabled control (fieldPath may be an issue path). */
  const focusField = React.useCallback((fieldPath?: string) => {
    const body = bodyRef.current;
    const field = editorIssueField(fieldPath);
    const enabled =
      'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])';
    const target = field
      ? body?.querySelector<HTMLElement>(`[data-prescription-field="${field}"]`)
      : undefined;
    (
      (target?.matches(enabled)
        ? target
        : target?.querySelector<HTMLElement>(enabled)) ??
      body?.querySelector<HTMLElement>(enabled)
    )?.focus();
  }, []);
  // On open, focus the issue's field, else the medication search / name.
  React.useEffect(() => {
    focusField(initialIssueField);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount
  }, []);

  // Drafts are always savable; `edited` drops the host's result for the
  // local preview, and `saving` holds the dialog while onSave settles.
  const [edited, setEdited] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState('');
  const [pharmacyCandidate, setPharmacyCandidate] = React.useState<
    PharmacyCandidate | null | undefined
  >(undefined);

  // The last preset applied; its dose follows the dose form until the
  // practitioner sig is edited by hand.
  const [appliedPreset, setAppliedPreset] = React.useState<SigPreset | null>(
    null
  );

  const patch = (p: Partial<Medication>) => {
    setEdited(true);
    setSaveError('');
    setDraft((prev) => {
      const next = { ...prev, ...p };
      if (!appliedPreset || next.doseForm === prev.doseForm) return next;
      const sig = presetSig(appliedPreset, next.doseForm);
      return {
        ...next,
        sig,
        ...(patientSigFollows && { patientSig: expand(sig) }),
      };
    });
  };

  // A drug-level pick ("Xanax", no strength or form) offers its products'
  // strengths and dose forms; choosing them codes the specific product.
  const [drugFamily, setDrugFamily] = React.useState<{
    drug: MedicationLookupResult;
    options: ProductOption[];
  } | null>(null);
  /** The current coded pick — family replies for anything else are stale. */
  const lastPickRef = React.useRef<MedicationLookupResult | null>(null);

  const handleCodeSelect = (result: MedicationLookupResult) => {
    if (requireCode && (!result.codetype.trim() || !result.fullcode.trim()))
      return;
    // A product code fills strength / dose form / quantity unit; any other
    // pick drops the previous drug's values for the prescriber to confirm.
    lastPickRef.current = result;
    setDrugFamily(null);
    patch({
      strength: undefined,
      doseForm: undefined,
      quantityUnit: undefined,
      ...lookupToMedicationFields(result),
    });
  };

  const handleCodeFamily = (
    members: MedicationLookupResult[],
    picked: MedicationLookupResult
  ) => {
    // The family arrives after the pick; ignore it if the user has since
    // picked something else or switched to free text.
    const current = lastPickRef.current;
    if (
      current?.codetype !== picked.codetype ||
      current.fullcode !== picked.fullcode
    ) {
      return;
    }
    const { strength, doseForm } = parseMedicationLabel(picked.label);
    if (strength && doseForm) return; // already a specific product
    const options = productOptions(members);
    setDrugFamily(options.length > 0 ? { drug: picked, options } : null);
  };

  const handleStrengthFormChange = (
    fields: { strength: string } | { doseForm: string }
  ) => {
    const next = {
      strength: draft.strength ?? '',
      doseForm: draft.doseForm ?? '',
      ...fields,
    };
    const typed: Partial<Medication> = {
      ...fields,
      // Quantity unit follows the dose form (tablet → tablet, solution →
      // milliliter, …) until manually overridden via the unit dropdown.
      ...('doseForm' in fields &&
        unitFollowsForm(draft.doseForm, draft.quantityUnit) && {
          quantityUnit:
            formToUnit(fields.doseForm.toLowerCase().trim()) || undefined,
        }),
    };
    if (!drugFamily) return patch(typed);

    const matches = drugFamily.options.filter(
      (o) =>
        (!next.strength.trim() || sameText(o.strength, next.strength)) &&
        (!next.doseForm.trim() || sameText(o.doseForm, next.doseForm))
    );
    const specified = next.strength.trim() || next.doseForm.trim();
    if (specified && matches.length === 1) {
      // One product left — code it. The prescriber chose its strength and
      // dose form, so they're kept even when the code isn't a product code.
      const { product } = matches[0];
      patch({
        ...labelToMedicationFields(product.label),
        ...lookupToMedicationFields(product),
      });
    } else {
      // Ambiguous or unknown combination — stay coded at the drug level.
      const { drug } = drugFamily;
      patch({ ...typed, name: drug.label, code: lookupCode(drug) });
    }
  };

  // —— Compound ingredients ——
  // At least one (possibly blank) row is always shown — editing it lazily
  // creates the real entry in `compoundIngredients`; it's dropped on save
  // if left blank (see the Save handler).
  const ingredientRows = (): CompoundIngredient[] =>
    draft.compoundIngredients && draft.compoundIngredients.length > 0
      ? draft.compoundIngredients
      : [{ name: '' }];

  const addIngredient = () =>
    patch({ compoundIngredients: [...ingredientRows(), { name: '' }] });

  const patchIngredient = (
    index: number,
    fields: Partial<CompoundIngredient>
  ) =>
    patch({
      compoundIngredients: ingredientRows().map((ing, i) =>
        i === index ? { ...ing, ...fields } : ing
      ),
    });

  const removeIngredient = (index: number) =>
    patch({
      compoundIngredients: ingredientRows().filter((_, i) => i !== index),
    });

  const codeHint = (() => {
    if (!draft.code) {
      return draft.name
        ? m('Uncoded free text: "{name}" — pick a result to code it', {
            name: draft.name,
          })
        : requireCode
          ? m('Pick a catalog result to code the medication')
          : m(
              'Pick a result to code the medication, or press Enter for free text'
            );
    }
    const coded = m('Coded: {system} {code}', {
      system: draft.code.system,
      code: draft.code.code,
    });
    if (!drugFamily) return coded;
    const { drug } = drugFamily;
    return draft.code.system === drug.codetype &&
      draft.code.code === drug.fullcode
      ? `${coded} — choose a strength and dose form to code the product`
      : `${coded} (${draft.name})`;
  })();

  // —— Suggestions ——
  // Parsed values are offered, never filled in. A product code's strength and
  // dose form are catalog data (see lookupToMedicationFields), so its label
  // offers nothing.
  const labelParse = isCatalogProductCode(draft.code?.system)
    ? {}
    : parseMedicationLabel(draft.name);
  const directions = draft.patientSig?.trim() || expand(draft.sig ?? '');
  const sigParse = directions
    ? parseSig(directions, sigTerms)
    : { route: undefined, frequency: undefined, prn: false };
  const differs = (value: string | undefined, current: string | undefined) =>
    Boolean(value) && !sameText(value!, current ?? '');
  const labelSuggestions: Suggestion[] = [];
  if (differs(labelParse.strength, draft.strength)) {
    const strength = labelParse.strength!;
    labelSuggestions.push({
      key: 'strength',
      field: m('Strength'),
      value: strength,
      onAccept: () => handleStrengthFormChange({ strength }),
    });
  }
  if (differs(labelParse.doseForm, draft.doseForm)) {
    const doseForm = labelParse.doseForm!;
    labelSuggestions.push({
      key: 'doseForm',
      field: m('Dose form'),
      value: doseForm,
      onAccept: () => handleStrengthFormChange({ doseForm }),
    });
  }
  const sigSuggestions: Suggestion[] = [];
  const sigDose = directions ? parseSigDose(directions, sigTerms) : {};
  if (differs(sigDose.dose, draft.dose)) {
    const dose = sigDose.dose!;
    sigSuggestions.push({
      key: 'dose',
      field: m('Dose'),
      value: dose,
      onAccept: () => patch({ dose }),
    });
  }
  if (differs(sigDose.doseUnit, draft.doseUnit)) {
    const doseUnit = sigDose.doseUnit!;
    sigSuggestions.push({
      key: 'doseUnit',
      field: m('Dose unit'),
      value: doseUnit,
      onAccept: () => patch({ doseUnit }),
    });
  }
  if (differs(sigParse.route, draft.route)) {
    const route = sigParse.route!;
    sigSuggestions.push({
      key: 'route',
      field: m('Route'),
      value: route,
      onAccept: () => patch({ route }),
    });
  }
  if (differs(sigParse.frequency, draft.frequency)) {
    const frequency = sigParse.frequency!;
    sigSuggestions.push({
      key: 'frequency',
      field: m('Frequency'),
      value: frequency,
      onAccept: () => patch({ frequency }),
    });
  }
  if (sigParse.prn && !draft.prn) {
    sigSuggestions.push({
      key: 'prn',
      field: m('As needed (PRN)'),
      value: m('yes'),
      onAccept: () => patch({ prn: true }),
    });
  }

  const handlePatientSigChange = (patientSig: string) => {
    // Hand-editing the patient sig stops it following the practitioner sig;
    // clearing it resumes.
    setPatientSigFollows(patientSig.trim() === '');
    patch({ patientSig });
  };

  const handleSigChange = (sig: string) => {
    setAppliedPreset(null);
    patch({
      sig,
      ...(patientSigFollows && { patientSig: expand(sig) }),
    });
  };

  const handlePresetSelect = (preset: SigPreset) => {
    // A preset is an explicit choice — it always rewrites the patient sig.
    const sig = presetSig(preset, draft.doseForm);
    const fields = { sig, patientSig: expand(sig) };
    setAppliedPreset(preset);
    setPatientSigFollows(true);
    patch(fields);
    recalculateQuantity({ ...draft, ...fields });
  };

  // —— Quantity calculation ——
  // Recalculated when focus leaves a field after the drug, strength, dose
  // form, sig, or days supply changed (or a preset / Calculate is clicked);
  // overwrites the quantity, like the current product.
  const [quantityNote, setQuantityNote] = React.useState<string | null>(null);
  const lastCalcInputs = React.useRef(calcInputs(draft));
  const ingredientsHeadingId = React.useId();

  const recalculateQuantity = (med: Medication, explicit = false) => {
    lastCalcInputs.current = calcInputs(med);
    const sig = (med.sig || med.patientSig || '').trim();
    const days = parseDurationDays(med.daysSupply ?? '');
    if (!sig || days <= 0) {
      setQuantityNote(explicit ? QUANTITY_MESSAGES['needs-input'] : null);
      return;
    }
    const result = calculateQuantity({
      sig,
      days,
      doseForm: med.doseForm,
      strength: med.strength,
      terms: sigTerms,
    });
    if ('quantity' in result) {
      patch({ quantity: String(result.quantity) });
      setQuantityNote(null);
      return;
    }
    // The form is calculable but the sig can't be worked out: clear the
    // stale quantity (current product). Non-calculable forms (creams, …)
    // keep a manually entered quantity.
    if (result.reason !== 'form') patch({ quantity: '' });
    setQuantityNote(
      QUANTITY_MESSAGES[
        result.reason === 'form' && !med.doseForm?.trim()
          ? 'no-form'
          : result.reason
      ]
    );
  };

  const handleFieldBlur = () => {
    if (calcInputs(draft) !== lastCalcInputs.current) {
      recalculateQuantity(draft);
    }
  };

  const handleDurationPreset = (days: number) => {
    patch({ daysSupply: String(days) });
    recalculateQuantity({ ...draft, daysSupply: String(days) });
  };

  const handleDaysBlur = () => {
    // "2w" / "1m 2w" → days
    const days = parseDurationDays(draft.daysSupply ?? '');
    if (days > 0 && String(days) !== draft.daysSupply?.trim()) {
      patch({ daysSupply: String(days) });
    }
  };

  const hasCode = Boolean(draft.code?.system.trim() && draft.code.code.trim());
  // Only records that were uncoded on entry are exempt from requireCode —
  // an originally coded medication must keep (or replace) its code.
  const unchangedLegacyName =
    medication && !medication.code && draft.name === medication.name;
  // Drafts always save, whatever their readiness; an unconfirmed pharmacy
  // route only stops the prescription being sent.
  const canSave =
    !readOnly &&
    !saving &&
    draft.name.trim().length > 0 &&
    (!requireCode || hasCode || Boolean(unchangedLegacyName));

  /** The draft as saved — and as the validator previews it. */
  const toSaved = (med: Medication): Medication => {
    const uncodedType = med.code ? undefined : med.uncodedType;
    return {
      ...med,
      name: med.name.trim(),
      startDate: displayDateToIso(med.startDate),
      endDate: displayDateToIso(med.endDate),
      // only an uncoded medication has an uncoded type
      uncodedType,
      // ingredients only apply to a compound; drop blank rows
      compoundIngredients:
        uncodedType === 'CP'
          ? med.compoundIngredients?.filter((i) => i.name.trim())
          : undefined,
      // the editor shows "None" until another choice is made
      ...(pharmacy && { transmission: med.transmission ?? 'none' }),
    };
  };

  const {
    enabled: showReadiness,
    readinessProps,
    fieldIssues,
    issueProps,
    inputIssueProps,
  } = useEditorReadiness({
    medication: toSaved(draft),
    prescribing,
    readiness,
    edited,
    prescriptionNow,
    pharmacyCandidate,
    ownsPharmacy: Boolean(pharmacy),
  });
  /** A field's issues, rendered beside it. */
  const issuesFor = (field: string) => (
    <FieldIssues field={field} issues={fieldIssues(field)} />
  );
  const handleIssueAction = (issue: PrescriptionIssue) => {
    if (issue.remediation === 'edit-prescription') focusField(issue.fieldPath);
    else if (onIssueAction) onIssueAction(issue);
    else focusField(issue.fieldPath);
  };

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    setSaveError('');
    try {
      await onSave(toSaved(draft));
      onClose();
    } catch (error) {
      setSaveError(
        error instanceof Error && error.message
          ? error.message
          : m('The prescription couldn’t be saved. Try again.')
      );
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <Modal open onOpenChange={(o) => !o && !saving && onClose()} size="2xl">
      <ModalHeader>
        <ModalTitle>
          {medication ? m('Correct Medication') : m('Add Medication')}
        </ModalTitle>
        <ModalClose aria-label={m('Close')} />
      </ModalHeader>
      {showReadiness && (
        <PrescriptionIssueSummary
          {...readinessProps}
          presentation="floating"
          floatingPlacement="container"
          className="mx-6 mb-3 w-auto"
          onIssueAction={readOnly ? undefined : handleIssueAction}
          readOnly={readOnly}
        />
      )}
      <ModalBody>
        {/* A disabled fieldset disables every control while saving or read-only. */}
        <fieldset
          ref={bodyRef}
          disabled={readOnly || saving}
          className="m-0 min-w-0 space-y-5 border-0 p-0"
          onBlur={handleFieldBlur}
        >
          {/* ——— Medication + coding ——— */}
          <section className="space-y-3" aria-label={m('Medication')}>
            {effectiveCodeLookup ? (
              <div className="space-y-1.5" data-prescription-field="name">
                <Label htmlFor="med-search">{m('Medication')}</Label>
                <effectiveCodeLookup.component
                  indexUrl={effectiveCodeLookup.indexUrl}
                  locale={effectiveCodeLookup.locale}
                  domains={['med']}
                  bare
                  clearOnSelect={false}
                  placeholder={m('Search RxNorm / FDB — e.g. lisinopril')}
                  // Seed the search box with the medication name. Editing an
                  // uncoded medication also runs the search immediately so the
                  // closest coded matches are offered (a pick fills coding,
                  // strength, and dose form); coded ones just show their name.
                  initialQuery={medication?.name || undefined}
                  initialSearch={medication ? !medication.code : undefined}
                  onSelect={handleCodeSelect}
                  onSelectFamily={handleCodeFamily}
                  onFreeText={
                    requireCode
                      ? undefined
                      : (text) => {
                          lastPickRef.current = null;
                          setDrugFamily(null);
                          patch({ name: text, code: undefined });
                        }
                  }
                />
                <p className="text-muted-foreground text-xs" aria-live="polite">
                  {codeHint}
                </p>
                {issuesFor('name')}
              </div>
            ) : (
              <div className="space-y-1.5" data-prescription-field="name">
                <Label htmlFor="med-name">{m('Medication')}</Label>
                <Input
                  id="med-name"
                  {...inputIssueProps('name')}
                  value={draft.name}
                  readOnly={requireCode}
                  onChange={(e) =>
                    patch({ name: e.target.value, code: undefined })
                  }
                />
                {issuesFor('name')}
              </div>
            )}
            {!draft.code && draft.name.trim() && (
              <UncodedTypePicker
                value={draft.uncodedType}
                onChange={(uncodedType) => patch({ uncodedType })}
              />
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5" data-prescription-field="strength">
                <Label htmlFor="med-strength">{m('Strength')}</Label>
                <SuggestField
                  id="med-strength"
                  {...inputIssueProps('strength')}
                  value={draft.strength ?? ''}
                  suggestions={
                    drugFamily
                      ? distinctOptions(
                          drugFamily.options,
                          'strength',
                          draft.doseForm ?? ''
                        )
                      : []
                  }
                  placeholder="Choose a strength"
                  onChange={(strength) =>
                    handleStrengthFormChange({ strength })
                  }
                />
                {issuesFor('strength')}
              </div>
              <div className="space-y-1.5" data-prescription-field="doseForm">
                <Label htmlFor="med-form">{m('Dose form')}</Label>
                <SuggestField
                  id="med-form"
                  {...inputIssueProps('doseForm')}
                  value={draft.doseForm ?? ''}
                  suggestions={
                    drugFamily
                      ? distinctOptions(
                          drugFamily.options,
                          'doseForm',
                          draft.strength ?? ''
                        )
                      : []
                  }
                  placeholder="Choose a dose form"
                  onChange={(doseForm) =>
                    handleStrengthFormChange({ doseForm })
                  }
                />
                {issuesFor('doseForm')}
              </div>
            </div>
            <SuggestionChips
              title={m('Suggested from the name:')}
              suggestions={labelSuggestions}
            />
            {collectCompoundIngredients && draft.uncodedType === 'CP' && (
              <div
                role="group"
                aria-labelledby={ingredientsHeadingId}
                aria-describedby={
                  issueProps('compoundIngredients')['aria-describedby']
                }
                data-prescription-field="compoundIngredients"
                className="space-y-2"
              >
                <p
                  id={ingredientsHeadingId}
                  className="text-foreground text-sm font-medium"
                >
                  Ingredients
                </p>
                <div
                  aria-hidden="true"
                  className="grid grid-cols-[2fr_1fr_1fr_0.8fr_1fr_2rem] gap-2"
                >
                  <span className="text-muted-foreground text-xs font-medium">
                    Drug
                  </span>
                  <span className="text-muted-foreground text-xs font-medium">
                    Form
                  </span>
                  <span className="text-muted-foreground text-xs font-medium">
                    Strength
                  </span>
                  <span className="text-muted-foreground text-xs font-medium">
                    Quantity
                  </span>
                  <span className="text-muted-foreground text-xs font-medium">
                    Unit
                  </span>
                  <span />
                </div>
                {ingredientRows().map((ingredient, index) => (
                  <CompoundIngredientRow
                    key={index}
                    index={index}
                    ingredient={ingredient}
                    codeLookup={effectiveCodeLookup}
                    onChange={(fields) => patchIngredient(index, fields)}
                    onRemove={() => removeIngredient(index)}
                  />
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addIngredient}
                >
                  <PlusIcon className="h-4 w-4" aria-hidden="true" />
                  Add ingredient
                </Button>
                {issuesFor('compoundIngredients')}
              </div>
            )}
          </section>

          {/* ——— Directions ——— */}
          <section className="space-y-3" aria-label={m('Directions')}>
            <h4 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
              {m('Directions')}
            </h4>
            {sigPresets && sigPresets.length > 0 && (
              <div
                role="group"
                aria-label="Directions presets"
                className="flex flex-wrap gap-2"
              >
                {sigPresets.map((preset) => {
                  const sig = presetSig(preset, draft.doseForm);
                  return (
                    <PresetChip
                      key={`${preset.label}|${preset.sig}`}
                      selected={draft.sig === sig}
                      title={sig}
                      onClick={() => handlePresetSelect(preset)}
                    >
                      {preset.label}
                    </PresetChip>
                  );
                })}
              </div>
            )}
            <div className="space-y-1.5" data-prescription-field="sig">
              <Label htmlFor="med-sig">{m('Practitioner sig')}</Label>
              <Input
                id="med-sig"
                placeholder="e.g. 1 tab po bid with food"
                {...inputIssueProps('sig', 'med-sig-hint')}
                value={draft.sig ?? ''}
                onChange={(e) => handleSigChange(e.target.value)}
              />
              <p id="med-sig-hint" className="text-muted-foreground text-xs">
                Shorthand expands into the patient directions below
              </p>
              {issuesFor('sig')}
            </div>
            <div className="space-y-1.5" data-prescription-field="patientSig">
              <Label htmlFor="med-patient-sig">Sig (patient directions)</Label>
              <Textarea
                id="med-patient-sig"
                richText={false}
                {...inputIssueProps('patientSig')}
                value={draft.patientSig ?? ''}
                onChange={(e) => handlePatientSigChange(e.target.value)}
                rows={2}
              />
              {issuesFor('patientSig')}
            </div>
            <SuggestionChips
              title={m('Suggested from the directions:')}
              suggestions={sigSuggestions}
            />
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5" data-prescription-field="dose">
                <Label htmlFor="med-dose">{m('Dose')}</Label>
                <Input
                  id="med-dose"
                  inputMode="decimal"
                  {...inputIssueProps('dose')}
                  value={draft.dose ?? ''}
                  onChange={(e) => patch({ dose: e.target.value || undefined })}
                />
                {issuesFor('dose')}
              </div>
              <div className="space-y-1.5" data-prescription-field="doseUnit">
                <Label htmlFor="med-dose-unit">{m('Dose unit')}</Label>
                <SuggestField
                  id="med-dose-unit"
                  {...inputIssueProps('doseUnit')}
                  value={draft.doseUnit ?? ''}
                  suggestions={DOSE_UNITS}
                  placeholder={m('e.g. tablet, mg, mL')}
                  onChange={(doseUnit) =>
                    patch({ doseUnit: doseUnit || undefined })
                  }
                />
                {issuesFor('doseUnit')}
              </div>
            </div>
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <div className="space-y-1.5" data-prescription-field="route">
                <Label htmlFor="med-route">{m('Route')}</Label>
                <Input
                  id="med-route"
                  {...inputIssueProps('route')}
                  value={draft.route ?? ''}
                  onChange={(e) =>
                    patch({ route: e.target.value || undefined })
                  }
                />
              </div>
              <div className="space-y-1.5" data-prescription-field="frequency">
                <Label htmlFor="med-frequency">{m('Frequency')}</Label>
                <Input
                  id="med-frequency"
                  {...inputIssueProps('frequency')}
                  value={draft.frequency ?? ''}
                  onChange={(e) =>
                    patch({ frequency: e.target.value || undefined })
                  }
                />
              </div>
              <div data-prescription-field="prn">
                <Checkbox
                  className="mb-2"
                  label={m('As needed (PRN)')}
                  {...issueProps('prn')}
                  checked={Boolean(draft.prn)}
                  onChange={(e) =>
                    patch({ prn: e.target.checked || undefined })
                  }
                />
              </div>
            </div>
            {/* Route / frequency / PRN issues, below the row so it stays aligned. */}
            {issuesFor('route')}
            {issuesFor('frequency')}
            {issuesFor('prn')}
            {issuesFor('prnReason')}
          </section>

          {/* ——— Prescription ——— */}
          <section className="space-y-3" aria-label="Prescription">
            <h4 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
              Prescription
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5" data-prescription-field="daysSupply">
                <Label htmlFor="med-days">Days supply</Label>
                <div className="flex items-center gap-1">
                  <Input
                    id="med-days"
                    {...inputIssueProps('daysSupply')}
                    className="min-w-0"
                    value={draft.daysSupply ?? ''}
                    onChange={(e) => patch({ daysSupply: e.target.value })}
                    onBlur={handleDaysBlur}
                  />
                  {durationPresets.map((days) => (
                    <PresetChip
                      key={days}
                      selected={draft.daysSupply === String(days)}
                      // starts with the visible text so voice control works
                      aria-label={`${days}d, ${days} days supply`}
                      onClick={() => handleDurationPreset(days)}
                    >
                      {days}d
                    </PresetChip>
                  ))}
                </div>
                {issuesFor('daysSupply')}
              </div>
              <div className="space-y-1.5" data-prescription-field="refills">
                <Label htmlFor="med-refills">Refills</Label>
                <RefillsStepper
                  id="med-refills"
                  {...inputIssueProps('refills')}
                  value={draft.refills ?? ''}
                  onChange={(refills) => patch({ refills })}
                />
                {issuesFor('refills')}
              </div>
            </div>
            <div className="space-y-1.5" data-prescription-field="quantity">
              <Label htmlFor="med-qty">Quantity</Label>
              <div className="flex items-center gap-1">
                <Input
                  id="med-qty"
                  inputMode="decimal"
                  className="min-w-0"
                  {...inputIssueProps(
                    'quantity',
                    [
                      'med-qty-note',
                      fieldIssues('quantityUnit').length
                        ? 'med-quantityUnit-issues'
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' ')
                  )}
                  value={draft.quantity ?? ''}
                  onChange={(e) => patch({ quantity: e.target.value })}
                />
                <Select
                  id="med-qty-unit"
                  label="Quantity unit"
                  hideLabel
                  className="w-40 shrink-0"
                  placeholder="Select unit"
                  options={quantityUnitOptions(draft.quantityUnit)}
                  value={draft.quantityUnit}
                  onValueChange={(quantityUnit) => patch({ quantityUnit })}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="shrink-0"
                  aria-label="Calculate quantity"
                  title="Calculate quantity from the sig and days supply"
                  onClick={() => recalculateQuantity(draft, true)}
                >
                  <Calculator className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
              <p
                id="med-qty-note"
                role="status"
                aria-live="polite"
                className="text-destructive text-xs empty:hidden"
              >
                {quantityNote}
              </p>
              {issuesFor('quantity')}
              {issuesFor('quantityUnit')}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5" data-prescription-field="indication">
                <Label htmlFor="med-indication">Indication</Label>
                <Input
                  id="med-indication"
                  {...inputIssueProps('indication')}
                  value={draft.indication ?? ''}
                  onChange={(e) => patch({ indication: e.target.value })}
                />
                {issuesFor('indication')}
              </div>
              <div className="space-y-1.5" data-prescription-field="prescriber">
                {prescribers ? (
                  <Select
                    id="med-prescriber"
                    label="Prescriber"
                    placeholder="Select prescriber"
                    options={prescribers}
                    value={draft.prescriber}
                    onValueChange={(prescriber) => patch({ prescriber })}
                  />
                ) : (
                  <>
                    <Label htmlFor="med-prescriber">Prescriber</Label>
                    <Input
                      id="med-prescriber"
                      {...inputIssueProps('prescriber')}
                      value={draft.prescriber ?? ''}
                      onChange={(e) => patch({ prescriber: e.target.value })}
                    />
                  </>
                )}
                {issuesFor('prescriber')}
              </div>
            </div>
            <div data-prescription-field="substitution">
              <RadioGroup
                name="med-substitution"
                label="Substitution"
                value={draft.substitution ?? '0'}
                onValueChange={(v) => patch({ substitution: v as '0' | '1' })}
                orientation="horizontal"
                size="sm"
              >
                <Radio value="0" label="Substitution permitted" />
                <Radio value="1" label="Dispense as written (DAW)" />
              </RadioGroup>
              {issuesFor('substitution')}
            </div>
          </section>

          {/* ——— Dates & notes ——— */}
          <section className="space-y-3" aria-label={m('Dates and notes')}>
            <h4 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
              {m('Dates & notes')}
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5" data-prescription-field="startDate">
                <Label htmlFor="med-start">{m('Start date')}</Label>
                <DateInput
                  id="med-start"
                  showCalendar
                  {...inputIssueProps('startDate')}
                  value={draft.startDate ?? ''}
                  onChange={(v) => patch({ startDate: v })}
                />
                {issuesFor('startDate')}
              </div>
              <div className="space-y-1.5" data-prescription-field="endDate">
                <Label htmlFor="med-end">{m('End date')}</Label>
                <DateInput
                  id="med-end"
                  showCalendar
                  {...inputIssueProps('endDate')}
                  value={draft.endDate ?? ''}
                  onChange={(v) => patch({ endDate: v })}
                />
                {issuesFor('endDate')}
              </div>
            </div>
            {pharmacy && (
              <div className="space-y-3" data-prescription-field="pharmacyId">
                <MedicationPharmacyFields
                  config={pharmacy}
                  pharmacyId={draft.pharmacyId}
                  transmission={draft.transmission}
                  onChange={patch}
                  onPharmacyChange={setPharmacyCandidate}
                  hidePendingNote={showReadiness}
                />
                {issuesFor('pharmacyId')}
                {issuesFor('transmission')}
              </div>
            )}
            <div
              className="space-y-1.5"
              data-prescription-field="pharmacyNotes"
            >
              <Label htmlFor="med-pharmacy-notes">{m('Pharmacy notes')}</Label>
              <Textarea
                id="med-pharmacy-notes"
                richText={false}
                {...inputIssueProps('pharmacyNotes')}
                value={draft.pharmacyNotes ?? ''}
                onChange={(e) => patch({ pharmacyNotes: e.target.value })}
                rows={2}
              />
            </div>
          </section>
        </fieldset>
      </ModalBody>
      <ModalFooter>
        <p
          role="alert"
          className="text-destructive me-auto text-sm empty:hidden"
        >
          {saveError}
        </p>
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {readOnly ? m('Close') : m('Cancel')}
        </Button>
        {!readOnly && (
          <Button onClick={handleSave} disabled={!canSave}>
            {saving ? m('Saving…') : m('Save')}
          </Button>
        )}
      </ModalFooter>
    </Modal>
  );
}

export default MedicationEditor;
