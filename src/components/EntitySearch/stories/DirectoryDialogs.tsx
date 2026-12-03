import * as React from 'react';
import { Button } from '../../Button';
import { Input, inputVariants } from '../../Input';
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from '../../Modal';
import type { EntitySearchSessionPolicy } from '../entitySearchClient';
import type { WorkbenchCopy } from './workbenchLabels';

export function BreakGlassPrompt({
  policy,
  copy,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  policy: EntitySearchSessionPolicy;
  copy: WorkbenchCopy;
  pending: boolean;
  error: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const titleId = React.useId();
  const reasonId = React.useId();
  const hintId = React.useId();
  const [reason, setReason] = React.useState('');
  return (
    <Modal
      open
      size="sm"
      aria-labelledby={titleId}
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <ModalHeader>
        <ModalTitle id={titleId}>{copy.start}</ModalTitle>
      </ModalHeader>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (reason.trim().length >= 10 && !pending) onConfirm(reason.trim());
        }}
      >
        <ModalBody className="space-y-4">
          <p>
            {copy.scopeHint} · {copy[policy.discoveryScope]}
          </p>
          <p>
            {policy.mayRevealIdentity ? copy.revealEnabled : copy.discoverOnly}
          </p>
          <label className="block space-y-2" htmlFor={reasonId}>
            <span>{copy.reason}</span>
            <textarea
              id={reasonId}
              className={inputVariants({ className: 'min-h-20 w-full' })}
              aria-describedby={hintId}
              required
              minLength={10}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <p id={hintId} className="text-muted-foreground text-sm">
            {copy.note}
          </p>
          {error && <p role="alert">{copy.rejected}</p>}
        </ModalBody>
        <ModalFooter>
          <Button
            variant="outline"
            type="button"
            disabled={pending}
            onClick={onClose}
          >
            {copy.cancel}
          </Button>
          <Button
            type="submit"
            disabled={reason.trim().length < 10}
            isLoading={pending}
          >
            {copy.confirm}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

export function AddContactPrompt({
  query,
  copy,
  onSave,
  onClose,
}: {
  query: string;
  copy: WorkbenchCopy;
  onClose: () => void;
  onSave: (name: string, kind: 'person' | 'organization') => void;
}) {
  const [name, setName] = React.useState(query);
  const [kind, setKind] = React.useState<'person' | 'organization'>('person');
  const titleId = React.useId();
  return (
    <Modal
      open
      aria-labelledby={titleId}
      size="sm"
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <ModalHeader>
        <ModalTitle id={titleId}>{copy.add}</ModalTitle>
      </ModalHeader>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSave(name.trim(), kind);
        }}
      >
        <ModalBody className="space-y-4">
          <Input
            label={copy.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <label className="block space-y-1">
            <span>{copy.kind}</span>
            <select
              className={inputVariants()}
              value={kind}
              onChange={(e) =>
                setKind(e.target.value === 'person' ? 'person' : 'organization')
              }
            >
              <option value="person">{copy.person}</option>
              <option value="organization">{copy.organization}</option>
            </select>
          </label>
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button type="submit" disabled={!name.trim()}>
            {copy.create}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
