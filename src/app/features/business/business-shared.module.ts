import { Component, Injectable, NgModule, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Observable, firstValueFrom, forkJoin, map, of } from 'rxjs';
import { ChartType } from 'chart.js';
import { SharedModule } from '../../shared/shared.module';
import { AuthService } from '../../core/services/auth.service';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { NotificationService } from '../../core/services/notification.service';
import { StatsService, QualityScore } from '../../core/services/stats.service';
import { ToastService } from '../../core/services/toast.service';
import { DirectoryService } from '../../core/services/directory.service';
import { BookingsApiService, OrdersApiService, PackagesApiService, ProductsApiService, RentalsApiService, ReviewsApiService, RfqsApiService, ServicesApiService } from '../../core/services/api';
import { AnyRequest, Booking, BusinessProfile, Order, Package, PackageItem, Product, Rental, Review, Rfq, RfqQuote, ServiceItem, User } from '../../core/models/models';
import { nowIso, todayStr } from '../../core/utils/date.utils';
import { futureDateValidator, positiveValidator } from '../../shared/validators/validators';
import { CalEvent, TableColumn } from '../../shared/components/data.components';

/** بيانات المالك (شركة أو مزوّد) المشتركة بين صفحات اللوحتين */
export interface BusinessData { products: Product[]; services: ServiceItem[]; orders: Order[]; rentals: Rental[]; bookings: Booking[]; reviews: Review[]; requests: AnyRequest[]; }

@Injectable({ providedIn: 'root' })
export class BusinessDataService {
  private products = inject(ProductsApiService); private services = inject(ServicesApiService); private orders = inject(OrdersApiService);
  private rentals = inject(RentalsApiService); private bookings = inject(BookingsApiService); private reviews = inject(ReviewsApiService);
  load(u: User): Observable<BusinessData> {
    const company = u.role === 'Company';
    return forkJoin({
      products: company ? this.products.getAll({ companyId: u.id }) : of([] as Product[]),
      services: company ? of([] as ServiceItem[]) : this.services.getAll({ providerId: u.id }),
      orders: company ? this.orders.getAll({ companyId: u.id }) : of([] as Order[]),
      rentals: company ? this.rentals.getAll({ companyId: u.id }) : of([] as Rental[]),
      bookings: company ? of([] as Booking[]) : this.bookings.getAll({ providerId: u.id }),
      allReviews: this.reviews.getAll()
    }).pipe(map(d => {
      const ids = new Set<string>([u.id, ...d.products.map(p => p.id), ...d.services.map(s => s.id)]);
      return { products: d.products, services: d.services, orders: d.orders, rentals: d.rentals, bookings: d.bookings,
        reviews: d.allReviews.filter(r => ids.has(r.targetId)), requests: [...d.orders, ...d.rentals, ...d.bookings] as AnyRequest[] };
    }));
  }
}

