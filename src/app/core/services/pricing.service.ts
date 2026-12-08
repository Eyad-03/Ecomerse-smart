import { Injectable } from '@angular/core';
import { Product, ServiceItem } from '../models/models';
import { inclusiveDays, timeToMinutes } from '../utils/date.utils';

export interface RentalCost { days: number; rentalCost: number; deposit: number; deliveryFee: number; total: number; }
export interface EarlyReturnResult { original: number; actual: number; unused: number; fee: number; refund: number; }
export interface BookingCost { unit: number; units: number; total: number; label: 'hours' | 'booking' | 'guests'; }

@Injectable({ providedIn: 'root' })
export class PricingService {
  /** الأيام شاملة اليومين. كل 7 أيام بالسعر الأسبوعي، والباقي بالسعر اليومي. الإجمالي = تأجير + تأمين + توصيل */
  calculateRentalCost(p: Product, start: string, end: string, qty: number): RentalCost {
    const days = Math.max(1, inclusiveDays(start, end));
    const weeks = Math.floor(days / 7), rest = days % 7;
    const daily = p.dailyPrice ?? 0;
    const weekly = p.weeklyPrice ?? daily * 7;
    const rentalCost = round2((weeks * weekly + rest * daily) * qty);
    const deposit = round2((p.deposit ?? 0) * qty);
    const deliveryFee = p.deliveryFee ?? 0;
    return { days, rentalCost, deposit, deliveryFee, total: round2(rentalCost + deposit + deliveryFee) };
  }

  /**
   * الإرجاع المبكر: إعادة حساب على الأيام الفعلية (يوم واحد على الأقل).
   * الرسم = earlyReturnFeePercent من قيمة الأيام غير المستخدمة. الاسترداد لا يكون سالبًا.
   * تعديل على مثال الدليل: التكلفة الفعلية لا تتجاوز الأصلية (حالة 6 أيام يومي > أسبوعي).
   */
  calculateEarlyReturn(p: Product, r: { startDate: string; endDate: string; quantity: number }, actualDate: string): EarlyReturnResult {
    const original = this.calculateRentalCost(p, r.startDate, r.endDate, r.quantity).rentalCost;
    let end = actualDate < r.startDate ? r.startDate : actualDate;
    if (end > r.endDate) end = r.endDate;
    const actual = Math.min(original, this.calculateRentalCost(p, r.startDate, end, r.quantity).rentalCost);
    const unused = round2(original - actual);
    const fee = round2(unused * ((p.earlyReturnFeePercent ?? 0) / 100));
    return { original, actual, unused, fee, refund: Math.max(0, round2(unused - fee)) };
  }

  /** تكلفة الحجز حسب pricingModel */
  calculateBooking(s: ServiceItem, i: { start: string; end: string; guests: number; tierName?: string }): BookingCost {
    if (s.pricingModel === 'perHour') {
      const hours = Math.max(0, (timeToMinutes(i.end) - timeToMinutes(i.start)) / 60);
      return { unit: s.basePrice, units: hours, total: round2(s.basePrice * hours), label: 'hours' };
    }
    if (s.pricingModel === 'perPerson') {
      const menu = s.menu?.find(m => m.name === i.tierName);
      const unit = menu?.pricePerPerson ?? s.basePrice;
      const guests = Math.max(i.guests, s.minOrder ?? 0);
      return { unit, units: guests, total: round2(unit * guests), label: 'guests' };
    }
    const tier = s.tiers?.find(t => t.name === i.tierName);
    const unit = tier?.price ?? s.basePrice;
    return { unit, units: 1, total: round2(unit), label: 'booking' };
  }
}

export function round2(n: number): number { return Math.round((n + Number.EPSILON) * 100) / 100; }
