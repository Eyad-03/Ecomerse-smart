import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map } from 'rxjs';
import { Booking, EventPlan, EventRequirement, Order, Rental, RequestKind, User } from '../models/models';
import { BookingsApiService, EventsApiService, OrdersApiService, RentalsApiService } from './api';
import { uid } from '../utils/date.utils';
import { round2 } from './pricing.service';

export interface EventRequests { orders: Order[]; rentals: Rental[]; bookings: Booking[]; }
export interface BudgetLine { kind: RequestKind; id: string; label: string; amount: number; status: string; categoryId?: string; }
export interface BudgetSummary { planned: number; spent: number; remaining: number; percent: number; lines: BudgetLine[]; }

const DEAD = ['Rejected', 'Expired', 'Cancelled'];

@Injectable({ providedIn: 'root' })
export class EventPlanningService {
  private eventsApi = inject(EventsApiService);
  private orders = inject(OrdersApiService);
  private rentals = inject(RentalsApiService);
  private bookings = inject(BookingsApiService);

  /** فعاليات المستخدم: التي أنشأها + التي دُعي إليها بإيميله. (فلتر المساواة لا يطابق عناصر المصفوفة، فنفلتر داخل Angular) */
  eventsForUser(u: User): Observable<EventPlan[]> {
    return this.eventsApi.getAll().pipe(
      map(list => list.filter(e => e.customerId === u.id || e.team?.some(t => t.email.toLowerCase() === u.email.toLowerCase()))
        .sort((a, b) => a.date.localeCompare(b.date)))
    );
  }
  canEdit(e: EventPlan, u: User | null): boolean {
    if (!u) return false;
    return e.customerId === u.id || !!e.team?.some(t => t.email.toLowerCase() === u.email.toLowerCase() && t.role === 'Editor');
  }

  loadRequests(eventId: string): Observable<EventRequests> {
    return forkJoin({
      orders: this.orders.getAll({ eventId }),
      rentals: this.rentals.getAll({ eventId }),
      bookings: this.bookings.getAll({ eventId })
    });
  }

  newRequirement(title: string, categoryId: string, quantity: number): EventRequirement {
    return { id: uid('r'), title, categoryId, quantity, status: 'Needed' };
  }

  /** الميزانية المصروفة = مجموع الطلبات المرتبطة بالفعالية غير المرفوضة/المنتهية/الملغاة، بدون التأمين المسترد */
  budget(e: EventPlan, r: EventRequests): BudgetSummary {
    const lines: BudgetLine[] = [
      ...r.orders.map(o => ({ kind: 'order' as const, id: o.id, label: o.items.map(i => i.name).join('، '), amount: o.totalCost, status: o.status })),
      ...r.rentals.map(x => ({ kind: 'rental' as const, id: x.id, label: x.productName ?? '', amount: x.totalCost - x.deposit, status: x.status })),
      ...r.bookings.map(b => ({ kind: 'booking' as const, id: b.id, label: b.serviceName ?? '', amount: b.totalCost, status: b.status }))
    ].filter(l => !DEAD.includes(l.status));
    const spent = round2(lines.reduce((s, l) => s + l.amount, 0));
    return {
      planned: e.budget, spent, remaining: round2(e.budget - spent),
      percent: e.budget > 0 ? Math.min(999, Math.round(spent / e.budget * 100)) : 0, lines
    };
  }

  /** يربط طلبًا (أنشأه العميل) باحتياج في الفعالية */
  linkRequirement(e: EventPlan, reqId: string, kind: RequestKind, id: string): Partial<EventPlan> {
    return { requirements: e.requirements.map(r => r.id === reqId ? { ...r, status: 'Linked', linkedType: kind, linkedId: id } : r) };
  }

  /** تقرير ما بعد الفعالية: المخطط مقابل الفعلي */
  report(e: EventPlan, r: EventRequests) {
    const b = this.budget(e, r);
    const vendors = new Map<string, { id: string; amount: number; count: number }>();
    r.orders.forEach(o => this.addVendor(vendors, o.companyId, o.totalCost, o.status));
    r.rentals.forEach(x => this.addVendor(vendors, x.companyId, x.totalCost - x.deposit, x.status));
    r.bookings.forEach(x => this.addVendor(vendors, x.providerId, x.totalCost, x.status));
    const done = e.requirements.filter(x => x.status === 'Done' || x.status === 'Linked').length;
    return {
      ...b,
      variance: round2(b.planned - b.spent),
      vendors: [...vendors.values()],
      requirementsDone: done, requirementsTotal: e.requirements.length,
      tasksDone: e.tasks.filter(t => t.done).length, tasksTotal: e.tasks.length
    };
  }
  private addVendor(m: Map<string, { id: string; amount: number; count: number }>, id: string, amount: number, status: string) {
    if (DEAD.includes(status)) return;
    const cur = m.get(id) ?? { id, amount: 0, count: 0 };
    cur.amount = round2(cur.amount + amount); cur.count++;
    m.set(id, cur);
  }
}
