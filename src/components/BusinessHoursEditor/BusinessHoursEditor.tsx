'use client';

import * as React from 'react';
import { useCallback } from 'react';
import { Button } from '../Button/Button';
import { Input } from '../Input/Input';
import { DateInput } from '../DateInput';
import { Dropdown, DropdownItem } from '../Dropdown';
import { cn } from '../../utils/cn';
import {
  generateId,
  rulesToSchedule,
  scheduleToRules,
  type DaySchedule,
  type HoursRule,
} from './scheduleRules';
import {
  formatTimeInput,
  normalizeClosingTime,
  parseTimeInput,
} from './timeInput';

// ============================================================================
// Types
// ============================================================================

export type { DaySchedule, TimeSlot } from './scheduleRules';
export { rulesToSchedule, scheduleToRules } from './scheduleRules';
export {
  BUSINESS_HOURS_END_OF_DAY,
  normalizeClosingTime,
  parseTimeInput,
} from './timeInput';

export interface BusinessHoursEditorLabels {
  copy: string;
  copyToAllDays: string;
  copyToWeekdays: string;
  closed: string;
  /** Labels for editable ranges in the days view. */
  startTime?: string;
  endTime?: string;
  description?: string;
  descriptionPlaceholder?: string;
  removeSlot?: string;
  /** Shown under a typed time that can't be parsed (`timeEntry="text"`) */
  invalidTime: string;
  /** Placeholder for typed time fields (`timeEntry="text"`) */
  timePlaceholder: string;
}

export const DEFAULT_BUSINESS_HOURS_EDITOR_LABELS: BusinessHoursEditorLabels = {
  copy: 'Copy',
  copyToAllDays: 'Copy to all days',
  copyToWeekdays: 'Copy to weekdays',
  closed: 'Closed',
  startTime: 'start time',
  endTime: 'end time',
  description: 'description',
  descriptionPlaceholder: 'Description (optional)',
  invalidTime: 'Enter a time like 9am, 5:30 pm or 17:30',
  timePlaceholder: 'e.g. 9am',
};

export interface BusinessHoursEditorProps {
  /** Current schedule data */
  value: DaySchedule[];
  /** Callback when schedule changes */
  onChange: (schedule: DaySchedule[]) => void;
  /**
   * Editing layout:
   * - 'days' (default): one section per weekday, add hours per day
   * - 'rules': compact rows where one time range applies to multiple days
   *   (e.g. Mon/Wed/Fri 8:00–11:00). Emits the same DaySchedule[] shape.
   */
  variant?: 'days' | 'rules';
  /** Whether the editor is disabled */
  disabled?: boolean;
  /** Whether to show description field for each time slot */
  showDescription?: boolean;
  /** Use 24-hour format */
  use24Hour?: boolean;
  /** Starting day of week (0 = Sunday, 1 = Monday) */
  weekStartsOn?: 0 | 1;
  /** Additional CSS classes */
  className?: string;
  /** Label for add hours button */
  addHoursLabel?: string;
  /**
   * How times are entered:
   * - 'picker' (default): native time input ('days') or DateInput picker ('rules')
   * - 'text': a text field that accepts "5pm", "1159pm", "9a", "17:30" and normalises to HH:MM on blur/Enter
   */
  timeEntry?: 'picker' | 'text';
  /** Localize weekday names in the per-day editor. Defaults to English. */
  weekdayLocale?: string;
  /** Override user-facing strings */
  labels?: Partial<BusinessHoursEditorLabels>;
}

// ============================================================================
// Constants
// ============================================================================

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ============================================================================
// Utilities
// ============================================================================

function getOrderedDays(weekStartsOn: 0 | 1): number[] {
  if (weekStartsOn === 1) {
    return [1, 2, 3, 4, 5, 6, 0]; // Monday first
  }
  return [0, 1, 2, 3, 4, 5, 6]; // Sunday first
}

function ensureAllDays(schedule: DaySchedule[]): DaySchedule[] {
  const result: DaySchedule[] = [];
  for (let day = 0; day < 7; day++) {
    const existing = schedule.find((d) => d.day === day);
    result.push(existing || { day, hours: [] });
  }
  return result;
}

