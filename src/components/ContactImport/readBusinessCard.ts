import { contactPhone, type ContactDraft } from './contactDraft';

const title =
  /\b(?:director|manager|president|officer|engineer|developer|designer|consultant|physician|nurse|founder|partner|specialist|sales|marketing|CEO|CTO|CFO)\b/iu;
const organization =
  /\b(?:inc|llc|ltd|corporation|company|group|health|hospital|clinic|university|associates)\b/iu;
const streetLine =
  /^\d{1,6}\s+.+\b(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|way|boulevard|blvd|court|ct)\b/iu;

const phonePrefix =
  /^(telephone|tel|phone|mobile|cell|fax|office|work|home|main|[tfmc])\s*[:.]?\s*/iu;
const phoneTypes: Readonly<Record<string, string>> = {
  mobile: 'cell',
  cell: 'cell',
  fax: 'fax',
  office: 'work',
  work: 'work',
  home: 'home',
};

/** Conservative OCR suggestions for review. Unrecognized lines remain in the full scan. */
export function readBusinessCard(text: string): ContactDraft {
  const draft: ContactDraft = {};
  for (const line of text
    .split(/\r?\n/u)
    .map((raw) => raw.trim())
    .filter(Boolean)) {
    const address = draft.addresses?.at(-1);
    const city = /^(.+?),\s*([A-Z]{2})\s+([A-Z0-9][A-Z0-9 -]{2,9})$/u.exec(
      line
    );
    if (address && city) {
      [address.city, address.state, address.postalCode] = city.slice(1);
      continue;
    }
    if (address && /^(USA|CAN|Canada|United States)$/iu.test(line)) {
      address.country = line;
      continue;
    }
    const emails = line.match(
      /[\p{L}\p{N}.!#$%&'*+/=?^_\x60{|}~-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu
    );
    const websites = line.match(/https?:\/\/[^\s<>]+|\bwww\.[^\s<>]+/giu);
    if (emails) (draft.emails ??= []).push(...emails);
    if (websites)
      (draft.urls ??= []).push(
        ...websites.map((url) =>
          /^www\./iu.test(url) ? 'https://' + url : url
        )
      );
    if (streetLine.test(line)) {
      (draft.addresses ??= []).push({ street: line });
      continue;
    }
    if (emails || websites) continue;
    const prefix = line.match(phonePrefix);
    const number = contactPhone(line.slice(prefix?.[0].length ?? 0));
    if (number) {
      const type = prefix && phoneTypes[prefix[1].toLowerCase()];
      const methods = (draft.methods ??= {});
      (methods.phones ??= []).push(
        type ? { value: number, types: [type] } : { value: number }
      );
    } else if (!draft.jobTitle && title.test(line)) draft.jobTitle = line;
    else if (!draft.company && organization.test(line)) draft.company = line;
    else if (
      !draft.firstName &&
      /^[\p{L}][\p{M}\p{L}’'., -]+$/u.test(line) &&
      line.split(/\s+/u).length >= 2 &&
      line.split(/\s+/u).length <= 5
    )
      draft.firstName = line;
    else if (!draft.company && /^[\p{L}][\p{M}\p{L}’'., &-]+$/u.test(line))
      draft.company = line;
  }
  return draft;
}
