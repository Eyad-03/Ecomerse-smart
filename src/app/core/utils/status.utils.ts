import { RequestStatus } from '../models/models';

/**
 * قرار مؤقت (نقطة غير محسومة في الدليل: هل Pending يحجز الكمية؟).
 * الكود في الدليل يُدرج Pending ضمن الحالات النشطة، فنتبعه هنا.
 * لتغييره ليحجز AwaitingPayment وما بعده فقط اجعل القيمة false.
 */
export const PENDING_RESERVES = true;

export const ACTIVE_STATUSES: RequestStatus[] = [
  ...(PENDING_RESERVES ? (['Pending'] as RequestStatus[]) : []),
  'AwaitingPayment', 'Confirmed', 'Delivered', 'EarlyReturnRequested'
];

export function isActive(x: { status: RequestStatus; paymentDeadline?: string }): boolean {
  if (!ACTIVE_STATUSES.includes(x.status)) return false;
  if (x.status === 'AwaitingPayment' && x.paymentDeadline && x.paymentDeadline < new Date().toISOString()) return false;
  return true;
}

export function isExpiredAwaiting(x: { status: RequestStatus; paymentDeadline?: string }): boolean {
  return x.status === 'AwaitingPayment' && !!x.paymentDeadline && x.paymentDeadline < new Date().toISOString();
}

export const FINAL_STATUSES: RequestStatus[] = ['Completed', 'Rejected', 'Expired', 'Cancelled'];

/** المراحل المعروضة في StatusTimeline حسب النوع */
export const FLOW_BY_KIND: Record<'order' | 'rental' | 'booking', RequestStatus[]> = {
  order: ['Pending', 'AwaitingPayment', 'Confirmed', 'Delivered', 'Completed'],
  rental: ['Pending', 'AwaitingPayment', 'Confirmed', 'Delivered', 'Returned', 'Completed'],
  booking: ['Pending', 'AwaitingPayment', 'Confirmed', 'Completed']
};
