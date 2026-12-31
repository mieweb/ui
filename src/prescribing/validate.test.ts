import { describe, expect, it } from 'vitest';
import { validatePrescription, normalizeDecimal } from './validate';
import { demoPrescriptionPolicy } from './policy';
import { completeValidationFixture } from './fixtures';
import type { CompoundIngredient, PrescriptionValidationInput } from './types';
const fixture = () =>
  JSON.parse(
    JSON.stringify(completeValidationFixture)
  ) as typeof completeValidationFixture;
describe('shared prescription validator', () => {
  it('is JSON stable, repeatable and leaves its input untouched with explicit zero refills', () => {
    const input = fixture();
    const before = JSON.stringify(input);
    const result = validatePrescription(input, demoPrescriptionPolicy);
    expect(result.dataState).toBe('complete');
    expect(result.issues).toEqual([]);
    expect(JSON.stringify(input)).toBe(before);
    expect(
      validatePrescription(
        JSON.parse(before),
        JSON.parse(JSON.stringify(demoPrescriptionPolicy))
      )
    ).toEqual(result);
  });
  it('allows a bare Lasix draft and reports stable missing detail paths without guessing', () => {
    const input = fixture();
    input.draft.display = 'Lasix';
    input.draft.prescription = {};
    input.context.controlledSchedule = {
      state: 'unknown',
      reason: 'Unresolved product',
    };
    const result = validatePrescription(input, demoPrescriptionPolicy);
    expect(result.dataState).toBe('incomplete');
    expect(result.checks.transmit).toBe('fail');
    expect(result.issues[0].fieldPath).toBe('prescription.productId');
    expect(result.issues.some((i) => i.code === 'CONTEXT_UNKNOWN')).toBe(true);
  });
  it('accepts optional indication text and condition coding independently of drug coding', () => {
    const input = fixture();
    input.draft.prescription.indication = 'Hypertension';
    expect(validatePrescription(input, demoPrescriptionPolicy).dataState).toBe(
      'complete'
    );
    input.draft.prescription.concernId = 'chart-concern-1';
    input.draft.prescription.indicationCode = {
      system: 'ICD-10-CM',
      code: 'I10',
      display: 'Essential hypertension',
      version: '2026',
    };
    expect(validatePrescription(input, demoPrescriptionPolicy).issues).toEqual(
      []
    );
  });
  it.each([
    null,
    'I10',
    { system: 'ICD-10-CM' },
    { system: '', code: 'I10' },
    { system: 'ICD-10-CM', code: 'I10', display: 42 },
    { system: 'ICD-10-CM', code: 'I10', version: false },
  ])('reports malformed optional indication coding %j', (indicationCode) => {
    const input = fixture();
    const result = validatePrescription(
      {
        ...input,
        draft: {
          ...input.draft,
          prescription: { ...input.draft.prescription, indicationCode },
        },
      },
      demoPrescriptionPolicy
    );
    expect(result.dataState).toBe('invalid');
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'FIELD_TYPE',
        fieldPath: 'prescription.indicationCode',
      })
    );
  });
  it.each(['-1', 'ten', '1.5'])(
    'rejects invalid refill %s but keeps input representable',
    (value) => {
      const input = fixture();
      input.draft.prescription.refills = value;
      expect(
        validatePrescription(input, demoPrescriptionPolicy).issues.some(
          (i) => i.code === 'REFILLS_INTEGER'
        )
      ).toBe(true);
    }
  );
  it.each(['0', '-1', 'NaN', '1 mg'])(
    'rejects nonpositive/malformed quantity %s',
    (value) => {
      const input = fixture();
      input.draft.prescription.quantity = value;
      expect(
        validatePrescription(input, demoPrescriptionPolicy).dataState
      ).toBe('invalid');
    }
  );
  it('applies schedule-specific limits and conditional PRN fields', () => {
    const input = fixture();
    input.context.controlledSchedule = {
      state: 'known',
      value: 'II',
      observedAt: input.evaluatedAt,
      sourceId: 'fixture',
    };
    input.draft.prescription.refills = '1';
    input.draft.prescription.prn = true;
    const codes = validatePrescription(
      input,
      demoPrescriptionPolicy
    ).issues.map((i) => i.code);
    expect(codes).toContain('CONTROLLED_REFILL_LIMIT');
    // The PRN reason is a policy option, off in the demo profile.
    expect(codes).not.toContain('PRN_REASON_REQUIRED');
    expect(
      validatePrescription(input, {
        ...demoPrescriptionPolicy,
        requirePrnReason: true,
      }).issues.map((i) => i.code)
    ).toContain('PRN_REASON_REQUIRED');
  });
  it('distinguishes therapy date from written date and checks fixed date boundaries', () => {
    const input = fixture();
    input.draft.prescription.startDate = '2027-01-01';
    expect(validatePrescription(input, demoPrescriptionPolicy).dataState).toBe(
      'complete'
    );
    input.draft.prescription.writtenDate = '2026-10-04';
    expect(
      validatePrescription(input, demoPrescriptionPolicy).issues.map(
        (i) => i.code
      )
    ).toContain('WRITTEN_DATE_FUTURE');
    input.draft.prescription.endDate = '2026-02-30';
    expect(
      validatePrescription(input, demoPrescriptionPolicy).issues.map(
        (i) => i.code
      )
    ).toContain('DATE_INVALID');
  });
  it.each([null, false, 0, ''])(
    'does not pass malformed known fact value %s',
    (value) => {
      const input = fixture();
      const changed = JSON.parse(JSON.stringify(input));
      changed.context.patient.value = value;
      expect(
        validatePrescription(changed, demoPrescriptionPolicy).checks.review
      ).toBe('unknown');
    }
  );
  it('rejects unsupported policies, invalid configuration, implicit-date timestamps and stale facts', () => {
    expect(
      validatePrescription(fixture(), {
        ...demoPrescriptionPolicy,
        schemaVersion: '2',
      }).checks.review
    ).toBe('unknown');
    expect(
      validatePrescription(fixture(), {
        ...demoPrescriptionPolicy,
        pdmp: { ...demoPrescriptionPolicy.pdmp, maxAgeMs: NaN },
      }).checks.review
    ).toBe('unknown');
    const input = fixture();
    input.evaluatedAt = '12:00:00';
    expect(validatePrescription(input, demoPrescriptionPolicy).dataState).toBe(
      'unknown'
    );
    input.evaluatedAt = '2026-10-04T12:00:00Z';
    expect(
      validatePrescription(input, demoPrescriptionPolicy).checks.review
    ).toBe('unknown');
  });
  it('keeps invalid time-only therapy dates deterministic', () => {
    const input = fixture();
    input.draft.prescription.startDate = '12:00:00';
    input.draft.prescription.endDate = '2026-10-03';
    const result = validatePrescription(input, demoPrescriptionPolicy);
    expect(result.issues.map((i) => i.code)).toEqual(['DATE_INVALID']);
  });
  it('checks explicit drug identity, code, strength and form against trusted product metadata', () => {
    for (const changed of [
      { productId: 'sim-b' },
      { code: { system: 'urn:mieweb:simulation-drug', code: 'sim-b' } },
      { strength: '999 mg' },
      { doseForm: 'capsule' },
      { quantityUnit: 'mL' },
    ]) {
      const input = fixture();
      Object.assign(input.draft.prescription, changed);
      const checked = validatePrescription(input, demoPrescriptionPolicy);
      expect(checked.dataState).toBe('invalid');
      expect(checked.checks.review).toBe('fail');
      expect(
        checked.issues.some((issue) => issue.code.includes('MISMATCH'))
      ).toBe(true);
    }
    const input = fixture();
    input.context.product = { state: 'unknown', reason: 'Catalog unavailable' };
    expect(
      validatePrescription(input, demoPrescriptionPolicy).checks.review
    ).toBe('unknown');
    input.context.product = {
      state: 'known',
      value: {
        id: 'sim-a',
        coding: [{ system: 'urn:mieweb:simulation-drug', code: 'sim-a' }],
        conceptSpecificity: 'ingredient',
        strength: '5 mg',
        doseForm: 'tablet',
        quantityUnits: ['tablet'],
      },
      observedAt: input.evaluatedAt,
      sourceId: 'fixture',
    };
    expect(
      validatePrescription(input, demoPrescriptionPolicy).checks.review
    ).toBe('unknown');
  });
  it('normalizes decimals without floating point changes', () => {
    expect(normalizeDecimal('000.5000')).toBe('0.5');
    expect(normalizeDecimal('9007199254740993.001')).toBe(
      '9007199254740993.001'
    );
    expect(normalizeDecimal('1e3')).toBeNull();
  });
});

