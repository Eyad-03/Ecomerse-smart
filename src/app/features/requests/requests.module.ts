import { Component, Injectable, NgModule, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable, catchError, firstValueFrom, forkJoin, of } from 'rxjs';
import { SharedModule } from '../../shared/shared.module';
import {
  ApproveDialogComponent, ConfirmDialogComponent, EarlyReturnDialogComponent
} from '../../shared/components/dialogs.components';
import { TableColumn } from '../../shared/components/data.components';
import { AuthService } from '../../core/services/auth.service';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { DirectoryService } from '../../core/services/directory.service';
import { LanguageService } from '../../core/services/language.service';
import { PricingService } from '../../core/services/pricing.service';
import { RequestFlowService } from '../../core/services/request-flow.service';
import { ReviewService, ReviewSource } from '../../core/services/review.service';
import { ToastService } from '../../core/services/toast.service';
import { EventsApiService, ProductsApiService, RentalsApiService, ServicesApiService } from '../../core/services/api';
import { AnyRequest, Booking, ConditionCheck, EventPlan, Order, Product, Rental, RequestKind, ServiceItem, User } from '../../core/models/models';
import { addDays, nowIso, todayStr } from '../../core/utils/date.utils';

export type RequestMode = 'customer' | 'owner' | 'admin';

/** نافذة فحص حالة المعدات عند التسليم (out) أو الاستلام (in) */
@Component({
  selector: 'app-condition-dialog', standalone: false,
  template: `
    <h2 mat-dialog-title>{{ (data.mode === 'out' ? 'rental.deliverTitle' : 'rental.receiveTitle') | translate }}</h2>
    <mat-dialog-content class="col">
      @if (data.mode === 'in') {
        <mat-form-field><mat-label>{{ 'rental.returnDate' | translate }}</mat-label><input matInput type="date" [min]="data.rental.startDate" [value]="date()" (input)="date.set($any($event.target).value)" /></mat-form-field>
        @if (early(); as c) { <div class="alert small">{{ 'rental.earlyApplied' | translate }}: {{ 'rental.expectedRefund' | translate }} <b>{{ c.refund | money }}</b> ({{ 'rental.earlyFee' | translate }} {{ c.fee | money }})</div> }
      }
      <app-condition-check [(value)]="check" [aiEnabled]="true" [aiBusy]="aiBusy()" (inspect)="inspect($event)" />
      @if (aiResult()) { <div class="alert success small">{{ 'ai.conditionResult' | translate }}: <b>{{ 'condition.' + aiResult()!.condition | translate }}</b> @if (aiResult()!.defects.length) { — {{ aiResult()!.defects.join('، ') }} }</div> }
      @if (aiError()) { <div class="field-error">{{ 'ai.error' | translate }}</div> }
      @if (data.mode === 'in') {
        <mat-form-field><mat-label>{{ 'rental.depositRefund' | translate }} (≤ {{ data.rental.deposit | money }})</mat-label>
          <input matInput type="number" min="0" [max]="data.rental.deposit" [value]="refund()" (input)="refund.set(+$any($event.target).value)" /></mat-form-field>
        @if (refund() > data.rental.deposit || refund() < 0) { <div class="field-error">{{ 'validation.depositRange' | translate }}</div> }
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button mat-button mat-dialog-close>{{ 'common.cancel' | translate }}</button>
      <button mat-flat-button color="primary" [disabled]="!valid()" (click)="ok()">{{ 'common.confirm' | translate }}</button></mat-dialog-actions>`
})
export class ConditionDialogComponent {
  data = inject<{ mode: 'out' | 'in'; rental: Rental; product?: Product }>(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<ConditionDialogComponent>);
  private pricing = inject(PricingService); private ai = inject(AiFeaturesService);
  check = signal<ConditionCheck>({ notes: '', images: [] });
  date = signal(this.data.rental.requestedReturnDate ?? (todayStr() < this.data.rental.endDate ? todayStr() : this.data.rental.endDate));
  refund = signal(this.data.rental.deposit);
  aiBusy = signal(false); aiError = signal(false); aiResult = signal<{ condition: string; defects: string[] } | null>(null);
  early = computed(() => this.data.mode === 'in' && this.data.product && this.date() < this.data.rental.endDate
    ? this.pricing.calculateEarlyReturn(this.data.product, this.data.rental, this.date()) : null);
  valid = computed(() => this.data.mode === 'out' || (!!this.date() && this.date() >= this.data.rental.startDate && this.refund() >= 0 && this.refund() <= this.data.rental.deposit));
  inspect(img: string) {
    this.aiBusy.set(true); this.aiError.set(false);
    this.ai.inspectCondition(img).subscribe({
      next: r => { this.aiResult.set(r); this.check.update(c => ({ ...c, notes: (c.notes ? c.notes + '\n' : '') + (r.defects.join('، ') || '') })); this.aiBusy.set(false); },
      error: () => { this.aiError.set(true); this.aiBusy.set(false); }
    });
  }
  ok() { this.ref.close({ check: this.check(), actualDate: this.date(), depositRefunded: this.refund() }); }
}

