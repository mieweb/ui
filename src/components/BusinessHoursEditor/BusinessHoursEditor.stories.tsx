import type { Meta, StoryObj } from '@storybook/react';
import { useEffect, useState } from 'react';

import {
  BusinessHoursEditor,
  create24HourSchedule,
  createDefaultSchedule,
  createWeekdaySchedule,
  DaySchedule,
} from './BusinessHoursEditor';
import { BusinessHours } from '../BusinessHours';

const meta: Meta<typeof BusinessHoursEditor> = {
  id: 'date-time-businesshourseditor',
  title: 'Inputs/Date & time/BusinessHoursEditor',
  component: BusinessHoursEditor,
  tags: ['autodocs', 'scope:general-purpose', 'maturity:stable'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component: `### What it's for

The **editor for weekly opening hours**. Controlled: \`value: DaySchedule[]\` (\`{ day: 0–6, hours: TimeSlot[] }\`, \`TimeSlot = { id?, start: 'HH:MM', end: 'HH:MM', description? }\`) and \`onChange(schedule)\`. Two layouts via \`variant\`: \`'days'\` (default) lists all seven days, each with "Add Hours", per-slot start/end native time inputs, an optional description and a Copy menu ("Copy to all days" / "Copy to weekdays"); \`'rules'\` shows compact rows of day toggles + one time range (Mon/Wed/Fri 8:00–11:00) using \`DateInput inputType="time"\` with 15-minute steps, and emits the same \`DaySchedule[]\`. \`weekStartsOn\` (\`0\` | \`1\`) reorders days, \`showDescription\` hides the note field, \`use24Hour\` affects the rules variant's pickers and typed-time display, \`disabled\` freezes everything, \`addHoursLabel\` renames the add button. \`timeEntry="text"\` swaps the time controls in either variant for text fields that accept "5pm", "5 pm", "1159pm", "9a", "12am", "17:30" or "1730" and normalise to \`HH:MM\` on blur/Enter (the parser is exported as \`parseTimeInput\`). In both entry modes a closing time of \`00:00\` after a real opening time is stored as end of day (\`23:59\`, \`BUSINESS_HOURS_END_OF_DAY\`) rather than read as closed — see \`normalizeClosingTime\`. Helpers: \`createDefaultSchedule()\` (Mon–Fri 09:00–17:00), \`createWeekdaySchedule(start, end)\`, \`create24HourSchedule()\`. Types \`DaySchedule\`, \`TimeSlot\`, \`BusinessHoursEditorLabels\`.

### Use it when

- Admin or provider settings let someone **define recurring hours** — clinic hours, employer contact hours, on-call windows — including split shifts.
- Several days share the same hours and you want the fast grouped entry (\`variant="rules"\`).
- Staff enter hours from a printed sheet or phone call and type faster than they pick (\`timeEntry="text"\`).

### Don't use it when

- You only need to **show** hours — \`BusinessHours\` (pass the same array as \`officeHours\`).
- You are scheduling dated appointments or blocks — \`ScheduleCalendar\` (\`onAddAppointment\`) or \`SchedulePicker\`.
- Hours need holidays, date-specific exceptions, time-zone selection or overnight ranges validated — none are modelled; keep those in the host.

### Example

\`\`\`tsx
const [hours, setHours] = useState<DaySchedule[]>(() => provider.hours ?? createDefaultSchedule());

<BusinessHoursEditor
  variant="rules"
  value={hours}
  onChange={setHours}
  weekStartsOn={1}
  use24Hour={false}
/>

<BusinessHours schedule={{ officeHours: hours }} groupDays />   // live preview

<Button onClick={() => saveHours(provider.id, hours)}>Save</Button>   // host persists
\`\`\`

### Limitations

- Accessibility: days variant — time and description \`Input\`s carry \`aria-label\`s ("Mon start time", "Mon end time", "Mon description"), remove buttons \`aria-label="Remove Mon time slot"\`; day names are \`<h4>\`s. Rules variant — each row is a \`<fieldset>\` with an sr-only legend "Availability rule"; day toggles are \`<button aria-pressed aria-label="Monday">\`; time pickers are \`DateInput\` with a hidden label ("Start time" / "End time"). With \`timeEntry="text"\` each time is a text \`Input\` with the same \`aria-label\`; an unparseable entry keeps the draft, sets \`aria-invalid\` and shows \`labels.invalidTime\` in a \`role="alert"\` message; Escape reverts the draft. No live-region announcement when rows are added/removed; no keyboard shortcuts beyond native controls.
- **No validation** beyond typed-time parsing: end may precede start, ranges may overlap, a rule with no days selected is silently dropped from the emitted schedule (kept only as a draft row). Days-variant picker mode renders the browser's native time control (locale/format decided by the browser, \`use24Hour\` ignored there).
- State: "Add Hours" and remove in the days variant **mutate the day objects inside \`value\` in place** before calling \`onChange\` (\`daySchedule.hours = …\`; time edits are immutable) — hosts relying on reference equality of nested objects or frozen state should clone before passing. The rules variant keeps its own row state and re-derives when the normalized \`value\` changes.
- Time zones: times are naive \`HH:MM\` wall-clock strings; no zone is stored or offered.
- i18n: \`labels\` (defaults in \`DEFAULT_BUSINESS_HOURS_EDITOR_LABELS\`) covers "Copy", "Copy to all days", "Copy to weekdays", "Closed", the typed-time placeholder and error; \`addHoursLabel\` renames the add button. Still hard-coded English: day names, "Description (optional)", "Availability rule", aria-labels. Typed entry understands English am/pm only. Default new slot is 09:00–17:00.
- RTL: days variant icons use \`mr-1\` (physical); rules variant uses \`me-1\`. Theming: \`gray-*\` borders/headings and \`text-red-500\` remove buttons are hard-coded; rules toggles use \`bg-primary-800\` / \`border-border\` / \`hover:bg-muted\`. Depends on \`Button\`, \`Input\`, \`DateInput\`, \`Dropdown\`.`,
      },
    },
    catalog: {
      entry: '@mieweb/ui',
      relationships: [
        {
          type: 'composes with',
          target: 'date-time-businesshours',
          why: 'BusinessHoursEditor edits the DaySchedule[] that BusinessHours displays; pair them for edit + live preview.',
        },
        {
          type: 'uses',
          target: 'date-time-dateinput',
          why: 'The rules variant renders DateInput inputType="time" (minuteStep 15) for each range\'s start and end.',
        },
        {
          type: 'uses',
          target: 'choice-inputs-dropdown',
          why: 'The days variant\'s Copy menu is a Dropdown with "Copy to all days" / "Copy to weekdays" items.',
        },
      ],
    },
  },
  argTypes: {
    // Hide props that are managed by the demo wrapper
    value: { table: { disable: true } },
    onChange: { table: { disable: true } },
    className: { table: { disable: true } },
    // use24Hour only affects the rules variant; the days variant uses native
    // time inputs (browser locale)
    use24Hour: {
      control: 'boolean',
      description:
        "Use 24-hour time display in the rules variant's time pickers",
    },

    variant: {
      control: 'radio',
      options: ['days', 'rules'],
      description:
        "Editing layout: per-day sections or grouped day/time rules ('rules')",
    },
    disabled: {
      control: 'boolean',
      description: 'Whether the editor is disabled',
    },
    showDescription: {
      control: 'boolean',
      description: 'Whether to show description field for each time slot',
    },
    weekStartsOn: {
      control: 'radio',
      options: [0, 1],
      description: 'Starting day of week (0 = Sunday, 1 = Monday)',
    },
    addHoursLabel: {
      control: 'text',
      description: 'Label for add hours button',
    },
    timeEntry: {
      control: 'radio',
      options: ['picker', 'text'],
      description:
        '\'picker\' (native / DateInput) or \'text\' (type "5pm", "1159pm", "17:30"; normalised on blur/Enter)',
    },
    labels: {
      control: 'object',
      description:
        'Overrides for Copy menu, Closed, typed-time placeholder and error (DEFAULT_BUSINESS_HOURS_EDITOR_LABELS)',
    },
  },
  args: {
    disabled: false,
    showDescription: true,
    weekStartsOn: 0,
    addHoursLabel: 'Add Hours',
  },
};

