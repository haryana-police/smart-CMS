export type AccountAuthSource = 'HRMS' | 'TEST' | 'MANUAL' | 'LEGACY';

export interface AccountIdentityLike {
  id?: string | null;
  pno?: string | null;
  fullName?: string | null;
  authSource?: string | null;
  status?: string | null;
  district?: string | null;
  stationName?: string | null;
  policeStation?: string | null;
  unit?: { district?: string | null; name?: string | null } | null;
}

/**
 * Test District accounts are deliberately kept in the login picker and are
 * exempt from the HRMS-only login policy. Identify them by district, unit or
 * the documented TEST-* UPC prefix so test accounts survive HRMS cleanup.
 */
export function isTestAccountIdentity(account?: AccountIdentityLike | null): boolean {
  if (!account) return false;
  const district = String(account.district ?? account.unit?.district ?? '').trim().toLowerCase();
  const unitName = String(
    account.stationName ?? account.policeStation ?? account.unit?.name ?? '',
  ).trim().toLowerCase();
  const pno = String(account.pno ?? '').trim().toUpperCase();
  const id = String(account.id ?? '').trim().toLowerCase();
  const fullName = String(account.fullName ?? '').trim().toLowerCase();
  return (
    district === 'test district' ||
    pno.startsWith('TEST-') ||
    id.startsWith('usr_test') ||
    fullName.startsWith('test ') ||
    unitName.includes('(test)') ||
    /^test (police|cyber|district|district hq)/.test(unitName)
  );
}

/**
 * Only active HRMS-synced officer accounts and the explicitly preserved test
 * accounts may establish a CMS login or appear in an officer picker. The
 * Developer Administrator is a separate, static identity and never enters the
 * User table. Legacy/manual officer rows remain for audit history but are not
 * login-eligible.
 */
export function isLoginEligibleAccount(account?: AccountIdentityLike | null): boolean {
  if (!account) return false;
  if (account.status && account.status !== 'ACTIVE') return false;
  if (isTestAccountIdentity(account)) return true;
  return account.authSource === 'HRMS' || account.authSource === 'TEST';
}
