import { formDefinitionSchema } from '@esheet/core';
import { parse } from 'yaml';
import { contactImportLabels } from '../../ContactImport/contactImportLabels';
import clinic from '../../../../docs/masked-entity-search/clinic-registration.esheet.yaml?raw';
import clinicUrl from '../../../../docs/masked-entity-search/clinic-registration.esheet.yaml?url&no-inline';
import phone from '../../../../docs/masked-entity-search/phone-registration.esheet.yaml?raw';
import phoneUrl from '../../../../docs/masked-entity-search/phone-registration.esheet.yaml?url&no-inline';

export const registrationForms = {
  clinic: { yaml: clinic, url: clinicUrl },
  phone: { yaml: phone, url: phoneUrl },
};

export type RegistrationExample = keyof typeof registrationForms;

// Translate presentation strings only. A form's IDs, defaults, bindings and order stay authored.
function arabicFormLabels() {
  const english = contactImportLabels('en');
  const arabic = contactImportLabels('ar');
  const labels = new Map<string, string>([
    ['North Clinic registration', 'التسجيل في عيادة الشمال'],
    ['Phone contact registration', 'تسجيل جهة اتصال على الهاتف'],
    ['Work email', 'البريد الإلكتروني للعمل'],
    ['Home email', 'البريد الإلكتروني المنزلي'],
    [english.identifierTypeNames.MR, arabic.identifierTypeNames.MR],
    [english.identifierTypeNames.EI, arabic.identifierTypeNames.EI],
  ]);
  for (const key of Object.keys(english) as (keyof typeof english)[]) {
    const source = english[key];
    const translated = arabic[key];
    if (typeof source === 'string' && typeof translated === 'string')
      labels.set(source, translated);
  }
  return labels;
}

export function registrationDefinition(
  example: RegistrationExample,
  locale: string
) {
  const yaml = registrationForms[example].yaml;
  const labels = locale.startsWith('ar') && arabicFormLabels();
  const form = labels
    ? parse(yaml, (key, value) =>
        (key === 'title' || key === 'question') && typeof value === 'string'
          ? (labels.get(value) ?? value)
          : value
      )
    : parse(yaml);
  return formDefinitionSchema.parse(form);
}
