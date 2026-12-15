import type { ContactDraft } from './contactImport';

/** Read the DL/ID name and mailing address. Subfile offsets refer to the original single-byte payload. */
export function readLicenseContact(text: string): ContactDraft {
  const signature = '@\n\u001e\rANSI ';
  if (!text.startsWith(signature)) throw new Error('scanUnsupported');
  const header = /^\d{6}(\d{2})\d{2}(\d{2})/u.exec(
    text.slice(signature.length)
  );
  if (
    !header ||
    Number(header[1]) < 1 ||
    Number(header[1]) > 11 ||
    /[\u0100-\u{10ffff}]/u.test(text)
  )
    throw new Error('scanUnsupported');
  const count = Number(header[2]);
  const tableStart = signature.length + header[0].length;
  const tableEnd = tableStart + count * 10;
  if (!count || count > 10 || text.length < tableEnd)
    throw new Error('scanInvalid');
  let identity: string | undefined;
  const subfiles: Array<{ start: number; end: number }> = [];
  for (let index = 0; index < count; index++) {
    const offset = tableStart + index * 10;
    const descriptor = /^(DL|ID|EN|Z[A-Z])(\d{4})(\d{4})$/u.exec(
      text.slice(offset, offset + 10)
    );
    if (!descriptor) throw new Error('scanInvalid');
    const [, type, startText, lengthText] = descriptor;
    const start = Number(startText);
    const end = start + Number(lengthText);
    if (
      start < tableEnd ||
      end - start < 3 ||
      end > text.length ||
      text.slice(start, start + 2) !== type ||
      text[end - 1] !== '\r'
    )
      throw new Error('scanInvalid');
    if (subfiles.some((region) => start < region.end && region.start < end))
      throw new Error('scanInvalid');
    subfiles.push({ start, end });
    if (!type.startsWith('Z')) {
      if (index !== 0) throw new Error('scanInvalid');
      identity = text.slice(start + 2, end - 1);
    }
  }
  if (identity === undefined) throw new Error('scanInvalid');
  const fields = new Map<string, string | undefined>();
  for (const line of identity.split('\n').filter(Boolean)) {
    const field = /^([A-Z][A-Z0-9]{2})([^\p{Cc}]*)$/u.exec(line);
    if (!field || fields.has(field[1])) throw new Error('scanInvalid');
    const value = field[2].trim();
    fields.set(field[1], /^(?:NONE|UNAVL)?$/iu.test(value) ? undefined : value);
  }
  const draft: ContactDraft = {
    firstName: fields.get('DAC') ?? fields.get('DCT'),
    middleName: fields.get('DAD'),
    lastName: fields.get('DCS'),
    nameSuffix: fields.get('DCU'),
  };
  const full = fields.get('DAA');
  if (!draft.firstName && !draft.lastName && full) {
    const names = full.split(',').map((part) => part.trim());
    if (names.length >= 2 && names.length <= 4)
      [draft.lastName, draft.firstName, draft.middleName, draft.nameSuffix] =
        names;
    else draft.firstName = full;
  }
  if (!draft.firstName && !draft.lastName)
    throw new Error('scanNoContactDetails');
  draft.addresses = [
    {
      street: [fields.get('DAG'), fields.get('DAH')].filter(Boolean).join(', '),
      city: fields.get('DAI'),
      state: fields.get('DAJ'),
      postalCode: fields.get('DAK'),
      country: fields.get('DCG'),
    },
  ];
  return draft;
}
