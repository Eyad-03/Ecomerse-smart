import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import { AnyRequest, Booking, Order, Product, Rental, RequestKind, ServiceItem } from '../models/models';
import { isActive } from '../utils/status.utils';
import { todayStr, timeToMinutes, minutesToTime, weekday } from '../utils/date.utils';
import { OrdersApiService, ProductsApiService, RentalsApiService, BookingsApiService, ServicesApiService } from './api';

export interface SplitPart { product: Product; quantity: number; }

/**
 * التوفر للبيع والتأجير والحجز. الحسابات هنا فقط ولا تتكرر داخل الصفحات.
 * ملاحظة: نحسب الذروة اليومية (أقصى كمية متزامنة) وليس مجموع كل ما يتقاطع مع الفترة،
 * وهي مراجعة لمثال الدليل الذي يجمع التأجيرات المتقاطعة حتى لو لم تتزامن.
 */
@Injectable({ providedIn: 'root' })
export class AvailabilityService {
  private productsApi = inject(ProductsApiService);
  private rentalsApi = inject(RentalsApiService);
  private ordersApi = inject(OrdersApiService);
  private bookingsApi = inject(BookingsApiService);
  private servicesApi = inject(ServicesApiService);

  /** أقصى كمية مؤجرة في أي يوم داخل [from, to] */
  private maxConcurrent(rentals: Rental[], productId: string, from: string, to: string): number {
    const rs = rentals.filter(r => r.productId === productId && isActive(r) && r.startDate <= to && from <= r.endDate);
    const points = new Set<string>([from]);
    rs.forEach(r => { if (r.startDate >= from && r.startDate <= to) points.add(r.startDate); });
    let max = 0;
    points.forEach(t => {
      const sum = rs.filter(r => r.startDate <= t && t <= r.endDate).reduce((s, r) => s + r.quantity, 0);
      max = Math.max(max, sum);
    });
    return max;
  }

  /** كمية الشراء النشطة غير المدفوعة: تحجز من اليوم وإلى الأبد */
  pendingSaleQty(p: Product, orders: Order[]): number {
    return orders
      .filter(o => isActive(o) && !o.paidAt)
      .flatMap(o => o.items)
      .filter(i => i.productId === p.id)
      .reduce((s, i) => s + i.quantity, 0);
  }

  /** المتاح لفترة تأجير معيّنة */
  getAvailableForPeriod(p: Product, rentals: Rental[], orders: Order[], start: string, end: string): number {
    return p.totalQuantity - p.soldQuantity - this.pendingSaleQty(p, orders)
      - this.maxConcurrent(rentals, p.id, start, end);
  }

  /** المتاح للبيع = الأقل في أي يوم من اليوم فصاعدًا */
  getAvailableForSale(p: Product, rentals: Rental[], orders: Order[]): number {
    return p.totalQuantity - p.soldQuantity - this.pendingSaleQty(p, orders)
      - this.maxConcurrent(rentals, p.id, todayStr(), '9999-12-31');
  }

  /** جلب سياق التوفر لمنتج (المنتج + تأجيراته + طلبات شركته) */
  loadProductContext(productId: string): Observable<{ product: Product; rentals: Rental[]; orders: Order[] }> {
    return this.productsApi.getById(productId).pipe(
      switchMap(product => forkJoin({
        product: of(product),
        rentals: this.rentalsApi.getAll({ productId }),
        orders: this.ordersApi.getAll({ companyId: product.companyId })
      }))
    );
  }

  /** منتجات الكمية الموزعة على شركات: تقسيم طلب كمية على عدة شركات بحسب المتاح والسعر الأقل */
  suggestSplit(requested: number, options: { product: Product; available: number; unitPrice: number }[]): { parts: SplitPart[]; missing: number } {
    let left = requested;
    const parts: SplitPart[] = [];
    for (const o of [...options].sort((a, b) => a.unitPrice - b.unitPrice)) {
      if (left <= 0) break;
      const q = Math.min(left, Math.max(0, o.available));
      if (q > 0) { parts.push({ product: o.product, quantity: q }); left -= q; }
    }
    return { parts, missing: Math.max(0, left) };
  }

  // ===== الحجوزات =====
  isWithinWorkingHours(s: ServiceItem, date: string, start: string, end: string): boolean {
    return s.workingDays.includes(weekday(date))
      && timeToMinutes(start) >= timeToMinutes(s.openTime)
      && timeToMinutes(end) <= timeToMinutes(s.closeTime)
      && timeToMinutes(start) < timeToMinutes(end);
  }

  /** حجزان يتداخلان إذا كانا في نفس التاريخ و start1 < end2 && start2 < end1. يُقبل إذا كانت الذروة أقل من capacity */
  isSlotAvailable(s: ServiceItem, bookings: Booking[], date: string, start: string, end: string, excludeId?: string): boolean {
    return this.peakBookings(s, bookings, date, start, end, excludeId) < s.capacity;
  }

  private peakBookings(s: ServiceItem, bookings: Booking[], date: string, start: string, end: string, excludeId?: string): number {
    const rel = bookings.filter(b => b.serviceId === s.id && b.date === date && b.id !== excludeId && isActive(b)
      && b.startTime < end && start < b.endTime);
    const points = [start, ...rel.map(b => b.startTime).filter(t => t > start && t < end)];
    return points.reduce((max, t) => Math.max(max, rel.filter(b => b.startTime <= t && t < b.endTime).length), 0);
  }

  /** الساعات الممتلئة في يوم (للتعتيم في TimeSlotPicker) */
  fullSlots(s: ServiceItem, bookings: Booking[], date: string): Set<string> {
    const full = new Set<string>();
    for (let m = timeToMinutes(s.openTime); m < timeToMinutes(s.closeTime); m += 60) {
      const a = minutesToTime(m), b = minutesToTime(Math.min(m + 60, 24 * 60 - 1));
      if (this.peakBookings(s, bookings, date, a, b) >= s.capacity) full.add(a);
    }
    return full;
  }

  /** فحص طلب موجود عند موافقة المالك (المرة الثانية من فحص التوفر) */
  checkRequest(kind: RequestKind, req: AnyRequest): Observable<boolean> {
    if (kind === 'rental') {
      const r = req as Rental;
      return this.loadProductContext(r.productId).pipe(map(({ product, rentals, orders }) =>
        this.getAvailableForPeriod(product, rentals.filter(x => x.id !== r.id), orders, r.startDate, r.endDate) >= r.quantity));
    }
    if (kind === 'order') {
      const o = req as Order;
      return forkJoin(o.items.map(i => this.loadProductContext(i.productId).pipe(map(({ product, rentals, orders }) =>
        this.getAvailableForSale(product, rentals, orders.filter(x => x.id !== o.id)) >= i.quantity)))).pipe(
        map(list => list.every(Boolean)));
    }
    const b = req as Booking;
    return forkJoin({ s: this.servicesApi.getById(b.serviceId), bs: this.bookingsApi.getAll({ serviceId: b.serviceId }) }).pipe(
      map(({ s, bs }) => this.isSlotAvailable(s, bs, b.date, b.startTime, b.endTime, b.id)));
  }
}
