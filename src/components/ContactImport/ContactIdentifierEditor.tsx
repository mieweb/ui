import type { SectionFieldDefinition } from '@esheet/core';
import type { RenderContactQuestion } from './ContactRegistrationFields';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, IdCard, Plus, Trash2 } from 'lucide-react';
import { Button } from '../Button';
import { Input, inputVariants } from '../Input';
import {
  CONTACT_IDENTIFIER_TYPE_SYSTEM,
  findContactIdentifierOption,
  formatContactIdentifierLabel,
  contactIdentifierTypeLabel,
  isContactIdentifierValue,
  normalizeContactAuthorityOid,
  normalizeContactAuthorityShortName,
  MAX_CONTACT_ENTRIES,
  MAX_CONTACT_IDENTIFIER_VALUE_LENGTH,
  type ContactDraft,
  type ContactIdentifier,
  type ContactIdentifierOption,
  type ContactIdentifierOptionRequest,
} from './contactImport';
import { contactIdentifierPrefix } from './contactAuthority';
import { contactIdentifierFields } from './contactDraft';
import {
  ContactEditorSection,
  type ContactSectionDisclosure,
} from './ContactEditorSection';
import {
  isOptionalRegistrationIdentifier,
  registrationSlotBindings,
  serverRegistrationOptions,
  type ContactRegistrationPolicy,
} from './contactRegistrationPolicy';
import type { ContactImportLabels } from './contactImportLabels';

export function identifierInputId(
  formId: string,
  index: number,
  part: 'system' | 'value'
) {
  return formId + '-identifier-' + index + '-' + part;
}

export function validateIdentifiers(
  rows: readonly ContactIdentifier[],
  template?: ContactRegistrationPolicy
) {
  for (const [index, row] of rows.entries()) {
    if (isOptionalRegistrationIdentifier(row, template)) continue;
    if (!row.system) return { index, part: 'system' as const };
    if (!isContactIdentifierValue(row.value))
      return { index, part: 'value' as const };
  }
}

export function withIdentifierOption(
  option: ContactIdentifierOption,
  value: string
): ContactIdentifier {
  return { ...contactIdentifierFields(option), value };
}

function optionTitle(option: ContactIdentifierOption) {
  const issuer = option.authority?.longName;
  return issuer && !option.label.includes(issuer)
    ? option.label + ' · ' + issuer
    : option.label;
}