interface TimeTextInputProps {
  value: string;
  onChange: (value: string) => void;
  use24Hour: boolean;
  disabled?: boolean;
  label: string;
  labels: BusinessHoursEditorLabels;
}

/** Free-typed time field: keeps the draft while typing, commits a parsed HH:MM on blur/Enter. */
function TimeTextInput({
  value,
  onChange,
  use24Hour,
  disabled,
  label,
  labels,
}: TimeTextInputProps) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const [invalid, setInvalid] = React.useState(false);

  const reset = () => {
    setDraft(null);
    setInvalid(false);
  };

  const commit = () => {
    if (draft === null) return;
    if (!draft.trim()) return reset();
    const parsed = parseTimeInput(draft);
    if (!parsed) return setInvalid(true);
    reset();
    if (parsed !== value) onChange(parsed);
  };

  return (
    <Input
      type="text"
      autoComplete="off"
      value={draft ?? formatTimeInput(value, use24Hour)}
      onChange={(e) => {
        setDraft(e.target.value);
        setInvalid(false);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        } else if (e.key === 'Escape' && draft !== null) {
          reset();
        }
      }}
      placeholder={labels.timePlaceholder}
      error={invalid ? labels.invalidTime : undefined}
      disabled={disabled}
      className="text-sm"
      aria-label={label}
    />
  );
}

// ============================================================================
// Component
// ============================================================================

/**
 * BusinessHoursEditor provides an editable interface for managing business hours.
 * Supports multiple time slots per day with optional descriptions.
 *
 * The 'rules' variant edits the same schedule as grouped rows — each row is a
 * set of day toggles plus one time range — which is faster when several days
 * share the same hours.
 */
export function BusinessHoursEditor({
  variant = 'days',
  ...props
}: BusinessHoursEditorProps) {
  if (variant === 'rules') {
    return <BusinessHoursRulesEditor {...props} />;
  }
  return <BusinessHoursDaysEditor {...props} />;
}

type BusinessHoursVariantProps = Omit<BusinessHoursEditorProps, 'variant'>;