/** الإجراءات المشتركة على الطلبات (حوارات + تنفيذ + Toast) تستخدمها صفحة القائمة وصفحة التفاصيل */
@Injectable({ providedIn: 'root' })
export class RequestUiService {
  private dialog = inject(MatDialog); private flow = inject(RequestFlowService); private toast = inject(ToastService);
  private products = inject(ProductsApiService); private services = inject(ServicesApiService);

  private async run(obs: Observable<AnyRequest>, ok: string): Promise<AnyRequest | null> {
    try { const r = await firstValueFrom(obs); this.toast.success(ok); return r; }
    catch (e: any) {
      if (e?.message === 'NOT_AVAILABLE') this.toast.error('request.notAvailable');
      else if (e?.message === 'PAYMENT_EXPIRED') this.toast.error('payment.expired');
      else if (e?.message) this.toast.error('request.failed');
      return null;
    }
  }
  private confirm(title: string, message: string, danger = false) {
    return firstValueFrom(this.dialog.open(ConfirmDialogComponent, { data: { title, message, danger } }).afterClosed());
  }

  async approve(kind: RequestKind, req: AnyRequest) {
    let hours = 24;
    if (kind === 'booking') { try { hours = (await firstValueFrom(this.services.getById((req as Booking).serviceId))).paymentDeadlineHours || 24; } catch { /* افتراضي */ } }
    const r = await firstValueFrom(this.dialog.open(ApproveDialogComponent, { data: { mode: 'approve', defaultHours: hours } }).afterClosed());
    return r ? this.run(this.flow.approve(kind, req, r.hours), 'request.approved') : null;
  }
  async reject(kind: RequestKind, req: AnyRequest) {
    const r = await firstValueFrom(this.dialog.open(ApproveDialogComponent, { data: { mode: 'reject' } }).afterClosed());
    return r ? this.run(this.flow.reject(kind, req, r.reason), 'request.rejected') : null;
  }
  async cancel(kind: RequestKind, req: AnyRequest) {
    return (await this.confirm('request.cancelTitle', 'request.cancelMsg', true)) ? this.run(this.flow.cancel(kind, req), 'request.cancelled') : null;
  }
  async deliver(kind: 'order' | 'rental', req: Order | Rental) {
    if (kind === 'order') return (await this.confirm('request.deliverTitle', 'request.deliverMsg')) ? this.run(this.flow.deliver('order', req), 'request.delivered') : null;
    const r = await firstValueFrom(this.dialog.open(ConditionDialogComponent, { data: { mode: 'out', rental: req as Rental }, width: '520px' }).afterClosed());
    return r ? this.run(this.flow.deliver('rental', req, r.check), 'request.delivered') : null;
  }
  async receive(rental: Rental) {
    const product = await firstValueFrom(this.products.getById(rental.productId));
    const r = await firstValueFrom(this.dialog.open(ConditionDialogComponent, { data: { mode: 'in', rental, product }, width: '520px' }).afterClosed());
    return r ? this.run(this.flow.receiveReturn(rental, { actualDate: r.actualDate, check: r.check, depositRefunded: r.depositRefunded }), 'request.returned') as Promise<Rental | null> : null;
  }
  async earlyReturn(rental: Rental) {
    const product = await firstValueFrom(this.products.getById(rental.productId));
    const date = await firstValueFrom(this.dialog.open(EarlyReturnDialogComponent, { data: { rental, product } }).afterClosed());
    return date ? this.run(this.flow.requestEarlyReturn(rental, date), 'request.earlyRequested') : null;
  }
  async complete(kind: RequestKind, req: AnyRequest) {
    return (await this.confirm('request.completeTitle', 'request.completeMsg')) ? this.run(this.flow.complete(kind, req), 'request.completed') : null;
  }