@Component({
  selector: 'app-business-home-page', standalone: false,
  template: `
    <div class="col"><app-page-header title="dash.home" />
      @if (data(); as d) {
        <div class="grid-4">
          <app-stat-card title="biz.revenue" [value]="revenue() | money" icon="payments" />
          <app-stat-card title="biz.pending" [value]="pending()" icon="pending_actions" />
          <app-stat-card title="biz.active" [value]="active()" icon="local_shipping" />
          <app-stat-card title="biz.quality" [value]="quality().score + '/100'" icon="verified" /></div>
        <div class="grid-2">
          <app-chart-card title="biz.revenueByMonth" type="line" [labels]="months().map(m => m.label)" [datasets]="[{ label: 'JOD', data: months().map(m => m.value) }]" />
          <app-chart-card title="biz.byStatus" type="doughnut" [labels]="statuses().map(m => m.label)" [datasets]="[{ label: '#', data: statuses().map(m => m.value) }]" /></div>
        <div class="card col"><h3>{{ 'biz.qualityDetails' | translate }}</h3>
          <div class="row-between"><span>{{ 'biz.avgRating' | translate }}</span><app-rating-stars [value]="quality().avgRating" /></div>
          <div class="row-between"><span>{{ 'biz.completedRate' | translate }}</span><b>{{ quality().completedRate * 100 | number: '1.0-0' }}%</b></div>
          <div class="row-between"><span>{{ 'biz.rejectRate' | translate }}</span><b>{{ quality().rejectRate * 100 | number: '1.0-0' }}%</b></div></div>
      } @else { <app-skeleton /> }</div>`
})
export class BusinessHomePage {
  private stats = inject(StatsService); private biz = inject(BusinessDataService); private auth = inject(AuthService);
  data = signal<BusinessData | null>(null);
  revenue = computed(() => this.stats.byMonth(this.data()?.requests ?? []).reduce((s, m) => s + m.value, 0));
  pending = computed(() => (this.data()?.requests ?? []).filter(r => r.status === 'Pending').length);
  active = computed(() => (this.data()?.requests ?? []).filter(r => ['Confirmed', 'Delivered', 'EarlyReturnRequested'].includes(r.status)).length);
  months = computed(() => this.stats.byMonth(this.data()?.requests ?? []));
  statuses = computed(() => this.stats.countBy(this.data()?.requests ?? [], r => r.status));
  quality = computed<QualityScore>(() => this.stats.quality(this.data()?.requests ?? [], this.data()?.reviews ?? []));
  constructor() { this.biz.load(this.auth.currentUser()!).subscribe(d => this.data.set(d)); }
}

@Component({
  selector: 'app-availability-calendar-page', standalone: false,
  template: `<div class="col"><app-page-header title="dash.calendar" /><div class="row"><span class="badge success">{{ 'status.Confirmed' | translate }}</span><span class="badge info">{{ 'status.Delivered' | translate }}</span><span class="badge warning">{{ 'status.AwaitingPayment' | translate }}</span></div>
    <app-calendar-view [events]="events()" (eventClick)="open($event)" /></div>`
})
export class AvailabilityCalendarPage {
  private biz = inject(BusinessDataService); private auth = inject(AuthService);
  events = signal<CalEvent[]>([]);
  private color = (s: string) => (s === 'Confirmed' ? 'var(--success)' : s === 'Delivered' ? 'var(--info)' : 'var(--warning)');
  constructor() {
    this.biz.load(this.auth.currentUser()!).subscribe(d => {
      const live = (s: string) => ['Confirmed', 'Delivered', 'EarlyReturnRequested', 'AwaitingPayment'].includes(s);
      this.events.set([
        ...d.rentals.filter(r => live(r.status)).map(r => ({ id: r.id, title: `${r.productName ?? ''} × ${r.quantity}`, start: r.startDate, end: addOne(r.endDate), color: this.color(r.status) })),
        ...d.bookings.filter(b => live(b.status)).map(b => ({ id: b.id, title: `${b.serviceName ?? ''} ${b.startTime}-${b.endTime}`, start: `${b.date}T${b.startTime}`, end: `${b.date}T${b.endTime}`, color: this.color(b.status) }))
      ]);
    });
  }
  open(_e: CalEvent) { /* التفاصيل في صفحات الطلبات */ }
}
function addOne(d: string) { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }

