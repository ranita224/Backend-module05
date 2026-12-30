import {
  CANONICAL_PHONE,
  UTC_TIMESTAMP,
  normaliseEtPhone,
} from './canonical-forms.js';

describe('normaliseEtPhone', () => {
  it('turns the local 09 form into the canonical +251 form', () => {
    expect(normaliseEtPhone('0911234567')).toBe('+251911234567');
  });

  it('keeps an already canonical number as it is', () => {
    expect(normaliseEtPhone('+251911234567')).toBe('+251911234567');
  });

  it('leaves anything else untouched so VALIDATION can reject it', () => {
    for (const bad of [
      '0911-234-567',
      '09 11 23 45 67',
      '',
      '911234567',
      '+251711234567',
      '091123456',
      null,
      42,
    ]) {
      expect(normaliseEtPhone(bad)).toBe(bad);
    }
  });

  it('CANONICAL_PHONE accepts only the stored form', () => {
    expect(CANONICAL_PHONE.test('+251911234567')).toBe(true);
    expect(CANONICAL_PHONE.test('0911234567')).toBe(false);
    expect(CANONICAL_PHONE.test('+2519112345678')).toBe(false);
  });
});

describe('UTC_TIMESTAMP', () => {
  it('accepts UTC timestamps that end in Z', () => {
    for (const ok of [
      '2028-03-15T11:00:00Z',
      '2028-03-15T11:00:00.000Z',
      '2028-03-15T11:00:00.5Z',
    ]) {
      expect(UTC_TIMESTAMP.test(ok), ok).toBe(true);
    }
  });

  it('rejects ambiguous or non-canonical spellings', () => {
    const bad = [
      '2028-03-15T14:00:00',
      '2028-03-15T14:00:00+03:00',
      '15/03/2028 14:00',
      '2028-03-15',
      '2028-03-15 11:00:00Z',
    ];
    for (const value of bad)
      expect(UTC_TIMESTAMP.test(value), value).toBe(false);
  });
});
