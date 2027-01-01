export { Bar, cap, useHostelPick } from '../mess/shared';
export { label } from '../staff/shared';

export const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export const COMPLAINT_CATEGORIES = [
  'room',
  'mess',
  'cleanliness',
  'electrical',
  'plumbing',
  'security',
  'noise',
  'other',
] as const;
export const MAINT_CATEGORIES = [
  'electrical',
  'plumbing',
  'carpentry',
  'painting',
  'cleaning',
  'appliance',
  'other',
] as const;
export const COMPLAINT_STATUSES = [
  'open',
  'in_progress',
  'resolved',
  'closed',
  'cancelled',
] as const;
export const MAINT_STATUSES = [
  'requested',
  'approved',
  'in_progress',
  'completed',
  'rejected',
  'cancelled',
] as const;
export const tone = (s: string) =>
  (
    ({
      open: 'warning',
      in_progress: 'info',
      resolved: 'success',
      closed: 'muted',
      cancelled: 'muted',
      requested: 'warning',
      approved: 'info',
      completed: 'success',
      rejected: 'danger',
      low: 'muted',
      medium: 'info',
      high: 'warning',
      urgent: 'danger',
    }) as Record<string, any>
  )[s] || 'muted';
export const when = (v?: string | null) =>
  v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';
