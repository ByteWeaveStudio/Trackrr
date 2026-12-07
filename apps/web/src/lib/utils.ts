import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { MAX_ORGS_PER_USER } from '@trackrr/core'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Turn a Firebase error into a sentence fit for a form. */
export function friendlyError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? ''
  const map: Record<string, string> = {
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/invalid-email': 'That email address looks invalid.',
    'auth/email-already-in-use': 'An account with this email already exists. Try signing in.',
    'auth/weak-password': 'Use at least 8 characters for your password.',
    'auth/too-many-requests': 'Too many attempts. Wait a moment and try again.',
    'auth/popup-closed-by-user': 'Sign-in was cancelled.',
    'auth/network-request-failed': 'Network error. Check your connection.',
    'permission-denied': "You don't have access to this.",
    'resource-exhausted': 'Daily usage limit reached. Please try again later.',
    unavailable: "Can't reach the server. Check your connection.",
    'trackrr/org-limit': `You've reached the limit of ${MAX_ORGS_PER_USER} organizations per account.`,
  }
  return map[code] ?? 'Something went wrong. Please try again.'
}
