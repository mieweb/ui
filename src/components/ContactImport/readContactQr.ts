import type { ContactDraft, ContactMethodMetadata } from './contactDraft';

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
  let decoded: string;
  try {
    decoded = decodeURIComponent(value.slice(prefix.length));
  } catch {
    throw new Error('scanInvalid');
  }
  // Keep the supported numeric extension in a form duplicate matching understands.
  if (scheme === 'tel' && /^[^?;]+;ext=\d{1,10}$/iu.test(decoded))
    return decoded;
  if (/[?;]/u.test(decoded)) throw new Error('scanUnsupported');
  return decoded;
}

function property(line: string) {
  // A quoted parameter may contain semicolons and colons.
  const header: string[] = [];
  let start = 0;
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    if (quoted || (line[i] !== ';' && line[i] !== ':')) continue;
    header.push(line.slice(start, i));
    start = i + 1;
    if (line[i] !== ':') continue;
    const identifier = header[0];
    if (!identifier) break;
    const dot = identifier.lastIndexOf('.');
    const group = dot === -1 ? '' : identifier.slice(0, dot).toLowerCase();
    const name = identifier.slice(dot + 1).toUpperCase();
    const parameters = header.slice(1).map((token) => {
      const equals = token.indexOf('=');
      return {
        key: equals < 0 ? '' : token.slice(0, equals).toUpperCase(),
        value: token.slice(equals + 1).replace(/^"|"$/gu, ''),
      };
    });
    return { name, group, parameters, raw: line.slice(start) };
  }
  throw new Error('scanInvalid');
}

type CardProperty = ReturnType<typeof property>;

function hasUnsupportedEncoding(parameters: CardProperty['parameters']) {
  return parameters.some(
    ({ key, value }) =>
      key === 'ENCODING' ||
      (key === 'CHARSET' && value.toUpperCase() !== 'UTF-8')
  );
}

function readMethodMetadata(
  field: CardProperty,
  labels: ReadonlyMap<string, string>
): ContactMethodMetadata {
  const metadata: ContactMethodMetadata = {};
  for (const { key, value } of field.parameters) {
    if (key === 'TYPE') {
      // Cards use both repeated TYPE parameters and comma-separated lists.
      for (const token of value.split(',')) {
        const type = token.replace(/^"|"$/gu, '').toLowerCase();
        if (type === 'pref') metadata.preference ??= 1;
        else (metadata.types ??= []).push(type);
      }
    } else if (key === 'PREF' && /^\d{1,3}$/u.test(value)) {
      const rank = Number(value);
      if (rank >= 1 && rank <= 100) metadata.preference = rank;
    }
  }
  const label = labels.get(field.group);
  if (label) metadata.label = label;
  return metadata;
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
  const properties = lines.slice(1, -1).filter(Boolean).map(property);
  const labels = new Map<string, string>();
  for (const { name, group, parameters, raw } of properties) {
    if (name === 'X-ABLABEL' && group && !hasUnsupportedEncoding(parameters)) {
      const label = plain(raw).replace(/^_\$!<(.+)>!\$_$/u, '$1');
      labels.set(group, label);
    }
  }
  for (const field of properties) {
    const { name, parameters, raw } = field;
    if (name === 'VERSION') {
      if (version !== undefined) throw new Error('scanInvalid');
      version = raw;
      continue;
    }
    if (
      !['N', 'FN', 'ORG', 'TITLE', 'TEL', 'EMAIL', 'URL', 'ADR'].includes(name)
    )
      continue;
    if (hasUnsupportedEncoding(parameters)) throw new Error('scanUnsupported');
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
      case 'EMAIL':
      case 'URL': {
        const key = ({ TEL: 'phones', EMAIL: 'emails', URL: 'urls' } as const)[
          name
        ];
        const methodValue =
          name === 'URL'
            ? value
            : uri(value, name === 'TEL' ? 'tel' : 'mailto');
        const methods = (draft.methods ??= {});
        (methods[key] ??= []).push({
          value: methodValue,
          ...readMethodMetadata(field, labels),
        });
        break;
      }
      case 'ADR': {
        const parts = components(raw, ';').map(plain);
        if (parts.length !== 7) throw new Error('scanInvalid');
        const [
          poBox,
          extendedAddress,
          street,
          city,
          state,
          postalCode,
          country,
        ] = parts;
        (draft.addresses ??= []).push({
          poBox,
          extendedAddress,
          street,
          city,
          state,
          postalCode,
          country,
          ...readMethodMetadata(field, labels),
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
