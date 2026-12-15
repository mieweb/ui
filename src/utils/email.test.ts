import { describe, expect, it } from 'vitest';
import { hasEmailShape } from './email';

describe('form email validation', () => {
  it('allows subdomains, tags and international addresses', () => {
    expect(hasEmailShape('user+tag@dept.example.test')).toBe(true);
    expect(hasEmailShape('josé@clínica.test')).toBe(true);
    expect(hasEmailShape('kai@例え.テスト')).toBe(true);
    expect(hasEmailShape('kai@xn--r8jz45g.xn--zckzah')).toBe(true);
    expect(hasEmailShape('a@' + 'b'.repeat(63) + '.test')).toBe(true);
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

  it('rejects malformed domain labels and URL syntax', () => {
    for (const domain of [
      'bad!.example',
      'bad_.example',
      '-clinic.example',
      'clinic-.example',
      'xn--.example',
      'clinic.example:80',
      'clinic.example/office',
      'clinic.example\\office',
      'clinic.example?office',
      'clinic.example#office',
      '%63linic.example',
      '例え。。テスト',
      'a'.repeat(64) + '.test',
      'é'.repeat(60) + '.test',
      ('a'.repeat(63) + '.').repeat(3) + 'b'.repeat(62),
    ]) {
      expect(hasEmailShape('user@' + domain), domain).toBe(false);
    }
  });

  it('rejects long pasted addresses with a trailing dot', () => {
    expect(hasEmailShape('a@' + 'a.'.repeat(100_000))).toBe(false);
  });
});
