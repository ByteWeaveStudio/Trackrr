import { describe, expect, it } from 'vitest';
import { diffFields } from './audit.ts';
import { formatIsoDate, inRange, isIsoDate, periodRange, todayInTimezone } from './dates.ts';
import { sumInBase } from './finance.ts';
import {
  contactFormSchema,
  emptyContactForm,
  emptyProjectForm,
  makeProjectFormSchema,
  orgSettingsSchema,
  parseFxRate,
  projectToFormValues,
} from './schemas.ts';

describe('diffFields', () => {
  type R = { name: string; budget: number | null; notes: string };
  const fields = ['name', 'budget', 'notes'] as const;

  it('lists non-empty fields on create', () => {
    expect(diffFields<R>(null, { name: 'A', budget: null, notes: '' }, fields)).toEqual({
      name: { from: null, to: 'A' },
    });
  });
  it('lists only changed fields on update', () => {
    expect(
      diffFields<R>({ name: 'A', budget: 100, notes: 'x' }, { name: 'A', budget: 200, notes: 'x' }, fields),
    ).toEqual({ budget: { from: 100, to: 200 } });
  });
  it('ignores fields not present in the update', () => {
    expect(diffFields<R>({ name: 'A', budget: 1, notes: '' }, { notes: 'hi' }, fields)).toEqual({
      notes: { from: '', to: 'hi' },
    });
  });
});

describe('dates', () => {
  it('validates real calendar dates', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('26-2-1')).toBe(false);
  });
  it('formats without timezone shift', () => {
    expect(formatIsoDate('2026-01-01', 'en-US')).toBe('Jan 1, 2026');
    expect(formatIsoDate(null)).toBe('—');
  });
  it('computes today in a timezone', () => {
    const instant = new Date('2026-03-01T20:00:00Z');
    expect(todayInTimezone('Asia/Kolkata', instant)).toBe('2026-03-02');
    expect(todayInTimezone('America/New_York', instant)).toBe('2026-03-01');
  });
});

describe('contactFormSchema', () => {
  it('accepts a minimal contact and normalises currency', () => {
    const out = contactFormSchema.parse({ ...emptyContactForm('usd'), name: '  Acme  ' });
    expect(out.name).toBe('Acme');
    expect(out.currency).toBe('USD');
  });
  it('rejects bad email but allows empty', () => {
    expect(contactFormSchema.safeParse({ ...emptyContactForm('USD'), name: 'A', email: 'nope' }).success).toBe(false);
    expect(contactFormSchema.safeParse({ ...emptyContactForm('USD'), name: 'A', email: '' }).success).toBe(true);
  });
});

describe('project form', () => {
  const schema = makeProjectFormSchema('INR');

  it('converts form strings to stored fields', () => {
    const out = schema.parse({
      ...emptyProjectForm('INR'),
      name: 'Website',
      contractValue: '1,50,000.50',
      budget: '',
      startDate: '2026-01-01',
    });
    expect(out).toMatchObject({
      name: 'Website',
      currency: 'INR',
      fxRateToBase: 1,
      contractValue: 15000050,
      budget: null,
      clientId: null,
      startDate: '2026-01-01',
      endDate: null,
    });
  });

  it('requires an fx rate for foreign currency and stores it', () => {
    const base = { ...emptyProjectForm('USD'), name: 'P', contractValue: '100', fxRate: '' };
    expect(schema.safeParse(base).success).toBe(false);
    const out = schema.parse({ ...base, fxRate: '83.2512345' });
    expect(out.fxRateToBase).toBe(83.251235);
    expect(out.contractValue).toBe(10000);
  });

  it('rejects invalid amounts, negative values and reversed dates', () => {
    const p = { ...emptyProjectForm('INR'), name: 'P' };
    expect(schema.safeParse({ ...p, contractValue: '' }).success).toBe(false);
    expect(schema.safeParse({ ...p, contractValue: '1.234' }).success).toBe(false);
    expect(schema.safeParse({ ...p, contractValue: '-5' }).success).toBe(false);
    expect(
      schema.safeParse({ ...p, contractValue: '1', startDate: '2026-05-01', endDate: '2026-04-01' }).success,
    ).toBe(false);
  });

  it('round-trips through projectToFormValues', () => {
    const out = schema.parse({ ...emptyProjectForm('INR'), name: 'P', contractValue: '999.99', budget: '500' });
    expect(schema.parse(projectToFormValues(out))).toEqual(out);
  });
});

describe('parseFxRate', () => {
  it('parses positive numbers only', () => {
    expect(parseFxRate('83.25')).toBe(83.25);
    expect(parseFxRate('0')).toBeNull();
    expect(parseFxRate('abc')).toBeNull();
    expect(parseFxRate('-1')).toBeNull();
  });
});

describe('orgSettingsSchema', () => {
  it('coerces fiscal year month and validates prefix', () => {
    const ok = orgSettingsSchema.parse({ name: 'Acme', timezone: 'UTC', fiscalYearStart: '4', invoicePrefix: 'AC-' });
    expect(ok.fiscalYearStart).toBe(4);
    expect(
      orgSettingsSchema.safeParse({ name: 'Acme', timezone: 'UTC', fiscalYearStart: '4', invoicePrefix: 'A C' }).success,
    ).toBe(false);
  });
});

describe('sumInBase', () => {
  it('converts each record with its own stored rate', () => {
    const items = [
      { currency: 'INR', fxRateToBase: 1, amount: 100000 },
      { currency: 'USD', fxRateToBase: 83, amount: 1000 },
      { currency: 'USD', fxRateToBase: 83, amount: null },
    ];
    expect(sumInBase(items, (i) => i.amount, 'INR')).toBe(100000 + 83000);
  });
});

describe('periodRange', () => {
  it('handles months, including year boundaries', () => {
    expect(periodRange('this_month', '2026-02-14')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(periodRange('this_month', '2028-02-14')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(periodRange('last_month', '2026-01-10')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
  });

  it('handles calendar quarters', () => {
    expect(periodRange('this_quarter', '2026-05-20')).toEqual({ from: '2026-04-01', to: '2026-06-30' });
    expect(periodRange('this_quarter', '2026-12-31')).toEqual({ from: '2026-10-01', to: '2026-12-31' });
  });

  it('handles fiscal years starting in any month', () => {
    // Indian FY (April)
    expect(periodRange('this_fy', '2026-03-31', 4)).toEqual({ from: '2025-04-01', to: '2026-03-31' });
    expect(periodRange('this_fy', '2026-04-01', 4)).toEqual({ from: '2026-04-01', to: '2027-03-31' });
    expect(periodRange('last_fy', '2026-06-01', 4)).toEqual({ from: '2025-04-01', to: '2026-03-31' });
    // calendar FY
    expect(periodRange('this_fy', '2026-06-01', 1)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(periodRange('all', '2026-06-01')).toBeNull();
    expect(inRange('2026-06-01', null)).toBe(true);
    expect(inRange('2026-06-01', { from: '2026-06-02', to: '2026-06-30' })).toBe(false);
  });
});
