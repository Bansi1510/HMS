export { Bar, cap, today, useHostelPick } from '../mess/shared';
export { label } from '../staff/shared';
export { when } from '../complaints/shared';

export const ITEM_CATEGORIES = [
  'grocery',
  'cleaning',
  'stationery',
  'electrical',
  'plumbing',
  'linen',
  'kitchen',
  'other',
] as const;
export const ASSET_CATEGORIES = [
  'furniture',
  'electrical',
  'appliance',
  'kitchen',
  'bedding',
  'it',
  'safety',
  'other',
] as const;
export const ASSET_STATUSES = ['in_use', 'in_store', 'under_repair', 'disposed'] as const;
export const PO_STATUSES = ['draft', 'approved', 'received', 'cancelled'] as const;
export const invTone = (s: string) =>
  (
    ({
      in_use: 'success',
      in_store: 'info',
      under_repair: 'warning',
      disposed: 'muted',
      draft: 'muted',
      approved: 'info',
      received: 'success',
      cancelled: 'muted',
      in: 'success',
      out: 'warning',
      adjust: 'info',
      reversal: 'danger',
    }) as Record<string, any>
  )[s] || 'muted';
/** "12.500" -> "12.5" (stock quantities keep 3 decimals in the API). */
export const qty = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? String(Math.round(n * 1000) / 1000) : '';
};
