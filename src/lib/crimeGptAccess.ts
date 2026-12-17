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
export const CRIME_GPT_ROLES = [
  "SUPER_ADMIN",
  // Session/command roles.
  "SP_DISTRICT",
  "ASP",
  "ASP_HQ",
  // HRMS-sourced database roles (the officer roster uses these spellings).
  "SP",
] as const;

type CrimeGptUser = {
  id?: string | null;
  role?: string | null;
  roleDisplay?: string | null;
  rankDisplay?: string | null;
};

export function canUseCrimeGpt(user?: CrimeGptUser | null): boolean {
  if (!user) return false;
  if (user.id === "cms_developer_admin") return true;
  const role = (value?: string | null) => (value || "").trim().toUpperCase();
  const roles = [role(user.role), role(user.roleDisplay), role(user.rankDisplay)];
  return roles.some(value => CRIME_GPT_ROLES.includes(value as (typeof CRIME_GPT_ROLES)[number]));
}
