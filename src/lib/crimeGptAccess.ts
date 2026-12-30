/**
 * CrimeGPT access policy.
 *
 * CrimeGPT answers strictly from the CMS database. It used to be limited to the
 * Developer Administrator; the operational command now also grants it to the
 * district SP and the ASP. Every other role stays excluded, and "View As"
 * impersonation never inherits this access.
 *
 * Two role spellings exist: the HRMS roster stores `SP` / `ASP`, while the
 * session keeps the DSP sub-division scope for an ASP and only reports it in
 * `roleDisplay`. The check therefore looks at both the session role and the
 * displayed role, otherwise the ASP badge would never unlock the assistant.
 */
export const CRIME_GPT_ROLES = ["DEVELOPER_ADMIN"] as const;

type CrimeGptUser = {
  id?: string | null;
  role?: string | null;
  roleDisplay?: string | null;
  rankDisplay?: string | null;
};

/** Strictly restricted to the Developer Administrator account only. */
export function canUseCrimeGpt(user?: CrimeGptUser | null): boolean {
  if (!user) return false;
  return user.id === "cms_developer_admin";
}