  /** الإجراءات المتاحة لكل صف حسب الدور والحالة */
  actions(kind: RequestKind, req: AnyRequest, mode: RequestMode): string[] {
    const s = req.status, a: string[] = [];
    if (mode === 'customer') {
      if (s === 'AwaitingPayment') a.push('pay');
      if (s === 'Pending' || s === 'AwaitingPayment') a.push('cancel');
      if (kind === 'rental' && s === 'Delivered') a.push('earlyReturn');
    } else if (mode === 'owner') {
      if (s === 'Pending') a.push('approve', 'reject');
      if (kind !== 'booking' && s === 'Confirmed') a.push('deliver');
      if (kind === 'rental' && (s === 'EarlyReturnRequested' || s === 'Delivered')) a.push('receive');
      if ((kind === 'order' && s === 'Delivered') || (kind === 'rental' && s === 'Returned') || (kind === 'booking' && s === 'Confirmed')) a.push('complete');
    }
    return a;
  }
  async perform(action: string, kind: RequestKind, req: AnyRequest): Promise<AnyRequest | null | 'navigate'> {
    switch (action) {
      case 'approve': return this.approve(kind, req);
      case 'reject': return this.reject(kind, req);
      case 'cancel': return this.cancel(kind, req);
      case 'deliver': return this.deliver(kind as 'order' | 'rental', req as Order | Rental);
      case 'receive': return this.receive(req as Rental);
      case 'earlyReturn': return this.earlyReturn(req as Rental);
      case 'complete': return this.complete(kind, req);
      default: return null;
    }
  }
}

const ICONS: Record<string, string> = { approve: 'check', reject: 'close', cancel: 'cancel', deliver: 'local_shipping', receive: 'assignment_return', earlyReturn: 'keyboard_return', complete: 'task_alt', pay: 'payments' };

@Component({
  selector: 'app-requests-list-page', standalone: false,
  template: `
    <div [class.container]="mode() !== 'admin' || true">
      <app-page-header [title]="'requests.title.' + kind() + '.' + mode()" />
      <div class="row mb">
        <mat-button-toggle-group [value]="status()" (change)="status.set($event.value)">
          <mat-button-toggle value="">{{ 'common.all' | translate }} ({{ items().length }})</mat-button-toggle>
          @for (s of presentStatuses(); track s) { <mat-button-toggle [value]="s">{{ s | statusLabel }}</mat-button-toggle> }
        </mat-button-toggle-group>
      </div>
      <app-data-table [columns]="columns()" [rows]="rows()" [actions]="actionsTpl" [clickable]="true" (rowClick)="open($event)" />
      <ng-template #actionsTpl let-r>
        @for (a of ui.actions(kind(), r.__req, mode() === 'admin' ? 'admin' : mode()); track a) {
          @if (a === 'pay') { <button mat-icon-button color="primary" [matTooltip]="'payment.payNow' | translate" (click)="pay(r.__req)"><mat-icon>payments</mat-icon></button> }
          @else { <button mat-icon-button [matTooltip]="'action.' + a | translate" (click)="act(a, r.__req)"><mat-icon>{{ icons[a] }}</mat-icon></button> }
        }
      </ng-template>
    </div>`
})
export class RequestsListPage {
  private route = inject(ActivatedRoute); private router = inject(Router); private auth = inject(AuthService);
  private flow = inject(RequestFlowService); private dir = inject(DirectoryService); private lang = inject(LanguageService);
  ui = inject(RequestUiService);
  kind = signal<RequestKind>(this.route.snapshot.data['kind']);
  mode = signal<RequestMode>(this.route.snapshot.data['mode']);
  icons = ICONS;
  items = signal<AnyRequest[]>([]); users = signal(new Map<string, User>()); status = signal('');
  presentStatuses = computed(() => [...new Set(this.items().map(i => i.status))]);
  rows = computed(() => this.items().filter(i => !this.status() || i.status === this.status()).map(r => ({ ...(r as any), __req: r })));