export default meta;
type Story = StoryObj<typeof BusinessHoursEditor>;

// Interactive wrapper
function BusinessHoursEditorWrapper({
  value: initialValue,
  onChange: _,
  ...restProps
}: Partial<React.ComponentProps<typeof BusinessHoursEditor>>) {
  const [schedule, setSchedule] = useState<DaySchedule[]>(
    initialValue || createDefaultSchedule()
  );

  // Sync schedule state when initialValue changes (e.g., from Storybook controls)
  useEffect(() => {
    if (initialValue !== undefined) {
      setSchedule(initialValue);
    }
  }, [initialValue]);

  return (
    <div className="max-w-2xl">
      <BusinessHoursEditor
        {...restProps}
        value={schedule}
        onChange={setSchedule}
      />

      <div className="mt-6 rounded-lg bg-gray-100 p-4 dark:bg-gray-800">
        <h4 className="mb-2 text-sm font-medium">Current Schedule:</h4>
        <pre
          className="max-h-48 overflow-auto text-xs"
          // tabIndex makes this scrollable region keyboard-accessible (axe: scrollable-region-focusable)
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
          role="region"
          aria-label="Current schedule data"
        >
          {JSON.stringify(schedule, null, 2)}
        </pre>
      </div>
    </div>
  );
}

