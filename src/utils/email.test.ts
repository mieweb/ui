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

  it('requires a nonempty mailbox segment on either side of a dot', () => {
    expect(hasEmailShape("a.da+test_o'neil@clinic.test")).toBe(true);
    for (const mailbox of [
      '.ada',
      'ada.',
      'ada..example',
      'a:b',
      '<ada>',
      'a\u0000b',
      'ada,example',
    ]) {
      expect(hasEmailShape(mailbox + '@clinic.test'), mailbox).toBe(false);
    }
  });

  it('bounds mailbox and address bytes, including international mailboxes and converted domains', () => {
    expect(hasEmailShape('a'.repeat(64) + '@clinic.test')).toBe(true);
    expect(hasEmailShape('a'.repeat(65) + '@clinic.test')).toBe(false);
    expect(hasEmailShape('é'.repeat(32) + '@clinic.test')).toBe(true);
    expect(hasEmailShape('é'.repeat(33) + '@clinic.test')).toBe(false);
    const prefix = 'a'.repeat(64) + '@' + ('b'.repeat(63) + '.').repeat(2);
    expect(hasEmailShape(prefix + 'c'.repeat(61))).toBe(true);
    expect(hasEmailShape(prefix + 'c'.repeat(62))).toBe(false);
    expect(hasEmailShape(prefix + 'é'.repeat(55))).toBe(true);
    expect(hasEmailShape(prefix + 'é'.repeat(56))).toBe(false);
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
