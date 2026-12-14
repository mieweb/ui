/**
 * Check the basic address shape used by our forms. Leave deliverability
 * to the server. Inspect each part once, even for long pasted input.
 */
export function hasEmailShape(value: string): boolean {
  const at = value.indexOf('@');
  if (at <= 0 || at !== value.lastIndexOf('@') || /\s/.test(value))
    return false;
  const domain = value.slice(at + 1);
  return (
    domain.includes('.') &&
    !domain.startsWith('.') &&
    !domain.endsWith('.') &&
    !domain.includes('..')
  );
}
