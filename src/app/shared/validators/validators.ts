import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { timeToMinutes } from '../../core/utils/date.utils';
import { todayStr } from '../../core/utils/date.utils';

export const futureDateValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null =>
  c.value && c.value < todayStr() ? { pastDate: true } : null;

/** النهاية بعد البداية أو تساويها */
export function dateRangeValidator(startKey: string, endKey: string): ValidatorFn {
  return g => {
    const s = g.get(startKey)?.value, e = g.get(endKey)?.value;
    return s && e && e < s ? { dateRange: true } : null;
  };
}
export function withinRangeValidator(from?: string, to?: string): ValidatorFn {
  return c => {
    if (!c.value) return null;
    if (from && c.value < from) return { beforeAvailable: true };
    if (to && c.value > to) return { afterAvailable: true };
    return null;
  };
}
/** الوقت: النهاية بعد البداية */
export function timeRangeValidator(startKey: string, endKey: string): ValidatorFn {
  return g => {
    const s = g.get(startKey)?.value, e = g.get(endKey)?.value;
    return s && e && timeToMinutes(e) <= timeToMinutes(s) ? { timeRange: true } : null;
  };
}
/** الهاتف الأردني ^07[789]\d{7}$ */
export const jordanPhoneValidator: ValidatorFn = c =>
  !c.value || /^07[789]\d{7}$/.test(String(c.value)) ? null : { jordanPhone: true };

/** الكمية عدد صحيح أكبر من صفر ولا تتجاوز المتاح */
export function maxQuantityValidator(available: () => number): ValidatorFn {
  return c => {
    const v = Number(c.value);
    if (!Number.isInteger(v) || v < 1) return { quantity: true };
    return v > available() ? { maxQuantity: { max: available() } } : null;
  };
}
/** السعر الأسبوعي أقل من 7 × اليومي */
export const weeklyPriceValidator: ValidatorFn = g => {
  const d = Number(g.get('dailyPrice')?.value), w = Number(g.get('weeklyPrice')?.value);
  return d > 0 && w > 0 && w >= 7 * d ? { weeklyPrice: true } : null;
};
export const positiveValidator: ValidatorFn = c => (Number(c.value) > 0 ? null : { positive: true });