@Component({
  selector: 'app-manage-packages-page', standalone: false,
  template: `
    <div class="col"><app-page-header title="dash.packages"><button mat-flat-button color="primary" (click)="startNew()"><mat-icon>add</mat-icon>{{ 'pkg.new' | translate }}</button></app-page-header>
      @if (editing()) {
        <form class="card col" [formGroup]="form" (ngSubmit)="save()">
          <div class="row"><mat-form-field class="grow"><mat-label>{{ 'pkg.aiPrompt' | translate }}</mat-label><input matInput [value]="prompt()" (input)="prompt.set($any($event.target).value)" /></mat-form-field>
            <button mat-stroked-button type="button" [disabled]="!prompt().trim() || busy()" (click)="build()"><mat-icon>auto_awesome</mat-icon>{{ 'pkg.build' | translate }}</button></div>
          <mat-form-field><mat-label>{{ 'common.name' | translate }}</mat-label><input matInput formControlName="name" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'common.description' | translate }}</mat-label><textarea matInput rows="3" formControlName="description"></textarea></mat-form-field>
          <div class="grid-3"><mat-form-field><mat-label>{{ 'events.typeLabel' | translate }}</mat-label><input matInput formControlName="eventType" /></mat-form-field>
            <mat-form-field><mat-label>{{ 'events.attendees' | translate }}</mat-label><input matInput type="number" formControlName="attendees" /></mat-form-field>
            <mat-form-field><mat-label>{{ 'common.price' | translate }} (JOD)</mat-label><input matInput type="number" formControlName="price" /></mat-form-field></div>
          <h4>{{ 'pkg.items' | translate }}</h4>
          @for (it of items(); track it.itemId) { <div class="row-between"><span>{{ it.name }} × {{ it.quantity }}</span><button mat-icon-button type="button" (click)="removeItem(it)"><mat-icon>close</mat-icon></button></div> }
          <div class="row"><mat-form-field class="grow" subscriptSizing="dynamic"><mat-label>{{ 'pkg.addItem' | translate }}</mat-label><mat-select [value]="pick()" (selectionChange)="pick.set($event.value)">@for (o of options(); track o.id) { <mat-option [value]="o.id">{{ o.name }}</mat-option> }</mat-select></mat-form-field>
            <mat-form-field style="width:90px" subscriptSizing="dynamic"><mat-label>#</mat-label><input matInput type="number" min="1" [value]="pickQty()" (input)="pickQty.set(+$any($event.target).value)" /></mat-form-field>
            <button mat-stroked-button type="button" [disabled]="!pick()" (click)="addItem()">{{ 'common.add' | translate }}</button></div>
          <div class="muted small">{{ 'pkg.sum' | translate }}: {{ sum() | money }}</div>
          <app-image-uploader [(urls)]="images" [max]="4" />
          <mat-slide-toggle formControlName="active">{{ 'common.active' | translate }}</mat-slide-toggle>
          <div class="row"><button mat-flat-button color="primary" [disabled]="form.invalid || !items().length">{{ 'common.save' | translate }}</button><button mat-button type="button" (click)="editing.set(false)">{{ 'common.cancel' | translate }}</button></div>
        </form> }
      <div class="grid">@for (p of list(); track p.id) { <div class="card col"><app-package-card [pkg]="p" /><div class="row"><button mat-button (click)="edit(p)">{{ 'common.edit' | translate }}</button><button mat-button (click)="remove(p)">{{ 'common.delete' | translate }}</button></div></div> } @empty { <app-empty-state message="pkg.none" icon="redeem" /> }</div>
    </div>`
})
export class ManagePackagesPage {
  private api = inject(PackagesApiService); private auth = inject(AuthService); private fb = inject(NonNullableFormBuilder); private ai = inject(AiFeaturesService);
  private biz = inject(BusinessDataService); private toast = inject(ToastService);
  user = this.auth.currentUser()!; list = signal<Package[]>([]); owned = signal<(Product | ServiceItem)[]>([]);
  editing = signal(false); editId = signal<string | null>(null); items = signal<PackageItem[]>([]); images = signal<string[]>([]); busy = signal(false);
  prompt = signal(''); pick = signal(''); pickQty = signal(1);
  options = computed(() => this.owned());
  sum = computed(() => this.items().reduce((s, it) => { const f = this.owned().find(o => o.id === it.itemId); const unit = f ? ('basePrice' in f ? f.basePrice : (f.salePrice ?? f.dailyPrice ?? 0)) : 0; return s + unit * it.quantity; }, 0));
  form = this.fb.group({ name: ['', Validators.required], description: ['', Validators.required], eventType: ['', Validators.required], attendees: [50, [Validators.required, positiveValidator]], price: [0, [Validators.required, positiveValidator]], active: [true] });
  constructor() { this.reload(); this.biz.load(this.user).subscribe(d => this.owned.set([...d.products, ...d.services])); }
  private reload() { this.api.getAll({ ownerId: this.user.id }).subscribe(l => this.list.set(l)); }
  startNew() { this.editId.set(null); this.items.set([]); this.images.set([]); this.form.reset({ name: '', description: '', eventType: '', attendees: 50, price: 0, active: true }); this.editing.set(true); }
  edit(p: Package) { this.editId.set(p.id); this.items.set(p.items); this.images.set(p.images); this.form.patchValue(p); this.editing.set(true); }
  addItem() { const o = this.owned().find(x => x.id === this.pick()); if (!o || this.items().some(i => i.itemId === o.id)) return;
    this.items.update(l => [...l, { itemType: this.user.role === 'Company' ? 'product' : 'service', itemId: o.id, name: o.name, quantity: Math.max(1, this.pickQty()) }]); this.pick.set(''); }
  removeItem(it: PackageItem) { this.items.update(l => l.filter(x => x.itemId !== it.itemId)); }
  build() {
    this.busy.set(true);
    this.ai.buildPackage(this.prompt(), this.user.role as 'Company' | 'ServiceProvider', this.owned()).subscribe({
      next: r => { this.busy.set(false); this.items.set(r.items ?? []); this.form.patchValue({ name: r.name ?? '', description: r.description ?? '', eventType: r.eventType ?? '', attendees: r.attendees ?? 50, price: r.price ?? 0 }); },
      error: () => { this.busy.set(false); this.toast.error('ai.failed'); }
    });
  }
  save() {
    const data = { ...this.form.getRawValue(), items: this.items(), images: this.images(), ownerId: this.user.id, ownerRole: this.user.role as 'Company' | 'ServiceProvider' };
    const id = this.editId();
    (id ? this.api.update(id, data) : this.api.create({ ...data, createdAt: nowIso() })).subscribe(() => { this.toast.success('common.saved'); this.editing.set(false); this.reload(); });
  }
  remove(p: Package) { if (confirm('?')) this.api.delete(p.id).subscribe(() => this.reload()); }
}