const known = <T>(value: T) => ({
  state: 'known' as const,
  value,
  observedAt: completeValidationFixture.evaluatedAt,
  sourceId: 'fixture',
});
const check = (
  input: PrescriptionValidationInput,
  policy = demoPrescriptionPolicy
) => {
  const result = validatePrescription(input, policy);
  return { ...result, codes: result.issues.map((issue) => issue.code) };
};
const ingredient = (
  controlledSchedule?: CompoundIngredient['controlledSchedule'],
  coded = true
): CompoundIngredient => ({
  name: 'ingredient',
  strength: '1 mg',
  quantity: '1',
  quantityUnit: 'g',
  ...(coded && { code: { system: 'RxNorm', code: '1' } }),
  ...(controlledSchedule && { controlledSchedule }),
});
const compound = (ingredients: CompoundIngredient[]) => {
  const input = fixture();
  const rx = input.draft.prescription;
  delete rx.code;
  delete rx.productId;
  delete rx.strength;
  rx.uncodedType = 'CP';
  rx.compoundIngredients = ingredients;
  return input;
};
const faxPharmacy = () =>
  known({ id: 'sim-pharmacy-1', route: 'fax' as const, epcs: false });

describe('directions', () => {
  it('requires the expanded patient sig, not the prescriber shorthand', () => {
    const input = fixture();
    input.draft.prescription.sig = '1 tab po qd';
    delete input.draft.prescription.patientSig;
    const missing = check(input);
    expect(missing.dataState).toBe('incomplete');
    expect(missing.issues[0].fieldPath).toBe('prescription.patientSig');
    expect(missing.issues[0].blocks).toEqual(['review', 'sign', 'transmit']);

    const shorthandOnlyMissing = fixture();
    delete shorthandOnlyMissing.draft.prescription.sig;
    expect(check(shorthandOnlyMissing).dataState).toBe('complete');
  });
});