export const Default: Story = {
  render: (args) => <BusinessHoursEditorWrapper {...args} />,
};

export const Empty: Story = {
  render: (args) => <BusinessHoursEditorWrapper {...args} />,
  args: {
    value: [],
  },
};

export const WeekdaysOnly: Story = {
  render: (args) => <BusinessHoursEditorWrapper {...args} />,
  args: {
    value: createWeekdaySchedule('08:00', '18:00'),
  },
};

export const TwentyFourSeven: Story = {
  render: (args) => <BusinessHoursEditorWrapper {...args} />,
  args: {
    value: create24HourSchedule(),
    showDescription: false,
  },
};

export const MondayStart: Story = {
  render: (args) => <BusinessHoursEditorWrapper {...args} />,
  args: {
    value: createDefaultSchedule(),
    weekStartsOn: 1,
  },
};

export const SpanishSplitShift: Story = {
  render: (args) => <BusinessHoursEditorWrapper {...args} />,
  args: {
    value: [
      {
        day: 1,
        hours: [
          { start: '07:30', end: '11:45', description: 'Sin cita' },
          { start: '13:00', end: '16:15', description: 'Con cita' },
        ],
      },
    ],
    weekStartsOn: 1,
    weekdayLocale: 'es',
    addHoursLabel: 'Agregar horario',
    labels: {
      copy: 'Copiar',
      copyToAllDays: 'Copiar a todos los días',
      copyToWeekdays: 'Copiar de lunes a viernes',
      closed: 'Cerrado',
      startTime: 'inicio',
      endTime: 'fin',
      description: 'descripción',
      descriptionPlaceholder: 'Descripción (opcional)',
      removeSlot: 'Quitar horario',
    },
  },
};