@Component({
  selector: 'app-open-rfqs-page', standalone: false,
  template: `<div class="col"><app-page-header title="rfq.open" />
    @for (r of list(); track r.id) {
      <div class="card col"><div class="row-between"><b>{{ r.title }}</b><span class="muted small">{{ 'rfq.deadline' | translate }}: {{ r.deadline | localDate }}</span></div>
        <p>{{ r.description }}</p><div class="muted small">{{ 'events.date' | translate }}: {{ r.eventDate | localDate }} @if (r.budget) { · {{ r.budget | money }} }</div>
        @if (mine(r); as q) { <div class="alert">{{ 'rfq.yourQuote' | translate }}: <b>{{ q.price | money }}</b> <app-status-badge [status]="'quote.' + q.status" /></div> }
        @else {
          <form class="col" [formGroup]="forms[r.id]" (ngSubmit)="submit(r)">
            <div class="grid-2"><mat-form-field><mat-label>{{ 'rfq.price' | translate }} (JOD)</mat-label><input matInput type="number" formControlName="price" /></mat-form-field>
              <mat-form-field><mat-label>{{ 'rfq.validUntil' | translate }}</mat-label><input matInput type="date" formControlName="validUntil" [min]="today" /></mat-form-field></div>
            <mat-form-field><mat-label>{{ 'rfq.details' | translate }}</mat-label><textarea matInput rows="3" formControlName="details"></textarea></mat-form-field>
            <div><button mat-flat-button color="primary" [disabled]="forms[r.id].invalid">{{ 'rfq.submitQuote' | translate }}</button></div></form> }
      </div> } @empty { <app-empty-state message="rfq.noneOpen" icon="request_quote" /> }</div>`
})
export class OpenRfqsPage {
  private api = inject(RfqsApiService); private auth = inject(AuthService); private fb = inject(NonNullableFormBuilder); private notify = inject(NotificationService); private toast = inject(ToastService);
  list = signal<Rfq[]>([]); forms: Record<string, ReturnType<OpenRfqsPage['makeForm']>> = {}; today = todayStr();
  private makeForm() { return this.fb.group({ price: [0, [Validators.required, positiveValidator]], validUntil: ['', [Validators.required, futureDateValidator]], details: ['', [Validators.required, Validators.minLength(10)]] }); }
  constructor() {
    this.api.getAll({ status: 'Open' }).subscribe(l => {
      const open = l.filter(r => r.deadline >= todayStr());
      open.forEach(r => (this.forms[r.id] = this.makeForm()));
      this.list.set(open.sort((a, b) => a.deadline.localeCompare(b.deadline)));
    });
  }
  mine(r: Rfq) { return r.quotes.find(q => q.businessId === this.auth.currentUser()!.id); }
  async submit(r: Rfq) {
    const u = this.auth.currentUser()!, v = this.forms[r.id].getRawValue();
    const fresh = await firstValueFrom(this.api.getById(r.id));
    if (fresh.status !== 'Open' || fresh.deadline < todayStr()) { this.toast.error('rfq.closed'); return; }
    if (fresh.quotes.some(q => q.businessId === u.id)) return;
    const quote: RfqQuote = { id: 'q' + Date.now().toString(36), businessId: u.id, businessName: u.business?.name ?? u.fullName, price: v.price, details: v.details, validUntil: v.validUntil, status: 'Submitted', createdAt: nowIso() };
    const upd = await firstValueFrom(this.api.update(r.id, { quotes: [...fresh.quotes, quote] }));
    this.list.update(l => l.map(x => (x.id === r.id ? upd : x)));
    this.notify.send(r.customerId, 'NewQuote', `/me/rfqs/${r.id}`, { title: r.title, business: quote.businessName }).subscribe();
    this.toast.success('rfq.quoteSent');
  }
}


