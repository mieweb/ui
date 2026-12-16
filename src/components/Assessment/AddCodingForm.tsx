import * as React from 'react';
import { useMessages } from '../../utils/messages';
import { Button } from '../Button';
import type { CodingPurpose } from '../CodeLookup/context';
import type { ConditionAssertion, ConditionCoding } from '../ProblemList';
import { sameConditionCoding } from '../ProblemList/conditionCoding';
import type { RenderOrderSearch } from './Assessment';
import { diagnosisCoding } from './assessmentCoding';

export function CodingPurposeSelect({
  value,
  onChange,
}: {
  value: CodingPurpose;
  onChange: (next: CodingPurpose) => void;
}) {
  const m = useMessages();
  return (
    <label className="text-muted-foreground flex max-w-full min-w-0 flex-col gap-1 text-xs">
      {m('Coding purpose')}
      <select
        data-slot="select-trigger"
        value={value}
        onChange={(e) => onChange(e.target.value as CodingPurpose)}
        className="border-border bg-background text-foreground focus:ring-ring h-10 max-w-full min-w-0 rounded-md border px-1.5 text-sm focus:ring-2 focus:outline-none"
      >
        <option value="clinical">{m('Clinical / Reporting')}</option>
        <option value="billing">{m('Billing')}</option>
      </select>
    </label>
  );
}

/** Separate from the order picker and the user's default for new concerns. */
export function AddCodingForm({
  id,
  assertion,
  owner,
  renderSearch,
  whoIndexUrl,
  defaultPurpose,
  billableOnly,
  onPick,
  onCancel,
}: {
  id: string;
  assertion: ConditionAssertion;
  owner?: string;
  renderSearch: RenderOrderSearch;
  whoIndexUrl: string;
  defaultPurpose: CodingPurpose;
  billableOnly: boolean;
  onPick: (coding: ConditionCoding) => void;
  onCancel: () => void;
}) {
  const m = useMessages();
  const [choice, setChoice] = React.useState<CodingPurpose>(
    assertion.coding?.some((c) => c.purpose === 'clinical')
      ? 'billing'
      : defaultPurpose
  );
  const purpose = billableOnly ? 'billing' : choice;
  const [duplicate, setDuplicate] = React.useState(false);
  return (
    <div
      id={id}
      role="form"
      aria-label={m('Add coding for {name}', { name: assertion.text })}
      className="border-border bg-muted/40 mt-2 flex flex-wrap items-end gap-2 rounded-md border p-2"
    >
      {owner ? (
        <p className="text-muted-foreground flex-1 self-center text-sm">
          {m('Open {section} and refine this concern to add a coding.', {
            section: owner,
          })}
        </p>
      ) : (
        <>
          {!billableOnly && (
            <CodingPurposeSelect
              value={purpose}
              onChange={(next) => {
                setDuplicate(false);
                setChoice(next);
              }}
            />
          )}
          <div className="min-w-40 flex-1">
            {renderSearch({
              domains: ['condition'],
              codingPurpose: purpose,
              whoIndexUrl,
              billableOnly: purpose === 'billing',
              placeholder: m('Search diagnoses to add a coding…'),
              onPick: (pick) => {
                const coding = diagnosisCoding(pick, purpose);
                if (!coding) return;
                if (
                  assertion.coding?.some((entry) =>
                    sameConditionCoding(entry, coding)
                  )
                ) {
                  setDuplicate(true);
                  return;
                }
                onPick(coding);
              },
            })}
          </div>
        </>
      )}
      <Button variant="outline" onClick={onCancel}>
        {owner ? m('Close') : m('Cancel')}
      </Button>
      {duplicate && (
        <p role="status" className="text-muted-foreground w-full text-sm">
          {m('This coding is already on the concern.')}
        </p>
      )}
    </div>
  );
}
