import type { UserRole } from '../types';

/** Full display label used in identity cards, drawers and access summaries. */
export function accountRoleLabel(role: UserRole | string | null | undefined): string {
  if (role === 'admin') return 'System administrator';
  if (role === 'doctor') return 'Doctor';
  if (role === 'staff') return 'Hospital staff';
  if (!role) return 'Hospital staff';
  return role.charAt(0).toUpperCase() + role.slice(1);
}

/** Compact label used in menus and chips. */
export function shortRoleLabel(role: UserRole | string | null | undefined): string {
  if (role === 'admin') return 'Administrator';
  if (role === 'doctor') return 'Doctor';
  if (role === 'staff') return 'Hospital staff';
  if (!role) return 'Staff';
  return role.charAt(0).toUpperCase() + role.slice(1);
}
