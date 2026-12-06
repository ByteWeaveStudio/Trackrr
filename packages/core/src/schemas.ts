import { z } from 'zod';
import { isValidCurrency } from './money.ts';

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
