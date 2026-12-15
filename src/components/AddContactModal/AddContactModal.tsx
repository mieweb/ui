'use client';

import * as React from 'react';
import { hasEmailShape } from '../../utils/email';
import { useState, useEffect } from 'react';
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
import { cn } from '../../utils/cn';

// ============================================================================
// Constants
// ============================================================================

const defaultLabels = {
  add: 'Add Contact',
  edit: 'Edit Contact',
  firstName: 'First Name',
  lastName: 'Last Name',
  firstNameRequired: 'First name is required',
  lastNameRequired: 'Last name is required',
  emailRequired: 'Email is required',
  emailInvalid: 'Please enter a valid email address',
  sex: 'Sex',
  female: 'Female',
  male: 'Male',
  undisclosed: 'Not Disclosed',
  select: 'Select...',
  positionTitle: 'Position Title',
  degree: 'Degree',
  positionExample: 'e.g., Office Manager',
  degreeExample: 'e.g., MD, RN, PA',
  email: 'Email',
  phone: 'Phone',
  address: 'Address',
  street1: 'Street Address',
  street2: 'Apt, Suite, etc. (optional)',
  city: 'City',
  state: 'State',
  postalCode: 'ZIP',
  county: 'County',
  country: 'Country',
  customFields: 'Custom Fields',
  addField: 'Add Field',
  fieldName: 'Field name',
  fieldValue: 'Value',
  fieldNameRequired: 'Field name is required',
  fieldValueRequired: 'Field value is required',
  removeField: 'Remove custom field',
  noFields:
    'No custom fields added. Select “Add Field” to add custom information.',
  save: 'Save Contact',
  saving: 'Saving...',
  cancel: 'Cancel',
};

// ============================================================================
// Types
// ============================================================================

export interface ContactAddress {
  street1?: string;
  street2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  county?: string;
  country?: string;
}

export interface CustomField {
  id?: string;
  name: string;
  value: string;
}

export interface ContactFormData {
  id?: string;
  firstName: string;
  lastName: string;
  sex?: 'M' | 'F' | 'N/D' | '';
  positionTitle?: string;
  degree?: string;
  email: string;
  phone?: string;
  address?: ContactAddress;
  customFields?: CustomField[];
}

export interface AddContactModalProps {
  /** Whether the modal is open */
  open: boolean;
  /** Callback when modal open state changes */
  onOpenChange: (open: boolean) => void;
  /** Callback when contact is saved */
  onSave: (contact: ContactFormData) => void;
  /** Existing contact data for editing (optional) */
  contact?: ContactFormData | null;
  /** Whether save is in progress */
  isSaving?: boolean;
  /** Modal title */
  title?: string;
  /** Localize the fields, validation messages and actions independently. */
  labels?: Partial<typeof defaultLabels>;
  /** Additional CSS classes */
  className?: string;
  /** Whether to show address fields */
  showAddress?: boolean;
  /** Include county for addresses that use this administrative area. */
  showCounty?: boolean;
  /** Stop adding rows at the consuming application's limit. */
  maxCustomFields?: number;
  /** Localized feedback from an unsuccessful save. Keep the draft open. */
  saveError?: string;
  /** Whether to show custom fields */
  showCustomFields?: boolean;
  /** Whether to show phone field */
  showPhone?: boolean;
}

// ============================================================================
// Default Values
// ============================================================================

const defaultContact: ContactFormData = {
  firstName: '',
  lastName: '',
  sex: '',
  positionTitle: '',
  degree: '',
  email: '',
  phone: '',
  address: {
    street1: '',
    street2: '',
    city: '',
    state: '',
    postalCode: '',
    country: '',
  },
  customFields: [],
};

// ============================================================================
// Component
// ============================================================================

/**
 * AddContactModal provides a form for adding or editing provider/employer contacts.
 * Supports fields for name, sex, position, degree, email, address, and custom fields.
 */
