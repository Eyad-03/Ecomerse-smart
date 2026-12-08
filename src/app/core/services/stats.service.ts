import { Injectable } from '@angular/core';
import { AnyRequest, Booking, Order, Rental, Review } from '../models/models';
import { round2 } from './pricing.service';

export interface QualityScore { score: number; avgRating: number; completedRate: number; rejectRate: number; total: number; }

@Injectable({ providedIn: 'root' })
export class StatsService {
  /** إيراد الطلب: التأمين منفصل عن إيراد التأجير */
  revenueOf(x: AnyRequest): number {
    if ('deposit' in x && 'rentalCost' in x) return (x as Rental).rentalCost + (x as Rental).deliveryFee;
    return (x as Order | Booking).totalCost;
  }
  isRevenue(x: AnyRequest): boolean {
    return ['Confirmed', 'Delivered', 'EarlyReturnRequested', 'Returned', 'Completed'].includes(x.status);
  }
  revenueNet(x: AnyRequest): number {
    // للتأجير المبكر: نخصم الاسترداد
    return round2(this.revenueOf(x) - ((x as Rental).refundAmount ?? 0));
  }

  byMonth(list: AnyRequest[], valueFn: (x: AnyRequest) => number = x => this.revenueNet(x)): { label: string; value: number }[] {
    const m = new Map<string, number>();
    list.filter(x => this.isRevenue(x)).forEach(x => {
      const k = x.createdAt.slice(0, 7);
      m.set(k, round2((m.get(k) ?? 0) + valueFn(x)));
    });
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([label, value]) => ({ label, value }));
  }

  countBy<T>(list: T[], key: (x: T) => string): { label: string; value: number }[] {
    const m = new Map<string, number>();
    list.forEach(x => m.set(key(x), (m.get(key(x)) ?? 0) + 1));
    return [...m.entries()].map(([label, value]) => ({ label, value }));
  }

  /** درجة جودة المورّد: مزيج من متوسط التقييم (50%) ونسبة الطلبات المكتملة (30%) ونسبة عدم الرفض (20%) */
  quality(requests: AnyRequest[], reviews: Review[]): QualityScore {
    const decided = requests.filter(r => !['Pending', 'AwaitingPayment'].includes(r.status));
    const total = requests.length;
    const completed = requests.filter(r => r.status === 'Completed').length;
    const rejected = requests.filter(r => r.status === 'Rejected').length;
    const avgRating = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
    const completedRate = decided.length ? completed / decided.length : 0;
    const rejectRate = decided.length ? rejected / decided.length : 0;
    const ratingPart = reviews.length ? avgRating / 5 : 0.6;
    const score = Math.round((0.5 * ratingPart + 0.3 * completedRate + 0.2 * (1 - rejectRate)) * 100);
    return { score: decided.length || reviews.length ? score : 0, avgRating: Math.round(avgRating * 10) / 10, completedRate, rejectRate, total };
  }
}
