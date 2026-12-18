'use client';

import * as React from 'react';
import {
  Modal,
  ModalHeader,
  ModalTitle,
  ModalBody,
  ModalFooter,
} from '../Modal/Modal';
import { Button } from '../Button/Button';
import { Input } from '../Input/Input';
import { Select } from '../Select/Select';

const defaultLabels = {
  title: 'Invite User',
  invitingTo: 'Inviting user to',
  email: 'Email Address',
  emailExample: 'user@example.com',
  firstName: 'First Name',
  firstNameExample: 'John',
  lastName: 'Last Name',
  lastNameExample: 'Smith',
  role: 'Role',
  selectRole: 'Select a role…',
  message: 'Personal Message (optional)',
  messageHint: 'Add a personal message to the invitation…',
  info: 'The recipient will receive an email invitation. They can sign in or create an account to accept.',
  cancel: 'Cancel',
  sending: 'Sending…',
  send: 'Send Invitation',
};

export interface Role {
  id: string;
  name: string;
  description?: string;
}

export interface InviteUserModalProps {
  /** Whether the modal is open */
  open: boolean;
  /** Handler for closing the modal */
  onOpenChange: (open: boolean) => void;
  /** Handler for submitting the invitation */
  onSubmit?: (data: {
    email: string;
    firstName?: string;
    lastName?: string;
    roleId: string;
    message?: string;
  }) => void;
  /** Available roles to assign */
  roles: Role[];
  /** Omit fields that the destination does not use. */
  showNameFields?: boolean;
  messageMaxLength?: number;
  labels?: Partial<typeof defaultLabels>;
  /** Extra controls, rendered after the role picker in the form. */
  children?: React.ReactNode;
  /** Whether the caller's extra fields are valid. Defaults to true. */
  canSubmit?: boolean;
  /** Default role ID */
  defaultRoleId?: string;
  /** Whether submission is in progress */
  isSubmitting?: boolean;
  /** Entity name (e.g., "provider" or "organization") */
  entityName?: string;
  /** Entity display name */
  entityDisplayName?: string;
  /** Error message to display */
  errorMessage?: string;
  /** Success message to display */
  successMessage?: string;
}

/**
 * InviteUserModal provides a form to invite users with role assignment.
 */
export function InviteUserModal({
  open,
  onOpenChange,
  onSubmit,
  roles,
  labels,
  children,
  canSubmit = true,
  messageMaxLength,
  showNameFields = true,
  defaultRoleId,
  isSubmitting = false,
  entityName: _entityName = 'provider',
  entityDisplayName,
  errorMessage,
  successMessage,
}: InviteUserModalProps) {
  const text = { ...defaultLabels, ...labels };
  const messageId = React.useId();
  const [email, setEmail] = React.useState('');
  const [firstName, setFirstName] = React.useState('');
  const [lastName, setLastName] = React.useState('');
  const [roleId, setRoleId] = React.useState(defaultRoleId || '');
  const [message, setMessage] = React.useState('');

  // Reset form when modal closes
  React.useEffect(() => {
    if (!open) {
      setEmail('');
      setFirstName('');
      setLastName('');
      setRoleId(defaultRoleId || '');
      setMessage('');
    }
  }, [open, defaultRoleId]);

  const selectedRole = roles.find((role) => role.id && role.id === roleId);
  const isValid =
    !!email.trim() && !!selectedRole && !isSubmitting && canSubmit;
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || !onSubmit) return;

    onSubmit({
      email: email.trim(),
      ...(showNameFields && {
        firstName: firstName || undefined,
        lastName: lastName || undefined,
      }),
      roleId,
      message: message || undefined,
    });
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      closeOnEscape={!isSubmitting}
      closeOnOverlayClick={!isSubmitting}
      size="lg"
    >
      <ModalHeader>
        <ModalTitle>{text.title}</ModalTitle>
      </ModalHeader>

      <form
        className="flex min-h-0 flex-col"
        onSubmit={handleSubmit}
        aria-busy={isSubmitting}
      >
        <ModalBody
          className="space-y-4 [overflow-wrap:anywhere]"
          data-slot="invite-user-body"
        >
          {entityDisplayName && (
            <div
              className="bg-muted rounded-lg p-3"
              data-slot="invite-user-entity"
            >
              <p className="text-muted-foreground text-sm">
                {text.invitingTo}{' '}
                <span className="text-foreground font-medium">
                  {entityDisplayName}
                </span>
              </p>
            </div>
          )}

          {/* Success Message */}
          {successMessage && (
            <div
              className="rounded-lg border border-green-200 bg-green-50 p-3 dark:border-green-800 dark:bg-green-900/20"
              data-slot="invite-user-success"
              role="status"
            >
              <div className="flex items-center gap-2">
                <svg
                  aria-hidden="true"
                  className="h-5 w-5 text-green-500"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
                <p className="text-sm text-green-700 dark:text-green-400">
                  {successMessage}
                </p>
              </div>
            </div>
          )}

          {/* Error Message */}
          {errorMessage && (
            <div
              className="rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-800 dark:bg-red-900/20"
              data-slot="invite-user-error"
              role="alert"
            >
              <div className="flex items-center gap-2">
                <svg
                  aria-hidden="true"
                  className="h-5 w-5 text-red-500"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <p className="text-sm text-red-700 dark:text-red-400">
                  {errorMessage}
                </p>
              </div>
            </div>
          )}

          {/* Email */}
          <Input
            label={text.email}
            disabled={isSubmitting}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={text.emailExample}
            required
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
          />

          {showNameFields && (
            <div
              className="grid grid-cols-2 gap-4"
              data-slot="invite-user-name-grid"
            >
              <Input
                label={text.firstName}
                disabled={isSubmitting}
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder={text.firstNameExample}
              />
              <Input
                label={text.lastName}
                disabled={isSubmitting}
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder={text.lastNameExample}
              />
            </div>
          )}

          {/* Role Selection */}
          <Select
            label={text.role}
            required
            disabled={isSubmitting}
            value={selectedRole?.id ?? ''}
            onValueChange={setRoleId}
            placeholder={text.selectRole}
            options={roles.map((role) => ({
              value: role.id,
              label: role.name,
            }))}
            helperText={selectedRole?.description}
          />

          {children}

          {/* Personal Message */}
          <div data-slot="invite-user-message">
            <label
              htmlFor={messageId}
              className="text-foreground mb-1 block text-sm font-medium"
              data-slot="invite-user-label"
            >
              {text.message}
            </label>
            <textarea
              id={messageId}
              disabled={isSubmitting}
              maxLength={messageMaxLength}
              data-slot="invite-user-textarea"
              className="border-input bg-background text-foreground focus:ring-primary w-full rounded-md border px-3 py-2 shadow-sm focus:ring-2 focus:outline-none"
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={text.messageHint}
            />
          </div>

          {/* Info text */}
          <p
            className="text-muted-foreground text-xs"
            data-slot="invite-user-info"
          >
            {text.info}
          </p>
        </ModalBody>

        <ModalFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            {text.cancel}
          </Button>
          <Button type="submit" disabled={!isValid}>
            {isSubmitting ? (
              <>
                <svg
                  aria-hidden="true"
                  className="-ms-1 me-2 h-4 w-4 animate-spin"
                  data-slot="invite-user-spinner"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                {text.sending}
              </>
            ) : (
              text.send
            )}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

export default InviteUserModal;