export function ContactIdentifierEditor({
  draft,
  options,
  template,
  disclosure,
  sectionProblem,
  section,
  renderQuestion,
  copy,
  formId,
  onChange,
  onCreate,
  error,
}: {
  draft: ContactDraft;
  template?: ContactRegistrationPolicy;
  disclosure?: ContactSectionDisclosure;
  sectionProblem?: string;
  section?: SectionFieldDefinition;
  renderQuestion?: RenderContactQuestion;
  options: readonly ContactIdentifierOption[];
  copy: ContactImportLabels;
  formId: string;
  onChange: (rows: ContactIdentifier[]) => void;
  onCreate?: (row: number) => void;
  error?: ReturnType<typeof validateIdentifiers>;
}) {
  const id = useId();
  const [announcement, setAnnouncement] = useState('');
  const pendingFocus = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (pendingFocus.current) {
      document.getElementById(pendingFocus.current)?.focus();
      pendingFocus.current = undefined;
    }
  });
  const rows = draft.identifiers ?? [];
  const locked = !!template?.identifiers?.rows;
  const bindings = registrationSlotBindings('identifiers', draft, template);
  const assigned = serverRegistrationOptions(template);
  const canAdd = !locked && (options.length > 0 || Boolean(onCreate));
  if (!rows.length && !assigned.length && !canAdd) return null;
  function replace(index: number, row: ContactIdentifier) {
    onChange(rows.map((entry, i) => (i === index ? row : entry)));
  }
  function add() {
    pendingFocus.current = identifierInputId(formId, rows.length, 'system');
    setAnnouncement('');
    onChange([...rows, { system: '', type: { coding: [] }, value: '' }]);
  }
  function remove(index: number) {
    const next = rows.filter((_, i) => i !== index);
    pendingFocus.current = next.length
      ? identifierInputId(
          formId,
          Math.min(index, next.length - 1),
          locked ? 'value' : 'system'
        )
      : id + '-add';
    setAnnouncement(
      copy.entryRemoved(copy.numbered(copy.identifier, index + 1))
    );
    onChange(next);
  }
  const configured = section?.fields ?? [];
  const serverFields = configured.filter(
    (_, i) => template?.identifiers?.rows?.[i]?.assignment === 'server'
  );
  const manualFields = configured.filter(
    (_, i) => template?.identifiers?.rows?.[i]?.assignment === 'manual'
  );
  const serverControls = assigned.map((option, index) => {
    const question = serverFields[index];
    const label = (
      <div key={option.system} className="contact-import__assigned-identifier">
        <bdi>{optionTitle(option)}</bdi>
        <small>{copy.assignedOnSave}</small>
      </div>
    );
    return {
      question,
      control: renderQuestion
        ? renderQuestion(question, undefined, label)
        : label,
    };
  });
  const manualControls = rows.map((row, index) => {
    const match = findContactIdentifierOption(options, row);
    const optionValue = match
      ? String(options.indexOf(match))
      : row.system
        ? 'existing'
        : '';
    const label = match
      ? optionTitle(match)
      : row.system && formatContactIdentifierLabel(row);
    const prefix = contactIdentifierPrefix(row, match);
    const prefixId = id + '-prefix-' + index;
    const slotIndex = bindings.findIndex((binding) => binding.index === index);
    const slot = bindings[slotIndex]?.row;
    const question = manualFields[slotIndex];
    const isRequired = slot?.required;
    const rowName = copy.numbered(copy.identifier, index + 1);
    const problem = error?.index === index ? error.part : undefined;
    const errorId = id + '-error-' + index;
    const control = (
      <fieldset key={index} className="contact-import__entry">
        <legend className="sr-only">{rowName}</legend>
        {question?.question && (
          <span className="sr-only" id={id + '-question-' + index}>
            {question.question}
          </span>
        )}
        <div className="contact-import__entry-line contact-import__identifier-line">
          <div className="contact-import__type-picker">
            <span
              className="contact-import__type-description"
              aria-hidden={locked ? undefined : true}
              id={id + '-type-' + index}
            >
              <bdi>{label || copy.chooseNumberingSystem}</bdi>
              {locked ? (
                isRequired && <span aria-hidden="true">*</span>
              ) : (
                <ChevronDown size={15} />
              )}
            </span>
            {!locked && (
              <select
                className="contact-import__entry-type"
                id={identifierInputId(formId, index, 'system')}
                aria-label={copy.numbered(copy.numberingSystem, index + 1)}
                value={optionValue}
                aria-invalid={problem === 'system' || undefined}
                aria-describedby={problem === 'system' ? errorId : undefined}
                onChange={(event) => {
                  const selected = event.target.value;
                  if (selected === 'create') onCreate?.(index);
                  else if (options[Number(selected)]) {
                    replace(
                      index,
                      withIdentifierOption(options[Number(selected)], row.value)
                    );
                    pendingFocus.current = identifierInputId(
                      formId,
                      index,
                      'value'
                    );
                  }
                }}
              >
                <option value="" disabled>
                  {copy.chooseNumberingSystem}
                </option>
                {optionValue === 'existing' && (
                  <option value="existing">{label}</option>
                )}
                {options.map((option, i) => (
                  <option key={i} value={i}>
                    {optionTitle(option)}
                  </option>
                ))}
                {onCreate && (
                  <option value="create">{copy.newNumberingSystem}</option>
                )}
              </select>
            )}
          </div>
          <div className="contact-import__identifier-value" dir="auto">
            {prefix && (
              <span id={prefixId} className="contact-import__identifier-prefix">
                {prefix}-
              </span>
            )}
            <input
              className="contact-import__entry-value"
              type="text"
              dir="auto"
              autoComplete="off"
              id={identifierInputId(formId, index, 'value')}
              value={row.value}
              aria-label={copy.numbered(copy.identifierValue, index + 1)}
              required={isRequired}
              placeholder={copy.identifierValue}
              maxLength={MAX_CONTACT_IDENTIFIER_VALUE_LENGTH}
              aria-invalid={problem === 'value' || undefined}
              aria-describedby={
                [
                  locked && id + '-type-' + index,
                  question?.question && id + '-question-' + index,
                  prefix && prefixId,
                  problem === 'value' && errorId,
                ]
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              onChange={(event) =>
                replace(index, { ...row, value: event.target.value })
              }
            />
          </div>
          {!slot && (
            <Button
              type="button"
              variant="ghost"
              className="contact-import__entry-more"
              aria-label={copy.removeEntry(rowName)}
              title={copy.removeEntry(rowName)}
              onClick={() => remove(index)}
            >
              <Trash2 size={17} aria-hidden="true" />
            </Button>
          )}
        </div>
        {problem && (
          <p id={errorId} className="contact-import__entry-error" role="alert">
            {problem === 'system'
              ? copy.numberingSystemRequired
              : copy.invalidIdentifierValue}
          </p>
        )}
      </fieldset>
    );
    return {
      question,
      control: renderQuestion
        ? renderQuestion(question, row.value, control)
        : control,
    };
  });
  const controls = [...serverControls, ...manualControls];
  const ordered = [
    ...configured.flatMap((field) =>
      controls.filter(({ question }) => question?.id === field.id)
    ),
    ...controls.filter(({ question }) => !question),
  ];
  return (
    <ContactEditorSection
      id={formId + '-section-identifiers'}
      title={section?.title || copy.identifiers}
      Icon={IdCard}
      disclosure={disclosure}
      problem={sectionProblem}
      add={
        rows.length < MAX_CONTACT_ENTRIES &&
        canAdd && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            id={id + '-add'}
            className="contact-import__method-add"
            aria-label={copy.addIdentifier}
            title={copy.addIdentifier}
            onClick={add}
            leftIcon={<Plus size={16} aria-hidden="true" />}
          >
            {copy.add}
          </Button>
        )
      }
    >
      {ordered.map(({ control }) => control)}
      <span role="status" className="sr-only">
        {announcement}
      </span>
    </ContactEditorSection>
  );
}