  columns = computed<TableColumn[]>(() => {
    const k = this.kind(), m = this.mode();
    const party: TableColumn = m === 'customer'
      ? { key: 'party', header: 'requests.col.business', get: (r: any) => this.dir.displayName(this.users(), k === 'booking' ? r.providerId : r.companyId) }
      : { key: 'party', header: 'requests.col.customer', get: (r: any) => this.dir.displayName(this.users(), r.customerId) };
    const ownerCol: TableColumn[] = m === 'admin' ? [{ key: 'biz', header: 'requests.col.business', get: (r: any) => this.dir.displayName(this.users(), k === 'booking' ? r.providerId : r.companyId) }] : [];
    const what: TableColumn[] = k === 'order'
      ? [{ key: 'what', header: 'requests.col.items', get: (r: Order) => r.items.map(i => `${i.quantity}× ${i.name}`).join('، ') }]
      : k === 'rental'
        ? [{ key: 'what', header: 'requests.col.product', get: (r: Rental) => `${r.quantity}× ${r.productName ?? ''}` }, { key: 'period', header: 'requests.col.period', get: (r: Rental) => `${r.startDate} → ${r.endDate}` }]
        : [{ key: 'what', header: 'requests.col.service', get: (r: Booking) => r.serviceName ?? '' }, { key: 'when', header: 'requests.col.when', get: (r: Booking) => `${r.date} ${r.startTime}-${r.endTime}` }];
    return [{ key: 'id', header: 'requests.col.id', get: (r: any) => '#' + r.id.slice(0, 6) }, ...what, m === 'admin' ? { key: 'cust', header: 'requests.col.customer', get: (r: any) => this.dir.displayName(this.users(), r.customerId) } : party, ...ownerCol,
      { key: 'totalCost', header: 'requests.col.total', type: 'money' }, { key: 'status', header: 'requests.col.status', type: 'status' }, { key: 'createdAt', header: 'requests.col.created', type: 'date' }];
  });

  constructor() { void this.load(); }
  async load() {
    const u = this.auth.currentUser()!, k = this.kind(), m = this.mode();
    const filters = m === 'customer' ? { customerId: u.id } : m === 'owner' ? (k === 'booking' ? { providerId: u.id } : { companyId: u.id }) : undefined;
    forkJoin({ list: this.flow.load<AnyRequest>(k, filters as any), users: this.dir.everyone() }).subscribe(r => { this.items.set(r.list); this.users.set(r.users); });
  }
  private detailPath(r: AnyRequest) {
    const k = this.kind(), seg = k === 'order' ? 'orders' : k === 'rental' ? 'rentals' : 'bookings';
    return this.mode() === 'customer' ? ['/me', seg, r.id] : this.mode() === 'owner' ? [k === 'booking' ? '/provider/bookings' : `/company/${seg}`, r.id] : [`/admin/${k === 'booking' ? 'bookings' : 'orders'}`, k, r.id];
  }
  open(row: any) { this.router.navigate(this.detailPath(row.__req)); }
  pay(r: AnyRequest) { this.router.navigate(['/pay', this.kind(), r.id]); }
  async act(a: string, r: AnyRequest) {
    const res = await this.ui.perform(a, this.kind(), r);
    if (res && res !== 'navigate') this.items.update(l => l.map(x => (x.id === res.id ? res : x)));
  }
}