export function AddContactModal({
  open,
  onOpenChange,
  onSave,
  contact,
  isSaving = false,
  title,
  labels,
  className,
  showAddress = true,
  showCounty = false,
  maxCustomFields,
  saveError,
  showCustomFields = true,
  showPhone = true,
}: AddContactModalProps) {
  const text = { ...defaultLabels, ...labels };
  const [formData, setFormData] = useState<ContactFormData>(defaultContact);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Wait for validation messages to take up space before scrolling. Otherwise
  // the last row can sit behind the footer on a phone-sized screen.
  const firstInvalid = React.useRef<HTMLElement | null>(null);
  React.useLayoutEffect(() => {
    const field = firstInvalid.current;
    if (!field) return;
    firstInvalid.current = null;
    field.focus({ preventScroll: true });
    field.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  }, [errors]);

  // Reset form when contact changes or modal opens
  useEffect(() => {
    if (open) {
      setFormData(contact ? { ...defaultContact, ...contact } : defaultContact);
      setErrors({});
    }
  }, [open, contact]);

  const handleChange = (field: keyof ContactFormData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    // Clear error when user types
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleAddressChange = (field: keyof ContactAddress, value: string) => {
    setFormData((prev) => ({
      ...prev,
      address: { ...prev.address, [field]: value },
    }));
  };

  const clearFieldErrors = (prefix: string) => {
    setErrors((prev) =>
      Object.fromEntries(
        Object.entries(prev).filter(([key]) => !key.startsWith(prefix))
      )
    );
  };

  const handleCustomFieldChange = (
    index: number,
    field: 'name' | 'value',
    value: string
  ) => {
    clearFieldErrors(`custom-${index}-${field}`);
    setFormData((prev) => {
      const customFields = [...(prev.customFields || [])];
      customFields[index] = { ...customFields[index], [field]: value };
      return { ...prev, customFields };
    });
  };

  const handleAddCustomField = () => {
    setFormData((prev) => ({
      ...prev,
      customFields: [...(prev.customFields || []), { name: '', value: '' }],
    }));
  };

  const handleRemoveCustomField = (index: number) => {
    clearFieldErrors('custom-');
    setFormData((prev) => ({
      ...prev,
      customFields: (prev.customFields || []).filter((_, i) => i !== index),
    }));
  };

  const validate = (form: HTMLFormElement): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.firstName.trim()) {
      newErrors.firstName = text.firstNameRequired;
    }
    if (!formData.lastName.trim()) {
      newErrors.lastName = text.lastNameRequired;
    }
    if (!formData.email.trim()) {
      newErrors.email = text.emailRequired;
    } else if (!hasEmailShape(formData.email.trim())) {
      newErrors.email = text.emailInvalid;
    }

    if (showCustomFields) {
      formData.customFields?.forEach((field, index) => {
        if (!field.name.trim())
          newErrors[`custom-${index}-name`] = text.fieldNameRequired;
        if (!field.value.trim())
          newErrors[`custom-${index}-value`] = text.fieldValueRequired;
      });
    }

    setErrors(newErrors);
    const first = Object.keys(newErrors)[0];
    if (!first) return true;
    const input = form.elements.namedItem(first);
    if (input instanceof HTMLElement) firstInvalid.current = input;
    return false;
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isSaving && validate(e.currentTarget)) {
      onSave({ ...formData, email: formData.email.trim() });
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size={showAddress ? 'xl' : 'md'}
      closeOnEscape={!isSaving}
      closeOnOverlayClick={!isSaving}
    >
      <ModalHeader>
        <ModalTitle>{title ?? (contact?.id ? text.edit : text.add)}</ModalTitle>
      </ModalHeader>

      <form
        noValidate
        onSubmit={handleSubmit}
        aria-busy={isSaving}
        className="flex min-h-0 flex-col"
      >
        <ModalBody
          className={cn('space-y-4', className)}
          // While saving every input is disabled. Keep the scrollable fields
          // reachable by keyboard without a redundant stop during editing.
          tabIndex={isSaving ? 0 : undefined}
          role={isSaving ? 'region' : undefined}
          aria-label={isSaving ? text.saving : undefined}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label={text.firstName}
              name="firstName"
              value={formData.firstName ?? ''}
              disabled={isSaving}
              onChange={(event) =>
                handleChange('firstName', event.target.value)
              }
              required
              error={errors.firstName}
            />
            <Input
              label={text.lastName}
              name="lastName"
              value={formData.lastName ?? ''}
              disabled={isSaving}
              onChange={(event) => handleChange('lastName', event.target.value)}
              required
              error={errors.lastName}
            />
            <Select
              label={text.sex}
              disabled={isSaving}
              options={[
                { value: 'F', label: text.female },
                { value: 'M', label: text.male },
                { value: 'N/D', label: text.undisclosed },
              ]}
              value={formData.sex || ''}
              onValueChange={(value: string) => handleChange('sex', value)}
              placeholder={text.select}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label={text.positionTitle}
              name="positionTitle"
              value={formData.positionTitle ?? ''}
              disabled={isSaving}
              onChange={(event) =>
                handleChange('positionTitle', event.target.value)
              }
              placeholder={text.positionExample}
            />
            <Input
              label={text.degree}
              name="degree"
              value={formData.degree ?? ''}
              disabled={isSaving}
              onChange={(event) => handleChange('degree', event.target.value)}
              placeholder={text.degreeExample}
            />
            <Input
              label={text.email}
              name="email"
              value={formData.email ?? ''}
              disabled={isSaving}
              onChange={(event) => handleChange('email', event.target.value)}
              required
              error={errors.email}
              type="email"
              placeholder="email@example.com"
            />
            {showPhone && (
              <Input
                label={text.phone}
                name="phone"
                value={formData.phone ?? ''}
                disabled={isSaving}
                onChange={(event) => handleChange('phone', event.target.value)}
                type="tel"
              />
            )}
          </div>
          {showAddress && (
            <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <legend className="text-foreground mb-2 text-sm font-medium">
                {text.address}
              </legend>
              {(
                [
                  'street1',
                  'street2',
                  'city',
                  'state',
                  'postalCode',
                  ...(showCounty ? ['county' as const] : []),
                  'country',
                ] as const
              ).map((key) => (
                <Input
                  key={key}
                  label={text[key]}
                  name={key}
                  disabled={isSaving}
                  value={formData.address?.[key] ?? ''}
                  onChange={(event) =>
                    handleAddressChange(key, event.target.value)
                  }
                />
              ))}
            </fieldset>
          )}

          {/* Custom Fields Section */}
          {showCustomFields && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-foreground text-sm font-medium">
                  {text.customFields}
                </h3>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={
                    isSaving ||
                    (maxCustomFields !== undefined &&
                      (formData.customFields?.length ?? 0) >= maxCustomFields)
                  }
                  onClick={handleAddCustomField}
                >
                  <PlusIcon className="me-1 h-4 w-4" />
                  {text.addField}
                </Button>
              </div>

              {(formData.customFields || []).map((field, index) => (
                <div key={index} className="flex items-end gap-2">
                  <Input
                    name={`custom-${index}-name`}
                    error={errors[`custom-${index}-name`]}
                    value={field.name}
                    onChange={(e) =>
                      handleCustomFieldChange(index, 'name', e.target.value)
                    }
                    disabled={isSaving}
                    label={text.fieldName}
                    className="flex-1"
                  />
                  <Input
                    name={`custom-${index}-value`}
                    error={errors[`custom-${index}-value`]}
                    value={field.value}
                    onChange={(e) =>
                      handleCustomFieldChange(index, 'value', e.target.value)
                    }
                    disabled={isSaving}
                    label={text.fieldValue}
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveCustomField(index)}
                    disabled={isSaving}
                    aria-label={`${text.removeField} ${field.name || index + 1}`}
                    className="text-destructive"
                  >
                    <TrashIcon className="h-4 w-4" />
                  </Button>
                </div>
              ))}

              {(!formData.customFields ||
                formData.customFields.length === 0) && (
                <p className="text-muted-foreground text-sm">{text.noFields}</p>
              )}
            </div>
          )}
        </ModalBody>

        {saveError && (
          <p className="text-destructive px-6 pb-2 text-sm" role="alert">
            {saveError}
          </p>
        )}
        <ModalFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
            disabled={isSaving}
          >
            {text.cancel}
          </Button>
          <Button type="submit" disabled={isSaving}>
            {isSaving ? (
              <>
                <SpinnerIcon className="me-2 h-4 w-4 animate-spin" />
                {text.saving}
              </>
            ) : (
              text.save
            )}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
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

function TrashIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M8.75 1A2.75 2.75 0 006 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 10.23 1.482l.149-.022.841 10.518A2.75 2.75 0 007.596 19h4.807a2.75 2.75 0 002.742-2.53l.841-10.52.149.023a.75.75 0 00.23-1.482A41.03 41.03 0 0014 4.193V3.75A2.75 2.75 0 0011.25 1h-2.5zM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4zM8.58 7.72a.75.75 0 00-1.5.06l.3 7.5a.75.75 0 101.5-.06l-.3-7.5zm4.34.06a.75.75 0 10-1.5-.06l-.3 7.5a.75.75 0 101.5.06l.3-7.5z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function SpinnerIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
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
  );
}

export default AddContactModal;