export const WithDescriptions: Story = {
  render: (args) => <BusinessHoursEditorWrapper {...args} />,
  args: {
    value: [
      { day: 0, hours: [] },
      {
        day: 1,
        hours: [
          {
            id: '1',
            start: '08:00',
            end: '12:00',
            description: 'Morning shift',
          },
          {
            id: '2',
            start: '13:00',
            end: '17:00',
            description: 'Afternoon shift',
          },
        ],
      },
      {
        day: 2,
        hours: [
          {
            id: '3',
            start: '09:00',
            end: '17:00',
            description: 'Regular hours',
          },
        ],
      },
      {
        day: 3,
        hours: [
          {
            id: '4',
            start: '09:00',
            end: '17:00',
            description: 'Regular hours',
          },
        ],
      },
      {
        day: 4,
        hours: [
          {
            id: '5',
            start: '09:00',
            end: '17:00',
            description: 'Regular hours',
          },
        ],
      },
      {
        day: 5,
        hours: [
          { id: '6', start: '08:00', end: '15:00', description: 'Early close' },
        ],
      },
      { day: 6, hours: [] },
    ],
    showDescription: true,
  },
};

export const NoDescriptions: Story = {
  render: (args) => <BusinessHoursEditorWrapper {...args} />,
  args: {
    value: createDefaultSchedule(),
    showDescription: false,
  },
};

export const Disabled: Story = {
  render: (args) => <BusinessHoursEditorWrapper {...args} />,
  args: {
    value: createDefaultSchedule(),
    disabled: true,
    showDescription: true,
  },
};

export const CustomLabel: Story = {
  render: (args) => <BusinessHoursEditorWrapper {...args} />,
  args: {
    value: [],
    addHoursLabel: 'Add Time Slot',
    showDescription: true,
  },
};

export const ComplexSchedule: Story = {
  render: (args) => <BusinessHoursEditorWrapper {...args} />,
  args: {
    value: [
      {
        day: 0,
        hours: [
          {
            id: '1',
            start: '10:00',
            end: '14:00',
            description: 'Sunday brunch',
          },
        ],
      },
      {
        day: 1,
        hours: [
          { id: '2', start: '07:00', end: '10:00', description: 'Breakfast' },
          { id: '3', start: '11:00', end: '14:00', description: 'Lunch' },
          { id: '4', start: '17:00', end: '22:00', description: 'Dinner' },
        ],
      },
      {
        day: 2,
        hours: [
          { id: '5', start: '07:00', end: '10:00', description: 'Breakfast' },
          { id: '6', start: '11:00', end: '14:00', description: 'Lunch' },
          { id: '7', start: '17:00', end: '22:00', description: 'Dinner' },
        ],
      },
      {
        day: 3,
        hours: [
          { id: '8', start: '07:00', end: '10:00', description: 'Breakfast' },
          { id: '9', start: '11:00', end: '14:00', description: 'Lunch' },
          { id: '10', start: '17:00', end: '22:00', description: 'Dinner' },
        ],
      },
      {
        day: 4,
        hours: [
          { id: '11', start: '07:00', end: '10:00', description: 'Breakfast' },
          { id: '12', start: '11:00', end: '14:00', description: 'Lunch' },
          { id: '13', start: '17:00', end: '22:00', description: 'Dinner' },
        ],
      },
      {
        day: 5,
        hours: [
          { id: '14', start: '07:00', end: '10:00', description: 'Breakfast' },
          { id: '15', start: '11:00', end: '14:00', description: 'Lunch' },
          {
            id: '16',
            start: '17:00',
            end: '23:00',
            description: 'Dinner & Late Night',
          },
        ],
      },
      {
        day: 6,
        hours: [
          { id: '17', start: '09:00', end: '15:00', description: 'Brunch' },
          {
            id: '18',
            start: '17:00',
            end: '23:00',
            description: 'Dinner & Late Night',
          },
        ],
      },
    ],
    showDescription: true,
  },
};

export const Mobile: Story = {
  render: (args) => <BusinessHoursEditorWrapper {...args} />,
  args: {
    value: createDefaultSchedule(),
    showDescription: true,
  },
  parameters: {
    viewport: {
      defaultViewport: 'mobile1',
    },
  },
};

// ============================================================================
// Rules Variant
// ============================================================================

