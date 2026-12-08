import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap, throwError, concatMap, toArray, from } from 'rxjs';
import {
  AnyRequest, Booking, ConditionCheck, NotificationType, Order, PaymentMethod, Rental, RequestKind
} from '../models/models';
import { BaseFirestoreService, BookingsApiService, OrdersApiService, ProductsApiService, RentalsApiService } from './api';
import { AvailabilityService } from './availability.service';
import { NotificationService } from './notification.service';
import { PaymentService } from './payment.service';
import { PricingService } from './pricing.service';
import { isExpiredAwaiting } from '../utils/status.utils';
import { nowIso } from '../utils/date.utils';

export type Draft =
  | { kind: 'order'; data: Omit<Order, 'id'> }
  | { kind: 'rental'; data: Omit<Rental, 'id'> }
  | { kind: 'booking'; data: Omit<Booking, 'id'> };
export interface Created { kind: RequestKind; req: AnyRequest; }

/** كل تغييرات الحالة: موافقة، رفض، دفع، تسليم، إرجاع، إلغاء، انتهاء المهلة. يرسل الإشعار المناسب مع كل تغيير. */
@Injectable({ providedIn: 'root' })
export class RequestFlowService {
  private orders = inject(OrdersApiService);
  private rentals = inject(RentalsApiService);
  private bookings = inject(BookingsApiService);
  private products = inject(ProductsApiService);
  private availability = inject(AvailabilityService);
  private notifications = inject(NotificationService);
  private payments = inject(PaymentService);
  private pricing = inject(PricingService);

  apiOf(kind: RequestKind): BaseFirestoreService<any> {
    return kind === 'order' ? this.orders : kind === 'rental' ? this.rentals : this.bookings;
  }
  ownerId(kind: RequestKind, r: AnyRequest): string {
    return kind === 'booking' ? (r as Booking).providerId : (r as Order | Rental).companyId;
  }
  customerLink(kind: RequestKind, id: string) {
    return `/me/${kind === 'order' ? 'orders' : kind === 'rental' ? 'rentals' : 'bookings'}/${id}`;
  }
  ownerLink(kind: RequestKind) {
    return kind === 'order' ? '/company/orders' : kind === 'rental' ? '/company/rentals' : '/provider/bookings';
  }
  nameOf(kind: RequestKind, r: AnyRequest): string {
    if (kind === 'order') return (r as Order).items.map(i => i.name).join('، ').slice(0, 60);
    if (kind === 'rental') return (r as Rental).productName ?? '';
    return (r as Booking).serviceName ?? '';
  }

  private notifyCustomer(kind: RequestKind, r: AnyRequest, type: NotificationType) {
    return this.notifications.send((r as any).customerId, type, this.customerLink(kind, r.id), { name: this.nameOf(kind, r) });
  }
  private notifyOwner(kind: RequestKind, r: AnyRequest, type: NotificationType) {
    return this.notifications.send(this.ownerId(kind, r), type, this.ownerLink(kind), { name: this.nameOf(kind, r) });
  }

  /** إرسال الطلبات (بدون دفع): كل طلب بحالة Pending ويصل إشعار لكل مالك */
  submit(drafts: Draft[]): Observable<Created[]> {
    if (!drafts.length) return of([]);
    return forkJoin(drafts.map(d => (this.apiOf(d.kind).create(d.data as any) as Observable<AnyRequest>).pipe(
      switchMap(req => this.notifyOwner(d.kind, req, 'RequestReceived').pipe(map(() => ({ kind: d.kind, req } as Created))))
    )));
  }

  /** موافقة المالك: فحص التوفر مرة ثانية ثم بدء مهلة الدفع (افتراضيًا 24 ساعة) */
  approve(kind: RequestKind, req: AnyRequest, deadlineHours = 24): Observable<AnyRequest> {
    return this.availability.checkRequest(kind, req).pipe(
      switchMap(ok => {
        if (!ok) return throwError(() => new Error('NOT_AVAILABLE'));
        const paymentDeadline = new Date(Date.now() + deadlineHours * 3_600_000).toISOString();
        return this.apiOf(kind).update(req.id, { status: 'AwaitingPayment', paymentDeadline });
      }),
      switchMap((u: AnyRequest) => this.notifyCustomer(kind, u, 'RequestApproved').pipe(map(() => u)))
    );
  }

