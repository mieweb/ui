import type { ContactDraft } from './contactImport';

// Tokenize first so escaped separators survive nested vCard name and address components.
function components(value: string, separator: string) {
  const parts: string[] = [];
  let part = '';
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char === '\\') {
      if (++i >= value.length) throw new Error('scanInvalid');
      part += char + value[i];
    } else if (char === separator) {
      parts.push(part);
      part = '';
    } else {
      part += char;
    }
  }
  return [...parts, part];
}

function plain(value: string) {
  return value.replace(/\\(.|$)/gu, (_, escaped: string) => {
    if (!escaped) throw new Error('scanInvalid');
    if (escaped === 'n' || escaped === 'N') return ' ';
    if ('\\,:;'.includes(escaped)) return escaped;
    throw new Error('scanUnsupported');
  });
}

function uri(value: string, scheme: 'tel' | 'mailto') {
  const prefix = scheme + ':';
  if (!value.toLowerCase().startsWith(prefix)) return value;
  const address = value.slice(prefix.length);
  if (/[?;]/u.test(address)) throw new Error('scanUnsupported');
  try {
    return decodeURIComponent(address);
  } catch {
    throw new Error('scanInvalid');
  }
}

function property(line: string) {
  // A quoted parameter may contain a colon. The first unquoted colon starts the value.
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    if (line[i] === ':' && !quoted && i > 0) {
      const header = line.slice(0, i);
      const name = header.split(';', 1)[0].split('.').at(-1)!.toUpperCase();
      return { name, header, raw: line.slice(i + 1) };
    }
  }
  throw new Error('scanInvalid');
}

function readVCard(input: string): ContactDraft {
  const lines = input
    .replace(/\r\n/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
  if (
    lines[0].toUpperCase() !== 'BEGIN:VCARD' ||
    lines.at(-1)?.toUpperCase() !== 'END:VCARD'
  )
    throw new Error('scanInvalid');
  if (lines.slice(1).some((line) => line.toUpperCase() === 'BEGIN:VCARD'))
    throw new Error('scanUnsupported');
  const draft: ContactDraft = {};
  let version: string | undefined;
  let formattedName: string | undefined;
  let seenName = false;
  for (const line of lines.slice(1, -1)) {
    if (!line) continue;
    const { name, header, raw } = property(line);
    if (name === 'VERSION') {
      if (version !== undefined) throw new Error('scanInvalid');
      version = raw;
      continue;
    }
    if (
      !['N', 'FN', 'ORG', 'TITLE', 'TEL', 'EMAIL', 'URL', 'ADR'].includes(name)
    )
      continue;
    if (
      /;ENCODING=/iu.test(header) ||
      /;CHARSET=(?!UTF-8(?:;|$))/iu.test(header)
    )
      throw new Error('scanUnsupported');
    const value = plain(raw);
    switch (name) {
      case 'FN':
        formattedName ??= value;
        break;
      case 'N': {
        const parts = components(raw, ';').map((component) =>
          components(component, ',').map(plain).join(' ')
        );
        if (parts.length > 5 || seenName) throw new Error('scanInvalid');
        seenName = true;
        [
          draft.lastName,
          draft.firstName,
          draft.middleName,
          draft.namePrefix,
          draft.nameSuffix,
        ] = parts;
        break;
      }
      case 'ORG':
        draft.company ??= components(raw, ';')
          .map(plain)
          .filter(Boolean)
          .join(' / ');
        break;
      case 'TITLE':
        draft.jobTitle ??= value;
        break;
      case 'TEL':
        (draft.phones ??= []).push(uri(value, 'tel'));
        break;
      case 'EMAIL':
        (draft.emails ??= []).push(uri(value, 'mailto'));
        break;
      case 'URL':
        (draft.urls ??= []).push(value);
        break;
      case 'ADR': {
        const parts = components(raw, ';').map(plain);
        if (parts.length !== 7) throw new Error('scanInvalid');
        const [box, extended, street, city, state, postalCode, country] = parts;
        (draft.addresses ??= []).push({
          street: [box, extended, street].filter(Boolean).join(', '),
          city,
          state,
          postalCode,
          country,
        });
        break;
      }
    }
  }
  if (version !== '3.0' && version !== '4.0')
    throw new Error('scanUnsupported');
  if (!draft.firstName && !draft.lastName) draft.firstName = formattedName;
  return draft;
}

function readMeCard(input: string): ContactDraft {
  const draft: ContactDraft = {};
  for (const entry of components(input.slice('MECARD:'.length), ';')) {
    if (!entry) continue;
    const colon = entry.indexOf(':');
    if (colon < 1) throw new Error('scanInvalid');
    const raw = entry.slice(colon + 1);
    const value = plain(raw);
    switch (entry.slice(0, colon).toUpperCase()) {
      case 'N': {
        const names = components(raw, ',').map(plain);
        if (names.length > 2) throw new Error('scanInvalid');
        if (names.length === 1) draft.firstName = names[0];
        else [draft.lastName, draft.firstName] = names;
        break;
      }
      case 'TEL':
        (draft.phones ??= []).push(value);
        break;
      case 'EMAIL':
        (draft.emails ??= []).push(value);
        break;
      case 'ORG':
        draft.company ??= value;
        break;
      case 'ADR':
        (draft.addresses ??= []).push({ street: value });
        break;
      case 'URL':
        (draft.urls ??= []).push(value);
        break;
    }
  }
  return draft;
}

export function readContactQr(value: string): ContactDraft {
  if (/^BEGIN:VCARD\r?\n/iu.test(value)) return readVCard(value);
  if (/^MECARD:/iu.test(value)) return readMeCard(value);
  if (/^tel:/iu.test(value)) return { phones: [uri(value, 'tel')] };
  if (/^mailto:/iu.test(value)) return { emails: [uri(value, 'mailto')] };
  throw new Error('scanUnsupported');
}
