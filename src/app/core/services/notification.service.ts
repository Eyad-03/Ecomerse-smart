import { Injectable, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Observable, catchError, firstValueFrom, map, of, switchMap } from 'rxjs';
import { AppNotification, NotificationType } from '../models/models';
import { NotificationsApiService, RentalsApiService, EventsApiService, OrdersApiService } from './api';
import { AuthService } from './auth.service';
import { nowIso, todayStr, addDays } from '../utils/date.utils';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private api = inject(NotificationsApiService);
  private auth = inject(AuthService);
  private rentalsApi = inject(RentalsApiService);
  private ordersApi = inject(OrdersApiService);
  private eventsApi = inject(EventsApiService);

  private user$ = toObservable(this.auth.currentUser);
  /** استماع لحظي (بدون Polling) لإشعارات المستخدم */
  readonly list = toSignal(
    this.user$.pipe(
      switchMap(u => (u ? this.api.watch({ userId: u.id }).pipe(catchError(() => of([] as AppNotification[]))) : of([] as AppNotification[]))),
      map(l => [...l].sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
    ),
    { initialValue: [] as AppNotification[] }
  );
  readonly unread = computed(() => this.list().filter(n => !n.read).length);

  /** العنوان والنص مفاتيح ترجمة تُترجم عند العرض حسب لغة المستخدم الحالية */
  send(userId: string, type: NotificationType, link: string, params?: Record<string, string>, refKey?: string): Observable<AppNotification | null> {
    const n: Omit<AppNotification, 'id'> = {
      userId, type, link, read: false, createdAt: nowIso(),
      title: `notifications.${type}.title`, body: `notifications.${type}.body`,
      ...(params ? { params } : {}), ...(refKey ? { refKey } : {})
    };
    return this.api.create(n).pipe(catchError(() => of(null)));
  }

  markRead(n: AppNotification) { return firstValueFrom(this.api.update(n.id, { read: true })); }
  async markAllRead() {
    await Promise.all(this.list().filter(n => !n.read).map(n => this.markRead(n)));
  }

  /** التذكيرات تُنشأ عند دخول المستخدم إذا لم تكن موجودة (منع التكرار عبر refKey) */
  async ensureReminders() {
    const u = this.auth.currentUser();
    if (!u) return;
    const existing = new Set((await firstValueFrom(this.api.getAll({ userId: u.id }))).map(n => n.refKey).filter(Boolean));
    const today = todayStr(), soon = addDays(today, 2);
    const todo: Promise<unknown>[] = [];
    const push = (type: NotificationType, link: string, key: string, params: Record<string, string>) => {
      if (existing.has(key)) return;
      existing.add(key);
      todo.push(firstValueFrom(this.send(u.id, type, link, params, key)));
    };
    if (u.role === 'Customer') {
      const rentals = await firstValueFrom(this.rentalsApi.getAll({ customerId: u.id }));
      rentals.filter(r => r.status === 'Delivered' && r.endDate >= today && r.endDate <= soon)
        .forEach(r => push('ReturnDue', `/me/rentals/${r.id}`, `ReturnDue:${r.id}:${r.endDate}`, { name: r.productName ?? '', date: r.endDate }));
      const events = await firstValueFrom(this.eventsApi.getAll({ customerId: u.id }));
      events.filter(e => e.date >= today && e.date <= addDays(today, 3))
        .forEach(e => push('EventReminder', `/events/${e.id}`, `EventReminder:${e.id}:${e.date}`, { name: e.name, date: e.date }));
    } else if (u.role === 'Company') {
      const rentals = await firstValueFrom(this.rentalsApi.getAll({ companyId: u.id }));
      rentals.filter(r => r.status === 'Confirmed' && r.startDate >= today && r.startDate <= soon)
        .forEach(r => push('DeliveryDue', '/company/rentals', `DeliveryDue:${r.id}:${r.startDate}`, { name: r.productName ?? '', date: r.startDate }));
      const orders = await firstValueFrom(this.ordersApi.getAll({ companyId: u.id }));
      orders.filter(o => o.status === 'Confirmed')
        .forEach(o => push('DeliveryDue', '/company/orders', `DeliveryDue:${o.id}`, { name: '#' + o.id.slice(0, 6), date: today }));
    }
    await Promise.all(todo);
  }
}
