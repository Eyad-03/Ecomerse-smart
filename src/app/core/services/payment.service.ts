import { Injectable, inject } from '@angular/core';
import { Observable, delay, forkJoin, map, of, switchMap, throwError } from 'rxjs';
import { Booking, Order, PaymentMethod, Rental, RequestKind, AnyRequest } from '../models/models';
import { BookingsApiService, OrdersApiService, ProductsApiService, RentalsApiService } from './api';
import { nowIso } from '../utils/date.utils';
import { isExpiredAwaiting } from '../utils/status.utils';

/** الدفع الوهمي: تأخير بسيط ثم نجاح، وتحديث paidAt و soldQuantity. لا يوجد دفع حقيقي. */
@Injectable({ providedIn: 'root' })
export class PaymentService {
  private orders = inject(OrdersApiService);
  private rentals = inject(RentalsApiService);
  private bookings = inject(BookingsApiService);
  private products = inject(ProductsApiService);

  pay(kind: RequestKind, req: AnyRequest, method: PaymentMethod): Observable<AnyRequest> {
    if (req.status !== 'AwaitingPayment') return throwError(() => new Error('NOT_AWAITING_PAYMENT'));
    if (isExpiredAwaiting(req)) return throwError(() => new Error('PAYMENT_EXPIRED'));
    const changes = { status: 'Confirmed' as const, paidAt: nowIso(), paymentMethod: method };
    return of(null).pipe(
      delay(1200),
      switchMap(() => {
        if (kind === 'order') {
          const o = req as Order;
          return this.orders.update(o.id, changes).pipe(
            switchMap(updated => forkJoin(o.items.map(i => this.products.incrementField(i.productId, 'soldQuantity', i.quantity))).pipe(
              map(() => updated as AnyRequest))));
        }
        if (kind === 'rental') return this.rentals.update((req as Rental).id, changes) as Observable<AnyRequest>;
        return this.bookings.update((req as Booking).id, changes) as Observable<AnyRequest>;
      })
    );
  }
}
