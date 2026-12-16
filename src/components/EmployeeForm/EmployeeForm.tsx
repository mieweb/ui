import * as React from 'react';
import { hasEmailShape } from '../../utils/email';
import { cn } from '../../utils/cn';
import { Input } from '../Input';
import { PhoneInput } from '../PhoneInput';
import { TextAreaPlain } from '../TextAreaPlain';
import { Switch } from '../Switch';
import { Spinner } from '../Spinner';
import { Select } from '../Select';

// ============================================================================
// Types
// ============================================================================

export interface Department {
  /** Department ID */
  id: string;
  /** Department name */
  name: string;
}

export interface EmployeePhone {
  /** Phone number */
  number: string;
  /** Phone type */
  type: 'cell' | 'landline' | 'home' | 'work' | 'fax';
}

// Keep the default and country aliases consistent with the ZIP lookup.
export function usesUsAddressFormat(country?: string): boolean {
  const value = country?.trim().toLowerCase();
  return (
    !value ||
    ['us', 'usa', 'united states', 'united states of america'].includes(value)
  );
}

export interface EmployeeAddress {
  /** Street address line 1 */
  street1?: string;
  /** Street address line 2 */
  street2?: string;
  /** City */
  city?: string;
  /** State/Province */
  state?: string;
  /** Postal/ZIP code */
  postalCode?: string;
  /** Country */
  country?: string;
}

export interface EmployeeFormData {
  /** First name */
  firstName: string;
  /** Last name */
  lastName: string;
  /** Email address */
  email: string;
  /** Date of birth (ISO format) */
  dob: string;
  /** Selected department IDs */
  departments?: string[];
  /** Job title */
  title?: string;
  /** Address */
  address?: EmployeeAddress;
  /** Phone numbers */
  phones?: EmployeePhone[];
  /** Account active status */
  isActive?: boolean;
  /** Additional information */
  additionalInfo?: string;
  /** Whether to send invite email */
  sendInvite?: boolean;
}

export interface EmployeeFormProps {
  /** Initial form data for editing */
  initialData?: Partial<EmployeeFormData>;
  /** Available departments */
  departments?: Department[];
  /** Whether this is a new employee (show invite option) */
  isNew?: boolean;
  /** Whether user is already linked to an account */
  isUserLinked?: boolean;
  /** Allow an invitation for a new, unlinked employee. Defaults to true. */
  allowInvite?: boolean;
  /** Mode: create employee or start order */
  mode?: 'create' | 'order';
  /** Return the save promise to keep the submit button disabled until it settles. */
  onSubmit: (data: EmployeeFormData) => void;
  /** Callback when cancelled */
  onCancel?: () => void;
  /** Custom fields component */
  customFields?: React.ReactNode;
  /**
   * Require Address Line 1, City, State (2 letters) and Postal Code on every
   * save, with required markers and inline errors. Defaults to `true`; pass
   * `false` for flows where the address is genuinely optional.
   */
  requireAddress?: boolean;
  /**
   * Optional async postal-code check (e.g. against a ZIP dataset). Runs when the
   * field loses focus and again on submit; return an error message to block
   * saving, or `null` when the code is acceptable. Non-US countries can be
   * skipped by the callback itself.
   */
  validatePostalCode?: (
    postalCode: string,
    country?: string
  ) => Promise<string | null>;
  /**
   * Replace the Address Line 1 input, e.g. with an app-level address
   * autocomplete. Call `onAddressSelect` to fill the remaining address fields.
   */
  renderAddressLine1?: (field: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    onAddressSelect: (address: EmployeeAddress) => void;
    /** Inline validation error for Address Line 1. */
    error?: string;
    /** Whether Address Line 1 is required (see `requireAddress`). */
    required?: boolean;
  }) => React.ReactNode;
  /** Labels for i18n */
  labels?: {
    required?: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    dob?: string;
    department?: string;
    selectDepartments?: string;
    title?: string;
    address?: string;
    phone?: string;
    accountStatus?: string;
    active?: string;
    inactive?: string;
    additionalInformation?: string;
    inviteEmployee?: string;
    save?: string;
    startOrder?: string;
    cancel?: string;
    firstNameRequired?: string;
    lastNameRequired?: string;
    emailRequired?: string;
    emailInvalid?: string;
    dobRequired?: string;
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    state?: string;
    country?: string;
    addressLine1Required?: string;
    cityRequired?: string;
    stateRequired?: string;
    stateInvalid?: string;
    postalCodeRequired?: string;
    postalCode?: string;
    checkingPostalCode?: string;
  };
  /** Custom className */
  className?: string;
}