  reject(kind: RequestKind, req: AnyRequest, reason: string): Observable<AnyRequest> {
    return this.apiOf(kind).update(req.id, { status: 'Rejected', rejectReason: reason }).pipe(
      switchMap((u: AnyRequest) => this.notifyCustomer(kind, u, 'RequestRejected').pipe(map(() => u))));
  }

  cancel(kind: RequestKind, req: AnyRequest): Observable<AnyRequest> {
    if (req.status !== 'Pending' && req.status !== 'AwaitingPayment') return throwError(() => new Error('CANNOT_CANCEL'));
    return this.apiOf(kind).update(req.id, { status: 'Cancelled' }).pipe(
      switchMap((u: AnyRequest) => this.notifyOwner(kind, u, 'Cancelled').pipe(map(() => u))));
  }

  pay(kind: RequestKind, req: AnyRequest, method: PaymentMethod): Observable<AnyRequest> {
    return this.payments.pay(kind, req, method).pipe(
      switchMap(u => this.notifyOwner(kind, u, 'PaymentReceived').pipe(map(() => u))));
  }

  /** التسليم (شراء وتأجير). للتأجير يُحفظ فحص الحالة عند التسليم */
  deliver(kind: 'order' | 'rental', req: Order | Rental, check?: ConditionCheck): Observable<AnyRequest> {
    const changes: any = { status: 'Delivered' };
    if (kind === 'rental' && check) changes.conditionCheckOut = check;
    return this.apiOf(kind).update(req.id, changes).pipe(
      switchMap((u: AnyRequest) => this.notifyCustomer(kind, u, 'Delivered').pipe(map(() => u))));
  }

  requestEarlyReturn(r: Rental, requestedDate: string): Observable<Rental> {
    if (r.status !== 'Delivered') return throwError(() => new Error('NOT_DELIVERED'));
    return this.rentals.update(r.id, { status: 'EarlyReturnRequested', requestedReturnDate: requestedDate }).pipe(
      switchMap(u => this.notifyOwner('rental', u, 'EarlyReturnRequested').pipe(map(() => u))));
  }

  /** استلام المعدات: المورّد يوثّق الاستلام والفحص. طلب الإرجاع وحده لا يعني الاستلام. */
  receiveReturn(r: Rental, input: { actualDate: string; check: ConditionCheck; depositRefunded: number }): Observable<Rental> {
    return this.products.getById(r.productId).pipe(
      switchMap(p => {
        const early = input.actualDate < r.endDate;
        const calc = early ? this.pricing.calculateEarlyReturn(p, r, input.actualDate) : null;
        return this.rentals.update(r.id, {
          status: 'Returned',
          actualReturnDate: input.actualDate,
          conditionCheckIn: input.check,
          depositRefunded: Math.min(Math.max(0, input.depositRefunded), r.deposit),
          ...(calc ? { earlyReturnFee: calc.fee, refundAmount: calc.refund } : {})
        });
      }),
      switchMap(u => this.notifyCustomer('rental', u, 'Returned').pipe(map(() => u))));
  }

  complete(kind: RequestKind, req: AnyRequest): Observable<AnyRequest> {
    return this.apiOf(kind).update(req.id, { status: 'Completed' }).pipe(
      switchMap((u: AnyRequest) => this.notifyCustomer(kind, u, 'Completed').pipe(map(() => u))));
  }

  /** الإلغاء الكسول: عند تحميل أي قائمة، كل AwaitingPayment منتهي المهلة يُحدَّث إلى Expired */
  expireStale<T extends AnyRequest>(kind: RequestKind, list: T[]): Observable<T[]> {
    const stale = list.filter(x => isExpiredAwaiting(x));
    if (!stale.length) return of(list);
    return from(stale).pipe(
      concatMap(s => (this.apiOf(kind).update(s.id, { status: 'Expired' }) as Observable<T>).pipe(
        switchMap(u => forkJoin([this.notifyCustomer(kind, u, 'Expired'), this.notifyOwner(kind, u, 'Expired')]).pipe(map(() => u))))),
      toArray(),
      map(updated => list.map(x => updated.find(u => u.id === x.id) ?? x))
    );
  }

  /** تحميل قائمة طلبات مع معالجة الانتهاء الكسول */
  load<T extends AnyRequest>(kind: RequestKind, filters?: Record<string, string>): Observable<T[]> {
    return (this.apiOf(kind).getAll(filters) as Observable<T[]>).pipe(
      switchMap(list => this.expireStale<T>(kind, list)),
      map(list => [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
    );
  }

  nowIso = nowIso;
}
