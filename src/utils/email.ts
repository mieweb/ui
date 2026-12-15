/**
 * Check the basic address shape used by our forms. Leave deliverability
 * to the server. Bound label checks even for very long pasted input.
 */
export function hasEmailShape(value: string): boolean {
  const at = value.indexOf('@');
  if (at <= 0 || at !== value.lastIndexOf('@') || /\s/.test(value))
    return false;
  const domain = value.slice(at + 1);
  // URL converts internationalized labels to ASCII locally. Reject URL
  // syntax first so a port, path or escape cannot disguise a bad domain.
  if (!domain || domain.length > 253 || /[\\/:?#%]/.test(domain)) return false;
  try {
    // Avoid URL's IPv4 shorthand expansion, e.g. "123" to "0.0.0.123".
    const suffix = '.invalid';
    const host = new URL('https://' + domain + suffix).hostname.slice(
      0,
      -suffix.length
    );
    return (
      host.length <= 253 &&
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
