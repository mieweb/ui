import { describe, expect, it } from 'vitest';
import { hasEmailShape } from './email';

describe('form email validation', () => {
  it('allows subdomains, tags and international addresses', () => {
    expect(hasEmailShape('user+tag@dept.example.test')).toBe(true);
    expect(hasEmailShape('josé@clínica.test')).toBe(true);
  });

  it('requires a mailbox, one separator and a dotted domain', () => {
    for (const value of [
      '@example.test',
      'a b@example.test',
      'a@example.test\n',
      'a@b@example.test',
      'a@example',
      'a@.test',
      'a@example.',
      'a@example..test',
    ]) {
      expect(hasEmailShape(value)).toBe(false);
    }
  });

  it('rejects long pasted addresses with a trailing dot', () => {
    expect(hasEmailShape('a@' + 'a.'.repeat(100_000))).toBe(false);
  });
});
