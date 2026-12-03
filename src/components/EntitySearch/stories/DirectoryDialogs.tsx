import * as React from 'react';
import { LockKeyhole, ShieldPlus, UserRoundPlus } from 'lucide-react';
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
import { TextAreaPlain } from '../../TextAreaPlain';
import type { WorkbenchCopy } from './workbenchLabels';
import './contactDialogs.css';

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
  const policyId = React.useId();
  const [reason, setReason] = React.useState('');
  return (
    <Modal
      open
      size="lg"
      className="entity-dialog"
      aria-labelledby={titleId}
      aria-describedby={policyId}
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <ModalHeader className="entity-dialog__header">
        <span className="entity-dialog__symbol entity-dialog__symbol--protected">
          <ShieldPlus aria-hidden="true" />
        </span>
        <ModalTitle className="entity-dialog__title" id={titleId}>
          {copy.start}
        </ModalTitle>
      </ModalHeader>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (reason.trim().length >= 10 && !pending) onConfirm(reason.trim());
        }}
      >
        <ModalBody className="entity-dialog__fields">
          <div className="entity-dialog__policy" id={policyId}>
            <LockKeyhole aria-hidden="true" />
            <div>
              <dl>
                <dt>{copy.scopeHint}</dt>
                <dd>{copy[policy.discoveryScope]}</dd>
              </dl>
              <p>
                {policy.mayRevealIdentity
                  ? copy.revealEnabled
                  : copy.discoverOnly}
              </p>
            </div>
          </div>
          <TextAreaPlain
            label={copy.reason}
            helperText={copy.note}
            required
            minLength={10}
            rows={3}
            autoResize={false}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {error && <p role="alert">{copy.rejected}</p>}
        </ModalBody>
        <ModalFooter className="entity-dialog__footer">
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
      size="md"
      className="entity-dialog"
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <ModalHeader className="entity-dialog__header">
        <span className="entity-dialog__symbol">
          <UserRoundPlus aria-hidden="true" />
        </span>
        <ModalTitle className="entity-dialog__title" id={titleId}>
          {copy.add}
        </ModalTitle>
      </ModalHeader>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSave(name.trim(), kind);
        }}
      >
        <ModalBody className="entity-dialog__fields">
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
        <ModalFooter className="entity-dialog__footer">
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
