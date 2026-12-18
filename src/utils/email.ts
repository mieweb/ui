/**
 * Check the basic address shape used by our forms. Leave deliverability
 * to the server. Bound label checks even for very long pasted input.
 */
export function hasEmailShape(value: string): boolean {
  const at = value.indexOf('@');
  if (at <= 0 || at > 64) return false;
  const domain = value.slice(at + 1);
  if (!domain || domain.length > 253 || /\s/.test(value)) return false;
  // Forms accept unquoted dot-separated mailboxes, including UTF-8 names.
  const mailbox = value.slice(0, at);
  if (
    !mailbox
      .split('.')
      .every((part) =>
        /^[!#$%&'*+/=?^_`{|}~\p{L}\p{M}\p{N}\p{So}-]+$/u.test(part)
      )
  )
    return false;
  const mailboxBytes = new TextEncoder().encode(mailbox).length;
  if (mailboxBytes > 64) return false;
  // URL converts internationalized labels to ASCII locally. Reject URL
  // syntax first so a port, path or escape cannot disguise a bad domain.
  if (/[\\/:?#%@]/.test(domain)) return false;
  try {
    // Avoid URL's IPv4 shorthand expansion, e.g. "123" to "0.0.0.123".
    const suffix = '.invalid';
    const host = new URL('https://' + domain + suffix).hostname.slice(
      0,
      -suffix.length
    );
    return (
      mailboxBytes + 1 + host.length <= 254 &&
      host.includes('.') &&
      host
        .split('.')
        .every(
          (label) =>
            /^[a-z0-9-]{1,63}$/i.test(label) &&
            !label.startsWith('-') &&
            !label.endsWith('-')
        )
    );
  } catch {
    return false;
  }
}
