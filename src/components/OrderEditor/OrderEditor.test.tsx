import { describe, it, expect } from 'vitest';
import { orderToMedication, medicationToOrder } from './OrderEditor';
import type { AssessmentOrder } from '../Assessment';
import type { Medication } from '../MedicationList';

describe('orderToMedication / medicationToOrder', () => {
  const compoundOrder: AssessmentOrder = {
    orderId: 'o1',
    type: 'medication',
    display: 'hormone troche',
    uncodedType: 'CP',
    compoundIngredients: [
      {
        name: 'estradiol',
        strength: '0.5 mg',
        quantity: '1',
        quantityUnit: 'gram',
      },
    ],
  };

  it('round-trips uncodedType and compoundIngredients through the order', () => {
    const med = orderToMedication(compoundOrder);
    expect(med.uncodedType).toBe('CP');
    expect(med.compoundIngredients).toEqual(compoundOrder.compoundIngredients);

    const order = medicationToOrder(med, compoundOrder);
    expect(order.uncodedType).toBe('CP');
    expect(order.compoundIngredients).toEqual(
      compoundOrder.compoundIngredients
    );
  });

  it('fills strength and dose form only from a product code, and never parses the sig', () => {
    const med = orderToMedication({
      orderId: 'o2',
      type: 'medication',
      display: 'lisinopril 20 mg tablet',
      detail: '1 tab po qd',
      code: { fullid: 'FDB183474', codetype: 'FDB', fullcode: '183474' },
    });
    expect(med).toMatchObject({
      strength: '20 mg',
      doseForm: 'tablet',
      quantityUnit: 'tablet',
      sig: '1 tab po qd',
    });
    expect(med.route).toBeUndefined();
    expect(med.frequency).toBeUndefined();

    const freeText = orderToMedication({
      orderId: 'o3',
      type: 'medication',
      display: 'lisinopril 20 mg tablet',
    });
    expect(freeText.strength).toBeUndefined();
    expect(freeText.doseForm).toBeUndefined();
  });

  it('clears uncodedType and compoundIngredients once the medication is coded', () => {
    const med: Medication = {
      id: 'o1',
      name: 'hormone troche',
      status: 'unreconciled',
      // coded — no longer a compound
      code: { system: 'RxNORM', code: '123' },
    };
    const order = medicationToOrder(med, compoundOrder);
    expect(order.uncodedType).toBeUndefined();
    expect(order.compoundIngredients).toBeUndefined();
  });
});