// ============================================================================
// Phone type options
// ============================================================================

const phoneTypeOptions = [
  { value: 'cell', label: 'Cell' },
  { value: 'landline', label: 'Landline' },
  { value: 'home', label: 'Home' },
  { value: 'work', label: 'Work' },
  { value: 'fax', label: 'Fax' },
];

// ============================================================================
// EmployeeForm Component
// ============================================================================

/**
 * A comprehensive employee form with personal details, departments,
 * address, and phone number fields.
 *
 * @example
 * ```tsx
 * <EmployeeForm
 *   departments={departmentList}
 *   isNew
 *   onSubmit={(data) => createEmployee(data)}
 *   onCancel={() => closeModal()}
 * />
 * ```
 */
export function EmployeeForm({
  initialData = {},
  departments = [],
  isNew = true,
  isUserLinked = false,
  allowInvite = true,
  mode = 'create',
  onSubmit,
  onCancel,
  customFields,
  requireAddress = true,
  validatePostalCode,
  renderAddressLine1,
  labels = {},
  className,
}: EmployeeFormProps) {
  const {
    required = 'Required',
    firstName: firstNameLabel = 'First Name',
    lastName: lastNameLabel = 'Last Name',
    email: emailLabel = 'Email',
    dob: dobLabel = 'Date of Birth',
    department: departmentLabel = 'Department',
    selectDepartments = 'Please select departments',
    title: titleLabel = 'Title',
    address: addressLabel = 'Address',
    phone: phoneLabel = 'Phone',
    accountStatus = 'Account Status',
    active = 'Active',
    inactive = 'Inactive',
    additionalInformation = 'Additional Information',
    inviteEmployee = 'Invite Employee',
    save = 'Save',
    startOrder = 'Start Order',
    cancel = 'Cancel',
    firstNameRequired = 'First name is required',
    lastNameRequired = 'Last name is required',
    emailRequired = 'Email is required',
    emailInvalid = 'Enter a valid email address',
    dobRequired = 'Date of birth is required',
    addressLine1: addressLine1Label = 'Address Line 1',
    addressLine2: addressLine2Label = 'Address Line 2',
    city: cityLabel = 'City',
    state: stateLabel = 'State',
    country: countryLabel = 'Country',
    addressLine1Required = 'Address line 1 is required',
    cityRequired = 'City is required',
    stateRequired = 'State is required',
    stateInvalid = 'Use the 2-letter state code',
    postalCodeRequired = 'Postal code is required',
    postalCode: postalCodeLabel = 'Postal Code',
    checkingPostalCode = 'Checking…',
  } = labels;

  // Form state
  const [firstName, setFirstName] = React.useState(initialData.firstName ?? '');
  const [lastName, setLastName] = React.useState(initialData.lastName ?? '');
  const [email, setEmail] = React.useState(initialData.email ?? '');
  const [dob, setDob] = React.useState(initialData.dob ?? '');
  const [selectedDepartments, setSelectedDepartments] = React.useState<
    string[]
  >(initialData.departments ?? []);
  const [title, setTitle] = React.useState(initialData.title ?? '');
  const [address, setAddress] = React.useState<EmployeeAddress>(
    initialData.address ?? {}
  );
  const usAddress = usesUsAddressFormat(address.country);
  const [phones, setPhones] = React.useState<EmployeePhone[]>(
    initialData.phones ?? [{ number: '', type: 'cell' }]
  );
  const [isActive, setIsActive] = React.useState(initialData.isActive ?? true);
  const [additionalInfo, setAdditionalInfo] = React.useState(
    initialData.additionalInfo ?? ''
  );
  const showInvite = allowInvite && isNew && !isUserLinked;
  // The switch owns its visual state. A hidden or remounted switch must
  // discard any previous choice, even during asynchronous ZIP validation.
  const inviteChoice = React.useRef<boolean | undefined>(undefined);
  React.useLayoutEffect(() => {
    inviteChoice.current = showInvite ? false : undefined;
  }, [showInvite]);

  // Validation errors
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [checkingZip, setCheckingZip] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const saving = React.useRef(false);
  const revision = React.useRef(0);
  // A save started before a field edit or dismissal must never write the
  // previous draft. Invitation availability is read separately at submit time.
  React.useLayoutEffect(
    () => () => {
      revision.current++;
    },
    [
      firstName,
      lastName,
      email,
      dob,
      selectedDepartments,
      title,
      address,
      phones,
      isActive,
      additionalInfo,
      requireAddress,
    ]
  );

  const zipCheck = React.useRef<Promise<string | null> | null>(null);
  React.useLayoutEffect(() => {
    setCheckingZip(false);
    setErrors((prev) => {
      if (!prev.postalCode) return prev;
      const next = { ...prev };
      delete next.postalCode;
      return next;
    });
    return () => {
      zipCheck.current = null;
    };
  }, [address.postalCode, address.country]);

  function checkPostalCode(): Promise<string | null> {
    const value = (address.postalCode ?? '').trim();
    if (!validatePostalCode || !value) return Promise.resolve(null);
    // Clicking Save blurs the postal field. Share its in-flight lookup.
    if (zipCheck.current) return zipCheck.current;
    setCheckingZip(true);
    const pending = (async () => {
      try {
        return await validatePostalCode(value, address.country);
      } catch {
        return null; // Preserve advisory validation during a network outage.
      }
    })();
    zipCheck.current = pending;
    void pending.then((message) => {
      if (zipCheck.current !== pending) return;
      zipCheck.current = null;
      setCheckingZip(false);
      setErrors((prev) => {
        const next = { ...prev };
        if (message) next.postalCode = message;
        else delete next.postalCode;
        return next;
      });
    });
    return pending;
  }

  const validate = (postalCodeError: string | null): boolean => {
    const newErrors: Record<string, string> = {};

    if (!firstName.trim()) newErrors.firstName = firstNameRequired;
    if (!lastName.trim()) newErrors.lastName = lastNameRequired;
    if (!email.trim()) newErrors.email = emailRequired;
    else if (!hasEmailShape(email.trim())) newErrors.email = emailInvalid;
    if (!dob) newErrors.dob = dobRequired;

    const street1 = (address.street1 ?? '').trim();
    const city = (address.city ?? '').trim();
    const state = (address.state ?? '').trim();
    const postal = (address.postalCode ?? '').trim();
    if (requireAddress) {
      if (!street1) newErrors.street1 = addressLine1Required;
      if (!city) newErrors.city = cityRequired;
      if (!state) newErrors.state = stateRequired;
      if (!postal) newErrors.postalCode = postalCodeRequired;
    }
    if (usAddress && state && !/^[A-Za-z]{2}$/.test(state))
      newErrors.state = stateInvalid;
    if (postalCodeError) newErrors.postalCode = postalCodeError;

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (saving.current) return;
    saving.current = true;
    setSubmitting(true);
    const draft = revision.current;
    try {
      const zipError = await checkPostalCode();
      if (draft !== revision.current || !validate(zipError)) return;

      const populatedPhones = phones.filter((phone) => phone.number);
      await onSubmit({
        firstName,
        lastName,
        email: email.trim(),
        dob,
        departments: selectedDepartments.length
          ? selectedDepartments
          : undefined,
        title: title || undefined,
        address: Object.values(address).some(Boolean) ? address : undefined,
        phones: populatedPhones.length ? populatedPhones : undefined,
        isActive,
        additionalInfo: additionalInfo || undefined,
        sendInvite: inviteChoice.current,
      });
    } finally {
      saving.current = false;
      setSubmitting(false);
    }
  };

  /** Update one address field and drop its stale inline error. */
  const updateAddress = (field: keyof EmployeeAddress, value: string) => {
    setAddress((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const updatePhone = (
    index: number,
    field: keyof EmployeePhone,
    value: string
  ) => {
    setPhones((prev) =>
      prev.map((phone, i) =>
        i === index ? { ...phone, [field]: value } : phone
      )
    );
  };

  const addPhone = () => {
    setPhones((prev) => [...prev, { number: '', type: 'cell' }]);
  };

  const removePhone = (index: number) => {
    setPhones((prev) => prev.filter((_, i) => i !== index));
  };

  return (
    // noValidate: required/format checks run in `validate` so every problem
    // shows inline at once instead of one native browser bubble at a time.
    <form
      onSubmit={handleSubmit}
      noValidate
      className={cn('space-y-6', className)}
      data-slot="employee-form"
    >
      {/* Required Section */}
      <div data-slot="employee-form-section">
        <h3
          className="mb-4 text-lg font-semibold"
          data-slot="employee-form-section-title"
        >
          {required}
        </h3>

        <div
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          data-slot="employee-form-grid"
        >
          <Input
            label={firstNameLabel}
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            error={errors.firstName}
            required
          />
          <Input
            label={lastNameLabel}
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            error={errors.lastName}
            required
          />
        </div>

        <div
          className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2"
          data-slot="employee-form-grid"
        >
          <Input
            type="email"
            label={emailLabel}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={errors.email}
            required
          />
          <Input
            type="date"
            label={dobLabel}
            value={dob}
            onChange={(e) => setDob(e.target.value)}
            error={errors.dob}
            required
          />
        </div>
      </div>

      {/* Department Section */}
      {departments.length > 0 && (
        <div data-slot="employee-form-section">
          <h3
            className="mb-4 text-lg font-semibold"
            data-slot="employee-form-section-title"
          >
            {departmentLabel}
          </h3>
          <Select
            label={selectDepartments}
            value={selectedDepartments[0] ?? ''}
            onValueChange={(value) =>
              setSelectedDepartments(value ? [value] : [])
            }
            options={[
              { value: '', label: selectDepartments },
              ...departments.map((d) => ({ value: d.id, label: d.name })),
            ]}
          />
        </div>
      )}

      {/* Title */}
      <Input
        label={titleLabel}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />

      {/* Address Section */}
      <div data-slot="employee-form-section">
        <h3
          className="mb-4 text-lg font-semibold"
          data-slot="employee-form-section-title"
        >
          {addressLabel}
        </h3>

        <div className="space-y-4" data-slot="employee-form-address">
          {renderAddressLine1 ? (
            renderAddressLine1({
              label: addressLine1Label,
              value: address.street1 ?? '',
              onChange: (street1) => updateAddress('street1', street1),
              onAddressSelect: (selected) => {
                const filled = Object.fromEntries(
                  Object.entries(selected).filter(
                    ([, value]) => value !== undefined
                  )
                );
                setAddress((prev) => ({ ...prev, ...filled }));
                setErrors((prev) => {
                  const next = { ...prev };
                  Object.keys(filled).forEach((key) => delete next[key]);
                  return next;
                });
              },
              error: errors.street1,
              required: requireAddress,
            })
          ) : (
            <Input
              label={addressLine1Label}
              value={address.street1 ?? ''}
              onChange={(e) => updateAddress('street1', e.target.value)}
              error={errors.street1}
              required={requireAddress}
            />
          )}
          <Input
            label={addressLine2Label}
            value={address.street2 ?? ''}
            onChange={(e) => updateAddress('street2', e.target.value)}
          />
          <div
            className="grid grid-cols-2 gap-4 sm:grid-cols-4"
            data-slot="employee-form-grid"
          >
            <Input
              label={cityLabel}
              value={address.city ?? ''}
              onChange={(e) => updateAddress('city', e.target.value)}
              error={errors.city}
              required={requireAddress}
            />
            <Input
              label={stateLabel}
              value={address.state ?? ''}
              onChange={(e) => updateAddress('state', e.target.value)}
              error={errors.state}
              required={requireAddress}
              autoComplete="address-level1"
            />
            <Input
              label={postalCodeLabel}
              value={address.postalCode ?? ''}
              onChange={(e) => updateAddress('postalCode', e.target.value)}
              onBlur={() => void checkPostalCode()}
              error={errors.postalCode}
              aria-busy={checkingZip || undefined}
              required={requireAddress}
              inputMode={usAddress ? 'numeric' : 'text'}
              autoComplete="postal-code"
            />
            <Input
              label={countryLabel}
              value={address.country ?? ''}
              onChange={(e) => updateAddress('country', e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Phone Section */}
      <div data-slot="employee-form-section">
        <h3
          className="mb-4 text-lg font-semibold"
          data-slot="employee-form-section-title"
        >
          {phoneLabel}
        </h3>

        <div className="space-y-3" data-slot="employee-form-phones">
          {phones.map((phone, index) => (
            <div
              key={index}
              className="flex items-end gap-3"
              data-slot="employee-form-phone-row"
            >
              <div className="flex-1">
                <PhoneInput
                  label={index === 0 ? 'Phone Number' : undefined}
                  aria-label={index > 0 ? 'Phone number' : undefined}
                  value={phone.number}
                  onChange={(digits) => updatePhone(index, 'number', digits)}
                />
              </div>
              <div className="w-32">
                <Select
                  label={index === 0 ? 'Type' : undefined}
                  aria-label={index > 0 ? 'Phone type' : undefined}
                  value={phone.type}
                  onValueChange={(value) =>
                    updatePhone(index, 'type', value as EmployeePhone['type'])
                  }
                  options={phoneTypeOptions}
                />
              </div>
              {phones.length > 1 && (
                <button
                  type="button"
                  onClick={() => removePhone(index)}
                  className="text-destructive hover:text-destructive/80 p-2"
                  data-slot="employee-form-phone-remove"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={addPhone}
            className="text-primary-800 hover:text-primary-900 dark:text-primary-300 dark:hover:text-primary-200 text-sm hover:underline"
            data-slot="employee-form-add-phone"
          >
            + Add another phone
          </button>
        </div>
      </div>

      {/* Account Status */}
      <div className="flex items-center gap-3" data-slot="employee-form-status">
        <Switch
          checked={isActive}
          onCheckedChange={setIsActive}
          id="account-status"
        />
        <label
          htmlFor="account-status"
          className="text-sm"
          data-slot="employee-form-status-label"
        >
          {accountStatus}: <strong>{isActive ? active : inactive}</strong>
        </label>
      </div>

      {/* Additional Information */}
      <TextAreaPlain
        label={additionalInformation}
        value={additionalInfo}
        onChange={(e) => setAdditionalInfo(e.target.value)}
        rows={4}
      />

      {/* Custom Fields */}
      {customFields}

      {/* Footer Actions */}
      <div
        className="flex flex-col justify-between gap-4 border-t pt-4 sm:flex-row"
        data-slot="employee-form-footer"
      >
        {/* Invite Option */}
        <div>
          {showInvite && (
            <div
              className="flex items-center gap-3"
              data-slot="employee-form-invite"
            >
              <Switch
                onCheckedChange={(checked) => {
                  inviteChoice.current = checked;
                }}
                id="invite-employee"
              />
              <label
                htmlFor="invite-employee"
                className="text-sm"
                data-slot="employee-form-invite-label"
              >
                {inviteEmployee}
              </label>
            </div>
          )}
        </div>

        {/* Buttons */}
        <div
          className="flex justify-end gap-3"
          data-slot="employee-form-actions"
        >
          {/* A new line under the postal field on blur moves Save between
              pointer down and pointer up, losing the click. */}
          {checkingZip && (
            <Spinner
              size="sm"
              label={checkingPostalCode}
              className="self-center"
            />
          )}
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="border-input hover:bg-muted rounded-md border px-4 py-2 text-sm"
              data-slot="employee-form-cancel"
            >
              {cancel}
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            aria-busy={submitting}
            className="bg-primary-800 hover:bg-primary-900 rounded-md px-4 py-2 text-sm text-white disabled:opacity-50"
            data-slot="employee-form-submit"
          >
            {mode === 'order' ? startOrder : save}
          </button>
        </div>
      </div>
    </form>
  );
}

export default EmployeeForm;
