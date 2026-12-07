import { describe, expect, it } from 'vitest';
import {
  currencyDecimals,
  formatMoney,
  isValidCurrency,
  minorToDecimalString,
  parseToMinor,
  roundHalfEven,
  sumMinor,
  toBase,
} from './money.ts';

describe('currencyDecimals', () => {
  it('knows minor-unit precision per currency', () => {
    expect(currencyDecimals('USD')).toBe(2);
    expect(currencyDecimals('JPY')).toBe(0);
    expect(currencyDecimals('KWD')).toBe(3);
  });
});

describe('isValidCurrency', () => {
  it('accepts ISO codes and rejects junk', () => {
    expect(isValidCurrency('INR')).toBe(true);
    expect(isValidCurrency('usd')).toBe(false);
    expect(isValidCurrency('XX')).toBe(false);
    expect(isValidCurrency('ZZZ')).toBe(false);
  });
});

describe('parseToMinor', () => {
  it('parses decimals without float error', () => {
    expect(parseToMinor('0.1', 'USD')).toBe(10);
    expect(parseToMinor('0.29', 'USD')).toBe(29);
    expect(parseToMinor('1,234.5', 'USD')).toBe(123450);
    expect(parseToMinor('-3', 'USD')).toBe(-300);
    expect(parseToMinor('.75', 'USD')).toBe(75);
    expect(parseToMinor('500', 'JPY')).toBe(500);
    expect(parseToMinor('1.234', 'KWD')).toBe(1234);
  });
  it('rejects invalid or over-precise input', () => {
    expect(parseToMinor('', 'USD')).toBeNull();
    expect(parseToMinor('abc', 'USD')).toBeNull();
    expect(parseToMinor('1.234', 'USD')).toBeNull();
    expect(parseToMinor('1.5', 'JPY')).toBeNull();
    expect(parseToMinor('.', 'USD')).toBeNull();
  });
});

describe('minorToDecimalString', () => {
  it('round-trips with parseToMinor', () => {
    expect(minorToDecimalString(123450, 'USD')).toBe('1234.50');
    expect(minorToDecimalString(5, 'USD')).toBe('0.05');
    expect(minorToDecimalString(-5, 'USD')).toBe('-0.05');
    expect(minorToDecimalString(500, 'JPY')).toBe('500');
    for (const s of ['0.01', '99.99', '100000.10']) {
      expect(minorToDecimalString(parseToMinor(s, 'USD')!, 'USD')).toBe(s);
    }
  });
});

describe('formatMoney', () => {
  it('formats with currency symbol', () => {
    expect(formatMoney(123450, 'USD', { locale: 'en-US' })).toBe('$1,234.50');
    expect(formatMoney(500, 'JPY', { locale: 'en-US' })).toBe('¥500');
    expect(formatMoney(123450, 'INR', { locale: 'en-US', display: 'code' }).replace(/\s/g, ' ')).toBe('INR 1,234.50');
  });
  it('rejects non-integer amounts', () => {
    expect(() => formatMoney(1.5, 'USD')).toThrow();
  });
});

describe('roundHalfEven', () => {
  it('rounds ties to even', () => {
    expect(roundHalfEven(2.5)).toBe(2);
    expect(roundHalfEven(3.5)).toBe(4);
    expect(roundHalfEven(-2.5)).toBe(-2);
    expect(roundHalfEven(2.4)).toBe(2);
    expect(roundHalfEven(2.6)).toBe(3);
  });
});

describe('toBase', () => {
  it('is identity for same currency', () => {
    expect(toBase(1000, 'USD', 'USD', 1)).toBe(1000);
  });
  it('converts using the stored rate', () => {
    // $10.00 at 83.25 INR/USD = ₹832.50
    expect(toBase(1000, 'USD', 'INR', 83.25)).toBe(83250);
  });
  it('handles different minor-unit precision', () => {
    // ¥1000 at 0.0067 USD/JPY = $6.70
    expect(toBase(1000, 'JPY', 'USD', 0.0067)).toBe(670);
    // $10.00 at 150 JPY/USD = ¥1500
    expect(toBase(1000, 'USD', 'JPY', 150)).toBe(1500);
  });
  it('rejects invalid rates', () => {
    expect(() => toBase(100, 'USD', 'INR', 0)).toThrow();
  });
});

describe('sumMinor', () => {
  it('sums integers exactly', () => {
    expect(sumMinor([10, 20, 30])).toBe(60);
    expect(() => sumMinor([0.1, 0.2])).toThrow();
  });
});