/** Patient availability: M/W/F 8–11am, Tu/Th 3–5pm, Sat 10am–4pm, Sun unavailable */
const patientAvailability: DaySchedule[] = [
  { day: 0, hours: [] },
  { day: 1, hours: [{ id: '1', start: '08:00', end: '11:00' }] },
  { day: 2, hours: [{ id: '2', start: '15:00', end: '17:00' }] },
  { day: 3, hours: [{ id: '3', start: '08:00', end: '11:00' }] },
  { day: 4, hours: [{ id: '4', start: '15:00', end: '17:00' }] },
  { day: 5, hours: [{ id: '5', start: '08:00', end: '11:00' }] },
  { day: 6, hours: [{ id: '6', start: '10:00', end: '16:00' }] },
];

// Interactive wrapper with a live read-only BusinessHours preview
function RulesVariantWrapper({
  value: initialValue,
  onChange: _,
  groupPreview = true,
  ...restProps
}: Partial<React.ComponentProps<typeof BusinessHoursEditor>> & {
  /** Toggle the preview between grouped rows and a per-day list */
  groupPreview?: boolean;
}) {
  const [schedule, setSchedule] = useState<DaySchedule[]>(initialValue || []);

  return (
    <div className="max-w-2xl space-y-6">
      <BusinessHoursEditor
        {...restProps}
        variant="rules"
        value={schedule}
        onChange={setSchedule}
      />

      <BusinessHours
        schedule={{ officeHours: schedule }}
        headerText="Availability Preview"
        showStatus={false}
        groupDays={groupPreview}
        useShortDayNames={groupPreview}
      />
    </div>
  );
}

const rulesStoryArgTypes = {
  variant: { table: { disable: true } },
  groupPreview: {
    control: 'boolean',
    description:
      'Switch the Availability Preview between grouped rows (e.g. "Mon, Wed, Fri · 8:00 AM - 11:00 AM") and a per-day list',
  },
} as const;

export const RulesVariant: Story = {
  render: (args) => <RulesVariantWrapper {...args} />,
  argTypes: rulesStoryArgTypes,
  args: {
    value: patientAvailability,
    showDescription: false,
    addHoursLabel: 'Add availability',
    // @ts-expect-error story-only control for the preview display
    groupPreview: true,
  },
  parameters: {
    docs: {
      description: {
        story:
          'The rules variant groups days that share the same hours into one row — ideal for capturing patient availability like "Mon/Wed/Fri 8–11am, Tue/Thu 3–5pm, Sat 10am–4pm". It reads and emits the same DaySchedule[] as the default variant, previewed here with the BusinessHours display component. Use the groupPreview control to switch the preview between grouped and per-day views.',
      },
    },
  },
};

export const RulesVariantEmpty: Story = {
  render: (args) => <RulesVariantWrapper {...args} />,
  argTypes: rulesStoryArgTypes,
  args: {
    value: [],
    showDescription: false,
    addHoursLabel: 'Add availability',
    use24Hour: true,
    // @ts-expect-error story-only control for the preview display
    groupPreview: true,
  },
};

export const TypedTimeEntry: Story = {
  render: (args) => <BusinessHoursEditorWrapper {...args} />,
  args: {
    value: createDefaultSchedule(),
    timeEntry: 'text',
    showDescription: false,
  },
  parameters: {
    docs: {
      description: {
        story:
          'Type times instead of picking them: "5pm", "5 pm", "1159pm", "9a", "12am", "17:30" all normalise to HH:MM on blur or Enter; Escape reverts. Try "12am" as a closing time — it is stored as 23:59 (end of day), not as closed. An unparseable entry such as "25:00" stays in the field with an error.',
      },
    },
  },
};

export const TypedTimeEntryRules: Story = {
  render: (args) => <RulesVariantWrapper {...args} />,
  argTypes: rulesStoryArgTypes,
  args: {
    value: patientAvailability,
    timeEntry: 'text',
    showDescription: false,
    // @ts-expect-error story-only control for the preview display
    groupPreview: true,
  },
};