describe('compound and supply pathways', () => {
  it('requires ingredients from SCRIPT 2023011 on, but not under 2017071', () => {
    const input = compound([]);
    const required = check(input);
    expect(required.dataState).toBe('incomplete');
    expect(required.codes).toEqual(['COMPOUND_INGREDIENTS_REQUIRED']);
    expect(
      check(input, { ...demoPrescriptionPolicy, scriptVersion: '2017071' })
        .dataState
    ).toBe('complete');
  });
  it('points at each missing ingredient field', () => {
    const input = compound([{ ...ingredient('non-controlled'), quantity: '' }]);
    const result = check(input);
    expect(result.dataState).toBe('incomplete');
    expect(result.issues.map((issue) => issue.fieldPath)).toEqual([
      'prescription.compoundIngredients[0].quantity',
    ]);
  });
  it('rejects compounds where the profile does not allow them', () => {
    expect(
      check(compound([ingredient('non-controlled')]), {
        ...demoPrescriptionPolicy,
        allowCompound: false,
      }).codes
    ).toEqual(['COMPOUND_UNSUPPORTED']);
  });
  it('takes the most restrictive ingredient schedule for refills and EPCS', () => {
    const input = compound([
      ingredient('non-controlled'),
      ingredient('IV'),
      ingredient('II'),
    ]);
    input.draft.prescription.refills = '1';
    input.context.pharmacy = faxPharmacy();
    const result = check(input);
    expect(result.codes).toEqual([
      'CONTROLLED_REFILL_LIMIT',
      'EPCS_ROUTE_REQUIRED',
    ]);
    expect(result.issues[0].message).toContain('schedule II');
  });
  it('blocks a controlled compound to an e-send pharmacy without EPCS', () => {
    const input = compound([ingredient('II')]);
    input.context.pharmacy = known({
      id: 'sim-pharmacy-1',
      route: 'esend' as const,
      epcs: false,
    });
    const result = check(input);
    expect(result.codes).toEqual(['PHARMACY_EPCS']);
    expect(result.checks).toEqual({ review: 'pass', transmit: 'fail' });
  });
  it('treats an ingredient without a schedule as non-controlled, and an unrecognized one as unknown', () => {
    expect(check(compound([ingredient(undefined, false)])).dataState).toBe(
      'complete'
    );
    expect(check(compound([ingredient()])).dataState).toBe('complete');
    const unknown = check(
      compound([
        ingredient('V'),
        { ...ingredient(), controlledSchedule: 'VI' as never },
      ])
    );
    expect(unknown.dataState).toBe('unknown');
    expect(unknown.issues[0].fieldPath).toBe(
      'prescription.compoundIngredients[1].controlledSchedule'
    );
  });
  it('requires a catalog code for a controlled ingredient and rejects Schedule I', () => {
    expect(check(compound([ingredient('III', false)])).codes).toEqual([
      'COMPOUND_INGREDIENT_CODE_REQUIRED',
    ]);
    const scheduleI = check(compound([ingredient('I')]));
    expect(scheduleI.dataState).toBe('invalid');
    expect(scheduleI.codes).toEqual(['SCHEDULE_I_NOT_PRESCRIBABLE']);
  });
  it('lets a supply skip the fields it has no catalog value for', () => {
    const input = fixture();
    const rx = input.draft.prescription;
    for (const field of [
      'code',
      'productId',
      'strength',
      'doseForm',
      'dose',
      'doseUnit',
      'route',
    ] as const)
      delete rx[field];
    rx.uncodedType = 'SP';
    expect(check(input).dataState).toBe('complete');
  });
});

