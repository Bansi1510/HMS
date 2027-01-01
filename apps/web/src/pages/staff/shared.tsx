export { Bar, cap, today, useHostelPick } from '../mess/shared';

export const DESIGNATIONS = [
  'warden',
  'cook',
  'security',
  'cleaner',
  'accountant',
  'maintenance',
  'other',
] as const;
export const STAFF_STATUS = ['active', 'inactive', 'left'] as const;
export const ATT_STATUS = [
  { value: 'present', label: 'Present' },
  { value: 'half_day', label: 'Half day' },
  { value: 'leave', label: 'Paid leave' },
  { value: 'absent', label: 'Absent' },
] as const;
export const statusTone = (s: string) =>
  (
    ({
      active: 'success',
      inactive: 'muted',
      left: 'danger',
      present: 'success',
      half_day: 'warning',
      leave: 'info',
      absent: 'danger',
      draft: 'muted',
      approved: 'info',
      paid: 'success',
      cancelled: 'muted',
      reversed: 'danger',
    }) as Record<string, any>
  )[s] || 'muted';
export const thisMonth = () => new Date().toISOString().slice(0, 7);
export const prevMonth = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
};
export const label = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