function sameIdentifierType(
  a: ContactIdentifier['type'],
  b: ContactIdentifier['type']
) {
  return a.coding.some((left) =>
    b.coding.some(
      (right) => left.system === right.system && left.code === right.code
    )
  );
}

export function NewIdentifierOptionForm({
  formId,
  copy,
  options,
  disabled,
  onSubmit,
}: {
  formId: string;
  copy: ContactImportLabels;
  options: readonly ContactIdentifierOption[];
  disabled: boolean;
  onSubmit: (request: ContactIdentifierOptionRequest) => void;
}) {
  const [issuer, setIssuer] = useState('');
  const [shortName, setShortName] = useState('');
  const [oid, setOid] = useState('');
  const [invalid, setInvalid] = useState<'issuer' | 'shortName' | 'oid'>();
  const [selected, setSelected] = useState<ContactIdentifier['type']>();
  const issuerInput = useRef<HTMLInputElement>(null);
  const shortNameInput = useRef<HTMLInputElement>(null);
  const oidInput = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    issuerInput.current?.focus();
  }, []);
  const types: ContactIdentifier['type'][] = Object.entries(
    copy.identifierTypeNames
  ).map(([code, display]) => ({
    coding: [{ system: CONTACT_IDENTIFIER_TYPE_SYSTEM, code, display }],
  }));
  for (const type of [
    ...options.map((option) => option.type),
    ...(selected ? [selected] : []),
  ]) {
    if (!types.some((existing) => sameIdentifierType(existing, type)))
      types.push(type);
  }
  const selectedIndex = selected
    ? types.findIndex((type) => sameIdentifierType(type, selected))
    : 0;
  return (
    <form
      id={formId}
      className="contact-import__editor"
      aria-label={copy.addNumberingSystem}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (disabled) return;
        if (!issuer.trim()) {
          setInvalid('issuer');
          issuerInput.current?.focus();
          return;
        }
        const prefix = normalizeContactAuthorityShortName(shortName);
        if (!prefix) {
          setInvalid('shortName');
          shortNameInput.current?.focus();
          return;
        }
        const registeredOid = normalizeContactAuthorityOid(oid.trim());
        if (oid.trim() && !registeredOid) {
          setInvalid('oid');
          oidInput.current?.focus();
          return;
        }
        onSubmit({
          issuer: issuer.trim(),
          shortName: prefix,
          ...(registeredOid && { oid: registeredOid }),
          type: selected ?? types[0],
        });
      }}
    >
      <fieldset disabled={disabled} className="contact-import__fields">
        <Input
          ref={issuerInput}
          label={copy.issuingAuthority}
          required
          maxLength={200}
          value={issuer}
          placeholder={copy.issuerExample}
          error={invalid === 'issuer' ? copy.issuerRequired : undefined}
          onChange={(event) => {
            if (invalid === 'issuer') setInvalid(undefined);
            setIssuer(event.target.value);
          }}
        />
        <Input
          ref={shortNameInput}
          label={copy.authorityShortName}
          required
          dir="auto"
          autoCapitalize="characters"
          spellCheck={false}
          value={shortName}
          error={
            invalid === 'shortName' ? copy.invalidAuthorityShortName : undefined
          }
          helperText={copy.authorityPrefixHint}
          onChange={(event) => {
            if (invalid === 'shortName') setInvalid(undefined);
            setShortName(event.target.value);
          }}
        />
        <label className="contact-import__field">
          <span>{copy.identifierType}</span>
          <select
            className={inputVariants()}
            value={selectedIndex}
            onChange={(e) => setSelected(types[Number(e.target.value)])}
          >
            {types.map((type, i) => (
              <option key={i} value={i}>
                {contactIdentifierTypeLabel(type)}
              </option>
            ))}
          </select>
        </label>
        <Input
          ref={oidInput}
          label={copy.authorityOid}
          helperText={copy.authorityOidHint}
          dir="ltr"
          autoCapitalize="none"
          spellCheck={false}
          value={oid}
          error={invalid === 'oid' ? copy.invalidAuthorityOid : undefined}
          onChange={(event) => {
            if (invalid === 'oid') setInvalid(undefined);
            setOid(event.target.value);
          }}
        />
      </fieldset>
    </form>
  );
}
