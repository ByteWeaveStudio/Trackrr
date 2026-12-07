/**
 * Last-used org per user. localStorage is written synchronously, so a reload
 * right after switching still lands in the right org; users/{uid}.defaultOrgId
 * carries the preference across devices.
 */
const key = (uid: string) => `trackrr:lastOrg:${uid}`

export function getLastOrg(uid: string): string | null {
  try {
    return localStorage.getItem(key(uid))
  } catch {
    return null
  }
}

export function setLastOrg(uid: string, orgId: string): void {
  try {
    localStorage.setItem(key(uid), orgId)
  } catch {
    // storage unavailable (private mode); the Firestore preference still applies
  }
}
