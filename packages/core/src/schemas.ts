import { z } from 'zod';
import { isIsoDate } from './dates.ts';
import { isValidCurrency, minorToDecimalString, parseToMinor } from './money.ts';
import { PROJECT_STATUSES, type ContactFields, type ProjectFields } from './types.ts';

export const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(isValidCurrency, 'Unsupported currency code');

export const timezoneSchema = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, 'Unknown timezone');

/** Input for creating an organization (onboarding form + createOrganization). */
export const createOrgInputSchema = z.object({
  name: z.string().trim().min(2, 'Name is too short').max(80, 'Name is too long'),
  baseCurrency: currencySchema,
  timezone: timezoneSchema,
});
export type CreateOrgInput = z.infer<typeof createOrgInputSchema>;

// ---------------------------------------------------------------------------
// Form schemas. Forms work with strings; each schema's output is exactly the
// shape stored in Firestore (minus stamps), so `values` can be written as-is.
// ---------------------------------------------------------------------------

const text = (max: number) => z.string().trim().max(max, `Keep it under ${max} characters`);

export const contactFormSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120, 'Keep it under 120 characters'),
  contactName: text(120),
  email: text(200).refine((v) => v === '' || z.email().safeParse(v).success, 'Enter a valid email'),
  phone: text(40),
  address: text(500),
  taxId: text(60),
  currency: currencySchema,
  notes: text(2000),
});
export type ContactFormInput = z.input<typeof contactFormSchema>;

export function contactToFormValues(c: ContactFields): ContactFormInput {
  return {
    name: c.name,
    contactName: c.contactName,
    email: c.email,
    phone: c.phone,
    address: c.address,
    taxId: c.taxId,
    currency: c.currency,
    notes: c.notes,
  };
}

export function emptyContactForm(currency: string): ContactFormInput {
  return { name: '', contactName: '', email: '', phone: '', address: '', taxId: '', currency, notes: '' };
}

/** Parse an exchange-rate string; null if not a positive finite number. Rounded to 6 dp. */
export function parseFxRate(input: string): number | null {
  const n = Number(input.trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 1e6) / 1e6;
}

export function makeProjectFormSchema(baseCurrency: string) {
  return z
    .object({
      name: z.string().trim().min(1, 'Name is required').max(120, 'Keep it under 120 characters'),
      description: text(2000),
      clientId: z.string(),
      currency: currencySchema,
      fxRate: z.string().trim(),
      contractValue: z.string().trim(),
      budget: z.string().trim(),
      startDate: z.string(),
      endDate: z.string(),
      status: z.enum(PROJECT_STATUSES),
    })
    .superRefine((v, ctx) => {
      const money = (field: 'contractValue' | 'budget', required: boolean) => {
        if (v[field] === '') {
          if (required) ctx.addIssue({ code: 'custom', path: [field], message: 'Enter an amount (0 is fine)' });
          return;
        }
        const minor = parseToMinor(v[field], v.currency);
        if (minor === null) ctx.addIssue({ code: 'custom', path: [field], message: `Enter a valid ${v.currency} amount` });
        else if (minor < 0) ctx.addIssue({ code: 'custom', path: [field], message: "Amount can't be negative" });
      };
      money('contractValue', true);
      money('budget', false);
      if (v.currency !== baseCurrency && parseFxRate(v.fxRate) === null) {
        ctx.addIssue({ code: 'custom', path: ['fxRate'], message: 'Enter the exchange rate' });
      }
      for (const f of ['startDate', 'endDate'] as const) {
        if (v[f] !== '' && !isIsoDate(v[f])) ctx.addIssue({ code: 'custom', path: [f], message: 'Enter a valid date' });
      }
      if (v.startDate && v.endDate && v.endDate < v.startDate) {
        ctx.addIssue({ code: 'custom', path: ['endDate'], message: "End date can't be before the start date" });
      }
    })
    .transform(
      (v): ProjectFields => ({
        name: v.name,
        description: v.description,
        clientId: v.clientId || null,
        currency: v.currency,
        fxRateToBase: v.currency === baseCurrency ? 1 : parseFxRate(v.fxRate)!,
        contractValue: parseToMinor(v.contractValue, v.currency)!,
        budget: v.budget === '' ? null : parseToMinor(v.budget, v.currency)!,
        startDate: v.startDate || null,
        endDate: v.endDate || null,
        status: v.status,
      }),
    );
}
export type ProjectFormInput = z.input<ReturnType<typeof makeProjectFormSchema>>;

export function projectToFormValues(p: ProjectFields): ProjectFormInput {
  return {
    name: p.name,
    description: p.description,
    clientId: p.clientId ?? '',
    currency: p.currency,
    fxRate: String(p.fxRateToBase),
    contractValue: minorToDecimalString(p.contractValue, p.currency),
    budget: p.budget === null ? '' : minorToDecimalString(p.budget, p.currency),
    startDate: p.startDate ?? '',
    endDate: p.endDate ?? '',
    status: p.status,
  };
}

export function emptyProjectForm(currency: string): ProjectFormInput {
  return {
    name: '',
    description: '',
    clientId: '',
    currency,
    fxRate: '1',
    contractValue: '',
    budget: '',
    startDate: '',
    endDate: '',
    status: 'active',
  };
}

export const orgSettingsSchema = z.object({
  name: z.string().trim().min(2, 'Name is too short').max(80, 'Name is too long'),
  timezone: timezoneSchema,
  fiscalYearStart: z.coerce.number<string>().int().min(1).max(12),
  invoicePrefix: z
    .string()
    .trim()
    .max(12, 'Keep it under 12 characters')
    .regex(/^[A-Za-z0-9\-/_.#]*$/, 'Use letters, numbers and - / _ . # only'),
});
export type OrgSettingsInput = z.input<typeof orgSettingsSchema>;

export const categoryNameSchema = z.string().trim().min(1, 'Enter a name').max(60, 'Keep it under 60 characters');
