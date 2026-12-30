import type {
  CatalogSchedule,
  CompoundIngredient,
  ControlledSchedule,
} from './types';

/** Most restrictive first; Schedule I is not prescribable. */
const restrictiveness: Record<CatalogSchedule, number> = {
  I: 5,
  II: 4,
  III: 3,
  IV: 2,
  V: 1,
  'non-controlled': 0,
};

export const catalogSchedules = Object.keys(
  restrictiveness
) as CatalogSchedule[];

export function isCatalogSchedule(value: unknown): value is CatalogSchedule {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(restrictiveness, value)
  );
}

/** The stricter of two schedules. */
export function stricterSchedule<T extends CatalogSchedule>(a: T, b: T): T {
  return restrictiveness[b] > restrictiveness[a] ? b : a;
}

export type CompoundScheduleResult =
  | { state: 'known'; value: ControlledSchedule; fromIngredient?: number }
  | { state: 'unknown'; ingredient: number }
  | { state: 'not-prescribable'; ingredient: number };

/**
 * A compound's schedule is its most restrictive ingredient's
 * (`DrugCoded/DEASchedule`). An ingredient without a schedule counts as
 * non-controlled — the host supplies schedules for controlled ingredients,
 * and local controls are covered by `markedRestricted` or a jurisdiction
 * schedule. A schedule that isn't a known value leaves the result unknown.
 */
export function compoundSchedule(
  ingredients: readonly Pick<
    CompoundIngredient,
    'code' | 'controlledSchedule'
  >[]
): CompoundScheduleResult {
  let value: ControlledSchedule = 'non-controlled';
  let fromIngredient: number | undefined;
  for (const [index, ingredient] of ingredients.entries()) {
    const schedule = ingredient.controlledSchedule ?? 'non-controlled';
    if (!isCatalogSchedule(schedule))
      return { state: 'unknown', ingredient: index };
    if (schedule === 'I')
      return { state: 'not-prescribable', ingredient: index };
    if (stricterSchedule(value, schedule) !== value) {
      value = schedule;
      fromIngredient = index;
    }
  }
  return fromIngredient === undefined
    ? { state: 'known', value }
    : { state: 'known', value, fromIngredient };
}