@Component({
  selector: 'app-request-details-page', standalone: false,
  template: `
    @if (req(); as r) {
      <div class="container col">
        <app-page-header [title]="'requests.detail.' + kind()" [titleParams]="{ id: r.id.slice(0, 6) }" [crumbs]="[{ label: 'requests.back', link: backLink() }, { label: '#' + r.id.slice(0, 6) }]">
          @for (a of actionList(); track a) { <button mat-stroked-button [color]="a === 'reject' || a === 'cancel' ? 'warn' : 'primary'" (click)="act(a)"><mat-icon>{{ icons[a] }}</mat-icon> {{ 'action.' + a | translate }}</button> }
          @if (mode() === 'customer' && r.status === 'AwaitingPayment') { <button mat-flat-button color="primary" (click)="pay()">{{ 'payment.payNow' | translate }}</button> }
        </app-page-header>
        <div class="card"><app-status-timeline [kind]="kind()" [status]="r.status" [reason]="$any(r).rejectReason" /></div>
        @if (mode() === 'customer') { <app-payment-countdown [deadline]="$any(r).paymentDeadline" [status]="r.status" (pay)="pay()" /> }
        @if (r.status === 'EarlyReturnRequested' && mode() === 'owner') { <div class="alert warning">{{ 'rental.earlyRequestedBy' | translate: { date: $any(r).requestedReturnDate } }}</div> }
        <div class="split">
          <div class="col">
            <div class="card"><h3>{{ 'requests.info' | translate }}</h3>
              <dl class="kv">
                <dt>{{ 'requests.col.id' | translate }}</dt><dd>#{{ r.id }}</dd>
                <dt>{{ 'requests.col.customer' | translate }}</dt><dd>{{ customerName() }}</dd>
                <dt>{{ 'requests.col.business' | translate }}</dt><dd>{{ ownerName() }}</dd>
                <dt>{{ 'requests.col.created' | translate }}</dt><dd>{{ r.createdAt | localDate: true }}</dd>
                @if ($any(r).paidAt) { <dt>{{ 'payment.paidAt' | translate }}</dt><dd>{{ $any(r).paidAt | localDate: true }} ({{ $any(r).paymentMethod }})</dd> }
                @if (event(); as e) { <dt>{{ 'booking.event' | translate }}</dt><dd><a [routerLink]="['/events', e.id]">{{ e.name }}</a></dd> }
                @if (address()) { <dt>{{ 'address.title' | translate }}</dt><dd>{{ address() }}</dd> }
              </dl>
              @if (kind() === 'order') { <table class="simple"><tr><th>{{ 'requests.col.product' | translate }}</th><th>{{ 'common.quantity' | translate }}</th><th>{{ 'cost.unit' | translate }}</th></tr>
                @for (i of order()!.items; track i.productId) { <tr><td><a [routerLink]="['/products', i.productId]">{{ i.name }}</a></td><td>{{ i.quantity }}</td><td>{{ i.unitPrice | money }}</td></tr> }</table> }
              @if (kind() === 'rental') { <dl class="kv"><dt>{{ 'requests.col.product' | translate }}</dt><dd><a [routerLink]="['/products', rental()!.productId]">{{ rental()!.productName }}</a> × {{ rental()!.quantity }}</dd>
                <dt>{{ 'requests.col.period' | translate }}</dt><dd>{{ rental()!.startDate | localDate }} → {{ rental()!.endDate | localDate }}</dd>
                @if (rental()!.actualReturnDate) { <dt>{{ 'rental.actualReturn' | translate }}</dt><dd>{{ rental()!.actualReturnDate | localDate }}</dd> } </dl> }
              @if (kind() === 'booking') { <dl class="kv"><dt>{{ 'requests.col.service' | translate }}</dt><dd><a [routerLink]="[serviceBase(), booking()!.serviceId]">{{ booking()!.serviceName }}</a></dd>
                <dt>{{ 'booking.date' | translate }}</dt><dd>{{ booking()!.date | localDate }} · {{ booking()!.startTime }} - {{ booking()!.endTime }}</dd>
                <dt>{{ 'booking.guests' | translate }}</dt><dd>{{ booking()!.guests }}</dd>
                @if (booking()!.tierName) { <dt>{{ 'service.tiers' | translate }}</dt><dd>{{ booking()!.tierName }}</dd> }
                @if (booking()!.location) { <dt>{{ 'booking.location' | translate }}</dt><dd>{{ booking()!.location }}</dd> }
                @if (booking()!.notes) { <dt>{{ 'booking.notes' | translate }}</dt><dd>{{ booking()!.notes }}</dd> } </dl> }
            </div>
            @if (kind() === 'rental') {
              @if (rental()!.contract) { <app-contract [contract]="rental()!.contract" [signer]="signer()" (signed)="sign($event)" /> }
              @else if (mode() === 'owner' && ['AwaitingPayment', 'Confirmed', 'Delivered'].includes(r.status)) { <button mat-stroked-button (click)="createContract()"><mat-icon>description</mat-icon> {{ 'contract.create' | translate }}</button> }
              @if (rental()!.conditionCheckOut) { <div class="card"><h3>{{ 'rental.checkOut' | translate }}</h3><app-condition-check [value]="rental()!.conditionCheckOut!" [readonly]="true" /></div> }
              @if (rental()!.conditionCheckIn) { <div class="card"><h3>{{ 'rental.checkIn' | translate }}</h3><app-condition-check [value]="rental()!.conditionCheckIn!" [readonly]="true" /></div> }
            }
            @if (mode() === 'customer' && r.status === 'Completed') {
              <div class="card col"><h3>{{ 'review.rateThis' | translate }}</h3>
                @for (t of targets(); track t.id) { <div class="col"><b>{{ t.name }}</b><app-review-form [eligible]="eligible().has(t.id)" [reason]="'review.already'" (submitted)="review(t, $event)" /></div> }</div>
            }
          </div>
          <aside class="card col"><h3>{{ 'cost.summary' | translate }}</h3>
            <app-cost-breakdown [lines]="costLines()" [total]="$any(r).totalCost" />
            @if (kind() === 'rental' && rental()!.refundAmount !== undefined) {
              <mat-divider /><table class="simple"><tr><td>{{ 'rental.earlyFee' | translate }}</td><td>{{ rental()!.earlyReturnFee | money }}</td></tr>
                <tr><td>{{ 'rental.refund' | translate }}</td><td class="price">{{ rental()!.refundAmount | money }}</td></tr>
                <tr><td>{{ 'rental.depositRefunded' | translate }}</td><td class="price">{{ rental()!.depositRefunded | money }}</td></tr></table> }
            @else if (kind() === 'rental' && rental()!.depositRefunded !== undefined) { <div>{{ 'rental.depositRefunded' | translate }}: <span class="price">{{ rental()!.depositRefunded | money }}</span></div> }
          </aside>
        </div>
      </div>
    }`
})
export class RequestDetailsPage {
  private route = inject(ActivatedRoute); private router = inject(Router); private auth = inject(AuthService); private flow = inject(RequestFlowService);
  private dir = inject(DirectoryService); private eventsApi = inject(EventsApiService); private rentalsApi = inject(RentalsApiService);
  private products = inject(ProductsApiService); private reviewSvc = inject(ReviewService); private toast = inject(ToastService); private lang = inject(LanguageService);
  ui = inject(RequestUiService);
  icons = ICONS;
  kind = signal<RequestKind>(this.route.snapshot.data['kind'] ?? this.route.snapshot.paramMap.get('kind'));
  mode = signal<RequestMode>(this.route.snapshot.data['mode']);
  req = signal<AnyRequest | null>(null); users = signal(new Map<string, User>()); event = signal<EventPlan | null>(null);
  eligible = signal(new Set<string>());
  order = computed(() => this.req() as Order | null); rental = computed(() => this.req() as Rental | null); booking = computed(() => this.req() as Booking | null);
  actionList = computed(() => (this.req() ? this.ui.actions(this.kind(), this.req()!, this.mode()).filter(a => a !== 'pay') : []));
  customerName = computed(() => this.dir.displayName(this.users(), (this.req() as any)?.customerId));
  ownerName = computed(() => this.dir.displayName(this.users(), this.kind() === 'booking' ? this.booking()?.providerId ?? '' : (this.req() as any)?.companyId));
  serviceBase() { const t = this.booking()?.serviceType; return t === 'venue' ? '/venues' : t === 'catering' ? '/catering' : '/services'; }
  backLink() { const k = this.kind(), seg = k === 'order' ? 'orders' : k === 'rental' ? 'rentals' : 'bookings'; return this.mode() === 'customer' ? `/me/${seg}` : this.mode() === 'owner' ? (k === 'booking' ? '/provider/bookings' : `/company/${seg}`) : `/admin/${k === 'booking' ? 'bookings' : 'orders'}`; }
  address = computed(() => {
    const r = this.req() as any, c = this.users().get(r?.customerId);
    const a = c?.addresses.find(x => x.id === r?.addressId);
    return a ? `${a.label} — ${a.city}, ${a.street}` : '';
  });
  signer = computed<'customer' | 'company' | null>(() => {
    const r = this.rental(); if (!r?.contract) return null;
    if (this.mode() === 'customer' && ['AwaitingPayment', 'Confirmed', 'Delivered'].includes(r.status)) return 'customer';
    if (this.mode() === 'owner' && !['Rejected', 'Expired', 'Cancelled'].includes(r.status)) return 'company';
    return null;
  });
  costLines = computed(() => {
    const r = this.req() as any, k = this.kind();
    if (k === 'rental') return [{ label: 'cost.rental', amount: r.rentalCost }, { label: 'cost.deposit', amount: r.deposit }, { label: 'cost.delivery', amount: r.deliveryFee }];
    if (k === 'order') return [{ label: 'cost.items', amount: r.totalCost - r.deliveryFee }, { label: 'cost.delivery', amount: r.deliveryFee }];
    return [{ label: 'cost.booking', amount: r.totalCost }];
  });
  targets = computed<{ id: string; name: string; type: 'product' | 'service' }[]>(() => {
    const r = this.req();
    if (!r) return [];
    if (this.kind() === 'order') return (r as Order).items.map(i => ({ id: i.productId, name: i.name, type: 'product' as const }));
    if (this.kind() === 'rental') return [{ id: (r as Rental).productId, name: (r as Rental).productName ?? '', type: 'product' as const }];
    return [{ id: (r as Booking).serviceId, name: (r as Booking).serviceName ?? '', type: 'service' as const }];
  });