function BusinessHoursDaysEditor({
  value,
  onChange,
  disabled = false,
  showDescription = true,
  use24Hour = false,
  weekStartsOn = 0,
  className,
  addHoursLabel = 'Add Hours',
  timeEntry = 'picker',
  weekdayLocale,
  labels: labelsProp,
}: BusinessHoursVariantProps) {
  const labels = { ...DEFAULT_BUSINESS_HOURS_EDITOR_LABELS, ...labelsProp };
  // Ensure all 7 days are present
  const schedule = ensureAllDays(value);
  const orderedDays = getOrderedDays(weekStartsOn);
  const names = React.useMemo(() => {
    if (!weekdayLocale) return { long: DAY_NAMES, short: DAY_NAMES_SHORT };
    const weekdays = (weekday: 'long' | 'short') => {
      const format = new Intl.DateTimeFormat(weekdayLocale, {
        weekday,
        timeZone: 'UTC',
      });
      // January 1, 2023 was a Sunday. UTC keeps the labels independent of time zone.
      return DAY_NAMES.map((_, day) =>
        format.format(Date.UTC(2023, 0, day + 1))
      );
    };
    return { long: weekdays('long'), short: weekdays('short') };
  }, [weekdayLocale]);

  const handleAddTimeSlot = (dayIndex: number) => {
    onChange(
      schedule.map((day) =>
        day.day === dayIndex
          ? {
              ...day,
              hours: [
                ...day.hours,
                {
                  id: generateId(),
                  start: '09:00',
                  end: '17:00',
                  description: '',
                },
              ],
            }
          : day
      )
    );
  };

  const handleRemoveTimeSlot = (dayIndex: number, slotIndex: number) => {
    onChange(
      schedule.map((day) =>
        day.day === dayIndex
          ? {
              ...day,
              hours: day.hours.filter((_, index) => index !== slotIndex),
            }
          : day
      )
    );
  };

  const handleTimeChange = useCallback(
    (
      dayIndex: number,
      slotIndex: number,
      field: 'start' | 'end' | 'description',
      value: string
    ) => {
      const slot = schedule.find((d) => d.day === dayIndex)?.hours[slotIndex];
      if (!slot) return;
      const next = { ...slot, [field]: value };
      next.end = normalizeClosingTime(next.start, next.end);
      onChange(
        schedule.map((day) =>
          day.day === dayIndex
            ? {
                ...day,
                hours: day.hours.map((s, i) => (i === slotIndex ? next : s)),
              }
            : day
        )
      );
    },
    [schedule, onChange]
  );

  const handleCopyToAll = useCallback(
    (sourceDayIndex: number) => {
      const sourceDay = schedule.find((d) => d.day === sourceDayIndex);
      if (!sourceDay || sourceDay.hours.length === 0) return;

      const newSchedule = schedule.map((day) => {
        if (day.day === sourceDayIndex) return day;
        return {
          ...day,
          hours: sourceDay.hours.map((slot) => ({
            ...slot,
            id: generateId(),
          })),
        };
      });

      onChange(newSchedule);
    },
    [schedule, onChange]
  );

  const handleCopyToWeekdays = useCallback(
    (sourceDayIndex: number) => {
      const sourceDay = schedule.find((d) => d.day === sourceDayIndex);
      if (!sourceDay || sourceDay.hours.length === 0) return;

      const weekdays = [1, 2, 3, 4, 5]; // Monday to Friday

      const newSchedule = schedule.map((day) => {
        if (day.day === sourceDayIndex || !weekdays.includes(day.day))
          return day;
        return {
          ...day,
          hours: sourceDay.hours.map((slot) => ({
            ...slot,
            id: generateId(),
          })),
        };
      });

      onChange(newSchedule);
    },
    [schedule, onChange]
  );

  return (
    <div
      data-slot="business-hours-editor"
      className={cn('business-hours-editor space-y-4', className)}
    >
      {orderedDays.map((dayIndex) => {
        const daySchedule = schedule.find((d) => d.day === dayIndex);
        const hours = daySchedule?.hours || [];
        const day = names.long[dayIndex];
        const short = names.short[dayIndex];
        const numbered = (label: string, index: number) =>
          hours.length > 1 ? `${label} ${index + 1}` : label;

        return (
          <div
            key={dayIndex}
            data-slot="business-hours-day"
            className="border-b border-gray-200 pb-4 last:border-0 dark:border-gray-700"
          >
            {/* Day Header */}
            <div
              data-slot="business-hours-day-header"
              className="mb-3 flex flex-wrap items-center justify-between gap-y-1"
            >
              <h4
                data-slot="business-hours-day-name"
                className="text-sm font-medium text-gray-900 dark:text-gray-100"
              >
                {day}
              </h4>
              <div className="flex flex-wrap items-center gap-2">
                {hours.length > 0 && (
                  <Dropdown
                    placement="bottom-end"
                    trigger={
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`${labels.copy} · ${day}`}
                        disabled={disabled}
                        className="text-xs"
                      >
                        <CopyIcon className="me-1 h-3 w-3" />
                        {labels.copy}
                      </Button>
                    }
                  >
                    <DropdownItem
                      onClick={() => handleCopyToAll(dayIndex)}
                      disabled={disabled}
                    >
                      {labels.copyToAllDays}
                    </DropdownItem>
                    <DropdownItem
                      onClick={() => handleCopyToWeekdays(dayIndex)}
                      disabled={disabled}
                    >
                      {labels.copyToWeekdays}
                    </DropdownItem>
                  </Dropdown>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`${addHoursLabel} · ${day}`}
                  onClick={() => handleAddTimeSlot(dayIndex)}
                  disabled={disabled}
                  className="text-xs"
                >
                  <PlusIcon className="me-1 h-3 w-3" />
                  {addHoursLabel}
                </Button>
              </div>
            </div>

            {/* Time Slots */}
            {hours.length === 0 ? (
              <p
                data-slot="business-hours-closed"
                className="text-muted-foreground text-sm italic"
              >
                {labels.closed}
              </p>
            ) : (
              <div data-slot="business-hours-slots" className="space-y-2">
                {hours.map((slot, slotIndex) => (
                  <div
                    key={slot.id || slotIndex}
                    data-slot="business-hours-slot-row"
                    className="flex flex-wrap items-center gap-2"
                  >
                    {/* Keep the range together and leave room for native AM/PM controls. */}
                    <div className="flex w-full items-center gap-1 sm:w-auto sm:gap-2">
                      {/* Start Time */}
                      <div className="min-w-0 flex-1 sm:w-36 sm:flex-none">
                        {timeEntry === 'text' ? (
                          <TimeTextInput
                            value={slot.start}
                            onChange={(time) =>
                              handleTimeChange(
                                dayIndex,
                                slotIndex,
                                'start',
                                time
                              )
                            }
                            use24Hour={use24Hour}
                            disabled={disabled}
                            label={numbered(
                              `${short} ${labels.startTime}`,
                              slotIndex
                            )}
                            labels={labels}
                          />
                        ) : (
                          <Input
                            type="time"
                            value={slot.start}
                            onChange={(e) =>
                              handleTimeChange(
                                dayIndex,
                                slotIndex,
                                'start',
                                e.target.value
                              )
                            }
                            disabled={disabled}
                            className="px-1 text-sm sm:px-3"
                            aria-label={numbered(
                              `${short} ${labels.startTime}`,
                              slotIndex
                            )}
                          />
                        )}
                      </div>

                      <span
                        data-slot="business-hours-separator"
                        className="text-gray-400"
                      >
                        –
                      </span>

                      {/* End Time */}
                      <div className="min-w-0 flex-1 sm:w-36 sm:flex-none">
                        {timeEntry === 'text' ? (
                          <TimeTextInput
                            value={slot.end}
                            onChange={(time) =>
                              handleTimeChange(dayIndex, slotIndex, 'end', time)
                            }
                            use24Hour={use24Hour}
                            disabled={disabled}
                            label={numbered(
                              `${short} ${labels.endTime}`,
                              slotIndex
                            )}
                            labels={labels}
                          />
                        ) : (
                          <Input
                            type="time"
                            value={slot.end}
                            onChange={(e) =>
                              handleTimeChange(
                                dayIndex,
                                slotIndex,
                                'end',
                                e.target.value
                              )
                            }
                            disabled={disabled}
                            className="px-1 text-sm sm:px-3"
                            aria-label={numbered(
                              `${short} ${labels.endTime}`,
                              slotIndex
                            )}
                          />
                        )}
                      </div>

                      {/* Description */}
                    </div>
                    {showDescription && (
                      <div className="min-w-[120px] flex-1">
                        <Input
                          type="text"
                          value={slot.description || ''}
                          onChange={(e) =>
                            handleTimeChange(
                              dayIndex,
                              slotIndex,
                              'description',
                              e.target.value
                            )
                          }
                          placeholder={labels.descriptionPlaceholder}
                          disabled={disabled}
                          className="text-sm"
                          aria-label={numbered(
                            `${short} ${labels.description}`,
                            slotIndex
                          )}
                        />
                      </div>
                    )}

                    {/* Remove Button */}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveTimeSlot(dayIndex, slotIndex)}
                      disabled={disabled}
                      className="text-red-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20"
                      aria-label={numbered(
                        labels.removeSlot
                          ? `${labels.removeSlot} · ${day}`
                          : `Remove ${short} time slot`,
                        slotIndex
                      )}
                    >
                      <XIcon className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ============================================================================
// Rules Variant
// ============================================================================

/** Normalized, id-free representation used to detect external value changes. */
function normalizeSchedule(schedule: DaySchedule[]): string {
  return JSON.stringify(
    ensureAllDays(schedule).map((day) => ({
      day: day.day,
      hours: day.hours.map((slot) => ({
        start: slot.start,
        end: slot.end,
        description: slot.description ?? '',
      })),
    }))
  );
}

function BusinessHoursRulesEditor({
  value,
  onChange,
  disabled = false,
  showDescription = true,
  use24Hour = false,
  weekStartsOn = 0,
  className,
  addHoursLabel = 'Add Hours',
  timeEntry = 'picker',
  labels: labelsProp,
}: BusinessHoursVariantProps) {
  const labels = { ...DEFAULT_BUSINESS_HOURS_EDITOR_LABELS, ...labelsProp };
  // Rules are internal state so draft rows (no days selected yet) survive, and
  // rows keep their identity while editing. External value changes re-derive.
  const [rules, setRules] = React.useState<HoursRule[]>(() =>
    scheduleToRules(value)
  );
  const timeFormat = use24Hour ? '24-hour' : '12-hour';
  const lastScheduleRef = React.useRef(normalizeSchedule(value));

  React.useEffect(() => {
    const incoming = normalizeSchedule(value);
    if (incoming !== lastScheduleRef.current) {
      lastScheduleRef.current = incoming;
      setRules(scheduleToRules(value));
    }
  }, [value]);

  const emit = useCallback(
    (nextRules: HoursRule[]) => {
      setRules(nextRules);
      const schedule = rulesToSchedule(nextRules);
      const normalized = normalizeSchedule(schedule);
      if (normalized !== lastScheduleRef.current) {
        lastScheduleRef.current = normalized;
        onChange(schedule);
      }
    },
    [onChange]
  );

  const handleAddRule = useCallback(() => {
    emit([
      ...rules,
      { id: generateId(), days: [], start: '09:00', end: '17:00' },
    ]);
  }, [emit, rules]);

  const handleRemoveRule = useCallback(
    (ruleId: string) => {
      emit(rules.filter((rule) => rule.id !== ruleId));
    },
    [emit, rules]
  );

  const handleToggleDay = useCallback(
    (ruleId: string, day: number) => {
      emit(
        rules.map((rule) =>
          rule.id === ruleId
            ? {
                ...rule,
                days: rule.days.includes(day)
                  ? rule.days.filter((d) => d !== day)
                  : [...rule.days, day],
              }
            : rule
        )
      );
    },
    [emit, rules]
  );

  const handleRuleChange = useCallback(
    (ruleId: string, field: 'start' | 'end' | 'description', value: string) => {
      emit(
        rules.map((rule) => {
          if (rule.id !== ruleId) return rule;
          const next = { ...rule, [field]: value };
          return { ...next, end: normalizeClosingTime(next.start, next.end) };
        })
      );
    },
    [emit, rules]
  );

  const orderedDays = getOrderedDays(weekStartsOn);

  return (
    <div
      data-slot="business-hours-editor"
      className={cn('business-hours-editor space-y-3', className)}
    >
      {rules.map((rule) => (
        <fieldset
          key={rule.id}
          data-slot="business-hours-rule"
          className="flex flex-wrap items-center gap-2 border-b border-gray-200 pb-3 last:border-0 dark:border-gray-700"
        >
          <legend className="sr-only">Availability rule</legend>

          {/* Day toggles */}
          <div
            data-slot="business-hours-rule-days"
            className="flex shrink-0 gap-1"
          >
            {orderedDays.map((day) => {
              const selected = rule.days.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={selected}
                  aria-label={DAY_NAMES[day]}
                  disabled={disabled}
                  onClick={() => handleToggleDay(rule.id, day)}
                  className={cn(
                    'inline-flex h-7 w-9 items-center justify-center rounded-full border text-xs font-medium transition-colors',
                    'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
                    'disabled:cursor-not-allowed disabled:opacity-50',
                    selected
                      ? 'border-primary-800 bg-primary-800 text-white'
                      : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  {DAY_NAMES_SHORT[day]}
                </button>
              );
            })}
          </div>

          {/* Start Time */}
          <div className="w-32 sm:w-36">
            {timeEntry === 'text' ? (
              <TimeTextInput
                value={rule.start}
                onChange={(time) => handleRuleChange(rule.id, 'start', time)}
                use24Hour={use24Hour}
                disabled={disabled}
                label="Start time"
                labels={labels}
              />
            ) : (
              <DateInput
                inputType="time"
                timeFormat={timeFormat}
                minuteStep={15}
                value={rule.start}
                onChange={(time) => handleRuleChange(rule.id, 'start', time)}
                disabled={disabled}
                size="sm"
                className="text-sm"
                label="Start time"
                hideLabel
              />
            )}
          </div>

          <span data-slot="business-hours-separator" className="text-gray-400">
            –
          </span>

          {/* End Time */}
          <div className="w-32 sm:w-36">
            {timeEntry === 'text' ? (
              <TimeTextInput
                value={rule.end}
                onChange={(time) => handleRuleChange(rule.id, 'end', time)}
                use24Hour={use24Hour}
                disabled={disabled}
                label="End time"
                labels={labels}
              />
            ) : (
              <DateInput
                inputType="time"
                timeFormat={timeFormat}
                minuteStep={15}
                value={rule.end}
                onChange={(time) => handleRuleChange(rule.id, 'end', time)}
                disabled={disabled}
                size="sm"
                className="text-sm"
                label="End time"
                hideLabel
              />
            )}
          </div>

          {/* Description */}
          {showDescription && (
            <div className="min-w-[120px] flex-1">
              <Input
                type="text"
                value={rule.description || ''}
                onChange={(e) =>
                  handleRuleChange(rule.id, 'description', e.target.value)
                }
                placeholder="Description (optional)"
                disabled={disabled}
                className="text-sm"
                aria-label="Description"
              />
            </div>
          )}

          {/* Remove Button */}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => handleRemoveRule(rule.id)}
            disabled={disabled}
            className="text-red-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20"
            aria-label="Remove availability rule"
          >
            <XIcon className="h-4 w-4" />
          </Button>
        </fieldset>
      ))}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={handleAddRule}
        disabled={disabled}
        className="text-xs"
      >
        <PlusIcon className="me-1 h-3 w-3" />
        {addHoursLabel}
      </Button>
    </div>
  );
}

// ============================================================================
// Preset Schedule Helpers
// ============================================================================

export function createDefaultSchedule(): DaySchedule[] {
  return [
    { day: 0, hours: [] }, // Sunday - Closed
    { day: 1, hours: [{ id: generateId(), start: '09:00', end: '17:00' }] },
    { day: 2, hours: [{ id: generateId(), start: '09:00', end: '17:00' }] },
    { day: 3, hours: [{ id: generateId(), start: '09:00', end: '17:00' }] },
    { day: 4, hours: [{ id: generateId(), start: '09:00', end: '17:00' }] },
    { day: 5, hours: [{ id: generateId(), start: '09:00', end: '17:00' }] },
    { day: 6, hours: [] }, // Saturday - Closed
  ];
}

export function create24HourSchedule(): DaySchedule[] {
  return Array.from({ length: 7 }, (_, day) => ({
    day,
    hours: [{ id: generateId(), start: '00:00', end: '23:59' }],
  }));
}

export function createWeekdaySchedule(
  start = '09:00',
  end = '17:00'
): DaySchedule[] {
  return Array.from({ length: 7 }, (_, day) => ({
    day,
    hours: day >= 1 && day <= 5 ? [{ id: generateId(), start, end }] : [],
  }));
}

// ============================================================================
// Icons
// ============================================================================

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
    </svg>
  );
}

function XIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
    </svg>
  );
}

function CopyIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M7 3.5A1.5 1.5 0 018.5 2h3.879a1.5 1.5 0 011.06.44l3.122 3.12A1.5 1.5 0 0117 6.622V12.5a1.5 1.5 0 01-1.5 1.5h-1v-3.379a3 3 0 00-.879-2.121L10.5 5.379A3 3 0 008.379 4.5H7v-1z" />
      <path d="M4.5 6A1.5 1.5 0 003 7.5v9A1.5 1.5 0 004.5 18h7a1.5 1.5 0 001.5-1.5v-5.879a1.5 1.5 0 00-.44-1.06L9.44 6.439A1.5 1.5 0 008.378 6H4.5z" />
    </svg>
  );
}

export default BusinessHoursEditor;
