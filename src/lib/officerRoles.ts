export function isRetiredDutyOfficerRole(role: string) {
  return role === 'DUTY_OFFICER' || role === 'SPECIAL_UNIT_DUTY_OFFICER';
}

export const INVESTIGATING_OFFICER_LABEL = 'Investigating Officer (IO)';

export function normalizeOfficerRole(role: string) {
  if (role === 'IO' || isRetiredDutyOfficerRole(role)) return 'ENQUIRY_OFFICER';
  if (role === 'MHC') return 'MHC_GD_INCHARGE';
  if (role === 'SP') return 'SP_DISTRICT';
  if (role === 'ASP') return 'DSP_SUBDIV';
  return role;
}

export function isMhcOrMmRole(role?: string) {
  return role === 'MHC_GD_INCHARGE' || role === 'MM';
}

export function isUnallottedDsp(user?: { role?: string; jurisdictionUnits?: string[] } | null): boolean {
  return user?.role === 'DSP_SUBDIV' && !(user.jurisdictionUnits && user.jurisdictionUnits.length > 0);
}

export function isSpOrUnallottedDsp(user?: { role?: string; rank?: string; jurisdictionUnits?: string[] } | null): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN' || user.role === 'SP_DISTRICT') return true;
  if (user.role === 'DSP_SUBDIV') {
    const rank = String(user.rank || '').toUpperCase().replace(/[^A-Z]+/g, '_');
    if (rank.startsWith('ASP') || rank.includes('ADDITIONAL_SP') || rank.includes('ADDL_SP')) return true;
    return isUnallottedDsp(user);
  }
  return false;
}

export function canRegisterComplaintRole(user?: { role?: string; rank?: string; jurisdictionUnits?: string[] } | null): boolean {
  if (!user) return false;
  return user.role === 'SHO' || user.role === 'DSP_SUBDIV' || isSpOrUnallottedDsp(user);
}

export function canCreateGdEntryRole(user?: { role?: string } | null): boolean {
  if (!user?.role) return false;
  return normalizeOfficerRole(user.role) === 'SHO';
}