  constructor() { void this.load(); }
  private load() {
    const id = this.route.snapshot.paramMap.get('id')!, k = this.kind();
    this.flow.apiOf(k).getById(id).subscribe((r: AnyRequest) => {
      this.flow.expireStale(k, [r]).subscribe(([x]) => {
        this.req.set(x);
        const eid = (x as any).eventId; if (eid) this.eventsApi.getByIdOrNull(eid).subscribe(e => this.event.set(e));
        this.dir.everyone().subscribe(m => this.users.set(m));
        if (this.mode() === 'customer' && x.status === 'Completed') this.checkEligibility();
      });
    });
  }
  private checkEligibility() {
    const u = this.auth.currentUser()!;
    this.targets().forEach(t => this.reviewSvc.eligibleSource(u.id, t.type, t.id).subscribe(s => {
      if (s) this.eligible.update(set => new Set(set).add(t.id));
    }));
  }
  review(t: { id: string; type: 'product' | 'service' }, e: { rating: number; comment: string }) {
    const u = this.auth.currentUser()!;
    this.reviewSvc.eligibleSource(u.id, t.type, t.id).subscribe(s => {
      if (!s) return;
      this.reviewSvc.submit(u, t.type, t.id, s, e.rating, e.comment).subscribe(() => {
        this.toast.success('review.thanks'); this.eligible.update(set => { const n = new Set(set); n.delete(t.id); return n; });
      });
    });
  }
  pay() { this.router.navigate(['/pay', this.kind(), this.req()!.id]); }
  async act(a: string) {
    const res = await this.ui.perform(a, this.kind(), this.req()!);
    if (res && res !== 'navigate') this.req.set(res);
  }
  createContract() {
    const r = this.rental()!;
    this.products.getById(r.productId).subscribe(p => {
      const terms = [this.lang.t('contract.defaultTerms'), p.rentalTerms ? `\n${this.lang.t('product.rentalTerms')}: ${p.rentalTerms}` : '',
        `\n${r.productName} × ${r.quantity}: ${r.startDate} → ${r.endDate}`, `${this.lang.t('cost.deposit')}: ${r.deposit} JOD`].join('\n');
      this.rentalsApi.update(r.id, { contract: { terms } }).subscribe(u => this.req.set(u));
    });
  }
  sign(e: { role: 'customer' | 'company'; signature: string }) {
    const r = this.rental()!, c = { ...(r.contract ?? { terms: '' }) };
    if (e.role === 'customer') c.customerSignature = e.signature; else c.companySignature = e.signature;
    if (c.customerSignature && c.companySignature) c.signedAt = nowIso();
    this.rentalsApi.update(r.id, { contract: c }).subscribe(u => { this.req.set(u); this.toast.success('contract.signed'); });
  }
}

@NgModule({
  declarations: [ConditionDialogComponent, RequestsListPage, RequestDetailsPage],
  imports: [SharedModule, RouterModule],
  exports: [RequestsListPage, RequestDetailsPage]
})
export class RequestsModule {}
