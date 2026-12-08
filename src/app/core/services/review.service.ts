import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import { Review, User } from '../models/models';
import { BookingsApiService, OrdersApiService, ProductsApiService, RentalsApiService, ReviewsApiService, ServicesApiService } from './api';
import { nowIso } from '../utils/date.utils';

export interface ReviewSource { sourceType: Review['sourceType']; sourceId: string; }

@Injectable({ providedIn: 'root' })
export class ReviewService {
  private reviews = inject(ReviewsApiService);
  private orders = inject(OrdersApiService);
  private rentals = inject(RentalsApiService);
  private bookings = inject(BookingsApiService);
  private products = inject(ProductsApiService);
  private services = inject(ServicesApiService);

  /**
   * أحقية التقييم: طلب/تأجير/حجز Completed لنفس العنصر لم يُقيَّم بعد (يمنع التكرار عبر sourceId).
   * المرجع للنشاط التجاري: أي طلب مكتمل مع المالك. الباقات: لا يوجد مصدر محسوم في الدليل.
   */
  eligibleSource(customerId: string, targetType: Review['targetType'], targetId: string): Observable<ReviewSource | null> {
    if (targetType === 'package') return of(null);
    return forkJoin({
      orders: this.orders.getAll({ customerId }), rentals: this.rentals.getAll({ customerId }),
      bookings: this.bookings.getAll({ customerId }), mine: this.reviews.getAll({ customerId })
    }).pipe(map(({ orders, rentals, bookings, mine }) => {
      const sources: ReviewSource[] = [];
      const done = <T extends { status: string }>(l: T[]) => l.filter(x => x.status === 'Completed');
      if (targetType === 'product') {
        done(orders).filter(o => o.items.some(i => i.productId === targetId)).forEach(o => sources.push({ sourceType: 'order', sourceId: o.id }));
        done(rentals).filter(r => r.productId === targetId).forEach(r => sources.push({ sourceType: 'rental', sourceId: r.id }));
      } else if (targetType === 'service') {
        done(bookings).filter(b => b.serviceId === targetId).forEach(b => sources.push({ sourceType: 'booking', sourceId: b.id }));
      } else {
        done(orders).filter(o => o.companyId === targetId).forEach(o => sources.push({ sourceType: 'order', sourceId: o.id }));
        done(rentals).filter(r => r.companyId === targetId).forEach(r => sources.push({ sourceType: 'rental', sourceId: r.id }));
        done(bookings).filter(b => b.providerId === targetId).forEach(b => sources.push({ sourceType: 'booking', sourceId: b.id }));
      }
      return sources.find(s => !mine.some(m => m.sourceId === s.sourceId && m.targetId === targetId)) ?? null;
    }));
  }

  submit(user: User, targetType: Review['targetType'], targetId: string, source: ReviewSource, rating: number, comment: string): Observable<Review> {
    return this.reviews.create({
      customerId: user.id, customerName: user.fullName, targetType, targetId,
      sourceType: source.sourceType, sourceId: source.sourceId, rating, comment, createdAt: nowIso()
    }).pipe(switchMap(r => this.refreshAverage(targetType, targetId).pipe(map(() => r))));
  }

  /** بعد كل تقييم يُحدَّث ratingAvg و ratingCount في المنتج أو الخدمة */
  refreshAverage(targetType: Review['targetType'], targetId: string): Observable<unknown> {
    if (targetType !== 'product' && targetType !== 'service') return of(null);
    return this.reviews.getAll({ targetId }).pipe(switchMap(list => {
      const mine = list.filter(r => r.targetType === targetType);
      const avg = mine.length ? Math.round(mine.reduce((s, r) => s + r.rating, 0) / mine.length * 10) / 10 : 0;
      const changes = { ratingAvg: avg, ratingCount: mine.length };
      return targetType === 'product' ? this.products.update(targetId, changes) : this.services.update(targetId, changes);
    }));
  }

  average(list: Review[]): number {
    return list.length ? Math.round(list.reduce((s, r) => s + r.rating, 0) / list.length * 10) / 10 : 0;
  }
}