describe('transmission intent and pharmacy route', () => {
  it('blocks only transmit while the route is unconfirmed or no pharmacy is chosen', () => {
    const unconfirmed = fixture();
    unconfirmed.context.pharmacy = { state: 'unknown', reason: 'Looking up' };
    const pending = check(unconfirmed);
    expect(pending.codes).toEqual(['PHARMACY_ROUTE_UNCONFIRMED']);
    expect(pending.dataState).toBe('complete');
    expect(pending.checks).toEqual({ review: 'pass', transmit: 'unknown' });

    const none = fixture();
    delete none.draft.pharmacyId;
    expect(check(none).checks).toEqual({ review: 'pass', transmit: 'fail' });
  });
  it('accepts fax for a non-controlled prescription and rejects a pharmacy with no route', () => {
    const fax = fixture();
    fax.context.pharmacy = faxPharmacy();
    expect(check(fax).checks).toEqual({ review: 'pass', transmit: 'pass' });

    fax.context.pharmacy = known({
      id: 'sim-pharmacy-1',
      route: null,
      epcs: false,
    });
    expect(check(fax).codes).toEqual(['PHARMACY_NO_ROUTE']);
  });
  it('skips pharmacy and EPCS checks for print, but still needs a DEA registration', () => {
    const input = fixture();
    input.draft.prescription.transmission = 'print';
    delete input.draft.pharmacyId;
    input.context.pharmacy = { state: 'unknown', reason: 'Not chosen' };
    input.context.controlledSchedule = known('II' as const);
    const prescriber = input.context.prescriber!;
    if (prescriber.state === 'known') prescriber.value.epcsAuthorized = false;
    expect(check(input).checks).toEqual({ review: 'pass', transmit: 'pass' });

    if (prescriber.state === 'known') delete prescriber.value.deaRegistration;
    expect(check(input).codes).toEqual(['DEA_REGISTRATION_UNKNOWN']);
  });
  it('treats a prescription marked restricted as needing EPCS to transmit, without schedule limits', () => {
    const input = fixture();
    input.draft.prescription.markedRestricted = true;
    input.draft.prescription.refills = '11';
    input.context.pharmacy = faxPharmacy();
    expect(check(input).codes).toEqual(['EPCS_ROUTE_REQUIRED']);

    input.draft.prescription.transmission = 'print';
    expect(check(input).issues).toEqual([]);
  });
  it('applies a stricter jurisdictional schedule', () => {
    const input = fixture();
    input.draft.prescription.refills = '6';
    expect(check(input).codes).toEqual([]);
    input.context.jurisdictionSchedule = known('IV' as const);
    expect(check(input).codes).toEqual(['CONTROLLED_REFILL_LIMIT']);
  });
  it('rejects a prescriber that differs from the signing prescriber', () => {
    const input = fixture();
    input.draft.prescription.prescriber = 'someone-else';
    expect(check(input).codes).toEqual(['PRESCRIBER_MISMATCH']);
    input.draft.prescription.prescriber = input.draft.prescriberId;
    expect(check(input).codes).toEqual([]);
  });
});