@Component({
  selector: 'app-business-reports-page', standalone: false,
  template: `<div class="col"><app-page-header title="dash.reports" />
    <app-report-view title="dash.reports" [columns]="columns" [rows]="rows()" fileName="business-report" [chartFn]="chartFn" [summaryFn]="summaryFn" /></div>`
})
export class BusinessReportsPage {
  private biz = inject(BusinessDataService); private auth = inject(AuthService); private stats = inject(StatsService); private dir = inject(DirectoryService);
  rows = signal<any[]>([]);
  columns: TableColumn[] = [
    { key: 'createdAt', header: 'common.date', type: 'date' }, { key: 'kind', header: 'report.type' }, { key: 'item', header: 'common.name' }, { key: 'customer', header: 'report.customer' },
    { key: 'status', header: 'common.status', type: 'status' }, { key: 'revenue', header: 'biz.revenue', type: 'money' }
  ];
  chartFn = (rows: any[]) => { const m = this.stats.byMonth(rows.map(r => r.req), x => this.stats.revenueNet(x)); return { type: 'bar' as ChartType, labels: m.map(x => x.label), datasets: [{ label: 'JOD', data: m.map(x => x.value) }] }; };
  summaryFn = (rows: any[]) => [{ label: 'biz.revenue', value: rows.filter(r => this.stats.isRevenue(r.req)).reduce((s, r) => s + r.revenue, 0).toFixed(2), icon: 'payments' }, { label: 'report.count', value: rows.length, icon: 'receipt_long' }];
  constructor() {
    forkJoin({ d: this.biz.load(this.auth.currentUser()!), users: this.dir.everyone() }).subscribe(({ d, users }) => {
      const nameOf = (x: AnyRequest, kind: string) => kind === 'order' ? (x as Order).items.map(i => i.name).join('، ') : kind === 'rental' ? (x as Rental).productName : (x as Booking).serviceName;
      const mk = (list: AnyRequest[], kind: string) => list.map(x => ({ id: x.id, createdAt: x.createdAt, kind, item: nameOf(x, kind), customer: users.get(x.customerId)?.fullName ?? '', status: x.status,
        revenue: this.stats.isRevenue(x) ? this.stats.revenueNet(x) : 0, req: x }));
      this.rows.set([...mk(d.orders, 'order'), ...mk(d.rentals, 'rental'), ...mk(d.bookings, 'booking')].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    });
  }
}

@Component({
  selector: 'app-business-profile-form-page', standalone: false,
  template: `
    <div class="col"><app-page-header title="dash.profile" />
      <form class="card col" [formGroup]="form" (ngSubmit)="save()">
        <div class="grid-2"><div><div class="muted small">{{ 'business.logo' | translate }}</div><app-image-uploader [(urls)]="logo" [max]="1" /></div>
          <div><div class="muted small">{{ 'business.cover' | translate }}</div><app-image-uploader [(urls)]="cover" [max]="1" /></div></div>
        <mat-form-field><mat-label>{{ 'business.name' | translate }}</mat-label><input matInput formControlName="name" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'common.description' | translate }}</mat-label><textarea matInput rows="4" formControlName="description"></textarea></mat-form-field>
        <div class="grid-2"><mat-form-field><mat-label>{{ 'business.city' | translate }}</mat-label><input matInput formControlName="city" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'business.location' | translate }}</mat-label><input matInput formControlName="location" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'business.website' | translate }}</mat-label><input matInput formControlName="website" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'business.coveredAreas' | translate }}</mat-label><input matInput formControlName="coveredAreas" /><mat-hint>{{ 'common.commaSeparated' | translate }}</mat-hint></mat-form-field></div>
        <div><div class="muted small">{{ 'business.gallery' | translate }}</div><app-image-uploader [(urls)]="gallery" [max]="12" /></div>
        <div><button mat-flat-button color="primary" [disabled]="form.invalid">{{ 'common.save' | translate }}</button></div>
      </form></div>`
})
export class BusinessProfileFormPage {
  private auth = inject(AuthService); private fb = inject(NonNullableFormBuilder); private toast = inject(ToastService); private dir = inject(DirectoryService);
  private b = this.auth.currentUser()!.business;
  logo = signal<string[]>(this.b?.logoUrl ? [this.b.logoUrl] : []); cover = signal<string[]>(this.b?.coverUrl ? [this.b.coverUrl] : []); gallery = signal<string[]>(this.b?.gallery ?? []);
  form = this.fb.group({ name: [this.b?.name ?? '', Validators.required], description: [this.b?.description ?? '', Validators.required], city: [this.b?.city ?? '', Validators.required], location: [this.b?.location ?? ''],
    website: [this.b?.website ?? '', Validators.pattern(/^(https?:\/\/.+)?$/)], coveredAreas: [(this.b?.coveredAreas ?? []).join(', ')] });
  async save() {
    const v = this.form.getRawValue();
    const business: BusinessProfile = { name: v.name, description: v.description, city: v.city, location: v.location, coveredAreas: v.coveredAreas.split(',').map(s => s.trim()).filter(Boolean), gallery: this.gallery(),
      ...(v.website ? { website: v.website } : {}), ...(this.logo()[0] ? { logoUrl: this.logo()[0] } : {}), ...(this.cover()[0] ? { coverUrl: this.cover()[0] } : {}) };
    await this.auth.patch({ business }); this.dir.refresh(); this.toast.success('common.saved');
  }
}

const PAGES = [BusinessHomePage, AvailabilityCalendarPage, ManagePackagesPage, OpenRfqsPage, BusinessReportsPage, BusinessProfileFormPage];
@NgModule({ declarations: PAGES, imports: [SharedModule, RouterModule], exports: PAGES })
export class BusinessSharedModule {}
